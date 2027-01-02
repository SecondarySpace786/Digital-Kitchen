import assert from "node:assert/strict";
import { createHash, X509Certificate } from "node:crypto";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { surplus } from "@/local-hub/backup";
import { createAuthority, createServerCertificate, needsRenewal } from "@/local-hub/certificate";
import { judge, type Facts } from "@/local-hub/readiness";
import { shellEnv } from "@/local-hub/shell";
import { Store } from "@/local-hub/store";
import { DAMAGED, Notes, RESTART, startProblem, supervise } from "@/local-hub/supervisor";
import { powershell } from "@/local-hub/printers";
import { syncSchema } from "@/lib/local-hub/cloud-protocol";
import { platformOf } from "@/lib/local-hub/platform";
import { downloadUrl } from "@/lib/local-hub/release";
import { unknownToHub } from "@/lib/local-hub/sales";
import { KEEP_STEPS_MS, settleSteps, type Step } from "@/lib/local-hub/steps";
import { waitAfter, type LocalSale } from "@/lib/offline/records";

const folder = () => mkdtempSync(path.join(os.tmpdir(), "hub-care-"));
const DAY = 86_400_000;

describe("a sale that the Hub does not know", () => {
  const sale = (change: Partial<LocalSale> = {}) => ({ status: "PENDING", dependsOn: null, hub: { hubId: "h", state: "ACCEPTED", until: 0, acceptedAt: null }, ...change }) as LocalSale;
  const here = { isCloudThere: true, isOwn: true, isParentHere: false };
  test("goes online from this device, instead of waiting for a Hub that lost it", () => assert.equal(unknownToHub(sale(), here), "RELEASE"));
  test("is offered again while there is no cloud", () => assert.equal(unknownToHub(sale(), { ...here, isCloudThere: false }), "OFFER"));
  test("cash for another device's order goes through the Hub, which alone can name the order", () => {
    assert.equal(unknownToHub(sale({ dependsOn: "x" }), here), "OFFER");
    assert.equal(unknownToHub(sale({ dependsOn: "x" }), { ...here, isParentHere: true }), "RELEASE");
  });
  test("is never offered in somebody else's name, nor while a manager decides", () => {
    assert.equal(unknownToHub(sale(), { ...here, isCloudThere: false, isOwn: false }), "RELEASE");
    assert.equal(unknownToHub(sale({ status: "REVIEW" }), { ...here, isCloudThere: false }), "RELEASE");
  });
});

describe("steps that a device keeps", () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  const step = (id: string, minutesAgo: number, change: Partial<Step> = {}): Step => ({ id, restaurantId: "r", personId: null, at: new Date(now - minutesAgo * 60_000).toISOString(), data: { op: id, orderId: "o", status: "READY" }, ...change });
  const play = async (steps: Step[], known: { id: string; isOnline: boolean }[], answer: (id: string) => string | null | undefined = () => undefined) => {
    let left = steps;
    const sent: string[] = [];
    await settleSteps({ read: async () => left, remove: async (ids) => { left = left.filter((s) => !ids.includes(s.id)); } }, { states: async () => known, repeat: async (data) => { sent.push(data.op); const code = answer(data.op); if (code !== undefined) throw { code }; } }, { restaurantId: "r", personId: null }, (e) => (e as { code: string | null }).code, now);
    return { left: left.map((s) => s.id), sent };
  };
  test("are kept until the cloud has them, and missing ones are repeated in their order", async () => assert.deepEqual(await play([step("c", 1), step("a", 9), step("b", 5)], [{ id: "a", isOnline: true }]), { left: ["c", "b"], sent: ["b", "c"] }));
  test("nothing is repeated while the Hub has it", async () => assert.deepEqual(await play([step("a", 9)], [{ id: "a", isOnline: false }]), { left: ["a"], sent: [] }));
  test("a refused step is dropped, one whose order is missing waits", async () => assert.deepEqual((await play([step("a", 9), step("b", 5)], [], (id) => (id === "a" ? "ALREADY_MOVED" : "ORDER_NOT_FOUND"))).left, ["b"]));
  test("a lost connection stops the repeating and keeps everything", async () => assert.deepEqual(await play([step("a", 9), step("b", 5)], [], () => null), { left: ["a", "b"], sent: ["a"] }));
  test("nobody repeats another person's or restaurant's steps, and old ones are let go", async () => assert.deepEqual(await play([step("a", 9, { personId: "kim" }), step("b", 5, { restaurantId: "other" }), step("c", KEEP_STEPS_MS / 60_000 + 1)], []), { left: ["a", "b"], sent: [] }));
});

