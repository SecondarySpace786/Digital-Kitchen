import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit } from "@/lib/rate-limit";

test("a limit ends when its time is over, in any database timezone", async () => {
  const [{ name, before }] = await prisma.$queryRaw<{ name: string; before: string }[]>`SELECT current_database() AS name, current_setting('TimeZone') AS before`;
  const use = (zone: string) => prisma.$executeRawUnsafe(`ALTER DATABASE "${name}" SET timezone = '${zone}'`);
  after(async () => { await use(before); await prisma.$disconnect(); });
  for (const zone of ["UTC", "Asia/Karachi", "America/New_York"]) {
    await use(zone);
    await prisma.$disconnect();
    const key = randomUUID();
    await assertSharedLimit(key, 1, 1_500);
    await assert.rejects(assertSharedLimit(key, 1, 1_500), /Too many/, zone);
    await new Promise((done) => setTimeout(done, 1_700));
    await assertSharedLimit(key, 1, 1_500);
  }
});
