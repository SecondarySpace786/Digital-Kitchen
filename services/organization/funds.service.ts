import "server-only";
import type { BranchFundsTransfer, Prisma } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { roundMoney, sumMoney } from "@/lib/finance/money";
import { isOperating } from "@/lib/organization/branch";
import { FUNDS_STATUSES, fundsSteps, type FundsStatus, type FundsStep } from "@/lib/organization/funds";
import { prisma } from "@/lib/prisma";
import { id, lockOrganization, logOrganization, money, optionalText, orgAction, text, type OrgActor, type OrgResource } from "./context";
import { nextNumber, recordEntries, tellBranch, type Entry } from "./shared";

type Db = Prisma.TransactionClient;
const TX = { timeout: 30_000, maxWait: 15_000 };
const HREF = "/dashboard/organization/funds";

const STANDARD = new Set(CHART_OF_ACCOUNTS.filter((a) => a.isCash).map((a) => a.code));

/** Cash and bank accounts money can move through: the standard ones and those a branch added. */
async function cashAccounts(db: Db, ids: string[]) {
  const own = await db.financeAccount.findMany({ where: { restaurantId: { in: ids }, isCash: true, isActive: true }, select: { restaurantId: true, code: true, name: true }, orderBy: { code: "asc" } });
  const standard = CHART_OF_ACCOUNTS.filter((a) => a.isCash).map(({ code, name }) => ({ code, name }));
  return new Map(ids.map((branchId) => {
    const mine = own.filter((a) => a.restaurantId === branchId).map(({ code, name }) => ({ code, name }));
    return [branchId, [...mine, ...standard.filter((s) => !mine.some((m) => m.code === s.code))]];
  }));
}

const requestSchema = z.object({
  fromId: id, toId: id, amount: money.refine((v) => v > 0, "Enter an amount."), fromAccount: text.min(1, "Choose where the money comes from."), toAccount: text.min(1, "Choose where the money goes."),
  purpose: text.min(3, "Say what the money is for."), reference: optionalText, note: optionalText,
});

async function request(actor: OrgActor, input: z.infer<typeof requestSchema>) {
  if (input.fromId === input.toId) throw new ConflictError("Choose two different branches.");
  const branches = [actor.at(input.fromId), actor.at(input.toId)];
  if (!branches.some((b) => actor.permissionsAt(b.id).includes("funds.request"))) throw new ForbiddenError("You may not move money between these branches.");
  for (const branch of branches) if (!isOperating(branch.status)) throw new ConflictError(`${branch.name} is not open.`);
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const accounts = await cashAccounts(tx, [input.fromId, input.toId]);
    if (!accounts.get(input.fromId)!.some((a) => a.code === input.fromAccount) || !accounts.get(input.toId)!.some((a) => a.code === input.toAccount)) throw new NotFoundError("Choose a cash or bank account.");
    const created = await tx.branchFundsTransfer.create({ data: { ...input, organizationId: actor.organization.id, number: await nextNumber(tx, "BranchFundsTransfer", actor.organization.id), requestedById: actor.userId, requestedBy: actor.name } });
    await logOrganization(tx, actor, { branchId: input.fromId, kind: "FUNDS", action: `Asked to move money from ${branches[0].name} to ${branches[1].name}`, refId: created.id, details: { number: created.number, amount: input.amount, purpose: input.purpose } });
    return { id: created.id, number: created.number };
  }, TX);
}

interface Change { status: FundsStatus; data?: Prisma.BranchFundsTransferUncheckedUpdateInput; entries?: Entry[]; details?: Prisma.InputJsonObject }

