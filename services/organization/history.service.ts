import "server-only";
import { prisma } from "@/lib/prisma";
import type { OrgResource } from "./context";

const KINDS = ["BRANCH", "STAFF", "SETTINGS", "MENU", "TRANSFER", "PURCHASE", "FUNDS", "CUSTOMERS", "ORDERS", "CAMPAIGN", "BACKUP", "EXPORT", "HEALTH"];

export const historyResource = {
  any: ["org.audit"],
  read: async (actor, query) => {
    const branches = actor.where("org.audit");
    const ids = branches.map((b) => b.id);
    const kind = query.get("kind");
    const rows = await prisma.organizationEvent.findMany({
      where: {
        organizationId: actor.organization.id, ...(kind && { kind }),
        OR: [{ branchId: { in: ids } }, ...(actor.canEverywhere("org.audit") ? [{ branchId: null }] : [])],
      },
      orderBy: { createdAt: "desc" }, take: 500,
    });
    const names = new Map(actor.branches.map((b) => [b.id, b.name]));
    return { kinds: KINDS, rows: rows.map((r) => ({ id: r.id, kind: r.kind, action: r.action, branch: r.branchId ? names.get(r.branchId) ?? "—" : "Head office", by: r.actorName, at: r.createdAt, details: r.details })) };
  },
} satisfies OrgResource;
