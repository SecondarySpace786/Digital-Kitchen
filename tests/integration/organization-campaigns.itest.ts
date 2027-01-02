import "./env";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { prisma } from "@/lib/prisma";
import { finishCampaigns, startDueCampaigns } from "@/services/campaigns/campaign.service";
import type { OrgActor } from "@/services/organization/context";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, signIn } from "./organization-world";

let boss: OrgActor, gujrat: string, lahore: string, karahi: string;
type Groups = { groups: { id: string; rows: { branchId: string; status: string; waiting: number }[]; total: { orders: number } }[]; templates: { saved: unknown[] } };
const campaign = (data: object) => ({ name: "Eid offer", channels: ["IN_APP", "EMAIL"], target: {}, content: { subject: "Eid at {{restaurant}}", body: "Hi {{name}}, come to {{address}} or call {{phone}}." }, ...data });
const customer = (restaurantId: string, email: string, consents: [string, boolean][] = [["EMAIL", true], ["IN_APP", true]]) => prisma.customer.create({ data: { restaurantId, name: email.split("@")[0], email, consents: { create: consents.map(([channel, granted]) => ({ restaurantId, channel, granted, source: "TEST" })) } } });
const start = () => Promise.all([startDueCampaigns(gujrat), startDueCampaigns(lahore)]);

before(async () => {
  const org = await createOrg("camp");
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01", { status: "ACTIVE" });
  await prisma.branch.update({ where: { restaurantId: lahore }, data: { status: "ACTIVE" } });
  boss = await signIn(org.owner.id);
  await prisma.restaurant.update({ where: { id: gujrat }, data: { address: "GT Road", phone: "111" } });
  await prisma.restaurant.update({ where: { id: lahore }, data: { address: "Mall Road", phone: "222" } });
  for (const [id, price] of [[gujrat, 1000], [lahore, 1200]] as const) {
    const category = await prisma.menuCategory.create({ data: { restaurantId: id, name: "Food" } });
    const dish = await prisma.menuItem.create({ data: { restaurantId: id, categoryId: category.id, name: "Karahi", basePrice: price } });
    if (id === gujrat) karahi = dish.id;
    else await prisma.sharedRecord.create({ data: { organizationId: boss.organization.id, kind: "DISH", sourceId: karahi, restaurantId: id, targetId: dish.id } });
  }
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("campaigns for several branches", () => {
  it("fills in each branch and reaches one person once", async () => {
    await customer(gujrat, "both@example.test");
    await customer(lahore, "Both@Example.test");
    await customer(gujrat, "only.gujrat@example.test");
    await customer(lahore, "only.lahore@example.test");
    await customer(gujrat, "refused@example.test");
    await customer(lahore, "refused@example.test", [["EMAIL", false]]);
    const { id } = await act<{ id: string }>(boss, "campaigns", "create", campaign({ channels: ["EMAIL"], dishId: karahi, coupon: { code: "EID20", type: "PERCENT", value: 20 }, content: { subject: "{{dish}} for {{price}}", body: "Visit {{address}} with {{coupon}}." } }));
    assert.equal(await prisma.marketingMessage.count({ where: { restaurantId: { in: [gujrat, lahore] } } }), 0, "nothing goes out before approval");
    await act(boss, "campaigns", "move", { groupId: id, move: "submit" });
    await act(boss, "campaigns", "move", { groupId: id, move: "approve" });
    await start();
    const sent = await prisma.marketingMessage.findMany({ where: { restaurantId: { in: [gujrat, lahore] } }, include: { customer: true } });
    const to = sent.map((m) => m.customer.email!.toLowerCase()).sort();
    assert.deepEqual(to, ["both@example.test", "only.gujrat@example.test", "only.lahore@example.test"]);
    const text = (email: string) => { const m = sent.find((x) => x.customer.email === email)!; return `${m.subject} ${m.body}`; };
    assert.match(text("only.gujrat@example.test"), /Karahi for PKR 1,000 Visit GT Road with EID20/);
    assert.match(text("only.lahore@example.test"), /Karahi for PKR 1,200 Visit Mall Road with EID20/);
    await start();
    assert.equal(await prisma.marketingMessage.count({ where: { restaurantId: { in: [gujrat, lahore] } } }), 3);
    const { groups } = await read<Groups>(boss, "campaigns");
    assert.deepEqual(groups[0].rows.map((r) => r.status), ["PROCESSING", "PROCESSING"]);
    await prisma.marketingMessage.updateMany({ where: { restaurantId: { in: [gujrat, lahore] } }, data: { status: "SENT", sentAt: new Date() } });
    await finishCampaigns(gujrat);
  });

  it("refuses a code that a branch already uses and leaves nothing behind", async () => {
    await prisma.loyaltyOffer.deleteMany({ where: { restaurantId: gujrat } });
    await assert.rejects(act(boss, "campaigns", "create", campaign({ name: "Second", coupon: { code: "EID20", type: "FIXED", value: 100 } })), /already used in: Lahore/);
    assert.equal(await prisma.campaign.count({ where: { name: "Second" } }), 0);
    await assert.rejects(act(boss, "campaigns", "create", campaign({ target: { scope: "CITY", place: "Quetta" } })), /No branch/);
  });

  it("goes only to the chosen city", async () => {
    const { id } = await act<{ id: string }>(boss, "campaigns", "create", campaign({ name: "Lahore only", target: { scope: "CITY", place: "lahore" } }));
    const { groups } = await read<Groups>(boss, "campaigns");
    assert.deepEqual(groups.find((g) => g.id === id)!.rows.map((r) => r.branchId), [lahore]);
  });

  it("needs the right role, and its own organization", async () => {
    const waiter = await addPerson(gujrat, "Waiter", "WAITER");
    const seat = await signIn(waiter.id).catch(() => null);
    if (seat) await assert.rejects(async () => act(seat, "campaigns", "create", campaign({})));
    const other = await createOrg("campother");
    const { groups } = await read<Groups>(boss, "campaigns");
    await assert.rejects(act(other.actor, "campaigns", "move", { groupId: groups[0].id, move: "cancel" }), /not found/);
    await assert.rejects(act(other.actor, "campaigns", "create", campaign({ target: { scope: "BRANCHES", branchIds: [lahore] } })), /not found/);
  });
});
