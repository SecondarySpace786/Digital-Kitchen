import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { AppError } from "@/lib/errors";
import { sizedImage } from "@/lib/image-url";
import { logError } from "@/lib/log";
import { nearbyPages } from "@/lib/nearby-pages";
import { fetchOutside, resetServices, ServiceUnavailableError } from "@/lib/outside";
import { assertRateLimit } from "@/lib/rate-limit";
import { coalesce } from "@/lib/realtime/coalesce";
import { loadJson, LoadFailed } from "@/lib/realtime/load";
import { newReceiptNumber } from "@/lib/receipt-number";
import { partiesFit } from "@/lib/table-capacity";
import { cachedFor, cachedWhile } from "@/lib/tenant-cache";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; resetServices(); });
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("outside services", () => {
  test("a service that hangs is given up", async () => {
    globalThis.fetch = ((_url, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)))) as typeof fetch;
    await assert.rejects(fetchOutside("Slow", "https://x.test", {}, 30), ServiceUnavailableError);
  });
  test("after five failures it is left alone, and other services still work", async () => {
    let calls = 0;
    globalThis.fetch = (async (url) => { calls++; return new Response("", { status: String(url).includes("ok") ? 200 : 503 }); }) as typeof fetch;
    for (let i = 0; i < 5; i++) assert.equal((await fetchOutside("Broken", "https://bad.test")).status, 503);
    await assert.rejects(fetchOutside("Broken", "https://bad.test"), ServiceUnavailableError);
    assert.equal(calls, 5);
    assert.equal((await fetchOutside("Other", "https://ok.test")).status, 200);
  });
  test("a refusal such as 'wrong number' does not count as an outage", async () => {
    globalThis.fetch = (async () => new Response("", { status: 400 })) as typeof fetch;
    for (let i = 0; i < 9; i++) assert.equal((await fetchOutside("Strict", "https://x.test")).status, 400);
  });
});

describe("live screens", () => {
  test("a load that hangs does not stop the next one", async () => {
    let runs = 0;
    const refresh = coalesce(() => (++runs === 1 ? new Promise(() => {}) : undefined), 30);
    const first = refresh();
    const second = refresh();
    await assert.rejects(first);
    await second;
    assert.equal(runs, 2);
  });
  test("loads never overlap, so an older reply cannot replace a newer one", async () => {
    let open = 0, most = 0;
    const refresh = coalesce(async () => { most = Math.max(most, ++open); await sleep(5); open--; });
    await Promise.all(Array.from({ length: 20 }, () => refresh()));
    assert.equal(most, 1);
  });
  test("a server fault is reported, so that the load is tried again", async () => {
    globalThis.fetch = (async () => new Response("no", { status: 500 })) as typeof fetch;
    await assert.rejects(loadJson("/x"), LoadFailed);
  });
});

describe("restaurant cache", () => {
  test("two restaurants never share an entry", async () => {
    const load = (id: string) => cachedFor(id, "menu", 1000, async () => `menu of ${id}`);
    assert.deepEqual(await Promise.all([load("a1"), load("b1"), load("a1")]), ["menu of a1", "menu of b1", "menu of a1"]);
    assert.throws(() => cachedFor("", "menu", 1000, async () => "x"));
  });
  test("a new version is loaded, the same version is reused, and a failure is not kept", async () => {
    let loads = 0;
    const read = (version: string) => cachedWhile("c1", "menu", version, async () => ++loads);
    assert.deepEqual([await read("1"), await read("1"), await read("2")], [1, 1, 2]);
    await assert.rejects(cachedFor("c1", "bad", 1000, async () => { throw new Error("down"); }));
    assert.equal(await cachedFor("c1", "bad", 1000, async () => "up"), "up");
  });
  test("many guests arriving together cause one load", async () => {
    let loads = 0;
    await Promise.all(Array.from({ length: 50 }, () => cachedFor("d1", "menu", 1000, async () => { loads++; await sleep(5); })));
    assert.equal(loads, 1);
  });
});

describe("limits, numbers and logs", () => {
  test("a limit counts per key and starts again after its window", () => {
    const now = Date.now();
    for (let i = 0; i < 3; i++) assertRateLimit("k", 3, 1000, now);
    assert.throws(() => assertRateLimit("k", 3, 1000, now), (e: AppError) => e.statusCode === 429);
    assertRateLimit("other", 3, 1000, now);
    assertRateLimit("k", 3, 1000, now + 1001);
  });
  test("receipt numbers do not repeat", () => {
    assert.equal(new Set(Array.from({ length: 50_000 }, () => newReceiptNumber())).size, 50_000);
  });
  test("a small party does not take the only large table from a large one", () => {
    assert.equal(partiesFit([6, 2], [2, 6]), true);
    assert.equal(partiesFit([6, 6], [2, 6]), false);
    assert.equal(partiesFit([2, 2, 2], [4, 4]), false);
  });
  test("a logged database error leaves out the values that were being saved", () => {
    const lines: string[] = [];
    const real = console.error;
    console.error = (...parts) => lines.push(parts.join(" "));
    try { logError("X", new Error('Invalid `prisma.user.create()` invocation:\n{ passwordHash: "$2a$secret", phone: "+92300" }\nUnique constraint failed')); } finally { console.error = real; }
    assert.match(lines[0], /Unique constraint failed/);
    assert.doesNotMatch(lines[0], /secret|\+92300/);
  });
  test("only untouched Cloudinary pictures are resized", () => {
    assert.equal(sizedImage("https://res.cloudinary.com/x/image/upload/v1/a.jpg", 320), "https://res.cloudinary.com/x/image/upload/c_limit,w_320,f_auto,q_auto/v1/a.jpg");
    for (const url of ["/uploads/r/a.png", "https://images.example/image/upload/v1/a.jpg", "https://res.cloudinary.com/x/image/upload/w_10/v1/a.jpg"]) assert.equal(sizedImage(url, 320), url);
  });
  test("a long list shows a few page numbers", () => {
    assert.deepEqual(nearbyPages(1, 320), [1, 2, 320]);
    assert.deepEqual(nearbyPages(40, 320), [1, 39, 40, 41, 320]);
    assert.deepEqual(nearbyPages(2, 2), [1, 2]);
  });
});