describe("keeping the Hub alive", () => {
  const notes = () => new Notes(folder());
  test("a crash is followed by a new start, a clean end is not", async () => {
    const codes = [1, RESTART, 1, 0, 1];
    let runs = 0;
    await supervise(notes(), async () => codes[runs++], async () => {});
    assert.equal(runs, 4);
  });
  test("a damaged file is not tried again", async () => { let runs = 0; await supervise(notes(), async () => { runs++; return DAMAGED; }, async () => {}); assert.equal(runs, 1); });
  test("Stop ends a Hub that never comes up, and the next start is not held back by it", async () => {
    const n = notes();
    let runs = 0;
    await supervise(n, async () => { runs++; return 1; }, async () => { if (runs === 3) n.askToStop(); });
    assert.equal(runs, 3);
    await supervise(n, async () => { runs++; return 0; }, async () => {});
    assert.equal(runs, 4);
  });
  test("the reason is one that a person can act on", () => {
    assert.match(startProblem(Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" }), 7443, 7442), /Another program.*7443/);
    assert.match(startProblem(new Error("database or disk is full"), 1, 2), /disk of this computer is full/);
  });
  test("a full disk does not turn a note into a crash", () => {
    const store = new Store(path.join(folder(), "hub.db"));
    store.get("PRAGMA max_page_count = 40");
    const silent = console.error;
    console.error = () => {};
    try { assert.doesNotThrow(() => { for (let i = 0; i < 400; i++) store.log("X", "y".repeat(400)); }); } finally { console.error = silent; store.close(); }
  });
});

describe("backups that stay", () => {
  const name = (at: number) => `tableos-hub-${new Date(at).toISOString().replace(/[:.]/g, "-")}.backup`;
  test("many in the last hour, then one an hour, then one a day", () => {
    const end = Date.parse("2027-01-20T23:58:00Z");
    const all = Array.from({ length: 20 * 24 * 12 }, (_, i) => name(end - i * 5 * 60_000));
    const gone = new Set(surplus(all)), kept = all.filter((f) => !gone.has(f));
    assert.ok(kept.length >= 12 + 20 && kept.length <= 12 + 24 + 14, String(kept.length));
    assert.deepEqual(kept.slice(0, 12), all.slice(0, 12));
    assert.equal(new Set(kept.map((f) => f.slice(12, 22))).size, 14);
  });
});

describe("this computer", () => {
  const good: Facts = { networks: ["Private"], firewall: true, sleepSeconds: 0, trusted: true, account: "PC\\till" };
  const look = (facts: Partial<Facts>, backupFolder = "E:\\b") => judge({ ...good, ...facts }, { autostart: true, backupFolder, dataFolder: "C:\\hub" }).filter((c) => c.ok !== true).map((c) => c.id);
  test("nothing to say when all is well", () => assert.deepEqual(look({}), []));
  test("names what would cut the restaurant off", () => assert.deepEqual(look({ networks: ["Public"], firewall: false, sleepSeconds: 600 }, "c:\\hub\\backups"), ["network", "firewall", "sleep", "backup"]));
  test("one private network is enough, and silence is not a fault", () => {
    assert.deepEqual(look({ networks: ["Public", "Private"] }), []);
    assert.ok(judge({ networks: null, firewall: null, sleepSeconds: null, trusted: null, account: null }, { autostart: null, backupFolder: "E:\\b", dataFolder: "C:\\h" }).every((c) => c.ok !== false && c.advice === null));
  });
  test("nobody is told to switch protection off", () => assert.ok(judge({ networks: ["Public"], firewall: false, sleepSeconds: 60, trusted: false, account: null }, { autostart: false, backupFolder: "C:\\b", dataFolder: "C:\\h" }).every((c) => !/(disable|turn off|switch off) the firewall|ignore|proceed anyway/i.test(c.advice ?? ""))));
});

describe("the certificate", () => {
  const authority = createAuthority("Local Hub");
  const hosts = ["192.168.1.9", "till-pc.local"];
  test("is renewed in time, for the same trust", () => {
    const first = createServerCertificate(authority, hosts);
    assert.equal(needsRenewal(first, hosts), false);
    assert.equal(needsRenewal(first, hosts, Date.now() + 366 * DAY), false);
    assert.equal(needsRenewal(first, hosts, Date.now() + 370 * DAY), true);
    assert.equal(needsRenewal(first, [...hosts, "192.168.1.77"]), true, "another address");
    assert.ok(new X509Certificate(createServerCertificate(authority, hosts).cert).verify(new X509Certificate(authority.cert).publicKey));
  });

  /** Windows' own judgement, which Chrome and Edge start from. Nothing is installed: only the missing trust may be wrong. */
  test("is flawless for Windows, apart from the trust that the person gives", { skip: process.platform !== "win32" && "needs Windows" }, async () => {
    const script = `$p = [Console]::In.ReadToEnd() | ConvertFrom-Json
foreach ($leaf in $p.leaves) {
  $chain = New-Object Security.Cryptography.X509Certificates.X509Chain; $chain.ChainPolicy.RevocationMode = 'NoCheck'
  [void]$chain.ChainPolicy.ApplicationPolicy.Add((New-Object Security.Cryptography.Oid '1.3.6.1.5.5.7.3.1'))
  [void]$chain.ChainPolicy.ExtraStore.Add((New-Object Security.Cryptography.X509Certificates.X509Certificate2 (,[Convert]::FromBase64String($p.root))))
  [void]$chain.Build((New-Object Security.Cryptography.X509Certificates.X509Certificate2 (,[Convert]::FromBase64String($leaf))))
  "$($chain.ChainElements.Count) $(($chain.ChainStatus | ForEach-Object Status) -join '+')"
}`;
    const der = (pem: string) => new X509Certificate(pem).raw.toString("base64");
    const out = await powershell(["-Command", script], JSON.stringify({ root: der(authority.cert), leaves: [der(createServerCertificate(authority, hosts).cert)] }), 30_000);
    assert.equal(out, "2 UntrustedRoot");
  });
});

test("a report with everything a large restaurant may have is accepted by the cloud", () => {
  const device = { id: createHash("sha256").update("x").digest("hex").slice(0, 32), name: "x", type: "WAITER", role: "WAITER", userId: null, userName: null, status: "REVOKED", online: false, appVersion: null, registeredAt: new Date().toISOString(), lastSeenAt: null };
  assert.ok(syncSchema.shape.devices.safeParse(Array.from({ length: 200 }, () => device)).success);
});

test("a program is offered only from an encrypted address", () => {
  assert.equal(downloadUrl(" https://example.com/Setup.exe "), "https://example.com/Setup.exe");
  for (const bad of [undefined, "", "http://example.com/Setup.exe", "javascript:alert(1)", "Setup.exe"]) assert.equal(downloadUrl(bad), null);
});

test("a device sees the steps of its own kind first", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
  assert.equal(platformOf(mac, 0), "mac");
  assert.equal(platformOf(mac, 5), "apple", "an iPad");
  assert.equal(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), "apple");
  assert.equal(platformOf("Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile", 5), "android");
  assert.equal(platformOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10), "windows");
  assert.equal(platformOf("Mozilla/5.0 (X11; Linux x86_64)", 0), null);
});

test("the time of the next try is whole milliseconds, as the Hub's data file demands", () => {
  for (let attempt = 1; attempt <= 10; attempt++) assert.ok(Number.isInteger(waitAfter(attempt, () => 0.123456)));
});

test("Windows PowerShell never gets the module path of PowerShell 7", { skip: process.platform !== "win32" && "needs Windows" }, async () => {
  assert.deepEqual(shellEnv({ PSModulePath: "a", PSMODULEPATH: "b", Path: "c" } as unknown as NodeJS.ProcessEnv), { Path: "c" });
  const before = process.env.PSModulePath;
  process.env.PSModulePath = "C:\\nowhere";
  try { assert.match(await powershell(["-Command", "(Get-FileHash package.json).Hash"]), /^[0-9A-F]{64}$/); } finally { if (before === undefined) delete process.env.PSModulePath; else process.env.PSModulePath = before; }
});
