import "server-only";
import { prisma } from "@/lib/prisma";

const AT_ONCE = 3;

interface Options {
  /** Kept below the time limit of the cron route, so that the run ends itself and can report what is left. */
  budgetMs: number;
}

/**
 * Runs scheduled work for every active restaurant, a few at a time. One restaurant's failure never stops the others.
 * The starting point changes with each run: when time runs out, it is not always the same restaurants that wait.
 */
export async function eachRestaurant(job: string, work: (restaurant: { id: string; timezone: string }) => Promise<void>, { budgetMs }: Options) {
  const all = await prisma.restaurant.findMany({ where: { isActive: true }, select: { id: true, timezone: true }, orderBy: { id: "asc" } });
  const first = Math.floor(Math.random() * all.length);
  const waiting = [...all.slice(first), ...all.slice(0, first)];
  const until = Date.now() + budgetMs;
  let done = 0;
  let failed = 0;

  const worker = async () => {
    while (waiting.length && Date.now() < until) {
      const restaurant = waiting.shift()!;
      try {
        await work(restaurant);
        done++;
      } catch (error) {
        failed++;
        console.error(`[${job}]`, restaurant.id, error instanceof Error ? error.message : "unknown");
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (waiting.length) console.warn(`[${job}] Out of time.`, waiting.length, "restaurants wait for the next run.");
  return { restaurants: all.length, done, failed, waiting: waiting.length };
}
