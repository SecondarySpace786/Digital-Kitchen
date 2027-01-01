import "server-only";
import type { Item } from "@/lib/ai/answer";
import { label } from "@/lib/ai/phrases";
import { localDay } from "@/lib/finance/period";
import { formatQuantity } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { ingredientRows } from "@/services/inventory/catalog.service";
import { dishServings } from "@/services/inventory/availability.service";
import { supplierBalances } from "@/services/inventory/purchasing.service";
import { inventoryOverview } from "@/services/inventory/reports.service";
import { amount, basisOf, plainCard, tell, type Asking, type Tool } from "../context";
import { named } from "./sheet";

const BASE = "/dashboard/inventory";
const DAY = 86_400_000;
const at = (name: string, path = "") => ({ label: name, href: `${BASE}${path}` });
const ingredients = async ({ actor }: Asking) => (await ingredientRows(actor.restaurantId, false)).filter((r) => r.isActive);
const nothingTracked = (asking: Asking) => ({ text: tell(asking)("No ingredients are recorded yet, so I cannot answer from stock.", "Abhi koi ingredient darj nahi, is liye stock se jawab nahi de sakta.", "ابھی کوئی جزو درج نہیں، اس لیے اسٹاک سے جواب نہیں دے سکتا۔"), source: at("Inventory", "/ingredients") });

export const lowStock: Tool = async (asking) => {
  const say = tell(asking);
  const rows = await ingredients(asking);
  if (!rows.length) return nothingTracked(asking);
  const low = rows.filter((r) => r.status !== "Available").sort((a, b) => a.available - b.available);
  const out = low.filter((r) => r.available <= 0).length;
  return {
    text: low.length ? say(`${low.length} of ${rows.length} ingredients are low or finished.`, `${rows.length} mein se ${low.length} ingredients kam hain ya khatam ho gaye hain.`, `${rows.length} میں سے ${low.length} اجزاء کم ہیں یا ختم ہو گئے ہیں۔`) : say("Every ingredient is above its minimum.", "Har ingredient apni minimum had se upar hai.", "ہر جزو اپنی کم از کم حد سے اوپر ہے۔"),
    cards: [plainCard("out", label("Out of stock", asking.language), out, "Nothing usable is left.", { lowerIsBetter: true }), plainCard("low", label("Low stock", asking.language), low.length - out, "Below the minimum you set.", { lowerIsBetter: true })],
    items: low.slice(0, 15).map((r): Item => ({ id: r.id, title: r.name, subtitle: say(`${formatQuantity(r.available, r.baseUnit)} available`, `${formatQuantity(r.available, r.baseUnit)} baqi`, `${formatQuantity(r.available, r.baseUnit)} باقی`), badge: r.status, tone: r.available <= 0 ? "bad" : "warning" })),
    source: at("Ingredients", "/ingredients"), basis: basisOf(asking), suggestions: [say("What should I buy?", "Kya khareedna chahiye?", "کیا خریدنا چاہیے؟")],
  };
};

export const expiring: Tool = async (asking) => {
  const { now, profile } = asking;
  const say = tell(asking);
  const rows = await ingredients(asking);
  if (!rows.length) return nothingTracked(asking);
  const soon = rows.filter((r) => r.nextExpiry && r.nextExpiry.getTime() < now.getTime() + 7 * DAY).sort((a, b) => a.nextExpiry!.getTime() - b.nextExpiry!.getTime());
  const gone = soon.filter((r) => r.nextExpiry! < now).length;
  return {
    text: soon.length ? say(`${soon.length} ingredients expire within 7 days; ${gone} of them already have.`, `${soon.length} ingredients 7 din mein expire honge; ${gone} ho chuke hain.`, `${soon.length} اجزاء 7 دن میں ایکسپائر ہوں گے؛ ${gone} ہو چکے ہیں۔`) : say("Nothing expires within 7 days.", "7 din mein kuch expire nahi ho raha.", "7 دن میں کچھ ایکسپائر نہیں ہو رہا۔"),
    items: soon.slice(0, 15).map((r): Item => ({ id: r.id, title: r.name, subtitle: localDay(r.nextExpiry!, profile.timezone), tone: r.nextExpiry! < now ? "bad" : "warning" })),
    source: at("Expiry", "/expiry"), basis: basisOf(asking),
  };
};

