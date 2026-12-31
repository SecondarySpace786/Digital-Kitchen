import "server-only";
import { randomUUID } from "node:crypto";
import type { OrderStatus, TableStatus } from "@prisma/client";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { AppError } from "@/lib/errors";
import { createGuestPass, guestCookieName } from "@/lib/guest-access";
import { prisma } from "@/lib/prisma";
import { groupActionSchema, guestComplaintSchema, guestOrderSchema, guestReviewSchema, splitPaymentSchema, splitQuoteSchema } from "@/lib/validations/guest";
import { createPublicBooking, createPublicBookingSchema } from "@/services/booking.service";
import { changeComplaint, createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { runEscalations } from "@/services/cx/escalation.service";
import { runGroupAction } from "@/services/cx/group.service";
import { submitGuestComplaint } from "@/services/cx/guest-complaint.service";
import { identityCookieName, startCustomerSession } from "@/services/cx/identity.service";
import { requestRecovery, reviewRecovery } from "@/services/cx/recovery.service";
import { screenReview } from "@/services/cx/review-complaint.service";
import { mergeThresholds, readExperience } from "@/services/cx/settings.service";
import { payGuestSplit, quoteGuestSplit } from "@/services/cx/split.service";
import { joinGuestVisit, placeGuestOrder, submitGuestReview, type CookieReader } from "@/services/guest.service";
import { updateOrderStatus } from "@/services/operations.service";
import { updateTableStatus } from "@/services/table.service";
import { deliveryReady } from "@/services/delivery/ready";
import { DEMO_PLACES, endOf } from "@/lib/demo/rides";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema } from "@/services/public-delivery.service";
import { callWaiter, dishes, type DemoEnv } from "./events";
import type { Scenario } from "./scenarios";

