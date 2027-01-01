import "./env";
import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, test } from "node:test";
import { readAiSettings } from "@/lib/ai/settings";
import { prisma } from "@/lib/prisma";
import { answerQuestion, explainAnswer } from "@/services/ai/assistant.service";
import { assistantUsage } from "@/services/ai/settings.service";
import { getStatus, testConnection } from "@/services/marketing/status.service";
import { analyticsWorld, at, removeAnalyticsWorlds, type AnalyticsWorld } from "./analytics-world";

/** A stand-in for Google on this computer. The real client talks to it, so no request leaves and nothing is billed. */
type Reply = (response: ServerResponse, body: string) => void;
let reply: Reply = () => undefined;
const sent: string[] = [];
let left = 0;
const google = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => { sent.push(body); reply(response, body); });
  response.on("close", () => { if (!response.writableEnded) left++; });
});
const json = (status: number, value: unknown): Reply => (response) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(value)); };
const usage = { total_input_tokens: 120, total_output_tokens: 30, total_thought_tokens: 10 };
const says = (text: string) => json(200, { id: "i1", status: "completed", model: "m", usage, steps: [{ type: "model_output", content: [{ type: "text", text }] }] });
const fails = (status: number, message: string, state = "ERROR") => json(status, { error: { code: status, message, status: state } });
const event = (value: { event_type: string }) => `event: ${value.event_type}\ndata: ${JSON.stringify(value)}\n\n`;
const piece = (text: string) => event({ event_type: "step.delta", index: 0, delta: { type: "text", text } } as never);
const streams = (...pieces: string[]): Reply => (response) => {
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const text of pieces) response.write(piece(text));
  response.end(event({ event_type: "interaction.completed", interaction: { id: "i2", status: "completed", usage } } as never));
};

