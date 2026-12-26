import assert from "node:assert/strict";
import { test } from "node:test";
import { toListenerUrl } from "@/lib/realtime/change-feed";

const base = "postgresql://user:p%40ss@ep-x-pooler.neon.tech/db";

test("uses the direct host instead of the pooler", () => {
  assert.equal(toListenerUrl(base), "postgresql://user:p%40ss@ep-x.neon.tech/db");
});

test("spells out full certificate verification", () => {
  for (const mode of ["prefer", "require", "verify-ca"]) {
    assert.match(
      toListenerUrl(`${base}?sslmode=${mode}&channel_binding=require`),
      /\?sslmode=verify-full&channel_binding=require$/
    );
  }
});

test("leaves other SSL choices alone", () => {
  for (const query of ["sslmode=disable", "sslmode=verify-full", "uselibpqcompat=true&sslmode=require"]) {
    assert.ok(toListenerUrl(`${base}?${query}`).endsWith(`?${query}`));
  }
});
