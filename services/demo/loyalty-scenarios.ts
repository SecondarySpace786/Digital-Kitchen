import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { DEMO_EMAIL_DOMAIN, demoPhone } from "@/lib/demo/config";
import { AppError } from "@/lib/errors";
import type { BenefitConfig } from "@/lib/loyalty/benefits";
import { campaignSchema } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import { getZonedParts } from "@/lib/timezone";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import { customerFacts } from "@/services/campaigns/audience.service";
import { moveCampaign, saveCampaign } from "@/services/campaigns/campaign.service";
import { saveConsents } from "@/services/campaigns/consent.service";
import { runLoyaltyJobs } from "@/services/campaigns/scheduler.service";
import { acceptInvitation } from "@/services/loyalty/customer-rewards.service";
import { expirePoints } from "@/services/loyalty/ledger.service";
import { runMemberAction } from "@/services/loyalty/members.service";
import { requireLoyalty } from "@/services/loyalty/ready";
import { claimReward } from "@/services/loyalty/voucher.service";
import { updateOrderStatus } from "@/services/operations.service";
import { refundPayment, submitSale } from "@/services/pos/sale.service";
import { dishes, type DemoEnv } from "./events";
import type { Scenario } from "./scenarios";

const LOYALTY = "/dashboard/loyalty";
const CAMPAIGNS = "/dashboard/marketing/campaigns";
const DAY = 86_400_000;
const TX = { timeout: 30_000, maxWait: 10_000 };
const needsData = () => new AppError("Generate the loyalty demo data first.", 409);

async function newMember(env: DemoEnv, name: string) {
  const n = 2_000_000 + Math.floor(Math.random() * 7_000_000);
  const { id } = await prisma.customer.create({ data: { restaurantId: env.restaurantId, name: `${name} (demo)`, phone: demoPhone(n), email: `member${n}.${env.restaurantId}${DEMO_EMAIL_DOMAIN}` } });
  await runMemberAction(env.viewer, { action: "enroll", customerId: id });
  return id;
}

const allowMessages = (env: DemoEnv, customerId: string) =>
  prisma.$transaction((tx) => saveConsents(tx, { restaurantId: env.restaurantId, customerId, changes: { EMAIL: true, IN_APP: true, BIRTHDAY: true, REWARDS: true }, source: "Demo scenario" }), TX);

/** Order lines for dishes in stock, dearest first. */
async function linesFor(env: DemoEnv, categoryId?: Prisma.StringFilter) {
  const inStock = (await dishes(env)).map((d) => d.id);
  const menu = await prisma.menuItem.findMany({ where: { id: { in: inStock }, categoryId }, orderBy: [{ basePrice: "desc" }, { id: "asc" }], select: { id: true, variants: { take: 1, select: { id: true } } } });
  if (!menu.length) throw new AppError("No dish that fits is in stock. Generate the demo data again.", 409);
  return menu.map((dish) => (quantity: number) => ({ menuItemId: dish.id, variantId: dish.variants[0]?.id, quantity, modifierIds: [] }));
}

/** One finished and paid takeaway order at the till. */
async function buy(env: DemoEnv, customerId: string, options: { items?: PosDraft["items"]; extra?: Partial<PosDraft> } = {}) {
  const items = options.items ?? [(await linesFor(env))[0](2)];
  const draft: PosDraft = { orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, identityChecked: true, notes: "", customerId, items, ...options.extra };
  const sale = { action: "submit" as const, handOver: false, tip: 0, cashReceived: 0 };
  const { orderIds: [orderId] } = await submitSale(env.viewer, { ...sale, requestId: randomUUID(), draft, orderIds: [], tenders: [] });
  const { totalAmount } = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { totalAmount: true } });
  if (Number(totalAmount)) await submitSale(env.viewer, { ...sale, requestId: randomUUID(), orderIds: [orderId], tenders: [{ method: "CARD", amount: Number(totalAmount) }] });
  for (const status of ["PREPARING", "READY", "SERVED"] as const) await updateOrderStatus(env.viewer, orderId, status);
  return orderId;
}

const claim = async (env: DemoEnv, customerId: string) => {
  const reward = await prisma.loyaltyReward.findFirst({ where: { restaurantId: env.restaurantId, isActive: true, type: "PERCENT" }, orderBy: { points: "asc" } });
  if (!reward) throw needsData();
  return prisma.$transaction((tx) => claimReward(tx, { restaurantId: env.restaurantId, customerId, rewardId: reward.id, requestId: randomUUID() }), TX);
};