let w: AnalyticsWorld;
before(async () => {
  await new Promise<void>((done) => google.listen(0, "127.0.0.1", done));
  process.env.GEMINI_API_KEY = "synthetic-key-for-tests";
  process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${(google.address() as AddressInfo).port}`;
  w = await analyticsWorld("gem");
  const dish = await w.dish("Private Recipe Karahi", 1000);
  await w.sell({ lines: [{ dish, quantity: 4, price: 1000 }], at: at("2026-05-03"), customerId: await w.customer("Ayesha") });
});
afterEach(() => { sent.length = 0; left = 0; });
after(async () => { google.closeAllConnections(); google.close(); await removeAnalyticsWorlds([w.restaurantId]); await prisma.$disconnect(); });

const settings = { ...readAiSettings(null), shareTotals: true };
const ask = (question: string, more = {}, signal?: AbortSignal) => answerQuestion(w.owner, { ...settings, ...more }, { question, path: "/dashboard" }, "https://site.example", signal);
const MAY = { topic: "sales" as const, language: "en" as const, period: { key: "custom" as const, from: "2026-05-01", to: "2026-05-31" } };
const ODD = "is everything going well for us these days? our account is PK36SCBL0000001123456702";

test("a question the rules know needs no request to Google", async () => {
  assert.match((await ask("sales today")).text, /Net sales/);
  assert.equal(sent.length, 0);
});

test("Gemini names the topic, the records give the figures", async () => {
  reply = says('{"topic":"sales","period":"last_month"}');
  const answer = await ask(ODD);
  assert.equal(answer.ask?.topic, "sales");
  assert.equal(answer.origin, "records");
  assert.match(JSON.stringify(answer.notices), /Gemini understood/);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0], /SCBL|Ayesha|Private Recipe|example\.invalid/);
});

test("a topic that Gemini picks is still checked against the role", async () => {
  reply = says('{"topic":"profit","period":"today"}');
  const answer = await answerQuestion(w.actorOf("WAITER"), settings, { question: ODD, path: "/dashboard" }, "https://site.example");
  assert.equal(answer.cards, undefined);
  assert.doesNotMatch(sent[0], /"profit"|supplierBalances/, "topics of other roles are not offered");
});

for (const [name, answerWith, state] of [
  ["a wrong key", fails(400, "API key not valid. Please pass a valid API key.", "INVALID_ARGUMENT"), /invalid/i],
  ["a used-up quota", fails(429, "You exceeded your current quota", "RESOURCE_EXHAUSTED"), /quota|rate/i],
  ["an unknown model", fails(404, "models/x is not found", "NOT_FOUND"), /model/i],
  ["an outage", fails(503, "The model is overloaded", "UNAVAILABLE"), /unavailable/i],
  ["a reply that is not JSON", says("sorry, I cannot"), null],
  ["an empty reply", says(""), null],
] as [string, Reply, RegExp | null][]) {
  test(`${name} leaves the assistant usable and honest`, async () => {
    reply = answerWith;
    const answer = await ask(ODD);
    assert.match(JSON.stringify(answer.notices), /could not help/);
    assert.ok(sent.length <= 2, "one try, and at most one on the other model");
    assert.doesNotMatch(JSON.stringify(answer), /synthetic-key|RESOURCE_EXHAUSTED|INVALID_ARGUMENT/);
    assert.match((await ask("sales today")).text, /Net sales/);
    if (state) assert.match((await getStatus(w.restaurantId)).text.state, state);
  });
}

test("an explanation streams, is labelled, and made-up numbers are pointed out", async () => {
  reply = streams("Net sales were 4,000. ", "They may reach 9,876 soon.");
  const pieces: string[] = [];
  const answer = await explainAnswer(w.owner, settings, MAY, "https://site.example", (text) => pieces.push(text));
  assert.equal(pieces.length, 2);
  assert.equal(answer.origin, "gemini");
  assert.match(answer.notices!.map((n) => n.text).join(" "), /9,?876/);
  assert.doesNotMatch(answer.notices!.map((n) => n.text).join(" "), /not in your report: 4,?000/);
  assert.doesNotMatch(sent[0], /Ayesha|Private Recipe/);
});

test("stopping ends the request to Google at once", async () => {
  const stop = new AbortController();
  reply = (response) => { response.writeHead(200, { "Content-Type": "text/event-stream" }); response.write(piece("Net sales")); };
  await assert.rejects(explainAnswer(w.owner, settings, MAY, "https://site.example", () => stop.abort(), stop.signal));
  await new Promise((done) => setTimeout(done, 100));
  assert.equal(left, 1);
  assert.match((await getStatus(w.restaurantId)).text.state, /connected/i, "a person who stops does not make Gemini look broken");
});

test("a stream that breaks off is an error, never a half answer", async () => {
  reply = (response) => { response.writeHead(200, { "Content-Type": "text/event-stream" }); response.write(piece("Net sales")); setTimeout(() => response.destroy(), 20); };
  await assert.rejects(explainAnswer(w.owner, settings, MAY, "https://site.example", () => undefined));
});

test("totals are not shared unless the owner allowed it, and the daily limit holds", async () => {
  await assert.rejects(explainAnswer(w.owner, { ...settings, shareTotals: false }, MAY, "https://site.example", () => undefined), /not allowed/);
  await ask(ODD, { dailyGemini: 0 });
  await ask(ODD, { geminiHelp: false });
  assert.equal(sent.length, 0);
});

test("a key alone never reads as connected", async () => {
  await prisma.marketingSettings.update({ where: { restaurantId: w.restaurantId }, data: { checks: {} } });
  const fresh = await getStatus(w.restaurantId);
  assert.doesNotMatch(fresh.connection.state, /^connected/i);
  reply = fails(400, "API key not valid. Please pass a valid API key.", "INVALID_ARGUMENT");
  await assert.rejects(testConnection(w.restaurantId));
  assert.match((await getStatus(w.restaurantId)).connection.state, /invalid/i);
  reply = json(200, { models: [{ name: "models/gemini-3.5-flash-lite" }] });
  assert.equal((await testConnection(w.restaurantId)).textModelListed, true);
  assert.match((await getStatus(w.restaurantId)).connection.state, /^connected/i);
});

test("every request is counted with its tokens", async () => {
  const { gemini } = await assistantUsage(w.restaurantId);
  assert.ok(gemini.successful >= 3 && gemini.failed >= 5, JSON.stringify(gemini));
  assert.ok(gemini.inputTokens >= 360 && gemini.costUsd > 0);
});

test("twenty people asking at once all get the same figure", async () => {
  const answers = await Promise.all(Array.from({ length: 20 }, () => ask("sales from 1 May 2026 to 31 May 2026")));
  assert.deepEqual([...new Set(answers.map((a) => a.cards!.find((c) => c.key === "net")!.value))], [4000]);
  assert.equal(sent.length, 0);
});
