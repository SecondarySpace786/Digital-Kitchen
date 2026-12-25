import assert from "node:assert/strict";
import { test } from "node:test";
import { getEmailError, resolveEmail } from "@/lib/email-address";

test("completes a bare username and keeps full addresses", () => {
  assert.equal(resolveEmail("  abdulrehman "), "abdulrehman@gmail.com");
  assert.equal(resolveEmail("customer@yahoo.com"), "customer@yahoo.com");
  assert.equal(resolveEmail("a@gmail.com"), "a@gmail.com");
  assert.equal(resolveEmail("   "), "");
});

test("validates required and optional values", () => {
  assert.equal(getEmailError(""), null);
  assert.ok(getEmailError("", true));
  for (const ok of ["abdul", "x@outlook.com", "x@hotmail.co.uk", "a.b+c@my-cafe.pk"]) {
    assert.equal(getEmailError(ok), null, ok);
  }
  for (const bad of ["@gmail.com", "gmail.com", "a@b", "a b", "a@@b.com", "name@"]) {
    assert.ok(getEmailError(bad), bad);
  }
});
