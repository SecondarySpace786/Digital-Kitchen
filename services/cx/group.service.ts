import "server-only";
import { Prisma, type SharedCartItem } from "@prisma/client";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { createGuestPass } from "@/lib/guest-access";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import type { GroupAction, GuestOrderInput } from "@/lib/validations/guest";
import { ensureSession, lockTable } from "@/services/dining-session.service";
import { assertGuestAccess, placeGuestOrder, resolveGuest, type CookieReader } from "@/services/guest.service";
import { priceItems } from "@/services/pricing.service";
import { provenIdentity, readGuestIdentity } from "./identity.service";
import { requireCx } from "./ready";
import { guestContextId, recognize } from "./recognition.service";

type Tx = Prisma.TransactionClient;
type Selection = GuestOrderInput["items"][number];
const TX = { timeout: 15_000, maxWait: 10_000 };

const byJoin = { orderBy: [{ joinedAt: "asc" as const }, { id: "asc" as const }] };

const picked = (row: SharedCartItem) => {
  const { menuItemId = null, comboDealId = null, variantId = null, modifierIds = [] } = row.selection as unknown as Selection;
  return { menuItemId, comboDealId, variantId, modifierIds };
};

/** Prices one line, or says why it can no longer be ordered, without failing the whole cart. */
async function describeLine(restaurantId: string, row: SharedCartItem) {
  const selection = row.selection as unknown as Selection;
  try {
    const [line] = await priceItems(prisma, restaurantId, [{ ...selection, quantity: row.quantity }]);
    return { name: line.nameSnapshot, unitPrice: line.unitPrice, problem: null, options: [line.selectedVariant?.name, ...(line.selectedModifiers ?? []).map((m) => m.name)].filter(Boolean) };
  } catch (error) {
    if (error instanceof AppError) return { name: "Unavailable item", unitPrice: 0, problem: error.message, options: [] };
    throw error;
  }
}

