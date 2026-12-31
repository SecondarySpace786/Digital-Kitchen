import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { SIM_LIMITS, SIM_SPEEDS } from "@/lib/demo/config";
import { prisma } from "@/lib/prisma";
import { deliveryReady } from "@/services/delivery/ready";
import { moveRiders } from "./deliveries";
import { demoEnv, randomEvent, type DemoEvent } from "./events";
import { claimLease, releaseLease, withLease } from "./lease";

export const simulationSchema = z.object({
  speed: z.enum(["slow", "normal", "busy", "rush", "custom"]).default("normal"),
  intervalMs: z.number().int().min(SIM_LIMITS.minIntervalMs).max(SIM_LIMITS.maxIntervalMs).optional(),
  maxEvents: z.number().int().min(1).max(SIM_LIMITS.maxEvents).default(100),
  deliveriesOnly: z.boolean().default(false),
  minutes: z.number().int().min(1).max(SIM_LIMITS.maxMinutes).default(15),
});

const LOG_LIMIT = 50;

export async function appendLog(restaurantId: string, events: DemoEvent[]) {
  const { simLog } = await prisma.demoWorkspace.findUniqueOrThrow({ where: { restaurantId }, select: { simLog: true } });
  const at = new Date().toISOString();
  const log = [...events.map((e) => ({ at, ...e })).reverse(), ...(simLog as object[])].slice(0, LOG_LIMIT);
  await prisma.demoWorkspace.update({ where: { restaurantId }, data: { simLog: log as Prisma.InputJsonValue } });
}

export async function startSimulation(restaurantId: string, options: z.infer<typeof simulationSchema>) {
  const intervalMs = options.speed === "custom" ? (options.intervalMs ?? SIM_SPEEDS.normal) : SIM_SPEEDS[options.speed];
  if (await deliveryReady()) {
    const { deliveriesOnly } = options;
    await prisma.demoRides.upsert({ where: { restaurantId }, create: { restaurantId, deliveriesOnly }, update: { deliveriesOnly } });
  }
  await prisma.demoWorkspace.update({
    where: { restaurantId },
    data: {
      simStatus: "RUNNING",
      simInterval: intervalMs,
      simMaxEvents: options.maxEvents,
      simEvents: 0,
      simEndsAt: new Date(Date.now() + options.minutes * 60_000),
      nextTickAt: new Date(),
    },
  });
}

/** Pause or stop. Returns only once no step is in flight, so nothing is written afterwards. */
export async function haltSimulation(restaurantId: string, status: "PAUSED" | "STOPPED") {
  await prisma.demoWorkspace.update({ where: { restaurantId }, data: { simStatus: status } });
  await withLease(restaurantId, async () => {});
}

export async function resumeSimulation(restaurantId: string) {
  await prisma.demoWorkspace.updateMany({ where: { restaurantId, simStatus: "PAUSED" }, data: { simStatus: "RUNNING", nextTickAt: new Date() } });
}

/**
 * Runs the next step if one is due. Any number of tabs or servers may call this:
 * the database lets exactly one of them claim each step. No server timer exists,
 * so the simulation advances only while a browser keeps calling.
 */
export async function tickSimulation(restaurantId: string) {
  const workspace = await prisma.demoWorkspace.findUniqueOrThrow({ where: { restaurantId } });
  if (workspace.simStatus !== "RUNNING") return { ran: false, status: workspace.simStatus };

  const expired = workspace.simEvents >= workspace.simMaxEvents || (workspace.simEndsAt && workspace.simEndsAt < new Date());
  if (expired) {
    await prisma.demoWorkspace.update({ where: { restaurantId }, data: { simStatus: "STOPPED" } });
    return { ran: false, status: "STOPPED" };
  }

  const claimed = await claimLease(
    restaurantId,
    60_000,
    { nextTickAt: new Date(Date.now() + workspace.simInterval) },
    { simStatus: "RUNNING", nextTickAt: { lte: new Date() } }
  );
  if (!claimed) return { ran: false, status: "RUNNING" };

  try {
    const env = await demoEnv(restaurantId);
    const trips = await deliveryReady();
    const only = trips && !!(await prisma.demoRides.findUnique({ where: { restaurantId } }))?.deliveriesOnly;
    if (trips) await moveRiders(env);
    const event = await randomEvent(env, only);
    if (event) {
      await prisma.demoWorkspace.update({ where: { restaurantId }, data: { simEvents: { increment: 1 } } });
      await appendLog(restaurantId, [event]);
    }
    return { ran: !!event, status: "RUNNING", event };
  } finally {
    await releaseLease(restaurantId);
  }
}

/** "Generate additional records": plays a burst of events through the real services. */
export async function runBurst(restaurantId: string, count: number) {
  return withLease(restaurantId, async () => {
    const env = await demoEnv(restaurantId);
    const events: DemoEvent[] = [];
    for (let i = 0; i < count; i++) {
      const event = await randomEvent(env);
      if (event) events.push(event);
    }
    await appendLog(restaurantId, events.slice(-LOG_LIMIT));
    return events.length;
  });
}