const COMPLAINTS = "/dashboard/customers/complaints";
const REVIEWS = "/dashboard/reviews";
const DAY = 86_400_000;
const FLOW: OrderStatus[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"];

/** One guest's phone: it keeps the cookies the app gives it. */
class Phone {
  private cookies = new Map<string, string>();
  read: CookieReader = (name) => this.cookies.get(name);

  keep(tableId: string, pass: { value: string } | null) {
    if (pass) this.cookies.set(guestCookieName(tableId), pass.value);
  }

  /** The demo's stand-in for typing the emailed code; only demo workspaces reach this. */
  async signIn(env: DemoEnv, customer: { id: string; phone: string }) {
    const { token } = await startCustomerSession(env.restaurantId, { customerId: customer.id, channel: "PHONE", contact: customer.phone, remember: true });
    this.cookies.set(identityCookieName(env.restaurantId), token);
  }
}

const tableThat = (env: DemoEnv, status: TableStatus) => prisma.table.findFirst({ where: { restaurantId: env.restaurantId, isActive: true, status }, orderBy: { updatedAt: "asc" } });

async function freeTable(env: DemoEnv) {
  const free = await tableThat(env, "AVAILABLE");
  if (free) return free;
  const used = await tableThat(env, "NEEDS_CLEANING");
  if (!used) throw new AppError('No free table for this. Run "Empty restaurant" first.', 409);
  await updateTableStatus(env.viewer, used.id, "AVAILABLE");
  return used;
}

/** On a full floor the guest joins people who are already seated. */
const seat = async (env: DemoEnv) => (await tableThat(env, "AVAILABLE")) ?? (await tableThat(env, "OCCUPIED")) ?? freeTable(env);

/** What scanning the code does: joins the visit when one is running. */
async function scan(env: DemoEnv, phone: Phone, table: { id: string; qrCodeToken: string }) {
  phone.keep(table.id, (await joinGuestVisit(env.slug, table.qrCodeToken, undefined, phone.read)).pass);
}

async function someItems(env: DemoEnv, count = 1) {
  const menu = await dishes(env);
  if (menu.length < count) throw new AppError("Generate demo menu data first.", 409);
  return menu.slice(0, count).map((dish) => ({ menuItemId: dish.id, quantity: 1 }));
}

/** A number no network can assign, that no demo customer has yet. */
async function unusedPhone(env: DemoEnv): Promise<string> {
  const phone = `+92300000${1000 + Math.floor(Math.random() * 9000)}`;
  return (await prisma.customer.count({ where: { restaurantId: env.restaurantId, phone } })) ? unusedPhone(env) : phone;
}

async function newCustomer(env: DemoEnv, name: string, phone?: string) {
  const row = await prisma.customer.create({ data: { restaurantId: env.restaurantId, name, phone: phone ?? (await unusedPhone(env)) } });
  return { id: row.id, name, phone: row.phone! };
}

async function advanceTo(env: DemoEnv, orderId: string, status: OrderStatus) {
  const { status: now } = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
  for (const next of FLOW.slice(FLOW.indexOf(now) + 1, FLOW.indexOf(status) + 1)) await updateOrderStatus(env.viewer, orderId, next);
}

async function eat(env: DemoEnv, options: { name?: string; customer?: { id: string; name: string; phone: string }; status?: OrderStatus } = {}) {
  const phone = new Phone();
  if (options.customer) await phone.signIn(env, options.customer);
  const table = await seat(env);
  await scan(env, phone, table);
  const input = guestOrderSchema.parse({ items: await someItems(env, 2), guestName: options.customer?.name ?? options.name ?? "Guest (demo)", requestId: randomUUID() });
  const { order, pass } = await placeGuestOrder(env.slug, table.qrCodeToken, input, phone.read);
  phone.keep(table.id, pass);
  if (options.status) await advanceTo(env, order.id, options.status);
  return { phone, table, order };
}

async function reviewVisit(env: DemoEnv, rating: number, comment: string) {
  const customer = await newCustomer(env, "Usman Tariq (demo)");
  const { phone, table, order } = await eat(env, { customer, status: "SERVED" });
  const { review } = await submitGuestReview(env.slug, table.qrCodeToken, guestReviewSchema.parse({ rating, comment, orderId: order.id, requestId: randomUUID() }), phone.read);
  await screenReview(review.id);
  return review.id;
}

const complaintFor = (env: DemoEnv, input: object) =>
  createComplaint(env.viewer, createComplaintSchema.parse({ title: "Food was cold", category: "Cold food", description: "The main course was cold.", source: "IN_PERSON", ...input }));

/** Someone whose complaint last week was settled and who still has a follow-up open. */
async function pastComplainer(env: DemoEnv, name: string) {
  const customer = await newCustomer(env, name);
  const complaint = await complaintFor(env, { customerId: customer.id, contactName: name });
  await changeComplaint(env.viewer, complaint.id, { version: complaint.version, action: "status", status: "RESOLVED", note: "Apologised in person" });
  await prisma.complaint.update({ where: { id: complaint.id }, data: { createdAt: new Date(Date.now() - 5 * DAY), firstResponseAt: new Date(Date.now() - 5 * DAY), resolvedAt: new Date(Date.now() - 4 * DAY) } });
  return customer;
}

async function orderDelivery(env: DemoEnv, customer: { id: string; name: string; phone: string }) {
  const phone = new Phone();
  await phone.signIn(env, customer);
  const items = (await someItems(env, 2)).map((item) => ({ ...item, quantity: 2 }));
  await createPublicDeliveryOrder(env.slug, createPublicDeliveryOrderSchema.parse({
    customerName: customer.name, customerPhone: customer.phone, houseNumber: "5", street: "Example Street", area: "Demo Colony", city: "Gujrat", ...((await deliveryReady()) ? { point: endOf(DEMO_PLACES[2]) } : {}), requestId: randomUUID(), items,
  }), phone.read);
}

async function book(env: DemoEnv, customer: { id: string; name: string; phone: string }, signedIn = true) {
  const phone = new Phone();
  if (signedIn) await phone.signIn(env, customer);
  const reservedFor = new Date(Date.now() + 26 * 3_600_000 + 5 * 3_600_000).toISOString().slice(0, 16);
  await createPublicBooking(env.slug, createPublicBookingSchema.parse({ type: "RESERVATION", guestName: customer.name, guestPhone: customer.phone, partySize: 2, reservedFor }), phone.read);
}

/* Group ordering: each control continues the group the previous one started. */

const GROUP_NAMES = ["Abdul", "Bilal", "Ahmed", "Sara", "Hina", "Omar"];

async function currentGroup(env: DemoEnv) {
  const organizer = await prisma.guestParticipant.findFirst({
    where: { restaurantId: env.restaurantId, status: "ACTIVE", isOrganizer: true, guestKey: { not: null }, session: { status: "OPEN" } }, orderBy: { joinedAt: "desc" },
  });
  const table = organizer && (await prisma.table.findFirst({ where: { id: organizer.tableId, activeSessionId: organizer.sessionId } }));
  if (!organizer || !table) throw new AppError('Run "Start group order" first.', 409);
  const people = await prisma.guestParticipant.findMany({ where: { sessionId: organizer.sessionId, status: "ACTIVE" }, orderBy: { joinedAt: "asc" } });
  return { organizer, table, people };
}

function phoneOf(person: { sessionId: string; tableId: string; guestKey: string | null }) {
  const phone = new Phone();
  phone.keep(person.tableId, createGuestPass(person.sessionId, person.tableId, person.guestKey!));
  return phone;
}

async function joinGroup(env: DemoEnv, table: { id: string; qrCodeToken: string }, name: string, dish: number) {
  const phone = new Phone();
  await scan(env, phone, table);
  const act = (body: object) => runGroupAction(env.slug, table.qrCodeToken, groupActionSchema.parse(body), phone.read);
  const joined = await act({ action: "join", name });
  phone.keep(table.id, joined.pass);
  const menu = await dishes(env);
  if (!menu.length) throw new AppError("Generate demo menu data first.", 409);
  await act({ action: "add", item: { menuItemId: menu[dish % menu.length].id, quantity: 1 } });
}

const groupOrder = (sessionId: string, status?: OrderStatus[]) =>
  prisma.order.findFirst({ where: { diningSessionId: sessionId, itemShares: { some: {} }, ...(status ? { status: { in: status } } : {}) }, orderBy: { createdAt: "asc" } });

async function paySplit(env: DemoEnv) {
  const { table, people, organizer } = await currentGroup(env);
  const order = await groupOrder(organizer.sessionId);
  if (!order) throw new AppError('Run "Submit group order" first.', 409);
  if (FLOW.includes(order.status)) await advanceTo(env, order.id, "SERVED");
  for (const person of people.filter((p) => p.guestKey)) {
    const { read } = phoneOf(person);
    const { amount } = await quoteGuestSplit(env.slug, table.qrCodeToken, splitQuoteSchema.parse({ mode: "SPLIT_SHARED" }), read);
    if (!amount) continue;
    return payGuestSplit(env.slug, table.qrCodeToken, splitPaymentSchema.parse({ mode: "SPLIT_SHARED", requestId: randomUUID(), expected: amount, method: "CASH" }), read);
  }
  throw new AppError("Everyone in this group has already paid.", 409);
}

const CONTROLS: Omit<Scenario, "group">[] = [
  { id: "care-group-start", label: "Start group order", expect: "Abdul starts a group at a free table and adds a dish.", href: "/dashboard/floor-map", run: async (env) => joinGroup(env, await freeTable(env), GROUP_NAMES[0], 0) },
  {
    id: "care-group-join", label: "Add participant", expect: "Another person joins the latest group with their own dish.", href: "/dashboard/floor-map",
    run: async (env) => {
      const { table, people } = await currentGroup(env);
      const name = GROUP_NAMES.find((n) => !people.some((p) => p.name === n)) ?? `Guest ${people.length + 1}`;
      await joinGroup(env, table, name, people.length);
    },
  },
  {
    id: "care-group-shared", label: "Add shared dish", expect: "The organizer adds a dish everyone shares.", href: "/dashboard/floor-map",
    run: async (env) => {
      const { table, people, organizer } = await currentGroup(env);
      const [item] = (await someItems(env, 5)).slice(-1);
      await runGroupAction(env.slug, table.qrCodeToken, groupActionSchema.parse({ action: "add", item, isShared: true, sharedWith: people.map((p) => p.id) }), phoneOf(organizer).read);
    },
  },
  {
    id: "care-group-submit", label: "Submit group order", expect: "The whole shared cart becomes one order.", href: "/dashboard/approvals",
    run: async (env) => {
      const { table, organizer } = await currentGroup(env);
      await runGroupAction(env.slug, table.qrCodeToken, groupActionSchema.parse({ action: "submit", scope: "ALL", requestId: randomUUID() }), phoneOf(organizer).read);
    },
  },
  {
    id: "care-kitchen-step", label: "Change kitchen status", expect: "The oldest open table order moves one step on.", href: "/dashboard/kitchen",
    run: async (env) => {
      const order = await prisma.order.findFirst({ where: { restaurantId: env.restaurantId, orderType: "DINE_IN", status: { in: FLOW.slice(0, -1) } }, orderBy: { createdAt: "asc" } });
      if (!order) throw new AppError("No open order to move. Submit one first.", 409);
      await updateOrderStatus(env.viewer, order.id, FLOW[FLOW.indexOf(order.status) + 1]);
    },
  },
  { id: "care-call-waiter", label: "Call waiter", expect: "A seated table asks for a waiter.", href: "/dashboard/floor-map", run: (env) => callWaiter(env) },
  { id: "care-request-bill", label: "Request bill", expect: "A seated table asks for the bill.", href: "/dashboard/floor-map", run: (env) => callWaiter(env, "BILL") },
  { id: "care-split", label: "Simulate split payment", expect: "One person in the group reports their share as paid. Staff still confirm it.", href: "/dashboard/payments", run: paySplit },
  {
    id: "care-complaint", label: "Submit complaint", expect: "A seated guest sends a complaint from their phone.", href: COMPLAINTS,
    run: async (env) => {
      const { phone, table, order } = await eat(env, { name: "Nadia (demo)", status: "SERVED" });
      await submitGuestComplaint(env.slug, table.qrCodeToken, guestComplaintSchema.parse({ requestId: randomUUID(), category: "Cold food", description: "My food was cold.", orderId: order.id, name: "Nadia (demo)" }), phone.read);
    },
  },
  { id: "care-return-table", label: "Simulate returning customer", expect: "A guest who complained last week orders at a table. Staff and kitchen are told.", href: `${COMPLAINTS}?tab=returning`, run: async (env) => eat(env, { customer: await pastComplainer(env, "Sara Khan (demo)") }) },
  { id: "care-return-delivery", label: "Simulate returning delivery customer", expect: "The delivery team gets a quality check for this order.", href: "/dashboard/delivery", run: async (env) => orderDelivery(env, await pastComplainer(env, "Hamza Ali (demo)")) },
  { id: "care-return-booking", label: "Simulate returning booking customer", expect: "Reception is told before the guest arrives.", href: "/dashboard/bookings", run: async (env) => book(env, await pastComplainer(env, "Maria Aslam (demo)")) },
  {
    id: "care-escalate", label: "Trigger complaint escalation", expect: "An unanswered complaint reaches the owner.", href: COMPLAINTS,
    run: async (env) => {
      const complaint = await complaintFor(env, { title: "Nobody answered me", category: "Poor communication", priority: "HIGH", contactName: "Waiting guest (demo)" });
      await prisma.complaint.update({ where: { id: complaint.id }, data: { createdAt: new Date(Date.now() - 45 * 60_000) } });
      await runEscalations(env.restaurantId);
    },
  },
  {
    id: "care-compensate", label: "Approve compensation", expect: "A 10% discount is approved and taken off the open bill.", href: `${COMPLAINTS}?tab=recovery`,
    run: async (env) => {
      const { order } = await eat(env, { name: "Discount guest (demo)", status: "SERVED" });
      const complaint = await complaintFor(env, { orderNumber: order.orderNumber });
      const recovery = await requestRecovery(env.viewer, complaint.id, { type: "PERCENT_DISCOUNT", reason: "Food was cold", percent: 10, quantity: 1 });
      await reviewRecovery(env.viewer, recovery.id, true, "");
    },
  },
  {
    id: "care-follow-up", label: "Complete follow-up", expect: "The oldest open follow-up ends with a satisfied customer.", href: `${COMPLAINTS}?tab=follow-ups`,
    run: async (env) => {
      const followUp = await prisma.complaintFollowUp.findFirst({ where: { restaurantId: env.restaurantId, completedAt: null, complaint: { status: { in: CLOSED_COMPLAINTS } } }, orderBy: { dueAt: "asc" }, include: { complaint: true } });
      if (!followUp) throw new AppError('No follow-up is open. Run "Simulate returning customer" first.', 409);
      await changeComplaint(env.viewer, followUp.complaintId, { version: followUp.complaint.version, action: "completeFollowUp", followUpId: followUp.id, outcome: "SATISFIED" });
    },
  },
];

const CASES: Omit<Scenario, "group">[] = [
  { id: "case-cold-roll", label: "1. Two-star review, Roman Urdu", expect: "\"Roll thanda tha.\" becomes a complaint linked to the order and customer.", href: REVIEWS, run: (env) => reviewVisit(env, 2, "Roll thanda tha.") },
  { id: "case-late-delivery", label: "2. Four stars, late delivery", expect: "The late delivery is noticed despite the good rating.", href: REVIEWS, run: (env) => reviewVisit(env, 4, "Food acha tha lekin delivery late thi.") },
  { id: "case-happy", label: "3. Five stars, happy guest", expect: "A normal review with no complaint.", href: REVIEWS, run: (env) => reviewVisit(env, 5, "Everything was excellent.") },
  { id: "case-return-qr", label: "4. Complainer returns by QR", expect: "Recognised after signing in. The guest's phone shows nothing about it.", href: `${COMPLAINTS}?tab=returning`, run: async (env) => eat(env, { customer: await pastComplainer(env, "Zainab Malik (demo)"), status: "APPROVED" }) },
  { id: "case-return-delivery", label: "5. Complainer orders delivery", expect: "The rider and packer see what to check.", href: "/dashboard/delivery", run: async (env) => orderDelivery(env, await pastComplainer(env, "Faisal Iqbal (demo)")) },
  { id: "case-return-booking", label: "6. Complainer books a table", expect: "Reception sees that extra care is needed.", href: "/dashboard/bookings", run: async (env) => book(env, await pastComplainer(env, "Rabia Noor (demo)")) },
  {
    id: "case-same-name", label: "7. Two customers with one name", expect: "Only the one who complained has a history. The other orders normally.", href: "/dashboard/customers",
    run: async (env) => { await pastComplainer(env, "Ali Raza (demo)"); await eat(env, { customer: await newCustomer(env, "Ali Raza (demo)") }); },
  },
  {
    id: "case-family-phone", label: "8. Family sharing one phone", expect: "Nobody is assumed. A manager is asked who it is.", href: `${COMPLAINTS}?tab=returning`,
    run: async (env) => { const father = await pastComplainer(env, "Tariq Mehmood (demo)"); await newCustomer(env, "Hira Tariq (demo)", father.phone); await book(env, { ...father, name: "Tariq family (demo)" }, false); },
  },
  {
    id: "case-verbal", label: "9. Spoken complaint, order number", expect: "Customer, table and order are filled in from the order.", href: COMPLAINTS,
    run: async (env) => { const { order } = await eat(env, { customer: await newCustomer(env, "Kiran Shah (demo)"), status: "SERVED" }); await complaintFor(env, { orderNumber: order.orderNumber }); },
  },
  {
    id: "case-repeat", label: "10. One review checked many times", expect: "Still only one complaint.", href: REVIEWS,
    run: async (env) => {
      const id = await reviewVisit(env, 1, "Khana thanda tha aur service slow thi.");
      await prisma.reviewScreening.update({ where: { reviewId: id }, data: { status: "PENDING", attempts: 0, lockedUntil: null } });
      await Promise.all(Array.from({ length: 5 }, () => screenReview(id)));
      const count = await prisma.complaint.count({ where: { reviewId: id } });
      if (count !== 1) throw new Error(`Expected one complaint, found ${count}.`);
    },
  },
  {
    id: "case-no-gemini", label: "11. Gemini unavailable", expect: "The review is saved and the built-in check still finds the complaint.", href: REVIEWS,
    run: async (env) => {
      const { complaints } = await readExperience(env.restaurantId);
      const setGemini = (geminiAssist: boolean) => prisma.$transaction((tx) => mergeThresholds(tx, env.restaurantId, () => ({ complaintRecovery: { ...complaints, geminiAssist } })));
      await setGemini(true);
      try {
        await reviewVisit(env, 3, "Waiter ka rawaiya theek nahi tha.");
      } finally {
        await setGemini(complaints.geminiAssist);
      }
    },
  },
  {
    id: "case-anonymous", label: "12. Anonymous complaint", expect: "Recorded as an unidentified guest. No customer is made up.", href: COMPLAINTS,
    run: async (env) => {
      const { phone, table } = await eat(env, { name: "" });
      await submitGuestComplaint(env.slug, table.qrCodeToken, guestComplaintSchema.parse({ requestId: randomUUID(), category: "Cleanliness", description: "The table was not clean." }), phone.read);
    },
  },
];

export const CARE_SCENARIOS: Scenario[] = [
  ...CONTROLS.map((s) => ({ ...s, group: "Customer experience controls" })),
  ...CASES.map((s) => ({ ...s, group: "Complaint and recognition tests" })),
];
