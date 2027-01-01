import test from "node:test";
import assert from "node:assert/strict";
import {
  formatOrderLocation,
  generateLocalOrderNumber,
  generatePublicOrderNumber,
  generateUniqueOrderNumber,
  isValidPublicOrderNumber,
  LOCAL_ORDER_NUMBER_RE,
  normalizeOrderSearchQuery,
  PUBLIC_ORDER_NUMBER_RE,
} from "../lib/order-number";

test("generatePublicOrderNumber strictly matches ^ORD-[1-9][0-9]{5}$", () => {
  for (let i = 0; i < 50; i++) {
    const code = generatePublicOrderNumber();
    assert.match(code, PUBLIC_ORDER_NUMBER_RE);
    assert.equal(isValidPublicOrderNumber(code), true);
  }
  assert.equal(isValidPublicOrderNumber("ORD-3655ACD349"), false);
  assert.equal(isValidPublicOrderNumber("ORD-9P672S"), false);
  assert.equal(isValidPublicOrderNumber("ORD-012345"), false);
});

test("generateLocalOrderNumber matches LOCAL-XXXXXX and search normalizes 6 digits", () => {
  assert.match(generateLocalOrderNumber(), LOCAL_ORDER_NUMBER_RE);
  assert.equal(normalizeOrderSearchQuery("482731"), "ORD-482731");
  assert.equal(normalizeOrderSearchQuery("#ord-482731"), "ORD-482731");
  assert.equal(normalizeOrderSearchQuery("ORD-9P672S"), "ORD-9P672S");
});

test("generateUniqueOrderNumber retries on collision safely", async () => {
  let calls = 0;
  const code = await generateUniqueOrderNumber(async () => {
    calls += 1;
    return calls < 3; // force 2 collisions
  });
  assert.match(code, PUBLIC_ORDER_NUMBER_RE);
  assert.equal(calls, 3);
});

test("formatOrderLocation never produces Table DELIVERY, Table TAKEAWAY, Table undefined, or double Table prefix", () => {
  assert.equal(formatOrderLocation({ orderType: "DELIVERY", tableNumber: "DELIVERY" }).label, "Delivery");
  assert.equal(formatOrderLocation({ orderType: "DELIVERY", tableNumber: "DELIVERY-01" }).label, "Delivery");
  assert.equal(formatOrderLocation({ orderType: "TAKEAWAY", tableNumber: "TAKEAWAY" }).label, "Takeaway");
  assert.equal(formatOrderLocation({ orderType: "PICKUP", tableNumber: "PICKUP" }).label, "Pickup");
  assert.equal(formatOrderLocation({ orderType: "DINE_IN", tableNumber: "T-08" }).label, "Table T-08");
  assert.equal(formatOrderLocation({ orderType: "DINE_IN", tableNumber: "Table VIP-02" }).label, "Table VIP-02");
  assert.equal(formatOrderLocation({ orderType: "DINE_IN", tableNumber: null }).label, "Counter");
  assert.equal(formatOrderLocation({ orderType: "DELIVERY", tableNumber: "DELIVERY" }).isPhysicalTable, false);
  assert.equal(formatOrderLocation({ orderType: "DINE_IN", tableNumber: "T-08" }).isPhysicalTable, true);
});
