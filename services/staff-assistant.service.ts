import "server-only";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { can, canVisit } from "@/lib/access";
import { notHeld } from "@/services/delivery/kitchen-gate";
import { prisma } from "@/lib/prisma";
import { getRoleLandingRoute, ROLE_LABELS } from "@/lib/rbac";
import { cookStationIds, orderScope, stationItemScope, tableScope } from "@/lib/scope";
import type { TenantSession } from "@/types";

type Viewer = TenantSession & { restaurantId: string };
type Language = "en" | "ur" | "roman";

function detectLanguage(question: string): Language {
  if (/[\u0600-\u06FF]/.test(question)) return "ur";
  return /\b(kya|hai|hain|kitne|kitni|mera|meri|mere|kaam|batao|dikhao|abhi)\b/i.test(question)
    ? "roman"
    : "en";
}

const COPY: Record<Language, { intro: string; idle: string }> = {
  en: {
    intro: "Here is your current work. I can only share what your role can access.",
    idle: "Nothing is waiting for you right now.",
  },
  ur: {
    intro: "یہ آپ کا موجودہ کام ہے۔ میں صرف وہی معلومات دے سکتا ہوں جو آپ کے کردار کے لیے مجاز ہیں۔",
    idle: "اس وقت آپ کے لیے کوئی کام باقی نہیں۔",
  },
  roman: {
    intro: "Yeh aapka mojooda kaam hai. Main sirf wohi bata sakta hoon jo aapke role ko allowed hai.",
    idle: "Abhi aapke liye koi kaam pending nahi.",
  },
};

/** Counts of the viewer's own queue, each gated by the permission behind it. */
async function ownWork(viewer: Viewer) {
  const { restaurantId } = viewer;
  const items = stationItemScope(cookStationIds(viewer));
  const orders = async (status: ("APPROVED" | "PREPARING" | "READY")[]) =>
    prisma.order.count({
      where: { restaurantId, status: { in: status }, ...(await notHeld()), items: { some: items }, ...orderScope(viewer) },
    });

  const queues: [boolean, string, () => Promise<number>][] = [
    [can(viewer, "kitchen.cook"), "Tickets to cook", () => orders(["APPROVED", "PREPARING"])],
    [can(viewer, "orders.serve"), "Ready to serve", () => orders(["READY"])],
    [
      can(viewer, "orders.serve"),
      "Guest requests",
      () =>
        prisma.serviceRequest.count({
          where: { restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] }, table: tableScope(viewer), ...REAL_REQUEST },
        }),
    ],
    [
      can(viewer, "tables.clean"),
      "Tables to clean",
      () => prisma.table.count({ where: { restaurantId, isActive: true, status: "NEEDS_CLEANING" } }),
    ],
    [
      can(viewer, "reservations.view"),
      "Guests waiting",
      () => prisma.tableBooking.count({ where: { restaurantId, status: "WAITING" } }),
    ],
    [
      can(viewer, "delivery.rider_only") && !!viewer.riderCode,
      "My deliveries",
      () =>
        prisma.delivery.count({
          where: {
            restaurantId,
            rider: { riderCode: viewer.riderCode! },
            status: { in: ["ASSIGNED", "PICKED_UP", "ON_THE_WAY"] },
          },
        }),
    ],
  ];

  return Promise.all(
    queues
      .filter(([allowed]) => allowed)
      .map(async ([, label, count]) => ({ label, value: String(await count()) }))
  );
}

/** Assistant answer for staff without access to restaurant-wide reports. */
export async function answerFromOwnWork(viewer: Viewer, question: string) {
  const metrics = await ownWork(viewer);
  const copy = COPY[detectLanguage(question)];
  const home = getRoleLandingRoute(viewer.role);
  return {
    reply: metrics.some((m) => m.value !== "0") ? copy.intro : copy.idle,
    metrics,
    details: [],
    action: canVisit(viewer, home)
      ? { label: `Open ${ROLE_LABELS[viewer.role]} workspace`, href: home }
      : undefined,
  };
}
