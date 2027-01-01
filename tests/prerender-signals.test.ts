import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { DynamicServerError } from "next/dist/client/components/hooks-server-context";
import { unstable_rethrow } from "next/dist/client/components/unstable-rethrow";
import { makeDynamicHangingPromise } from "next/dist/server/dynamic-rendering-utils";
import { BailoutToCSRError } from "next/dist/shared/lib/lazy-dynamic/bailout-to-csr";
import { handleApiError, NotFoundError } from "@/lib/errors";

const withDigest = (digest: string) => Object.assign(new Error("internal signal"), { digest });
const caught = async (promise: Promise<unknown>) => promise.then(() => assert.fail("should reject"), (error: unknown) => error);

test("signals that Next.js throws for itself pass through the API error handler", async () => {
  const signals = {
    "finished prerender": await caught(makeDynamicHangingPromise(AbortSignal.abort(), "/api/example", "`headers()`")),
    "dynamic route": new DynamicServerError("cookies"),
    "client-only rendering": new BailoutToCSRError("window"),
    redirect: withDigest("NEXT_REDIRECT;replace;/login;307;"),
    "not found": withDigest("NEXT_HTTP_ERROR_FALLBACK;404"),
  };
  for (const [name, error] of Object.entries(signals)) {
    assert.throws(() => unstable_rethrow(error), (thrown) => thrown === error, `Next.js no longer treats this as its own: ${name}`);
    assert.throws(() => handleApiError(error), (thrown) => thrown === error, name);
  }
});

test("real faults still become a JSON answer", async () => {
  assert.equal(handleApiError(new NotFoundError()).status, 404);
  const original = console.error;
  const logged: unknown[] = [];
  console.error = (...line) => logged.push(line);
  try {
    for (const error of [new Error("broken"), withDigest("1234567890")]) {
      const response = handleApiError(error);
      assert.equal(response.status, 500);
      assert.equal((await response.json()).error.code, "INTERNAL_ERROR");
    }
  } finally {
    console.error = original;
  }
  assert.equal(logged.length, 2);
});

/** Reads no data, and has to be built so that it also works while the database does not. */
const BUILT_ON_PURPOSE = path.join("sw.js", "route.ts");

/** The build runs every route file that has GET as its only method, so those must wait for a real request first. */
test("routes that only have GET wait for a request", () => {
  const app = path.join(process.cwd(), "app");
  const unsafe = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "route.ts" && file !== BUILT_ON_PURPOSE)
    .filter((file) => {
      const source = readFileSync(path.join(app, file), "utf8");
      const exports = (methods: string) => new RegExp(`export (async function|const) (${methods})\\b`).test(source);
      return exports("GET") && !exports("POST|PUT|PATCH|DELETE|OPTIONS") && !/await connection\(\)|= route(<[^>]*>)?\(|marketingRoute\(/.test(source);
    });
  assert.deepEqual(unsafe, []);
});
