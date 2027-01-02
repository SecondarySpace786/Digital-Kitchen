import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { seesPay } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { listStaffAccess, loadStaff } from "@/lib/viewer";
import { sees } from "@/services/analytics/context";
import { revokeSessions, setCredentials } from "@/services/credential.service";
import { mayEnter } from "@/services/organization/access.service";
import { runOrganizationJobs } from "@/services/organization/due.service";
import { mayBackUp } from "@/services/backup.service";
import { setStaffActive, updateStaffMember } from "@/services/staff.service";
import { createWorkspace, removeWorkspace } from "./fixture";
import { act, addBranch, addPerson, clearOrgs, createOrg, sessionOf, signIn } from "./organization-world";
import type { OrgActor } from "@/services/organization/context";

let boss: OrgActor, gujrat: string, lahore: string, sialkot: string;

const assign = (userId: string, role: string, branchIds: string[] | "ALL" | { region: string }, extra: object = {}) =>
  act(boss, "staff", "assign", { userId, role, ...(branchIds === "ALL" ? { scope: "ALL" } : Array.isArray(branchIds) ? { scope: "BRANCHES", branchIds } : { scope: "REGION", ...branchIds }), ...extra });
const grantsOf = (userId: string) => prisma.organizationGrant.findMany({ where: { userId, revokedAt: null } });
const actorIn = async (userId: string, branchId: string) => (await sessionOf(userId, branchId)) as Parameters<typeof setCredentials>[0];

before(async () => {
  const org = await createOrg("access");
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01", { region: "Punjab" });
  sialkot = await addBranch(org.actor, "Sialkot", "SKT-01", { region: "Punjab" });
  boss = await signIn(org.owner.id);
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("accounts with head office rights", () => {
  it("keeps a branch manager away from the sign-in of somebody with head office rights", async () => {
    const [manager, finance, cashier] = [await addPerson(lahore, "Manager", "MANAGER"), await addPerson(lahore, "Finance", "CASHIER"), await addPerson(lahore, "Till", "CASHIER")];
    await assign(finance.id, "ACCOUNTANT", "ALL");
    await assign(cashier.id, "CASHIER", [sialkot]);
    const actor = await actorIn(manager.id, lahore);
    const secret = { pin: "482915", mustChangeCredential: false } as never;
    await assert.rejects(setCredentials(actor, finance.id, secret), /owner/i);
    await assert.rejects(revokeSessions(actor, finance.id), /owner/i);
    await assert.rejects(setStaffActive(actor, finance.id, false), /owner/i);
    await assert.rejects(updateStaffMember(actor, finance.id, { email: "other@example.test" } as never), /owner/i);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: finance.id } })).pinHash, null);
    await setCredentials(actor, cashier.id, secret);
    await setCredentials(await actorIn(boss.userId, lahore), finance.id, secret);
  });

  it("does not let the owner of one branch act for the whole organization", async () => {
    const partner = await addPerson(lahore, "Partner", "MANAGER"), friend = await addPerson(lahore, "Friend", "WAITER");
    await assign(partner.id, "ORGANIZATION_OWNER", [lahore]);
    const actor = await signIn(partner.id, lahore);
    assert.equal((await sessionOf(partner.id, lahore)).role, "OWNER");
    await assert.rejects(act(actor, "staff", "assign", { userId: friend.id, role: "ORGANIZATION_OWNER", scope: "ALL" }), /owner/i);
    const [first] = (await grantsOf(boss.userId)).filter((g) => g.role === "ORGANIZATION_OWNER");
    await assert.rejects(act(actor, "staff", "revoke", { id: first.id }), /owner/i);
    await act(actor, "staff", "assign", { userId: friend.id, role: "BRANCH_MANAGER", scope: "BRANCHES", branchIds: [lahore] });
    await assert.rejects(act(actor, "staff", "assign", { userId: friend.id, role: "WAITER", scope: "BRANCHES", branchIds: [sialkot] }));
  });

  it("always keeps one owner of all branches", async () => {
    const second = await addPerson(gujrat, "Second", "MANAGER"), short = await addPerson(gujrat, "Short", "MANAGER");
    await assign(second.id, "ORGANIZATION_OWNER", "ALL");
    await assign(short.id, "ORGANIZATION_OWNER", "ALL", { endsAt: "2099-01-01" });
    const other = await signIn(second.id);
    const [mine] = (await grantsOf(boss.userId)).filter((g) => g.role === "ORGANIZATION_OWNER");
    await act(other, "staff", "revoke", { id: mine.id });
    const [theirs] = await grantsOf(second.id);
    await assert.rejects(act(await signIn(short.id), "staff", "revoke", { id: theirs.id }), /at least one owner/);
    await prisma.organizationGrant.update({ where: { id: mine.id }, data: { revokedAt: null } });
    boss = await signIn(boss.userId);
  });
});