const refund = async (env: DemoEnv, orderId: string) => {
  const payment = await prisma.payment.findFirstOrThrow({ where: { orderId, status: "SUCCEEDED" } });
  await refundPayment(env.viewer, payment.id, "Demo: customer changed their mind");
};

const coupon = async (env: DemoEnv, code: string) => {
  const offer = await prisma.loyaltyOffer.findFirst({ where: { restaurantId: env.restaurantId, code, isActive: true } });
  if (!offer) throw needsData();
  return offer;
};

const jobs = (env: DemoEnv) => runLoyaltyJobs(env.restaurantId, new Date(), { force: true });

async function upgrade(env: DemoEnv) {
  const people = (await customerFacts(env.restaurantId)).filter((p) => !p.suspended && p.nextLevelPercent !== null).sort((a, b) => b.nextLevelPercent! - a.nextLevelPercent!);
  if (!people.length) throw needsData();
  const { id, levelId } = people[0];
  const reached = async () => (await prisma.membership.findUniqueOrThrow({ where: { customerId: id } })).levelId !== levelId;
  for (let visits = 0; visits < 8 && !(await reached()); visits++) await buy(env, id);
  if (!(await reached())) throw new AppError("Nobody is close enough to the next level. Generate the demo data again.", 409);
  await jobs(env);
}

async function fillCard(env: DemoEnv) {
  const card = await prisma.stampCard.findFirst({ where: { restaurantId: env.restaurantId, isActive: true, mode: "QUANTITY" }, orderBy: { target: "asc" } });
  if (!card) throw needsData();
  const id = await newMember(env, "Nida Aslam");
  const [stampLine] = await linesFor(env, { in: card.categoryIds as string[] });
  for (let left = card.target; left > 0; left -= 2) await buy(env, id, { items: [stampLine(Math.min(2, left))] });
}

async function birthday(env: DemoEnv) {
  const id = await newMember(env, "Zoya Malik");
  await allowMessages(env, id);
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: env.restaurantId }, select: { timezone: true } });
  const { month, day } = getZonedParts(new Date(), timezone);
  await runMemberAction(env.viewer, { action: "dates", customerId: id, birthday: { month, day }, anniversary: null });
  await jobs(env);
}

async function referral(env: DemoEnv) {
  const [host, friend] = [await newMember(env, "Hamza Yousaf"), await newMember(env, "Bilal Akram")];
  const { referralCode } = await prisma.membership.findUniqueOrThrow({ where: { customerId: host } });
  await prisma.$transaction((tx) => acceptInvitation(tx, env.restaurantId, friend, referralCode), TX);
  await buy(env, friend);
}

async function goQuiet(env: DemoEnv) {
  const id = await newMember(env, "Saad Rauf");
  await allowMessages(env, id);
  const orderId = await buy(env, id);
  const long = new Date(Date.now() - 30 * DAY - 5 * 60_000);
  await prisma.order.update({ where: { id: orderId }, data: { createdAt: long, completedAt: long } });
  await prisma.loyaltyPurchase.updateMany({ where: { orderId }, data: { completedAt: long } });
  await jobs(env);
}