export const ingredient: Tool = async (asking, ask) => {
  const say = tell(asking);
  const rows = await ingredients(asking);
  if (!rows.length) return nothingTracked(asking);
  const found = named(rows, ask.subject, (r) => r.name);
  if (!found.length) return { text: say(`I found no ingredient called "${ask.subject}".`, `"${ask.subject}" naam ka koi ingredient nahi mila.`, `"${ask.subject}" نام کا کوئی جزو نہیں ملا۔`), source: at("Ingredients", "/ingredients") };
  const [first] = found;
  return {
    text: found.length === 1 ? say(`${first.name}: ${formatQuantity(first.available, first.baseUnit)} available.`, `${first.name}: ${formatQuantity(first.available, first.baseUnit)} baqi.`, `${first.name}: ${formatQuantity(first.available, first.baseUnit)} باقی۔`) : say(`${found.length} ingredients match:`, `${found.length} ingredients miltay hain:`, `${found.length} اجزاء ملتے ہیں:`),
    items: found.slice(0, 10).map((r): Item => ({ id: r.id, title: r.name, subtitle: say(`${formatQuantity(r.onHand, r.baseUnit)} on hand, ${formatQuantity(r.reserved, r.baseUnit)} reserved`, `${formatQuantity(r.onHand, r.baseUnit)} maujood, ${formatQuantity(r.reserved, r.baseUnit)} reserved`, `${formatQuantity(r.onHand, r.baseUnit)} موجود، ${formatQuantity(r.reserved, r.baseUnit)} ریزرو`), badge: r.status, tone: r.status === "Available" ? "good" : "warning" })),
    source: at("Ingredients", "/ingredients"), basis: basisOf(asking),
  };
};

export const reorder: Tool = async (asking) => {
  const say = tell(asking);
  const { reorder: rows } = await inventoryOverview(asking.actor);
  return {
    text: rows.length ? say(`${rows.length} ingredients are worth buying now. Nothing has been ordered.`, `${rows.length} ingredients khareedne chahiye. Abhi kuch order nahi hua.`, `${rows.length} اجزاء خریدنے چاہئیں۔ ابھی کچھ آرڈر نہیں ہوا۔`) : say("Nothing needs buying right now.", "Abhi kuch khareedne ki zaroorat nahi.", "ابھی کچھ خریدنے کی ضرورت نہیں۔"),
    items: rows.slice(0, 15).map((r): Item => ({ id: r.ingredient, title: r.ingredient, subtitle: r.reason, badge: formatQuantity(r.quantity, r.baseUnit) })),
    notices: rows.length ? [{ tone: "info", text: say("Quantities are estimates from your recent use and the minimum you set.", "Miqdar aap ke haliya istemal aur minimum had se andaza hai.", "مقدار آپ کے حالیہ استعمال اور کم از کم حد سے اندازہ ہے۔") }] : undefined,
    source: at("Purchases", "/purchases"), basis: basisOf(asking),
  };
};

export const servings: Tool = async (asking, { subject }) => {
  const say = tell(asking);
  const all = await dishServings(asking.actor.restaurantId);
  const found = named(all, subject, (d) => d.name);
  const list = found.length ? found : [...all].sort((a, b) => a.count - b.count).slice(0, 10);
  if (!list.length) return { text: say("No dish has a recipe yet, so servings cannot be estimated.", "Abhi kisi dish ki recipe nahi, is liye servings ka andaza nahi ho sakta.", "ابھی کسی ڈش کی ترکیب نہیں، اس لیے سرونگز کا اندازہ نہیں ہو سکتا۔"), source: at("Recipes", "/recipes") };
  return {
    text: found.length === 1 ? say(`About ${found[0].count} servings of ${found[0].name} can be made.`, `${found[0].name} ki taqreeban ${found[0].count} servings ban sakti hain.`, `${found[0].name} کی تقریباً ${found[0].count} سرونگز بن سکتی ہیں۔`) : say("Estimated servings from the stock you have now. Dishes share ingredients.", "Maujooda stock se andazan servings. Dishes ingredients share karti hain.", "موجودہ اسٹاک سے اندازاً سرونگز۔ ڈشز اجزاء شیئر کرتی ہیں۔"),
    items: list.slice(0, 12).map((d) => ({ id: `${d.menuItemId}${d.variant}`, title: [d.name, d.variant].filter(Boolean).join(" · "), subtitle: say(`Limited by ${d.limitedBy}`, `${d.limitedBy} ki wajah se mehdood`, `${d.limitedBy} کی وجہ سے محدود`), badge: String(d.count), tone: d.count ? "plain" : "bad" })),
    source: at("Recipes", "/recipes"), basis: basisOf(asking),
  };
};

