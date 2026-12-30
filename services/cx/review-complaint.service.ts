import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type ReviewScreening } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { isOpenComplaint } from "@/lib/cx/complaints";
import type { ComplaintSettings } from "@/lib/cx/complaint-settings";
import { checkReview, combineChecks, dishNamed, suggestPriority, type ReviewCheck } from "@/lib/cx/review-check";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseStructuredReviewComment } from "@/lib/review-comment";
import { endAlerts, raiseAlerts } from "./alert.service";
import { categoriesOf, logEvent, openComplaint, type Viewer } from "./complaint.service";
import { cxReady, requireCx } from "./ready";
import { guestContextId } from "./recognition.service";
import { geminiCheck } from "./review-ai";
import { readExperience } from "./settings.service";

type Db = Prisma.TransactionClient;
const LOCK_MS = 90_000;
const MAX_ATTEMPTS = 5;
const SYSTEM = { id: null, name: "Automatic review check" };
/** The rule-based check never needs more history than this in one pass. */
const SCAN_LIMIT = 1000;

const hashOf = (rating: number, comment: string | null) => createHash("sha256").update(`${rating}:${comment ?? ""}`).digest("hex").slice(0, 32);
const alertContext = (reviewId: string) => `review:${reviewId}`;

/** Queues a check in the same transaction as the review, so neither exists without the other. */
export async function queueScreening(tx: Db, review: { id: string; restaurantId: string; rating: number; comment: string | null }, guest: { guestKey: string; sessionId: string | null; guestName: string | null }) {
  const textHash = hashOf(review.rating, review.comment);
  await tx.reviewScreening.create({ data: { restaurantId: review.restaurantId, reviewId: review.id, textHash, ...guest } });
}

const REVIEW = {
  screening: true,
  order: {
    select: {
      id: true, orderNumber: true, orderType: true, guestName: true, guestEmail: true, customerId: true, diningSessionId: true, guestKey: true, tableId: true, createdAt: true,
      delivery: { select: { id: true, customerPhone: true } },
      items: { select: { id: true, nameSnapshot: true, menuItemId: true, kitchenStationId: true } },
    },
  },
  customer: { select: { id: true, name: true, phone: true, email: true } },
  table: { select: { id: true, number: true, zone: true } },
} satisfies Prisma.ReviewInclude;
type FullReview = Prisma.ReviewGetPayload<{ include: typeof REVIEW }>;

const wordsOf = (review: Pick<FullReview, "comment">) => parseStructuredReviewComment(review.comment);

async function localCheck(review: FullReview, settings: ComplaintSettings, categories: string[]): Promise<ReviewCheck> {
  const parsed = wordsOf(review);
  return checkReview(
    {
      rating: review.rating, text: parsed.writtenComment ?? "", food: parsed.foodRating, service: parsed.serviceRating,
      ambience: parsed.ambienceRating, value: parsed.valueRating, wouldRecommend: parsed.wouldRecommend,
    },
    { lowRating: settings.lowRatingThreshold, readText: settings.analyseReviewText && settings.localDetection, categories },
  );
}

/** Who wrote the review, only when they proved it or staff confirmed it. Typed details stay as contact text. */
async function authorOf(review: FullReview) {
  if (review.customer) return review.customer;
  const { screening, order } = review;
  const sessionId = order?.diningSessionId ?? screening?.sessionId;
  const guestKey = order?.guestKey ?? screening?.guestKey;
  const contexts = [
    ...(sessionId && guestKey ? [{ contextType: "GUEST", contextId: guestContextId(sessionId, guestKey) }] : []),
    ...(order ? [{ contextType: "ORDER", contextId: order.id }] : []),
  ];
  if (!contexts.length) return null;
  const known = await prisma.customerRecognition.findFirst({ where: { restaurantId: review.restaurantId, confidence: "CONFIRMED", customerId: { not: null }, OR: contexts } });
  return known ? prisma.customer.findUnique({ where: { id: known.customerId! }, select: { id: true, name: true, phone: true, email: true } }) : null;
}

