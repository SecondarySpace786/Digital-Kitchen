import "server-only";
import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { REQUEST_KEY_HEADER } from "@/lib/request-key";
import { tableCheck } from "@/lib/table-check";

const store = tableCheck(["RequestKey"], "prisma/phase09_5.sql", "PERFORMANCE_SETUP_NEEDED");
/** Longer than any request may run, so an older unfinished one has certainly died. */
const STUCK_MS = 5 * 60_000;
const WAIT_MS = 10_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const unsure = () =>
  new AppError("The first attempt may already have been saved. Check the list before you try again.", 409, "RESULT_UNKNOWN");

/** Waits for the first copy of a request and gives its answer. */
async function answerOfFirst(id: string) {
  for (const until = Date.now() + WAIT_MS; ; await sleep(250)) {
    const first = await prisma.requestKey.findUnique({ where: { id } });
    if (!first) throw new AppError("That did not go through. Please try again.", 409, "FIRST_ATTEMPT_FAILED");
    if (first.status === "DONE") return NextResponse.json(first.reply, { headers: { "Idempotent-Replay": "true" } });
    if (first.status === "UNSURE" || Date.now() - first.createdAt.getTime() > STUCK_MS) throw unsure();
    if (Date.now() > until) throw new AppError("This is still being saved. Please wait a moment.", 409, "STILL_SAVING");
  }
}

/**
 * Runs a write once per request key. A repeat, such as a retry after a lost reply, gets the first answer
 * instead of a second payment. Requests without a key run as before.
 */
export async function once(owner: { userId: string }, request: Request, work: () => Promise<unknown>, status = 200) {
  const key = request.headers.get(REQUEST_KEY_HEADER)?.trim().slice(0, 64);
  if (!key || key.length < 16 || !(await store.isReady())) return NextResponse.json((await work()) ?? { ok: true }, { status });

  const id = `${owner.userId}:${new URL(request.url).pathname}:${key}`;
  const { count } = await prisma.requestKey.createMany({ data: [{ id }], skipDuplicates: true });
  if (count === 0) return answerOfFirst(id);

  let reply: unknown;
  try {
    reply = (await work()) ?? { ok: true };
  } catch (error) {
    const refused = (error instanceof AppError && error.statusCode < 500) || (error instanceof Error && error.name === "ZodError");
    // A refused request changed nothing and may be sent again. After a crash nobody knows.
    await (refused
      ? prisma.requestKey.deleteMany({ where: { id } })
      : prisma.requestKey.updateMany({ where: { id }, data: { status: "UNSURE" } })
    ).catch(() => undefined);
    throw error;
  }
  const answer = JSON.parse(JSON.stringify(reply));
  // The work is saved; failing to note it must not turn the answer into an error.
  await prisma.requestKey
    .updateMany({ where: { id }, data: { status: "DONE", reply: answer } })
    .catch((error) => console.error("[REQUEST_KEY]", error instanceof Error ? error.message : error));
  return NextResponse.json(answer, { status });
}
