import assert from "node:assert/strict";
import { test } from "node:test";
import { readLines } from "@/lib/ai/lines";

const streamOf = (bytes: Uint8Array, size: number) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
      controller.close();
    },
  });

const collect = async (text: string, size: number) => {
  const lines: unknown[] = [];
  await readLines(streamOf(new TextEncoder().encode(text), size), (line) => lines.push(line));
  return lines;
};

test("values survive being cut anywhere, including inside an Urdu letter", async () => {
  const sent = [{ type: "text", text: "آج کی سیل" }, { type: "text", text: "line\nbreak" }, { type: "done" }];
  const body = sent.map((line) => JSON.stringify(line)).join("\n") + "\n";
  for (const size of [1, 2, 3, 7, 1000]) assert.deepEqual(await collect(body, size), sent, `pieces of ${size}`);
});

test("a last line without a line break still counts, and empty lines do not", async () => {
  assert.deepEqual(await collect('{"a":1}\n\n{"b":2}', 4), [{ a: 1 }, { b: 2 }]);
  assert.deepEqual(await collect("", 4), []);
});

test("a broken line is reported, not ignored", async () => {
  await assert.rejects(collect('{"a":1}\n{"b":', 3), SyntaxError);
});