async function relatedBooking(review: FullReview) {
  const sessionId = review.order?.diningSessionId ?? review.screening?.sessionId;
  if (!sessionId) return null;
  const visit = await prisma.customerRecognition.findFirst({ where: { restaurantId: review.restaurantId, sessionId, bookingId: { not: null } }, select: { bookingId: true } });
  return visit?.bookingId ?? null;
}

const complaintOf = (reviewId: string) => prisma.complaint.findUnique({ where: { reviewId }, select: { id: true, reference: true, status: true } });

/** Stores the one complaint a review can have. A second caller gets the first one's complaint. */
async function register(review: FullReview, check: Pick<ReviewCheck, "categories" | "title" | "priority" | "dish" | "method">, options: { onHold?: boolean; actor?: { id: string | null; name: string } } = {}) {
  const earlier = await complaintOf(review.id);
  if (earlier) return { ...earlier, created: false };
  const [author, bookingId] = await Promise.all([authorOf(review), relatedBooking(review)]);
  const { order, table, screening } = review;
  const said = wordsOf(review).writtenComment;
  const item = order ? dishNamed(`${said ?? ""} ${check.dish ?? ""}`, order.items.map((i) => ({ ...i, name: i.nameSnapshot }))) : null;
  const [category, ...others] = check.categories;
  try {
    const created = await openComplaint(review.restaurantId, {
      reviewId: review.id, reviewRating: review.rating, detectedBy: options.actor?.id ? "STAFF" : check.method, alsoCategories: others,
      title: check.title.slice(0, 140), category, priority: check.priority, source: "GUEST_REVIEW",
      description: said ?? `Rated ${review.rating} of 5 without a written comment.`,
      customerId: author?.id ?? null, identityVerified: !!author,
      contactName: author?.name ?? order?.guestName ?? screening?.guestName ?? null,
      contactPhone: author?.phone ?? order?.delivery?.customerPhone ?? null, contactEmail: author?.email ?? order?.guestEmail ?? null,
      guestKey: order?.guestKey ?? screening?.guestKey ?? null, sessionId: order?.diningSessionId ?? screening?.sessionId ?? null,
      tableId: order?.tableId ?? table?.id ?? null, zone: table?.zone ?? null, orderId: order?.id ?? null, deliveryId: order?.delivery?.id ?? null, bookingId,
      menuItemId: item?.menuItemId ?? null, dishName: item?.nameSnapshot ?? null, stationId: item?.kitchenStationId ?? null,
      createdAt: review.createdAt, onHold: options.onHold ?? false, createdById: options.actor?.id ?? null,
    }, options.actor ?? SYSTEM);
    return { id: created.id, reference: created.reference, status: created.status, created: true };
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const winner = await complaintOf(review.id);
    if (!winner) throw error;
    return { ...winner, created: false };
  }
}