describe("moving staff", () => {
  it("follows the same limits as giving a role", async () => {
    const regional = await addPerson(gujrat, "Regional", "MANAGER");
    await assign(regional.id, "REGIONAL_MANAGER", [lahore, sialkot]);
    const actor = await signIn(regional.id, lahore);
    const [waiter, books, admin] = [await addPerson(lahore, "Waiter", "WAITER"), await addPerson(lahore, "Books", "ACCOUNTANT"), await addPerson(lahore, "Admin", "WAITER")];
    await assign(admin.id, "HEAD_OFFICE_ADMIN", "ALL");
    const move = (userId: string, role: string) => act(actor, "staff", "move", { userId, toId: sialkot, role });
    await assert.rejects(move(waiter.id, "ACCOUNTANT"), /owner/i);
    await assert.rejects(move(books.id, "WAITER"), /owner/i);
    await assert.rejects(move(admin.id, "WAITER"), /owner/i);
    await move(waiter.id, "CASHIER");
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: waiter.id } })).restaurantId, sialkot);
  });
});

describe("one person with several jobs", () => {
  it("keeps the job at home when a smaller role covers all branches", async () => {
    const manager = await addPerson(lahore, "Busy", "MANAGER"), till = await addPerson(lahore, "Promoted", "CASHIER");
    await assign(manager.id, "MARKETING_MANAGER", "ALL");
    await assign(till.id, "BRANCH_MANAGER", [lahore]);
    const home = await sessionOf(manager.id, lahore);
    assert.equal(home.role, "MANAGER");
    assert.equal(home.permissions["staff.manage"], true);
    assert.equal(home.permissions["campaigns.manage"], true);
    assert.equal((await sessionOf(manager.id, sialkot)).permissions["staff.manage"], undefined);
    assert.equal((await sessionOf(till.id, lahore)).role, "MANAGER");
    const auditor = await addPerson(lahore, "Checker", "MANAGER");
    await assign(auditor.id, "AUDITOR", "ALL");
    assert.equal((await sessionOf(auditor.id, lahore)).readOnly, false);
    assert.equal((await sessionOf(auditor.id, sialkot)).readOnly, true);
  });

  it("gives the Local Hub the rights of this branch, not those of the home branch", async () => {
    const [down, up] = [await addPerson(gujrat, "Lent", "MANAGER"), await addPerson(gujrat, "Lead", "WAITER")];
    await assign(down.id, "WAITER", [sialkot]);
    await assign(up.id, "BRANCH_MANAGER", [sialkot]);
    const auditor = await addPerson(gujrat, "Reads", "ACCOUNTANT");
    await assign(auditor.id, "AUDITOR", "ALL");
    const staff = new Map((await listStaffAccess(sialkot)).map((p) => [p.id, p.access]));
    assert.equal(staff.get(down.id)?.role, "WAITER");
    assert.equal(staff.get(up.id)?.role, "MANAGER");
    assert.equal(staff.get(boss.userId)?.role, "OWNER");
    assert.equal(staff.has(auditor.id), false);
    assert.equal(new Map((await listStaffAccess(gujrat)).map((p) => [p.id, p.access])).get(down.id)?.role, "MANAGER");
  });

  it("shows salaries only to those who may see them", async () => {
    const [regional, books] = [await addPerson(gujrat, "Region", "MANAGER"), await addPerson(gujrat, "Ledger", "ACCOUNTANT")];
    await assign(regional.id, "REGIONAL_MANAGER", [lahore]);
    await assign(books.id, "ACCOUNTANT", "ALL");
    const [away, accounts] = [await sessionOf(regional.id, lahore), await sessionOf(books.id, lahore)];
    assert.equal(seesPay(away), false);
    assert.equal(sees(away as never).salaries, false);
    assert.equal(seesPay(accounts), true);
    assert.equal(sees(accounts as never).salaries, true);
    assert.equal(seesPay(await sessionOf(boss.userId, lahore)), true);
  });
});

