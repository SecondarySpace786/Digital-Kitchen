import test, { before } from "node:test";
import assert from "node:assert/strict";
import "./env";
import { prisma } from "@/lib/prisma";
import { generateDemo, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { runScenario, SCENARIOS } from "@/services/demo/scenarios";
import { createWorkspace } from "@/services/demo/workspace.service";

let restaurantId: string;

before(async () => {
  const owner = await prisma.user.create({ data: { name: "Demo test owner", email: `demo-care-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  restaurantId = (await createWorkspace(owner.id)).restaurantId;
  await generateDemo(restaurantId, generateSchema.parse({ preset: "small", range: "30d" }));
});

test("generated records are connected", async () => {
  const where = { restaurantId };
  const counts = {
    participants: await prisma.guestParticipant.count({ where }), itemShares: await prisma.orderItemShare.count({ where }), paymentShares: await prisma.paymentShare.count({ where }),
    refunds: await prisma.paymentRefund.count({ where }), preferences: await prisma.customerPreference.count({ where }), requests: await prisma.serviceRequestDetail.count({ where }),
    complaints: await prisma.complaint.count({ where }), events: await prisma.complaintEvent.count({ where }), followUps: await prisma.complaintFollowUp.count({ where }),
    recoveries: await prisma.serviceRecovery.count({ where }), attachments: await prisma.complaintAttachment.count({ where }), screenings: await prisma.reviewScreening.count({ where }),
  };
  for (const [name, count] of Object.entries(counts)) assert.ok(count > 0, `no ${name}`);
});

const newest = <T>(find: Promise<T | null>) => find.then((row) => { assert.ok(row); return row; });
const latestComplaint = () => newest(prisma.complaint.findFirst({ where: { restaurantId, reference: { not: { contains: "-D0" } } }, orderBy: { createdAt: "desc" } }));
const latestScreening = () => newest(prisma.reviewScreening.findFirst({ where: { restaurantId }, orderBy: { createdAt: "desc" }, include: { review: true } }));
const latestRecognition = (channel: string) => newest(prisma.customerRecognition.findFirst({ where: { restaurantId, channel }, orderBy: { createdAt: "desc" } }));
const alertsFor = (contextId: string) => prisma.staffAlert.findMany({ where: { restaurantId, contextId } });
const teams = async (contextId: string) => new Set((await alertsFor(contextId)).flatMap((a) => a.audience));

/** What must be true in the database after each scenario. */
const EXPECT: Record<string, () => Promise<void>> = {
  "care-group-join": async () => assert.equal(await prisma.guestParticipant.count({ where: { restaurantId, name: "Bilal", guestKey: { not: null } } }), 1),
  "care-group-submit": async () => {
    const order = await newest(prisma.order.findFirst({ where: { restaurantId, orderNumber: { not: { startsWith: "DM-" } }, itemShares: { some: {} } }, include: { itemShares: true } }));
    assert.equal(order.itemShares.length, 3);
    assert.equal(order.itemShares.filter((s) => s.isShared).length, 1);
    assert.equal(await prisma.sharedCartItem.count({ where: { restaurantId } }), 0);
  },
  "care-split": async () => {
    const share = await newest(prisma.paymentShare.findFirst({ where: { restaurantId, mode: "SPLIT_SHARED" }, include: { payment: true } }));
    assert.equal(share.payment.status, "PENDING", "a guest never settles a bill alone");
  },
  "care-complaint": async () => assert.equal((await latestComplaint()).source, "QR_FORM"),
  "care-return-table": async () => {
    const seen = await latestRecognition("QR_TABLE");
    assert.equal(seen.confidence, "CONFIRMED");
    const told = await teams(seen.id);
    for (const team of ["OWNER", "MANAGEMENT", "FLOOR", "KITCHEN"]) assert.ok(told.has(team), `${team} was not told`);
  },
  "care-return-delivery": async () => assert.ok((await teams((await latestRecognition("ONLINE_DELIVERY")).id)).has("KITCHEN")),
  "care-return-booking": async () => assert.ok((await teams((await latestRecognition("BOOKING")).id)).has("RECEPTION")),
  "care-escalate": async () => {
    const row = await newest(prisma.complaint.findFirst({ where: { restaurantId, title: "Nobody answered me" } }));
    assert.equal(row.escalation, "OWNER");
  },
  "care-compensate": async () => {
    const recovery = await newest(prisma.serviceRecovery.findFirst({ where: { restaurantId, type: "PERCENT_DISCOUNT" }, orderBy: { createdAt: "desc" } }));
    assert.equal(recovery.status, "COMPLETED");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: recovery.orderId! } });
    assert.equal(Number(order.discountAmount), Math.round(Number(order.subtotal) * 10) / 100);
    assert.equal(Number(order.totalAmount), Math.round((Number(order.subtotal) - Number(order.discountAmount) + Number(order.taxAmount) + Number(order.serviceCharge)) * 100) / 100);
  },
  "case-cold-roll": async () => {
    const complaint = await latestComplaint();
    assert.equal(complaint.category, "Cold food");
    assert.ok(complaint.orderId && complaint.customerId && complaint.tableId && complaint.reviewId);
    assert.ok(await prisma.staffAlert.count({ where: { complaintId: complaint.id } }));
  },
  "case-late-delivery": async () => assert.equal((await latestComplaint()).category, "Late delivery"),
  "case-happy": async () => {
    const screening = await latestScreening();
    assert.equal(screening.status, "NORMAL");
    assert.equal(await prisma.complaint.count({ where: { reviewId: screening.reviewId } }), 0);
  },
  "case-return-delivery": async () => assert.equal((await latestRecognition("ONLINE_DELIVERY")).confidence, "CONFIRMED"),
  "case-same-name": async () => {
    const seen = await latestRecognition("QR_TABLE");
    assert.equal(await prisma.complaint.count({ where: { customerId: seen.customerId } }), 0);
    assert.equal((await alertsFor(seen.id)).length, 0);
  },
  "case-family-phone": async () => {
    const seen = await latestRecognition("BOOKING");
    assert.equal(seen.confidence, "UNCERTAIN");
    assert.equal(seen.customerId, null);
    assert.equal((seen.candidates as string[]).length, 2);
    assert.deepEqual([...(await teams(seen.id))], ["MANAGEMENT"]);
  },
  "case-verbal": async () => {
    const complaint = await latestComplaint();
    assert.ok(complaint.orderId && complaint.tableId && complaint.customerId);
    assert.equal(complaint.contactName, "Kiran Shah (demo)");
  },
  "case-no-gemini": async () => {
    assert.equal((await latestScreening()).method, "LOCAL");
    assert.equal((await latestComplaint()).category, "Staff behaviour");
  },
  "case-anonymous": async () => {
    const complaint = await latestComplaint();
    assert.equal(complaint.customerId, null);
    assert.equal(complaint.contactName, null);
  },
};

for (const { id } of SCENARIOS.filter((s) => s.id.startsWith("care-") || s.id.startsWith("case-"))) {
  test(`scenario ${id}`, async () => {
    await runScenario(restaurantId, id);
    await EXPECT[id]?.();
  });
}

test("a second demo run and a reset leave nothing behind", async () => {
  await resetDemo(restaurantId);
  const where = { restaurantId };
  assert.deepEqual(await Promise.all([prisma.complaint.count({ where }), prisma.staffAlert.count({ where }), prisma.customerRecognition.count({ where }), prisma.customerSession.count({ where }), prisma.order.count({ where })]), [0, 0, 0, 0, 0]);
});