async function pointsRunOut(env: DemoEnv) {
  const id = await newMember(env, "Rabia Khan");
  await runMemberAction(env.viewer, { action: "adjust", customerId: id, points: 80, reason: "Points from an old promotion", requestId: randomUUID() });
  await prisma.loyaltyEntry.updateMany({ where: { customerId: id, remaining: { gt: 0 } }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  await expirePoints(env.restaurantId);
}

async function sendCampaign(env: DemoEnv) {
  const { id: offerId } = await coupon(env, "FOOD15");
  const people = (await customerFacts(env.restaurantId)).filter((p) => !p.suspended && p.email && p.consents.includes("EMAIL")).slice(0, 12);
  if (!people.length) throw needsData();
  const { id } = await saveCampaign(env.viewer, null, campaignSchema.parse({
    name: `Demo send ${new Date().toISOString().slice(0, 16).replace("T", " ")}`, audience: { mode: "SELECTED", customerIds: people.map((p) => p.id) }, channels: ["EMAIL", "IN_APP"], offerId,
    content: { subject: "15% off for you, {{name}}", body: "Hi {{name}}, use {{coupon}} on your next order at {{restaurant}}.", ctaLabel: "Order now" },
  }));
  await moveCampaign(env.viewer, id, "submit");
  await moveCampaign(env.viewer, id, "approve");
  await jobs(env);
}

async function fifthOrder(env: DemoEnv) {
  const counts = await prisma.loyaltyPurchase.groupBy({ by: ["customerId"], where: { restaurantId: env.restaurantId, counts: true }, _count: true, having: { customerId: { _count: { equals: 4 } } } });
  const ready = await prisma.membership.findFirst({ where: { customerId: { in: counts.map((c) => c.customerId) }, status: "ACTIVE" }, orderBy: { id: "asc" } });
  const id = ready?.customerId ?? (await newMember(env, "Adeel Anwar"));
  for (let left = ready ? 1 : 5; left > 0; left--) await buy(env, id);
  await jobs(env);
}

const scenario = (id: string, label: string, expect: string, href: string, run: (env: DemoEnv) => Promise<unknown>): Scenario => ({
  id: `loyalty-${id}`, group: "Loyalty and campaign controls", label, expect, href, run: async (env) => { await requireLoyalty(); await run(env); },
});

export const LOYALTY_SCENARIOS: Scenario[] = [
  scenario("join", "New loyalty member", "Someone joins at the till and gets a member number.", `${LOYALTY}?tab=members`, (env) => newMember(env, "Aqsa Javed")),
  scenario("earn", "Earn points", "A finished, paid order adds points.", `${LOYALTY}?tab=history`, async (env) => buy(env, await newMember(env, "Omar Farooq"))),
  scenario("redeem", "Redeem points", "Points become a reward that is used on an order.", `${LOYALTY}?tab=history`, async (env) => {
    const id = await newMember(env, "Hina Saleem");
    await runMemberAction(env.viewer, { action: "adjust", customerId: id, points: 100, reason: "Demo starting points", requestId: randomUUID() });
    const voucher = await claim(env, id);
    await buy(env, id, { extra: { voucherIds: [voucher.id] } });
  }),
  scenario("upgrade", "Membership upgrade", "The member closest to the next level reaches it.", `${LOYALTY}?tab=members`, upgrade),
  scenario("stamps", "Complete a stamp card", "The last stamp turns into a free reward.", `${LOYALTY}?tab=stamps`, fillCard),
  scenario("birthday", "Birthday reward", "A member's birthday is today and their gift arrives.", `${LOYALTY}?tab=history`, birthday),
  scenario("referral", "Complete a referral", "An invited friend orders and the inviter gets points.", `${LOYALTY}?tab=referrals`, referral),
  scenario("coupon-issue", "Issue a coupon", "Staff put a coupon in a member's wallet.", `${LOYALTY}?tab=coupons`, async (env) => {
    const id = await newMember(env, "Mehreen Shah");
    await runMemberAction(env.viewer, { action: "coupon", customerId: id, offerId: (await coupon(env, "COMEBACK20")).id, reason: "Thank you for your patience", requestId: randomUUID() });
  }),
  scenario("coupon-redeem", "Redeem a coupon", "An order is paid with 15% off through FOOD15.", `${LOYALTY}?tab=coupons`, async (env) => {
    await coupon(env, "FOOD15");
    // A dish without a happy hour, because the better of the two offers is the one that counts.
    const happy = await prisma.loyaltyOffer.findMany({ where: { restaurantId: env.restaurantId, kind: "HAPPY_HOUR", isActive: true }, select: { config: true } });
    const busy = happy.flatMap((o) => (o.config as BenefitConfig).categoryIds ?? []);
    const [line] = await linesFor(env, { notIn: busy });
    await buy(env, await newMember(env, "Taimoor Ali"), { items: [line(2)], extra: { couponCode: "FOOD15" } });
  }),
  scenario("expire", "Points expire", "Unused points past their date leave the balance.", `${LOYALTY}?tab=history`, pointsRunOut),
  scenario("inactive", "Customer goes quiet", "After 30 days without an order, a coupon and an email go out.", `${CAMPAIGNS}?tab=automations`, goQuiet),
  scenario("automation", "Fifth order automation", "A member's fifth order gives 50 bonus points.", `${CAMPAIGNS}?tab=automations`, fifthOrder),
  scenario("campaign", "Deliver a campaign", "A small campaign is approved and lands in the demo inbox.", `${CAMPAIGNS}?tab=campaigns`, sendCampaign),
  scenario("refund", "Refund a loyalty order", "A refunded order gives its points back.", `${LOYALTY}?tab=history`, async (env) => refund(env, await buy(env, await newMember(env, "Komal Raza")))),
  scenario("reverse", "Reverse spent points", "Points already spent are not taken twice, so no balance goes below zero.", `${LOYALTY}?tab=history`, async (env) => {
    const id = await newMember(env, "Junaid Iqbal");
    await runMemberAction(env.viewer, { action: "adjust", customerId: id, points: 40, reason: "Demo starting points", requestId: randomUUID() });
    const orderId = await buy(env, id);
    await claim(env, id);
    await refund(env, orderId);
  }),
];
