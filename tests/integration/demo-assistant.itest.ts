import "./env";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readAiSettings } from "@/lib/ai/settings";
import { ANALYTICS } from "@/lib/analytics/pages";
import { prisma } from "@/lib/prisma";
import { roleAccess } from "@/lib/viewer";
import { answerQuestion, explainAnswer } from "@/services/ai/assistant.service";
import { confirm } from "@/services/ai/actions.service";
import { listConversations, remember } from "@/services/ai/conversations.service";
import { openTab } from "@/services/analytics/sheets.service";
import { generateDemo, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { createWorkspace } from "@/services/demo/workspace.service";
import type { Actor } from "@/services/inventory/context";

let actor: Actor;
const settings = { ...readAiSettings(null), shareTotals: true };
const ask = (question: string) => answerQuestion(actor, settings, { question, path: "/dashboard" }, "https://site.example");

before(async () => {
  // Any request to Google would fail here, and the demo must not notice.
  process.env.GEMINI_API_KEY = "synthetic";
  process.env.GOOGLE_GEMINI_BASE_URL = "http://127.0.0.1:9";
  const owner = await prisma.user.create({ data: { name: "Demo test owner", email: `demo-ai-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  const { restaurantId } = await createWorkspace(owner.id);
  const user = await prisma.user.findFirstOrThrow({ where: { restaurantId, role: "OWNER" } });
  actor = { ...roleAccess("OWNER"), userId: user.id, email: user.email, name: user.name, restaurantId } as Actor;
  await generateDemo(restaurantId, generateSchema.parse({ preset: "small", range: "90d" }));
});
after(() => prisma.$disconnect());

test("demo answers equal the demo reports", async () => {
  const query = new URLSearchParams({ period: "last_month" });
  for (const page of ["sales", "profit", "menu", "customers"] as const) {
    const [answer, { sheet }] = await Promise.all([ask(`${{ sales: "sales", profit: "profit", menu: "best sellers", customers: "new customers" }[page]} last month`), openTab(actor, page, Object.keys(ANALYTICS[page].tabs)[0], query)]);
    assert.ok(answer.cards!.length, page);
    for (const card of answer.cards!) assert.equal(card.value, sheet.cards.find((c) => c.key === card.key)?.value, `${page} ${card.key}`);
  }
});

test("everyday questions find demo records", async () => {
  for (const question of ["low stock items", "team", "best sellers last month", "complaints", "available tables", "expenses last month", "last month briefing", "loyalty members", "supplier balances"]) {
    const answer = await ask(question);
    assert.ok(answer.cards?.length || answer.items?.length || answer.table, `${question}: ${answer.text}`);
  }
});

test("Gemini is replaced by labelled samples", async () => {
  const explained = await explainAnswer(actor, settings, (await ask("sales last month")).ask!, "https://site.example", () => undefined);
  assert.equal(explained.origin, "sample");
  assert.match(explained.text, /^\[Sample\]/);
  assert.equal((await ask("is everything going well for us these days")).cards, undefined);
});

test("a confirmed draft stays inside the demo, and a reset clears the conversations", async () => {
  const { draft } = await ask("add supplier Demo Traders");
  assert.equal((await confirm(actor, draft!.id, draft!.values)).state, "DONE");
  await remember(actor, { question: "hi", answer: await ask("sales today"), durationMs: 1 });
  await resetDemo(actor.restaurantId);
  assert.equal((await listConversations(actor)).conversations.length, 0);
  assert.equal(await prisma.aiAction.count({ where: { restaurantId: actor.restaurantId } }), 0);
});