export async function getGroup(slug: string, token: string, readCookie: CookieReader) {
  await requireCx();
  const { restaurant, session, access, guestKey, cx } = await resolveGuest(slug, token, readCookie);
  const empty = { enabled: cx.groupOrderingEnabled, joinRule: cx.groupJoinRule, me: null, participants: [], cart: [] };
  if (access !== "MEMBER" || !session || !guestKey) return empty;
  const people = await prisma.guestParticipant.findMany({ where: { sessionId: session.id, status: { in: ["ACTIVE", "PENDING"] } }, ...byJoin });
  const me = people.find((p) => p.guestKey === guestKey) ?? null;
  // Someone who has not joined sees that a group exists, but not who is in it.
  if (me?.status !== "ACTIVE") {
    return { ...empty, me: me && { id: me.id, name: me.name, isOrganizer: false, status: me.status }, hasGroup: people.some((p) => p.status === "ACTIVE") };
  }
  const rows = await prisma.sharedCartItem.findMany({ where: { sessionId: session.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const cart = await Promise.all(rows.map(async (row) => ({
    id: row.id, ...picked(row), participantId: row.participantId, isShared: row.isShared, sharedWith: row.sharedWith as string[], quantity: row.quantity,
    notes: (row.selection as unknown as Selection).notes ?? "", ...(await describeLine(restaurant.id, row)),
  })));
  return {
    ...empty,
    hasGroup: true,
    me: { id: me.id, name: me.name, isOrganizer: me.isOrganizer, status: me.status },
    participants: people
      .filter((p) => p.status === "ACTIVE" || me.isOrganizer)
      .map((p) => ({ id: p.id, name: p.name, isOrganizer: p.isOrganizer, status: p.status })),
    cart,
    cartTotal: sumMoney(cart.map((line) => line.unitPrice * line.quantity)),
  };
}

async function join(slug: string, token: string, name: string, readCookie: CookieReader) {
  const { restaurant, table, session, access, guestKey, cx } = await resolveGuest(slug, token, readCookie);
  assertGuestAccess(access);
  if (!cx.groupOrderingEnabled) throw new AppError("Group ordering is switched off here.", 403, "GROUP_DISABLED");
  // A scan alone does not make someone part of a visit that already has guests.
  if (access === "JOIN" || (session && access !== "MEMBER")) throw new AppError("Join this table first.", 403, "JOIN_FIRST");
  if (table.status === "RESERVED" && !session) throw new AppError("This table is reserved. Please ask our staff to seat you.", 409, "TABLE_UNAVAILABLE");
  const verified = await readGuestIdentity(restaurant.id, readCookie);

  const { pass, participant } = await prisma.$transaction(async (tx) => {
    const visit = await ensureSession(tx, { restaurantId: restaurant.id, tableId: table.id, mode: restaurant.tableAccessMode });
    if (access === "MEMBER" && visit.id !== session!.id) assertGuestAccess("ENDED");
    const own = createGuestPass(visit.id, table.id, guestKey);
    const others = await tx.guestParticipant.findMany({ where: { sessionId: visit.id, status: { in: ["ACTIVE", "PENDING"] }, NOT: { guestKey: own.guestKey } } });
    const mine = await tx.guestParticipant.findFirst({ where: { sessionId: visit.id, guestKey: own.guestKey } });
    if (mine?.status === "REMOVED") throw new ForbiddenError("The organizer removed you from this group order.");
    if (!mine || mine.status === "LEFT") {
      if (others.length >= cx.maxGroupParticipants) throw new ConflictError(`This group is full (${cx.maxGroupParticipants} people).`);
    }
    if (others.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new ConflictError("Someone in this group already uses that name.");
    const first = !others.some((p) => p.status === "ACTIVE");
    const status = first || mine?.status === "ACTIVE" || cx.groupJoinRule === "OPEN" ? "ACTIVE" : "PENDING";
    const data = { name, status, isOrganizer: first || !!(mine?.isOrganizer && mine.status === "ACTIVE"), leftAt: null, customerId: verified?.customerId ?? null };
    const saved = mine
      ? await tx.guestParticipant.update({ where: { id: mine.id }, data })
      : await tx.guestParticipant.create({ data: { ...data, restaurantId: restaurant.id, sessionId: visit.id, tableId: table.id, guestKey: own.guestKey } });
    // What this person ordered before joining stays theirs on the shared bill.
    const earlier = await tx.orderItem.findMany({ where: { order: { diningSessionId: visit.id, guestKey: own.guestKey, itemShares: { none: {} } } }, select: { id: true, orderId: true } });
    await tx.orderItemShare.createMany({ data: earlier.map((i) => ({ restaurantId: restaurant.id, orderId: i.orderId, orderItemId: i.id, participantId: saved.id })), skipDuplicates: true });
    return { pass: { sessionId: visit.id, ...own }, participant: saved };
  }, TX);
  if (verified) {
    await recognize(restaurant.id, { contextType: "GUEST", contextId: guestContextId(pass.sessionId, pass.guestKey), sessionId: pass.sessionId, channel: "GROUP", label: participant.name }, provenIdentity(verified));
  }
  return { tableId: table.id, pass };
}

/** Finds the caller's place in the group while holding the table, so changes happen one at a time. */
async function asMember<T>(slug: string, token: string, readCookie: CookieReader, work: (tx: Tx, me: { id: string; isOrganizer: boolean; sessionId: string; restaurantId: string; tableId: string; sharing: boolean }) => Promise<T>) {
  const { restaurant, table, session, access, guestKey, cx } = await resolveGuest(slug, token, readCookie);
  assertGuestAccess(access);
  if (!cx.groupOrderingEnabled) throw new AppError("Group ordering is switched off here.", 403, "GROUP_DISABLED");
  if (access !== "MEMBER" || !session || !guestKey) throw new AppError("Join the group first.", 403, "JOIN_FIRST");
  return prisma.$transaction(async (tx) => {
    await lockTable(tx, table.id);
    const me = await tx.guestParticipant.findFirst({ where: { sessionId: session.id, guestKey, status: "ACTIVE" } });
    if (!me) throw new AppError("Join the group first.", 403, "JOIN_FIRST");
    return work(tx, { id: me.id, isOrganizer: me.isOrganizer, sessionId: session.id, restaurantId: restaurant.id, tableId: table.id, sharing: cx.sharedDishSplittingEnabled });
  }, TX);
}

async function removePerson(tx: Tx, participantId: string, sessionId: string, status: "LEFT" | "REMOVED") {
  await tx.sharedCartItem.deleteMany({ where: { participantId } });
  const gone = await tx.guestParticipant.update({ where: { id: participantId }, data: { status, leftAt: new Date(), isOrganizer: false } });
  const left = await tx.guestParticipant.findMany({ where: { sessionId, status: "ACTIVE" }, ...byJoin });
  if (left.length && !left.some((p) => p.isOrganizer)) await tx.guestParticipant.update({ where: { id: left[0].id }, data: { isOrganizer: true } });
  return gone;
}

async function assertGroupMembers(tx: Tx, sessionId: string, ids: string[]) {
  if (!ids.length) return;
  const count = await tx.guestParticipant.count({ where: { sessionId, status: "ACTIVE", id: { in: ids } } });
  if (count !== new Set(ids).size) throw new NotFoundError("Someone you are sharing with has left the group.");
}

async function submit(slug: string, token: string, input: Extract<GroupAction, { action: "submit" }>, readCookie: CookieReader) {
  const { rows, me } = await asMember(slug, token, readCookie, async (tx, member) => {
    if (input.scope === "ALL" && !member.isOrganizer) throw new ForbiddenError("Only the organizer can send everyone's items.");
    const cart = await tx.sharedCartItem.findMany({
      where: { sessionId: member.sessionId, ...(input.scope === "MINE" ? { participantId: member.id } : {}) }, orderBy: { createdAt: "asc" },
    });
    const person = await tx.guestParticipant.findUniqueOrThrow({ where: { id: member.id }, select: { name: true } });
    return { rows: cart, me: person };
  });
  const order: GuestOrderInput = {
    requestId: input.requestId, unconfirmedIds: [], guestName: me.name, notes: input.notes ?? "", redeemReward: false,
    couponCode: input.couponCode, voucherIds: input.voucherIds, points: input.points, expectedDiscount: input.expectedDiscount,
    items: rows.map((row) => ({ ...(row.selection as unknown as Selection), quantity: row.quantity })),
  };
  // An empty cart can be a repeat of a submit that already went through.
  return placeGuestOrder(slug, token, order, readCookie, {
    shares: rows.map((row) => ({ participantId: row.participantId, isShared: row.isShared, sharedWith: row.sharedWith as string[] })),
    claim: async (tx) => {
      if (!rows.length) throw new ConflictError("There is nothing in the cart to send.");
      const { count } = await tx.sharedCartItem.deleteMany({ where: { OR: rows.map((row) => ({ id: row.id, updatedAt: row.updatedAt })) } });
      if (count !== rows.length) throw new ConflictError("The shared cart just changed. Check it and send again.");
    },
  });
}

export async function runGroupAction(slug: string, token: string, input: GroupAction, readCookie: CookieReader) {
  await requireCx();
  if (input.action === "join") return join(slug, token, input.name, readCookie);
  if (input.action === "submit") {
    const { tableId, pass, ...result } = await submit(slug, token, input, readCookie);
    return { tableId, pass, result };
  }
  await asMember(slug, token, readCookie, async (tx, me) => {
    const { sessionId } = me;
    const person = async (id: string, status: string[]) => {
      if (!me.isOrganizer) throw new ForbiddenError("Only the organizer can do this.");
      const found = await tx.guestParticipant.findFirst({ where: { id, sessionId, status: { in: status }, NOT: { id: me.id } } });
      if (!found) throw new NotFoundError("That person is not in this group.");
      return found;
    };
    switch (input.action) {
      case "leave":
        await removePerson(tx, me.id, sessionId, "LEFT");
        return;
      case "admit":
        await tx.guestParticipant.update({ where: { id: (await person(input.participantId, ["PENDING"])).id }, data: { status: "ACTIVE" } });
        return;
      case "remove":
        await removePerson(tx, (await person(input.participantId, ["ACTIVE", "PENDING"])).id, sessionId, "REMOVED");
        return;
      case "organizer": {
        const next = await person(input.participantId, ["ACTIVE"]);
        await tx.guestParticipant.update({ where: { id: me.id }, data: { isOrganizer: false } });
        await tx.guestParticipant.update({ where: { id: next.id }, data: { isOrganizer: true } });
        return;
      }
      case "add": {
        if (input.isShared && !me.sharing) throw new AppError("Shared dishes are switched off here.", 403, "SHARING_DISABLED");
        await assertGroupMembers(tx, sessionId, input.sharedWith);
        await priceItems(tx, me.restaurantId, [input.item]);
        if ((await tx.sharedCartItem.count({ where: { sessionId } })) >= 100) throw new ConflictError("The shared cart is full. Send it to the kitchen first.");
        const { quantity, ...selection } = input.item;
        await tx.sharedCartItem.create({
          data: { restaurantId: me.restaurantId, sessionId, tableId: me.tableId, participantId: me.id, isShared: input.isShared, sharedWith: input.isShared ? input.sharedWith : [], selection, quantity },
        });
        return;
      }
      case "update": {
        const row = await tx.sharedCartItem.findFirst({ where: { id: input.itemId, sessionId, participantId: me.id } });
        if (!row) throw new NotFoundError("You can only change your own items.");
        if (input.quantity === 0) {
          await tx.sharedCartItem.delete({ where: { id: row.id } });
          return;
        }
        if (input.isShared && !me.sharing) throw new AppError("Shared dishes are switched off here.", 403, "SHARING_DISABLED");
        await assertGroupMembers(tx, sessionId, input.sharedWith ?? []);
        await tx.sharedCartItem.update({
          where: { id: row.id },
          data: {
            quantity: input.quantity, isShared: input.isShared, sharedWith: input.sharedWith,
            ...(input.notes === undefined ? {} : { selection: { ...(row.selection as Prisma.JsonObject), notes: input.notes } }),
          },
        });
      }
    }
  });
  return { tableId: null, pass: null };
}
