import assert from "node:assert/strict";
import { test } from "node:test";
import { createResetToken, readResetToken } from "@/lib/reset-token";
import { matchState } from "@/lib/secret-match";

process.env.AUTH_SECRET = "unit-test-secret";

test("a reset link works only while the password is unchanged", () => {
  const read = readResetToken(createResetToken("user1", "old-hash"));
  assert.equal(read?.userId, "user1");
  assert.ok(read?.matches("old-hash"));
  assert.ok(!read?.matches("new-hash"));
});

test("a reset link expires and cannot be moved to another account", () => {
  assert.equal(readResetToken(createResetToken("user1", "hash", Date.now() - 31 * 60_000)), null);
  const moved = createResetToken("user1", "hash").replace("user1", "user2");
  assert.ok(!readResetToken(moved)?.matches("hash"));
});

test("confirmation is judged only once typed, and is case-sensitive", () => {
  assert.equal(matchState("Secret12", ""), "idle");
  assert.equal(matchState("Secret12", "secret12"), "mismatch");
  assert.equal(matchState("Secret12", "Secret12"), "match");
  assert.equal(matchState("", "1"), "mismatch");
});
