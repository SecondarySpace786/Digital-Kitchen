import test from "node:test";
import assert from "node:assert/strict";
import { nextSending, NOT_SENDING, withoutOrdered } from "../lib/cx/unconfirmed-send";

test("the same cart keeps its id, a changed cart gets a new one and remembers the unanswered one", () => {
  let n = 0;
  const id = () => `id-${++n}`;
  const first = nextSending(NOT_SENDING, "burger", id);
  assert.deepEqual(nextSending(first, "burger", id), first);
  const second = nextSending(first, "burger and tea", id);
  assert.deepEqual(second, { id: "id-2", content: "burger and tea", earlier: ["id-1"] });
  let many = second;
  for (let i = 0; i < 9; i++) many = nextSending(many, `c${i}`, id);
  assert.equal(many.earlier.length, 5);
  assert.deepEqual(nextSending({ id: "old", content: "x" }, "y", id).earlier, ["old"], "what an older version of the page stored still works");
});

test("only what the earlier order holds leaves the cart", () => {
  const line = (menuItemId: string, quantity: number, more = {}) => ({ menuItemId, quantity, modifierIds: [] as string[], variantId: null, notes: "", ...more });
  const cart = [line("burger", 3), line("tea", 1), line("burger", 1, { modifierIds: ["b", "a"] })];
  const ordered = [line("burger", 2, { notes: null }), line("burger", 1, { modifierIds: ["a", "b"] })];
  assert.deepEqual(withoutOrdered(cart, ordered).map((l) => [l.menuItemId, l.quantity]), [["burger", 1], ["tea", 1]]);
  assert.deepEqual(withoutOrdered(cart, []), cart);
});
