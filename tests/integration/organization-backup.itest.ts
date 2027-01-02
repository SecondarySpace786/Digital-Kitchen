import "./env";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { unzipSync } from "fflate";
import { parseBackup } from "@/lib/backup/archive";
import { prisma } from "@/lib/prisma";
import type { OrgActor } from "@/services/organization/context";
import { restoreRequestSchema, runRestore } from "@/services/restore.service";
import { OWNER_PASSWORD } from "./fixture";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, sell, signIn } from "./organization-world";

let boss: OrgActor, gujrat: string, lahore: string, waiter: string;
type Set = { id: string; finishedAt: string | null; branches: { id: string; status: string; backupId: string }[] };
const bytesOf = async (response: unknown) => new Uint8Array(await (response as Response).arrayBuffer());

before(async () => {
  const org = await createOrg("orgbk");
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01", { status: "ACTIVE" });
  boss = await signIn(org.owner.id);
  waiter = (await addPerson(gujrat, "Visiting Waiter", "WAITER")).id;
  await prisma.user.update({ where: { id: waiter }, data: { phone: "0300-secret", workProfile: { baseSalary: 45678 } } });
  await prisma.staffShift.create({ data: { restaurantId: lahore, userId: waiter, clockInAt: new Date() } });
  await sell(gujrat, { total: 1000 });
  await sell(lahore, { total: 2000 });
  const person = await prisma.organizationCustomer.create({ data: { organizationId: org.organizationId, email: "a@example.test" } });
  for (const id of [gujrat, lahore]) await prisma.customer.create({ data: { restaurantId: id, name: "A", email: "a@example.test", organizationLink: { create: { organizationCustomerId: person.id, restaurantId: id, provedBy: "EMAIL" } } } });
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("organization backup", () => {
  let set: Set;
  it("saves every branch and the head office records", async () => {
    set = await act<Set>(boss, "backup", "start", { kind: "ORGANIZATION" });
    assert.equal(set.finishedAt, null);
    set = await act<Set>(boss, "backup", "step", { id: set.id });
    assert.deepEqual(set.branches.map((b) => b.status), ["OK", "OK"]);
    assert.ok(set.finishedAt);
    const zip = unzipSync(await bytesOf(await read(boss, "backup", `download=${set.id}`)));
    const names = Object.keys(zip).sort();
    assert.ok(names.includes("head-office.json") && names.includes("branches/LHE-01.zip"), names.join());
    const branch = parseBackup(zip["branches/LHE-01.zip"]);
    assert.equal(branch.data.Order?.length, 1);
    const visitor = branch.data.User?.find((u) => u.id === waiter);
    assert.equal(visitor?.name, "Visiting Waiter");
    assert.doesNotMatch(JSON.stringify(branch.data), /0300-secret|45678/, "private details stay with the home branch");
  });

  it("restores one branch without moving a visiting employee or losing customer links", async () => {
    await prisma.order.deleteMany({ where: { restaurantId: lahore } });
    const owner = { restaurantId: lahore, userId: boss.userId, role: "OWNER" as const };
    const backupId = set.branches.find((b) => b.id === lahore)!.backupId;
    await runRestore(owner, restoreRequestSchema.parse({ backupId, mode: "complete", confirmReplace: true, accountPassword: OWNER_PASSWORD }));
    assert.equal(await prisma.order.count({ where: { restaurantId: lahore } }), 1);
    assert.equal(await prisma.order.count({ where: { restaurantId: gujrat } }), 1, "the other branch is untouched");
    const person = await prisma.user.findUniqueOrThrow({ where: { id: waiter } });
    assert.deepEqual([person.restaurantId, person.phone], [gujrat, "0300-secret"]);
    assert.equal(await prisma.staffShift.count({ where: { restaurantId: lahore, userId: waiter } }), 1);
    assert.equal(await prisma.organizationCustomerLink.count({ where: { restaurantId: lahore } }), 1);
  });

  it("finds a visiting employee again after their shift was deleted", async () => {
    await prisma.staffShift.deleteMany({ where: { restaurantId: lahore } });
    const backupId = set.branches.find((b) => b.id === lahore)!.backupId;
    await runRestore({ restaurantId: lahore, userId: boss.userId, role: "OWNER" }, restoreRequestSchema.parse({ backupId, mode: "merge" }));
    assert.equal(await prisma.staffShift.count({ where: { restaurantId: lahore, userId: waiter } }), 1);
    assert.equal(await prisma.user.count({ where: { name: "Visiting Waiter" } }), 1);
  });

  it("previews and adds only what is missing", async () => {
    await prisma.organizationCustomer.deleteMany({ where: { organizationId: boss.organization.id } });
    const shown = await read<{ records: { name: string; add: number; existing: number }[] }>(boss, "backup", `preview=${set.id}`);
    const row = (name: string) => shown.records.find((r) => r.name === name)!;
    assert.deepEqual([row("People known to several branches").add, row("Customer links").add], [1, 2]);
    assert.ok(row("Head office history").existing > 0);
    const go = () => act<{ added: number }>(boss, "backup", "restore", { id: set.id, records: true, settings: false, confirm: true });
    assert.equal((await go()).added, 3);
    assert.equal((await go()).added, 0);
  });

  it("keeps other people and organizations out", async () => {
    const other = await createOrg("orgbkother");
    await assert.rejects(async () => read(other.actor, "backup", `download=${set.id}`), /not found/);
    const manager = await addPerson(lahore, "Manager", "MANAGER");
    const seat = await signIn(manager.id, lahore);
    assert.equal(seat.can("org.backup"), false);
    await assert.rejects(act({ ...boss, authAt: 0 }, "backup", "start", { kind: "ORGANIZATION" }), /sign in again/);
  });
});
