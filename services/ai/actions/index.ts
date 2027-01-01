import "server-only";
import { z } from "zod";
import type { Field } from "@/lib/ai/answer";
import type { ActionKind, Command } from "@/lib/ai/commands";
import { COMPLAINT_PRIORITIES } from "@/lib/cx/complaints";
import { addDays, localDay } from "@/lib/finance/period";
import { UNITS } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import type { PermissionKey } from "@/lib/rbac";
import { comboDealSchema, menuItemSchema } from "@/lib/validations/restaurant";
import { createPublicBooking, createPublicBookingSchema } from "@/services/booking.service";
import { categoriesOf as complaintCategories, createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { categoriesOf as expenseCategories, expensesResource } from "@/services/finance/expenses.service";
import type { Actor, Resource } from "@/services/inventory/context";
import { purchasesResource, suppliersResource } from "@/services/inventory/purchasing.service";
import { createComboDeal, createMenuItem, toggleMenuItemAvailability } from "@/services/menu.service";
import type { Asking } from "../context";
import { named } from "../tools/sheet";

export type Values = Record<string, string | number | boolean>;
export interface PreparedAction {
  title: string;
  /** What will and will not happen, shown above the buttons. */
  note: string;
  any: PermissionKey[];
  /** Said when a list that must be chosen from is still empty. */
  before?: string;
  fields: (actor: Actor) => Promise<Field[]>;
  start: (asking: Asking, command: Command) => Promise<Values>;
  schema: z.ZodType<Values>;
  /** Uses the same service as the page does, so every rule of that page applies. */
  run: (actor: Actor, values: Values) => Promise<{ text: string; href: string }>;
}

const words = z.string().trim().max(500);
const need = (message: string) => words.min(1, message);
const above0 = (message: string) => z.coerce.number({ message }).positive(message).max(100_000_000);
const choice = (value: string, label: string) => ({ value, label });
const today = ({ profile, now }: Asking) => localDay(now, profile.timezone);
/** Runs one change of a page's own service. */
const through = (resource: Resource, name: string, actor: Actor, body: unknown) => resource.actions![name].run(actor, body);
/** The option that matches what was written, or nothing. */
const match = <T extends { name: string }>(rows: T[], about: string) => named(rows, about, (r) => r.name)[0];

const dishesOf = (restaurantId: string) => prisma.menuItem.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true, isAvailable: true } });
const menuCategories = (restaurantId: string) => prisma.menuCategory.findMany({ where: { restaurantId }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } });
const suppliersOf = (restaurantId: string) => prisma.supplier.findMany({ where: { restaurantId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
const ingredientsOf = (restaurantId: string) => prisma.ingredient.findMany({ where: { restaurantId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, purchaseUnit: true } });
const causesOf = async (restaurantId: string) => (await complaintCategories(restaurantId)).flatMap((c) => c.items.map((name) => ({ name })));
const options = (rows: { id: string; name: string }[]) => rows.map((r) => choice(r.id, r.name));

const EXPENSE_WORDS: [RegExp, RegExp][] = [[/electric|bijli|power|gas|water|pani|bill|internet|wifi/i, /utilit/i], [/rent|kiraya/i, /rent/i], [/repair|marammat|mainten/i, /repair|mainten/i], [/advert|marketing|ads?\b/i, /market|advert/i], [/clean|safai/i, /clean/i], [/fuel|petrol|transport/i, /transport|fuel|deliver/i]];

export const ACTIONS: Record<ActionKind, PreparedAction> = {
  expense: {
    title: "New expense", note: "It is sent for approval. Nothing is paid and no money moves.", any: ["finance.submit"], before: "Expenses need their categories first. Start the finance module under Finance, Settings.",
    fields: async ({ restaurantId }) => [
      { key: "title", label: "Title", type: "text", required: true }, { key: "amount", label: "Amount", type: "number", required: true, min: 0.01 },
      { key: "categoryCode", label: "Category", type: "select", required: true, options: (await expenseCategories(restaurantId)).map((c) => choice(c.code, c.name)) },
      { key: "date", label: "Date", type: "date", required: true }, { key: "payee", label: "Paid to", type: "text" }, { key: "notes", label: "Notes", type: "textarea" },
    ],
    start: async (asking, { about, amount = "" }) => {
      const categories = await expenseCategories(asking.actor.restaurantId);
      const hint = EXPENSE_WORDS.find(([said]) => said.test(about))?.[1];
      return { title: about, amount, categoryCode: (match(categories, about) ?? categories.find((c) => hint?.test(c.name)))?.code ?? "", date: today(asking), payee: "", notes: "" };
    },
    schema: z.object({ title: words.min(2, "Give the expense a title."), amount: above0("Enter the amount."), categoryCode: need("Choose a category."), date: z.iso.date("Choose the date."), payee: words, notes: words }),
    run: async (actor, values) => { await through(expensesResource, "save", actor, { ...values, draft: false }); return { text: `"${values.title}" was sent for approval.`, href: "/dashboard/finance/expenses" }; },
  },
  supplier: {
    title: "New supplier", note: "Adds the supplier to your list. Bank details can be added on the Suppliers page.", any: ["inventory.suppliers"],
    fields: async () => [{ key: "name", label: "Name", type: "text", required: true }, { key: "contactPerson", label: "Contact person", type: "text" }, { key: "phone", label: "Phone", type: "tel" }, { key: "city", label: "City", type: "text" }, { key: "paymentTermDays", label: "Days to pay", type: "number", min: 0, max: 365 }, { key: "notes", label: "Notes", type: "textarea" }],
    start: async (_, { about }) => ({ name: about, contactPerson: "", phone: "", city: "", paymentTermDays: 0, notes: "" }),
    schema: z.object({ name: words.min(2, "Name the supplier.").max(80), contactPerson: words, phone: words, city: words, paymentTermDays: z.coerce.number().int().min(0).max(365), notes: words }),
    run: async (actor, values) => { await through(suppliersResource, "save", actor, values); return { text: `${values.name} was added.`, href: "/dashboard/inventory/suppliers" }; },
  },
  purchase: {
    title: "New purchase order", note: "Saved as a draft. It still needs approval, and nothing is sent to the supplier.", any: ["inventory.purchase"], before: "A purchase order needs at least one supplier and one ingredient. Add them under Inventory first.",
    fields: async ({ restaurantId }) => [
      { key: "supplierId", label: "Supplier", type: "select", required: true, options: options(await suppliersOf(restaurantId)) }, { key: "ingredientId", label: "Ingredient", type: "select", required: true, options: options(await ingredientsOf(restaurantId)) },
      { key: "quantity", label: "Quantity", type: "number", required: true, min: 0.001 }, { key: "unit", label: "Unit", type: "select", required: true, options: UNITS.map((u) => choice(u, u)) }, { key: "unitPrice", label: "Price per unit", type: "number", required: true, min: 0 },
      { key: "expectedAt", label: "Expected on", type: "date" }, { key: "notes", label: "Notes", type: "textarea", hint: "More items can be added on the Purchases page." },
    ],
    start: async ({ actor }, { about, amount = "" }) => {
      const [suppliers, items] = await Promise.all([suppliersOf(actor.restaurantId), ingredientsOf(actor.restaurantId)]);
      const item = match(items, about);
      const unit = UNITS.find((u) => new RegExp(`(^|\\s)${u}(\\s|$)`, "i").test(about)) ?? (item && UNITS.includes(item.purchaseUnit) ? item.purchaseUnit : "kg");
      return { supplierId: match(suppliers, about)?.id ?? "", ingredientId: item?.id ?? "", quantity: amount, unit, unitPrice: "", expectedAt: "", notes: "" };
    },
    schema: z.object({ supplierId: need("Choose a supplier."), ingredientId: need("Choose an ingredient."), quantity: above0("Enter the quantity."), unit: need("Choose a unit."), unitPrice: z.union([z.literal("").transform(() => NaN), z.coerce.number()]).pipe(z.number({ message: "Enter the price per unit." }).min(0).max(100_000_000)), expectedAt: z.union([z.literal(""), z.iso.date()]), notes: words }),
    run: async (actor, { supplierId, expectedAt, notes, ...item }) => { await through(purchasesResource, "save", actor, { supplierId, expectedAt, notes, items: [item], receiveNow: false }); return { text: "The purchase order was saved as a draft.", href: "/dashboard/inventory/purchases" }; },
  },
  reservation: {
    title: "New reservation", note: "It is saved as waiting, the same as a booking from your booking page. Your usual new-booking alert may be sent to the restaurant.", any: ["reservations.manage"],
    fields: async ({ restaurantId }) => [
      { key: "guestName", label: "Guest name", type: "text", required: true }, { key: "guestPhone", label: "Phone", type: "tel", required: true }, { key: "partySize", label: "Guests", type: "number", required: true, min: 1, max: 30 }, { key: "reservedFor", label: "Date and time", type: "datetime", required: true },
      { key: "tableNumber", label: "Table", type: "select", options: [choice("", "Any free table"), ...(await prisma.table.findMany({ where: { restaurantId, isActive: true }, orderBy: { number: "asc" }, select: { number: true, capacity: true } })).map((t) => choice(t.number, `${t.number} (${t.capacity} seats)`))] },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    start: async (asking, { about, amount }) => ({ guestName: about.replace(/\b(tomorrow|today|kal|aaj|guests?|people|table|tonight)\b/gi, "").trim(), guestPhone: "", partySize: amount && amount <= 30 ? Math.round(amount) : 2, reservedFor: /tomorrow|kal/i.test(about) ? `${addDays(today(asking), 1)}T19:00` : "", tableNumber: "", notes: "" }),
    schema: z.object({ guestName: words.min(2, "Enter the guest's name."), guestPhone: need("Enter a phone number."), partySize: z.coerce.number().int().min(1).max(30), reservedFor: need("Choose the date and time."), tableNumber: words, notes: words.max(300) }),
    run: async (actor, values) => {
      const { slug } = await prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId }, select: { slug: true } });
      await createPublicBooking(slug, createPublicBookingSchema.parse({ ...values, type: "RESERVATION" }), () => undefined);
      return { text: `The reservation for ${values.guestName} was saved.`, href: "/dashboard/reservations" };
    },
  },
  complaint: {
    title: "New complaint", note: "For your team only. The customer is not contacted.", any: ["complaints.create"],
    fields: async ({ restaurantId }) => [
      { key: "title", label: "Title", type: "text", required: true }, { key: "description", label: "What happened", type: "textarea", required: true }, { key: "category", label: "Category", type: "select", required: true, options: (await causesOf(restaurantId)).map((c) => choice(c.name, c.name)) },
      { key: "priority", label: "Priority", type: "select", required: true, options: COMPLAINT_PRIORITIES.map((p) => choice(p, p.toLowerCase())) }, { key: "contactName", label: "Customer name", type: "text" }, { key: "contactPhone", label: "Customer phone", type: "tel" },
    ],
    start: async ({ actor }, { about }) => ({ title: about, description: about, category: match(await causesOf(actor.restaurantId), about)?.name ?? "", priority: "MEDIUM", contactName: "", contactPhone: "" }),
    schema: z.object({ title: words.min(3, "Give the complaint a title.").max(140), description: words.min(3, "Describe what happened."), category: need("Choose a category."), priority: z.enum(COMPLAINT_PRIORITIES as [string, ...string[]]), contactName: words.max(80), contactPhone: words.max(30) }),
    run: async (actor, values) => { const { id, reference } = await createComplaint(actor, createComplaintSchema.parse(values)); return { text: `Complaint ${reference} was recorded.`, href: `/dashboard/customers/complaints?open=${id}` }; },
  },
  dish: {
    title: "New dish", note: "It starts hidden from guests, so you can add a photo and a recipe first.", any: ["menu.manage"],
    fields: async ({ restaurantId }) => [{ key: "name", label: "Name", type: "text", required: true }, { key: "categoryId", label: "Category", type: "select", required: true, options: options(await menuCategories(restaurantId)) }, { key: "basePrice", label: "Price", type: "number", required: true, min: 0.01 }, { key: "description", label: "Description", type: "textarea" }],
    start: async ({ actor }, { about, amount = "" }) => ({ name: about, categoryId: match(await menuCategories(actor.restaurantId), about)?.id ?? "", basePrice: amount, description: "" }),
    schema: z.object({ name: words.min(2, "Name the dish.").max(80), categoryId: need("Choose a category."), basePrice: above0("Enter the price."), description: words }),
    run: async (actor, values) => { await createMenuItem(actor.restaurantId, actor.userId, menuItemSchema.parse({ ...values, isAvailable: false })); return { text: `${values.name} was added and is hidden until you make it available.`, href: "/dashboard/menu" }; },
  },
  combo: {
    title: "New combo", note: "It starts switched off, so guests do not see it until you turn it on.", any: ["menu.manage"],
    fields: async ({ restaurantId }) => {
      const dishes = options(await dishesOf(restaurantId));
      return [{ key: "name", label: "Name", type: "text", required: true }, { key: "first", label: "First dish", type: "select", required: true, options: dishes }, { key: "second", label: "Second dish", type: "select", required: true, options: dishes }, { key: "comboPrice", label: "Combo price", type: "number", required: true, min: 0.01, hint: "More dishes can be added on the Menu page." }];
    },
    start: async ({ actor }, { about, amount = "" }) => {
      const dishes = await dishesOf(actor.restaurantId);
      const [first, second] = about.split(/\s+(?:and|with|aur|\+)\s+/i).map((part) => match(dishes, part)?.id ?? "");
      return { name: about, first, second: second ?? "", comboPrice: amount };
    },
    schema: z.object({ name: words.min(2, "Name the combo.").max(80), first: need("Choose the first dish."), second: need("Choose the second dish."), comboPrice: above0("Enter the price.") }),
    run: async (actor, { first, second, ...values }) => {
      const items = first === second ? [{ menuItemId: first, quantity: 2 }] : [{ menuItemId: first }, { menuItemId: second }];
      await createComboDeal(actor.restaurantId, actor.userId, comboDealSchema.parse({ ...values, items, isActive: false }));
      return { text: `${values.name} was saved and is switched off.`, href: "/dashboard/menu" };
    },
  },
  availability: {
    title: "Dish availability", note: "Guests see this on the menu at once.", any: ["menu.manage"],
    fields: async ({ restaurantId }) => [{ key: "itemId", label: "Dish", type: "select", required: true, options: (await dishesOf(restaurantId)).map((d) => choice(d.id, `${d.name} (${d.isAvailable ? "available" : "sold out"} now)`)) }, { key: "isAvailable", label: "Available to order", type: "checkbox" }],
    start: async ({ actor }, { about, available = false }) => ({ itemId: match(await dishesOf(actor.restaurantId), about)?.id ?? "", isAvailable: available }),
    schema: z.object({ itemId: need("Choose a dish."), isAvailable: z.boolean() }),
    run: async (actor, { itemId, isAvailable }) => { const dish = await toggleMenuItemAvailability(actor.restaurantId, String(itemId), !!isAvailable); return { text: `${dish.name} is now ${isAvailable ? "available" : "sold out"}.`, href: "/dashboard/menu" }; },
  },
};