/** Takes the check for this worker alone, for a limited time. */
async function claim(reviewId: string) {
  const now = new Date();
  const { count } = await prisma.reviewScreening.updateMany({
    where: { reviewId, status: "PENDING", attempts: { lt: MAX_ATTEMPTS }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { attempts: { increment: 1 }, lockedUntil: new Date(now.getTime() + LOCK_MS) },
  });
  return count === 1;
}

/** Checks one queued review and acts on the result. Safe to repeat, and safe on several servers at once. */
export async function screenReview(reviewId: string): Promise<string | null> {
  if (!(await cxReady()) || !(await claim(reviewId))) return null;
  const review = await prisma.review.findUniqueOrThrow({ where: { id: reviewId }, include: REVIEW });
  const { restaurantId } = review;
  const { complaints: settings } = await readExperience(restaurantId);
  const readHash = review.screening!.textHash;
  const finish = async (status: string, check?: ReviewCheck) => {
    // An edit that arrived during the check stays queued for another one.
    await prisma.reviewScreening.updateMany({
      where: { reviewId, status: "PENDING", textHash: readHash },
      data: {
        status, lockedUntil: null,
        ...(check && { method: check.method, confidence: check.confidence, categories: check.categories, title: check.title, summary: check.summary, priority: check.priority, dishName: check.dish }),
      },
    });
    return status;
  };
  if (!settings.enabled || !settings.detectFromReviews) return finish("UNSCREENED");

  const categories = (await categoriesOf(restaurantId)).flatMap((g) => g.items);
  const local = await localCheck(review, settings, categories);
  const { writtenComment } = wordsOf(review);
  const ai = settings.geminiAssist && settings.analyseReviewText && writtenComment
    ? await geminiCheck(restaurantId, { rating: review.rating, text: writtenComment, names: [review.customer?.name, review.order?.guestName, review.screening!.guestName], categories })
    : null;
  const check = combineChecks(local, ai);

  if (check.verdict === "COMPLAINT" && settings.createFromReviews) {
    await register(review, check);
    return finish("REGISTERED", check);
  }
  if (check.verdict === "NORMAL" || (check.verdict === "UNSURE" && !settings.reviewQueueEnabled)) return finish("NORMAL", check);
  await raiseAlerts(restaurantId, [{
    key: `review:${reviewId}:${readHash}`, audience: ["OWNER", "MANAGEMENT"], contextId: alertContext(reviewId), href: `/dashboard/reviews?check=${reviewId}`,
    title: "A review may contain a complaint", message: `${review.rating} of 5: ${(writtenComment ?? "No comment").slice(0, 120)}`,
  }]);
  return finish("NEEDS_REVIEW", check);
}

/** Runs a check without letting a failure reach the caller. The review stays queued and is tried again. */
export const screenReviewSafely = (reviewId: string) =>
  screenReview(reviewId).catch((error: unknown) => {
    console.error("[REVIEW_CHECK]", error instanceof Error ? error.name : "unknown");
    return null;
  });

/** Picks up checks that were interrupted. */
export async function runQueuedScreenings(restaurantId: string) {
  if (!(await cxReady())) return 0;
  const queued = await prisma.reviewScreening.findMany({
    where: { restaurantId, status: "PENDING", attempts: { lt: MAX_ATTEMPTS }, createdAt: { lt: new Date(Date.now() - 20_000) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 25, select: { reviewId: true },
  });
  for (const { reviewId } of queued) await screenReviewSafely(reviewId);
  return queued.length;
}

/** After an edit: an existing complaint is kept and flagged, anything else is checked afresh. */
export async function reviewEdited(tx: Db, review: { id: string; restaurantId: string; rating: number; comment: string | null }) {
  const textHash = hashOf(review.rating, review.comment);
  const before = await tx.reviewScreening.findUnique({ where: { reviewId: review.id } });
  if (!before || before.textHash === textHash) return;
  const complaint = await tx.complaint.findUnique({ where: { reviewId: review.id } });
  await tx.reviewScreening.update({
    where: { reviewId: review.id },
    data: complaint ? { textHash, reassess: true } : { textHash, status: "PENDING", attempts: 0, lockedUntil: null, decidedAt: null, decidedBy: null },
  });
  if (complaint) {
    await logEvent(tx, complaint, { id: null, name: "Guest" }, "REVIEW_EDITED", `The guest changed the review to ${review.rating} of 5: ${wordsOf(review).writtenComment ?? "no comment"}`);
  }
}

async function findReview(restaurantId: string, id: string) {
  await requireCx();
  const review = await prisma.review.findFirst({ where: { id, restaurantId }, include: REVIEW });
  if (!review) throw new NotFoundError("Review not found.");
  return review;
}

export interface ReviewDecision {
  action: "convert" | "dismiss" | "reassessed";
  category?: string;
  title?: string;
  priority?: string;
}

/** A manager's answer to "is this a complaint?". */
export async function decideReview(viewer: Viewer, reviewId: string, input: ReviewDecision) {
  const { restaurantId } = viewer;
  const review = await findReview(restaurantId, reviewId);
  const save = (data: Prisma.ReviewScreeningUncheckedUpdateInput) => {
    const decided = { ...data, decidedBy: viewer.name, decidedAt: new Date(), lockedUntil: null };
    return prisma.reviewScreening.upsert({
      where: { reviewId }, update: decided,
      create: { ...(decided as Prisma.ReviewScreeningUncheckedCreateInput), restaurantId, reviewId, textHash: hashOf(review.rating, review.comment) },
    });
  };
  await endAlerts(restaurantId, { contextId: alertContext(reviewId) });
  if (input.action === "reassessed") {
    await save({ reassess: false });
    return null;
  }
  const existing = await complaintOf(reviewId);
  if (input.action === "dismiss") {
    if (existing) throw new ConflictError(`This review already has complaint ${existing.reference}. Close that complaint instead.`);
    await save({ status: "DISMISSED", method: "STAFF" });
    await recordStaffActivitySafe(prisma, { restaurantId, userId: viewer.userId, action: "Marked a review as not a complaint", entityType: "Review", entityId: reviewId });
    return null;
  }
  const { complaints: settings } = await readExperience(restaurantId);
  const names = (await categoriesOf(restaurantId)).flatMap((g) => g.items);
  const local = await localCheck(review, { ...settings, analyseReviewText: true, localDetection: true }, names);
  const stored = (review.screening?.categories as string[] | undefined) ?? [];
  const suggested = stored.length ? stored : local.categories.length ? local.categories : [names.includes("Other complaints") ? "Other complaints" : names[0]];
  const categories = input.category ? [input.category, ...suggested.filter((c) => c !== input.category)] : suggested;
  const complaint = await register(
    review,
    { categories, method: "LOCAL", dish: review.screening?.dishName ?? null, title: input.title?.trim() || review.screening?.title || categories[0], priority: (input.priority as ReviewCheck["priority"]) ?? suggestPriority(categories, review.rating) },
    { actor: { id: viewer.userId, name: viewer.name } },
  );
  await save({ status: "REGISTERED", method: "STAFF", categories });
  return complaint;
}

export interface ReviewState {
  state: "NORMAL" | "DETECTED" | "NEEDS_REVIEW" | "REGISTERED" | "RESOLVED" | "PENDING" | "UNCHECKED" | "DISMISSED";
  categories: string[];
  confidence: number;
  reassess: boolean;
  complaint: { id: string; reference: string } | null;
  orderNumber: string | null;
  customerId: string | null;
}

function stateOf(screening: ReviewScreening | null | undefined, complaint: { status: string } | undefined): ReviewState["state"] {
  if (complaint) return isOpenComplaint(complaint.status) ? "REGISTERED" : "RESOLVED";
  switch (screening?.status) {
    case "PENDING": return "PENDING";
    case "DISMISSED": return "DISMISSED";
    case "NORMAL": return "NORMAL";
    case "NEEDS_REVIEW": return (screening.categories as string[]).length && screening.confidence >= 70 ? "DETECTED" : "NEEDS_REVIEW";
    default: return "UNCHECKED";
  }
}

/** What staff see beside each review. Never part of a public review page. */
export async function reviewStates(restaurantId: string, reviewIds: string[]): Promise<Record<string, ReviewState>> {
  if (!(await cxReady()) || !reviewIds.length) return {};
  const [reviews, complaints] = await Promise.all([
    prisma.review.findMany({ where: { restaurantId, id: { in: reviewIds } }, select: { id: true, customerId: true, screening: true, order: { select: { orderNumber: true } } } }),
    prisma.complaint.findMany({ where: { restaurantId, reviewId: { in: reviewIds } }, select: { id: true, reference: true, status: true, reviewId: true } }),
  ]);
  return Object.fromEntries(reviews.map((review) => {
    const complaint = complaints.find((c) => c.reviewId === review.id);
    return [review.id, {
      state: stateOf(review.screening, complaint), categories: (review.screening?.categories as string[] | undefined) ?? [], confidence: review.screening?.confidence ?? 0,
      reassess: review.screening?.reassess ?? false, complaint: complaint ? { id: complaint.id, reference: complaint.reference } : null,
      orderNumber: review.order?.orderNumber ?? null, customerId: review.customerId,
    }];
  }));
}

/**
 * Looks through earlier reviews without changing anything. Every review lands in exactly
 * one group, so the numbers always add up. Uses only the free rule-based check.
 */
export async function scanReviews(restaurantId: string) {
  await requireCx();
  const { complaints: settings } = await readExperience(restaurantId);
  const names = (await categoriesOf(restaurantId)).flatMap((g) => g.items);
  const [reviews, complaints, total] = await Promise.all([
    prisma.review.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: SCAN_LIMIT, include: REVIEW }),
    prisma.complaint.findMany({ where: { restaurantId, reviewId: { not: null } }, select: { reviewId: true } }),
    prisma.review.count({ where: { restaurantId } }),
  ]);
  const registered = new Set(complaints.map((c) => c.reviewId));
  const counts = { scanned: reviews.length, potential: 0, registered: 0, available: 0, needsReview: 0, dismissed: 0, normal: 0, notScanned: total - reviews.length };
  const found = [];
  for (const review of reviews) {
    if (registered.has(review.id)) {
      counts.registered++;
      counts.potential++;
      continue;
    }
    if (review.screening?.status === "DISMISSED") {
      counts.dismissed++;
      continue;
    }
    const check = await localCheck(review, { ...settings, analyseReviewText: true, localDetection: true }, names);
    if (check.verdict === "NORMAL") {
      counts.normal++;
      continue;
    }
    const certain = check.verdict === "COMPLAINT";
    if (certain) {
      counts.available++;
      counts.potential++;
    } else counts.needsReview++;
    found.push({
      id: review.id, certain, rating: review.rating, text: wordsOf(review).writtenComment, createdAt: review.createdAt.toISOString(),
      categories: check.categories, priority: check.priority, title: check.title, orderNumber: review.order?.orderNumber ?? null, tableNumber: review.table?.number ?? null,
    });
  }
  return { counts, found };
}

/** Registers chosen earlier reviews as held complaints: no alerts, deadlines or customer flags until activated. */
export async function importReviews(viewer: Viewer, reviewIds: string[]) {
  await requireCx();
  const { restaurantId } = viewer;
  const { complaints: settings } = await readExperience(restaurantId);
  const names = (await categoriesOf(restaurantId)).flatMap((g) => g.items);
  const reviews = await prisma.review.findMany({ where: { restaurantId, id: { in: reviewIds } }, include: REVIEW });
  let imported = 0;
  for (const review of reviews) {
    const check = await localCheck(review, { ...settings, analyseReviewText: true, localDetection: true }, names);
    const categories = check.categories.length ? check.categories : [names.includes("Other complaints") ? "Other complaints" : names[0]];
    const result = await register(review, { ...check, categories, title: check.categories.length ? check.title : categories[0] }, { onHold: true, actor: { id: viewer.userId, name: viewer.name } });
    if (result.created) imported++;
    const data = { status: "REGISTERED", method: check.method, confidence: check.confidence, categories, decidedBy: viewer.name, decidedAt: new Date() };
    await prisma.reviewScreening.upsert({ where: { reviewId: review.id }, update: data, create: { ...data, restaurantId, reviewId: review.id, textHash: hashOf(review.rating, review.comment) } });
    await endAlerts(restaurantId, { contextId: alertContext(review.id) });
  }
  await recordStaffActivitySafe(prisma, { restaurantId, userId: viewer.userId, action: `Imported ${imported} earlier reviews as complaints`, entityType: "Review", entityId: restaurantId });
  return { imported, skipped: reviewIds.length - imported };
}

/** The state of the latest reviews, and those waiting for a manager's decision. */
export async function reviewBoard(restaurantId: string) {
  const [latest, waiting, groups] = await Promise.all([
    prisma.review.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 150, select: { id: true } }),
    prisma.review.findMany({
      where: { restaurantId, screening: { OR: [{ status: "NEEDS_REVIEW" }, { reassess: true }] } }, orderBy: { createdAt: "desc" }, take: 50, include: REVIEW,
    }),
    categoriesOf(restaurantId),
  ]);
  const states = await reviewStates(restaurantId, [...new Set([...latest, ...waiting].map((r) => r.id))]);
  return {
    states, categories: groups,
    waiting: waiting.map((r) => ({
      id: r.id, rating: r.rating, text: wordsOf(r).writtenComment, createdAt: r.createdAt.toISOString(), name: r.customer?.name ?? r.order?.guestName ?? r.screening?.guestName ?? null,
      title: r.screening?.title ?? null, priority: r.screening?.priority ?? null, ...states[r.id],
    })),
  };
}