/** The latest price each supplier charged for one ingredient. */
export const cheapest: Tool = async (asking, { subject }) => {
  const { actor } = asking;
  const say = tell(asking);
  const [item] = named(await ingredients(asking), subject, (r) => r.name).sort((a, b) => a.name.length - b.name.length);
  if (!item) return { text: say("Name an ingredient, for example: cheapest supplier of chicken.", "Ingredient ka naam likhein, jaise: chicken ka sab se sasta supplier.", "جزو کا نام لکھیں، جیسے: چکن کا سب سے سستا سپلائر۔"), source: at("Suppliers", "/suppliers") };
  const lines = await prisma.purchaseOrderItem.findMany({ where: { ingredientId: item.id, received: { gt: 0 }, purchaseOrder: { restaurantId: actor.restaurantId } }, orderBy: { purchaseOrder: { orderDate: "desc" } }, take: 300, select: { unitPrice: true, unitFactor: true, purchaseOrder: { select: { orderDate: true, supplier: { select: { id: true, name: true } } } } } });
  const per = item.baseUnit === "pc" ? 1 : 1000;
  const latest = [...new Map([...lines].reverse().map((l) => [l.purchaseOrder.supplier.id, l])).values()].map((l) => ({ ...l, price: (Number(l.unitPrice) / Number(l.unitFactor)) * per })).sort((a, b) => a.price - b.price);
  return {
    text: latest.length ? say(`${latest[0].purchaseOrder.supplier.name} charged the least for ${item.name}: ${amount(asking, latest[0].price)}.`, `${item.name} sab se sasta ${latest[0].purchaseOrder.supplier.name} se mila: ${amount(asking, latest[0].price)}.`, `${item.name} سب سے سستا ${latest[0].purchaseOrder.supplier.name} سے ملا: ${amount(asking, latest[0].price)}۔`) : say(`No purchase of ${item.name} has been received yet.`, `${item.name} ki abhi koi khareedari nahi hui.`, `${item.name} کی ابھی کوئی خریداری نہیں ہوئی۔`),
    items: latest.slice(0, 10).map((l) => ({ id: l.purchaseOrder.supplier.id, title: l.purchaseOrder.supplier.name, subtitle: l.purchaseOrder.orderDate.toISOString().slice(0, 10), badge: `${amount(asking, l.price)} / ${item.baseUnit === "pc" ? "pc" : item.baseUnit === "g" ? "kg" : "litre"}` })),
    source: at("Suppliers", "/suppliers"), basis: basisOf(asking),
  };
};

export const balances: Tool = async (asking, { subject }) => {
  const say = tell(asking);
  const all = await supplierBalances(asking.actor.restaurantId);
  const found = named(all, subject, (s) => s.name);
  const owed = (found.length ? found : all).filter((s) => s.outstanding !== 0).sort((a, b) => b.outstanding - a.outstanding);
  const total = owed.reduce((sum, s) => sum + Math.max(0, s.outstanding), 0), overdue = owed.reduce((sum, s) => sum + s.overdue, 0);
  return {
    text: say(`You owe suppliers ${amount(asking, total)}; ${amount(asking, overdue)} of it is overdue.`, `Suppliers ko ${amount(asking, total)} dena hai; is mein se ${amount(asking, overdue)} ki tareekh guzar chuki hai.`, `سپلائرز کو ${amount(asking, total)} دینا ہے؛ اس میں سے ${amount(asking, overdue)} کی تاریخ گزر چکی ہے۔`),
    items: owed.slice(0, 12).map((s) => ({ id: s.id, title: s.name, subtitle: s.overdue ? say(`${amount(asking, s.overdue)} overdue`, `${amount(asking, s.overdue)} late`, `${amount(asking, s.overdue)} لیٹ`) : undefined, badge: amount(asking, s.outstanding), tone: s.overdue ? "warning" : "plain" })),
    source: at("Suppliers", "/suppliers"), basis: basisOf(asking),
  };
};

export const availability: Tool = async (asking, { subject, focus }) => {
  const say = tell(asking);
  const all = await prisma.menuItem.findMany({ where: { restaurantId: asking.actor.restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true, basePrice: true, isAvailable: true, category: { select: { name: true } } } });
  const out = all.filter((d) => !d.isAvailable);
  const found = named(all, subject, (d) => d.name);
  const list = found.length ? found : focus === "out" ? out : all;
  return {
    text: found.length === 1 ? say(`${found[0].name} is ${found[0].isAvailable ? "available" : "sold out"}.`, `${found[0].name} ${found[0].isAvailable ? "available hai" : "khatam hai"}.`, `${found[0].name} ${found[0].isAvailable ? "دستیاب ہے" : "ختم ہے"}۔`)
      : say(`${all.length - out.length} of ${all.length} dishes are available; ${out.length} are sold out.`, `${all.length} mein se ${all.length - out.length} dishes available hain; ${out.length} khatam hain.`, `${all.length} میں سے ${all.length - out.length} ڈشز دستیاب ہیں؛ ${out.length} ختم ہیں۔`),
    items: list.slice(0, 12).map((d) => ({ id: d.id, title: d.name, subtitle: `${d.category.name} · ${amount(asking, Number(d.basePrice))}`, badge: d.isAvailable ? say("Available", "Available", "دستیاب") : label("Out of stock", asking.language), tone: d.isAvailable ? "good" : "bad" })),
    source: { label: "Menu", href: "/dashboard/menu" }, basis: basisOf(asking),
  };
};
