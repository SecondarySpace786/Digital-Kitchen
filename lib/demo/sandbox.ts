import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface OutboundMessage {
  restaurantId: string | null;
  channel: "EMAIL" | "WHATSAPP";
  recipient: string;
  subject: string;
  body: string;
}

/** A database without the demo tables has no demo workspaces. */
const tableMissing = (error: unknown) => (error as { code?: string })?.code === "P2021";

export async function isDemoRestaurant(restaurantId: string | null | undefined): Promise<boolean> {
  // A client generated before the demo tables existed cannot have any demo workspace.
  if (!restaurantId || !prisma.demoWorkspace) return false;
  try {
    return (await prisma.demoWorkspace.count({ where: { restaurantId } })) > 0;
  } catch (error) {
    if (tableMissing(error)) return false;
    throw error;
  }
}

/** A demo branch belongs to the workspace of its owner. The key names both, because an owner has one main workspace. */
export const branchOwnerKey = (ownerId: string, branchId: string) => `${ownerId}/${branchId}`;

/** A branch of a practice restaurant is practice too, so its messages are held back from its first moment. */
export async function inheritDemo(tx: Prisma.TransactionClient, mainId: string, branchId: string) {
  const main = await tx.demoWorkspace.findUnique({ where: { restaurantId: mainId }, select: { ownerId: true, seed: true } });
  if (main) await tx.demoWorkspace.create({ data: { restaurantId: branchId, ownerId: branchOwnerKey(main.ownerId, branchId), seed: main.seed } });
}

/**
 * Decides whether a message may leave the server; call it before every send.
 * "captured" went to a demo inbox or had an unreachable address. "blocked" means
 * the demo check failed, so the message was not sent and must not be reported as sent.
 */
export async function holdForDemo(message: OutboundMessage): Promise<"captured" | "blocked" | null> {
  const unreachable = message.recipient.endsWith(".invalid");
  try {
    if (!(await isDemoRestaurant(message.restaurantId))) return unreachable ? "captured" : null;
    await prisma.demoMessage.create({
      data: {
        restaurantId: message.restaurantId!,
        channel: message.channel,
        recipient: message.recipient,
        subject: message.subject.slice(0, 200),
        body: message.body.slice(0, 4000),
      },
    });
  } catch (error) {
    console.error("Demo sandbox check failed", error);
    return "blocked";
  }
  return "captured";
}