describe("branch managers", () => {
  it("ends the access of the former manager and gives the new one the full role", async () => {
    const [first, next] = [await addPerson(gujrat, "First", "WAITER"), await addPerson(gujrat, "Next", "WAITER")];
    await assign(next.id, "CASHIER", [sialkot]);
    await act(boss, "branches", "update", { id: sialkot, managerId: first.id });
    assert.equal((await sessionOf(first.id, sialkot)).role, "MANAGER");
    await act(boss, "branches", "update", { id: sialkot, managerId: next.id });
    await assert.rejects(sessionOf(first.id, sialkot), /REFUSED/);
    assert.equal((await sessionOf(next.id, sialkot)).role, "MANAGER");
  });
});

describe("backups of a branch without its own owner", () => {
  it("is open to the owner of all branches and to nobody else from outside", async () => {
    const admin = await addPerson(gujrat, "Office", "MANAGER");
    await assign(admin.id, "HEAD_OFFICE_ADMIN", "ALL");
    assert.equal(await mayBackUp(boss.userId, sialkot), true);
    assert.equal(await mayBackUp(admin.id, sialkot), false);
    const limited = await addPerson(gujrat, "Limited", "MANAGER");
    await assign(limited.id, "ORGANIZATION_OWNER", [sialkot]);
    assert.equal(await mayBackUp(limited.id, sialkot), false);
    const stranger = await createOrg("other");
    assert.equal(await mayBackUp(stranger.owner.id, sialkot), false);
  });
});

describe("connections that stay open", () => {
  it("end when the branch is suspended", async () => {
    const waiter = await addPerson(sialkot, "Late", "WAITER");
    assert.equal(await mayEnter({ id: waiter.id, restaurantId: sialkot }, sialkot), true);
    await act(boss, "branches", "status", { id: sialkot, status: "SUSPENDED", note: "Test" });
    assert.equal(await mayEnter({ id: waiter.id, restaurantId: sialkot }, sialkot), false);
    await act(boss, "branches", "status", { id: sialkot, status: "ACTIVE" });
  });
});

describe("restaurants made by an older version of the app", () => {
  it("get their own organization on the next run, once, and never share one", async () => {
    const [one, two] = [await createWorkspace(prisma, `gap-${randomUUID().slice(0, 6)}`), await createWorkspace(prisma, `gap-${randomUUID().slice(0, 6)}`)];
    try {
      await runOrganizationJobs();
      await runOrganizationJobs();
      for (const { restaurant, owner } of [one, two]) {
        const branch = await prisma.branch.findUniqueOrThrow({ where: { restaurantId: restaurant.id } });
        assert.deepEqual([branch.organizationId, branch.isMain], [`org_${restaurant.id}`, true]);
        assert.deepEqual((await grantsOf(owner.id)).map((g) => [g.organizationId, g.role, g.scope]), [[`org_${restaurant.id}`, "ORGANIZATION_OWNER", "ALL"]]);
        assert.ok(await loadStaff(owner.id));
      }
    } finally {
      await prisma.organization.deleteMany({ where: { id: { in: [`org_${one.restaurant.id}`, `org_${two.restaurant.id}`] } } });
      for (const { restaurant } of [one, two]) await removeWorkspace(prisma, restaurant.id);
    }
  });
});
