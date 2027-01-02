import "./env";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { factsOf } from "@/lib/ai/gemini";
import type { Answer } from "@/lib/ai/answer";
import { readAiSettings } from "@/lib/ai/settings";
import { prisma } from "@/lib/prisma";
import { answerQuestion } from "@/services/ai/assistant.service";
import { runTool } from "@/services/ai/tools";
import { profileOf } from "@/services/analytics/context";
import { act, addBranch, addPerson, clearOrgs, createOrg, sell, sessionOf, signIn } from "./organization-world";

const LOCAL = { ...readAiSettings(null), geminiHelp: false };
type Session = Awaited<ReturnType<typeof sessionOf>>;
const ask = (session: Session, question: string, previous?: Answer["ask"]) => answerQuestion(session, LOCAL, { question, previous, path: "/dashboard" }, "https://site.example");

let org: Awaited<ReturnType<typeof createOrg>>, stranger: Awaited<ReturnType<typeof createOrg>>, lahore: string, sialkot: string, owner: Session;
before(async () => {
  [org, stranger] = [await createOrg("ai-org"), await createOrg("ai-else")];
  lahore = await addBranch(org.actor, "Lahore", "LHR");
  sialkot = await addBranch(org.actor, "Sialkot", "SKT");
  await sell(org.restaurant.id, { total: 1000, kitchenMinutes: 5 });
  await sell(lahore, { total: 5000, kitchenMinutes: 40, dish: undefined });
  await sell(sialkot, { total: 300, kitchenMinutes: 10 });
  await sell(stranger.restaurant.id, { total: 77_777 });
  const chicken = (restaurantId: string, onHand: number) => prisma.ingredient.create({ data: { restaurantId, name: "Chicken", baseUnit: "g", purchaseUnit: "kg", averageCost: 1, reorderLevel: 1000, minimumStock: 1000, batches: { create: [{ restaurantId, received: onHand, remaining: onHand, unitCost: 1 }] } } as never });
  await chicken(org.restaurant.id, 90_000);
  await chicken(lahore, 100);
  owner = await sessionOf(org.owner.id);
});
after(clearOrgs);

test("says which branch sold the most, with its days, branches and source", async () => {
  const answer = await ask(owner, "Which branch has the highest sales today?");
  assert.match(answer.text, /Lahore/);
  assert.match(answer.text, /5,000/);
  assert.equal(answer.cards?.[0].value, 6300);
  assert.deepEqual(answer.basis?.filters, ["all branches"]);
  assert.ok(answer.basis?.from && answer.source?.href.startsWith("/dashboard/organization/comparison"));
  assert.doesNotMatch(JSON.stringify(answer), /77,?777/);
});

test("adds up all branches, compares two, and answers a follow-up", async () => {
  assert.match((await ask(owner, "How much revenue did all branches generate today?")).text, /6,300/);
  const two = await ask(owner, "Compare Lahore and Sialkot sales today");
  assert.deepEqual(two.table?.rows.map((r) => [r.name, r.value]), [["Lahore", 5000], ["Sialkot", 300]]);
  assert.equal(two.cards?.[0].value, 5300);
  assert.equal((await ask(owner, "what about yesterday?", two.ask)).ask?.branchIds?.length, 2);
});

test("the slowest kitchen is the one with the longest time", async () => {
  assert.match((await ask(owner, "Which branch has the slowest kitchen today?")).text, /highest is Lahore 40/);
});

test("finds the shortage and suggests a transfer without moving anything", async () => {
  const short = await ask(owner, "Which branch is running short of chicken?");
  assert.match(short.text, /Chicken is low or finished in Lahore/);
  const moves = await ask(owner, "Suggest stock transfers between branches");
  assert.ok(moves.items?.some((i) => /Lahore/.test(i.title)), JSON.stringify(moves));
  assert.match(moves.notices![0].text, /Nothing has been moved/);
  assert.equal(await prisma.stockTransfer.count({ where: { organizationId: org.organizationId } }), 0);
});

test("warns when a branch has not been heard from", async () => {
  await prisma.order.updateMany({ where: { restaurantId: sialkot }, data: { createdAt: new Date(Date.now() - 1000) } });
  await prisma.branch.update({ where: { restaurantId: sialkot }, data: { status: "ACTIVE" } });
  await prisma.localHub.create({ data: { restaurantId: sialkot, activeFor: sialkot, name: "Hub", tokenHash: sialkot, certificate: "-", fingerprint: "-", version: "1", addresses: [], port: 7443, pairedByName: "Owner", lastSeenAt: new Date(Date.now() - 6 * 3_600_000) } as never });
  const answer = await ask(owner, "Compare all branches sales today");
  assert.ok(answer.notices?.some((n) => /not in contact/.test(n.text) && /Sialkot/.test(n.text)), JSON.stringify(answer.notices));
  const health = await ask(owner, "Which branches are offline?");
  assert.ok(health.items?.some((i) => i.title === "Sialkot" && i.tone !== "good"));
});

test("rights are checked for every branch, also when the browser names the branches", async () => {
  const user = await addPerson(org.restaurant.id, "Regional", "MANAGER");
  await act(org.actor, "staff", "grant", { userId: user.id, role: "REGIONAL_MANAGER", scope: "BRANCHES", branchIds: [lahore] }).catch(async () => {
    await prisma.organizationGrant.create({ data: { organizationId: org.organizationId, userId: user.id, role: "REGIONAL_MANAGER", scope: "BRANCHES", branchIds: [lahore] } as never });
  });
  const session = await sessionOf(user.id);
  const asking = { actor: session, profile: await profileOf(org.restaurant.id), now: new Date(), language: "en" as const, origin: "", organization: await signIn(user.id) };
  const forged = await runTool(asking, { topic: "branches", language: "en", focus: "net", period: { key: "today" }, branchIds: [sialkot, stranger.restaurant.id] });
  assert.ok(!forged.table && !forged.cards, JSON.stringify(forged));
  const all = await runTool(asking, { topic: "branches", language: "en", focus: "net", period: { key: "today" } });
  assert.doesNotMatch(JSON.stringify(all), /Sialkot|77,?777/);
});

test("a waiter learns nothing about other branches, and one restaurant alone has nothing to compare", async () => {
  const waiter = await addPerson(org.restaurant.id, "Waiter", "WAITER");
  const answer = await ask(await sessionOf(waiter.id), "Which branch has the highest profit today?");
  assert.doesNotMatch(JSON.stringify([answer.text, answer.cards, answer.table, answer.items]), /5,?000|Lahore/);
  const alone = await ask(await sessionOf(stranger.owner.id), "Which branch has the highest sales today?");
  assert.notEqual(alone.ask?.topic, "branches");
});

test("totals sent to Gemini carry no branch names", async () => {
  const facts = factsOf(await ask(owner, "Compare all branches sales today"));
  assert.match(facts, /5000/);
  assert.doesNotMatch(facts.replace(/^Note: .*$/gm, ""), /Lahore|Sialkot/);
});