async function take(actor: OrgActor, transferId: string, step: FundsStep, work: (row: BranchFundsTransfer, now: Date, tx: Db) => Change | Promise<Change>) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "BranchFundsTransfer" WHERE "id" = ${transferId} FOR UPDATE`;
    const row = await tx.branchFundsTransfer.findFirst({ where: { id: transferId, organizationId: actor.organization.id } });
    const at = row && { from: actor.permissionsAt(row.fromId), to: actor.permissionsAt(row.toId) };
    if (!row || !at || (!at.from.length && !at.to.length)) throw new NotFoundError("Money transfer not found.");
    if (!fundsSteps({ status: row.status, ...at }).includes(step)) {
      throw fundsSteps({ status: "REQUESTED", ...at }).includes(step) || row.status !== "REQUESTED" ? new ConflictError(`This transfer is ${FUNDS_STATUSES[row.status as FundsStatus].label.toLowerCase()}. Refresh to see it.`) : new ForbiddenError();
    }
    const change = await work(row, new Date(), tx);
    await tx.branchFundsTransfer.update({ where: { id: row.id }, data: { ...change.data, status: change.status } });
    if (change.entries) await recordEntries(tx, row, actor.name, change.entries);
    await logOrganization(tx, actor, { branchId: step === "receive" ? row.toId : row.fromId, kind: "FUNDS", action: `${FUNDS_STATUSES[change.status].label}: ${row.number}`, refId: row.id, details: { amount: Number(row.amount), ...change.details } });
    await tellBranch(tx, step === "receive" ? row.fromId : row.toId, { key: `funds:${row.id}:${change.status}`, title: `Money transfer ${row.number}`, message: FUNDS_STATUSES[change.status].label, href: HREF, severity: change.status === "DISPUTED" ? "urgent" : "success" });
  }, TX);
}

const noted = z.object({ id, note: optionalText });
const keepNote = (note: string | null | undefined) => (note ? { note } : {});

export const fundsResource = {
  any: ["funds.request", "funds.approve"],
  read: async (actor) => {
    const mine = actor.where("funds.request", "funds.approve").map((b) => b.id);
    const open = actor.branches.filter((b) => isOperating(b.status));
    const [rows, accounts] = await Promise.all([
      prisma.branchFundsTransfer.findMany({ where: { organizationId: actor.organization.id, OR: [{ fromId: { in: mine } }, { toId: { in: mine } }] }, orderBy: { createdAt: "desc" }, take: 300 }),
      cashAccounts(prisma, actor.branches.map((b) => b.id)),
    ]);
    const nameOf = (branchId: string) => actor.branches.find((b) => b.id === branchId)?.name ?? "—";
    const accountName = (branchId: string, code: string) => accounts.get(branchId)?.find((a) => a.code === code)?.name ?? code;
    return {
      // The names of another branch's own bank accounts stay there. The standard accounts are the same everywhere.
      branches: open.map((b) => ({ id: b.id, name: b.name, code: b.code, accounts: mine.includes(b.id) ? accounts.get(b.id)! : accounts.get(b.id)!.filter((a) => STANDARD.has(a.code)) })),
      moving: sumMoney(rows.filter((r) => r.status === "SENT" || r.status === "DISPUTED").map((r) => Number(r.amount) - Number(r.received))),
      rows: rows.map((r) => ({
        ...r, amount: Number(r.amount), received: Number(r.received), from: nameOf(r.fromId), to: nameOf(r.toId), fromAccountName: accountName(r.fromId, r.fromAccount), toAccountName: accountName(r.toId, r.toAccount),
        steps: fundsSteps({ status: r.status, from: actor.permissionsAt(r.fromId), to: actor.permissionsAt(r.toId) }),
      })),
    };
  },
  actions: {
    request: orgAction(["funds.request"], requestSchema, request),
    approve: orgAction(["funds.approve"], noted.extend({ reference: optionalText }), (actor, input) => take(actor, input.id, "approve", (row, now) => {
      if (actor.organization.settings.transfers.separateApproval && row.requestedById === actor.userId) throw new ForbiddenError("Somebody else has to approve your own request.");
      return {
        status: "SENT", data: { approvedBy: actor.name, sentAt: now, ...(input.reference && { reference: input.reference }), ...keepNote(input.note) },
        entries: [{ restaurantId: row.fromId, counterpartId: row.toId, kind: "MONEY_OUT", key: `${row.id}:out`, value: Number(row.amount), accountCode: row.fromAccount }],
      };
    })),
    reject: orgAction(["funds.approve"], noted, (actor, input) => take(actor, input.id, "reject", () => ({ status: "REJECTED", data: keepNote(input.note) }))),
    cancel: orgAction(["funds.request"], noted, (actor, input) => take(actor, input.id, "cancel", () => ({ status: "CANCELLED", data: keepNote(input.note) }))),
    receive: orgAction(["funds.request", "funds.approve"], noted.extend({ amount: money }), (actor, input) => take(actor, input.id, "receive", (row, now) => {
      const sent = Number(row.amount);
      if (input.amount > sent) throw new ConflictError("More than was sent cannot be received. Ask for a second transfer.");
      const exact = roundMoney(input.amount) === roundMoney(sent);
      return {
        status: exact ? "RECEIVED" : "DISPUTED", data: { received: input.amount, receivedBy: actor.name, receivedAt: now, ...keepNote(input.note) }, details: { received: input.amount },
        entries: [{ restaurantId: row.toId, counterpartId: row.fromId, kind: "MONEY_IN", key: `${row.id}:in`, value: input.amount, accountCode: row.toAccount }],
      };
    })),
    /** The rest turned up, went back, or is booked as lost at the branch that sent it. */
    settle: orgAction(["funds.approve"], z.object({ id, outcome: z.enum(["ARRIVED", "RETURNED", "LOST"]), note: text.min(3, "Say what was found out.") }), (actor, input) => take(actor, input.id, "settle", (row) => {
      const rest = roundMoney(Number(row.amount) - Number(row.received));
      const at = input.outcome === "ARRIVED" ? { restaurantId: row.toId, counterpartId: row.fromId, accountCode: row.toAccount } : { restaurantId: row.fromId, counterpartId: row.toId, accountCode: row.fromAccount };
      return {
        status: "RECEIVED", data: { note: input.note, ...(input.outcome === "ARRIVED" && { received: row.amount }) }, details: { difference: rest, outcome: input.outcome },
        entries: [{ ...at, kind: input.outcome === "LOST" ? "MONEY_LOSS" : "MONEY_IN", key: `${row.id}:settle`, value: rest }],
      };
    })),
  },
} satisfies OrgResource;
