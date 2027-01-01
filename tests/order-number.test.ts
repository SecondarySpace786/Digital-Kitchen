import test from "node:test";
import assert from "node:assert/strict";
import {
  generateLocalOrderNumber, isValidPublicOrderNumber, LOCAL_ORDER_NUMBER_RE, normalizeOrderSearchQuery, PUBLIC_ORDER_NUMBER_RE, publicOrderNumber, randomSixDigitNumber,
} from "../lib/order-number";
import { isTableName, orderPlace, orderStatusLabel, placeLabel, servedAction } from "../lib/order-place";

test("public numbers are ORD- and six digits, never starting with zero", () => {
  for (let i = 0; i < 2000; i++) assert.match(publicOrderNumber(randomSixDigitNumber()), PUBLIC_ORDER_NUMBER_RE);
  assert.equal(isValidPublicOrderNumber("ORD-482731"), true);
  for (const old of ["ORD-3655ACD349", "ORD-9P672S", "ORD-012345", "ORD-1234567", "", null]) assert.equal(isValidPublicOrderNumber(old), false);
});

test("numbers are spread over the whole range and do not follow each other", () => {
  const drawn = Array.from({ length: 20_000 }, randomSixDigitNumber);
  const tenths = Array(9).fill(0);
  for (const n of drawn) tenths[Math.floor(n / 100_000) - 1] += 1;
  for (const count of tenths) assert.ok(count > 1900 && count < 2550, `uneven: ${tenths}`);
  assert.ok(drawn.filter((n, i) => i && n === drawn[i - 1] + 1).length < 5);
});

test("an unfair draw is thrown away", (t) => {
  const values = [0xffffffff, 7];
  t.mock.method(globalThis.crypto, "getRandomValues", (array: Uint32Array) => { array[0] = values.shift()!; return array; });
  assert.equal(randomSixDigitNumber(), 100_007);
});

test("references made without a connection look different, and search understands every form", () => {
  assert.match(generateLocalOrderNumber(), LOCAL_ORDER_NUMBER_RE);
  assert.equal(normalizeOrderSearchQuery("482731"), "ORD-482731");
  assert.equal(normalizeOrderSearchQuery(" #ord-482731 "), "ORD-482731");
  assert.equal(normalizeOrderSearchQuery("ORD-9P672S"), "ORD-9P672S");
  assert.equal(normalizeOrderSearchQuery("local-482731"), "LOCAL-482731");
  assert.equal(normalizeOrderSearchQuery("Ali"), "ALI");
});

test("only a real table is called a table", () => {
  const cases: [string | null, string | null, string][] = [
    ["DELIVERY", null, "Delivery"], ["DELIVERY", "DELIVERY-01", "Delivery"], ["TAKEAWAY", "TAKEAWAY", "Takeaway"], ["TAKEAWAY", null, "Takeaway"], ["PICKUP", null, "Pickup"],
    ["DINE_IN", "T-08", "Table T-08"], ["DINE_IN", "Table VIP-02", "Table VIP-02"], ["DINE_IN", "Table Table 4", "Table 4"], ["DINE_IN", null, "Counter"],
    ["DINE_IN", "undefined", "Counter"], ["DINE_IN", "null", "Counter"], [null, "DELIVERY", "Delivery"], [null, null, "Counter"], ["DINE_IN", "Deliverance", "Table Deliverance"],
  ];
  for (const [type, table, label] of cases) {
    assert.equal(placeLabel(type, table), label, `${type}/${table}`);
    assert.equal(orderPlace({ orderType: type, tableNumber: table }).isPhysicalTable, label.startsWith("Table "));
  }
});

test("a status says what really happened for each kind of order", () => {
  assert.equal(orderStatusLabel("READY", "DINE_IN"), "Ready");
  assert.equal(orderStatusLabel("SERVED", "DINE_IN"), "Served");
  assert.equal(orderStatusLabel("READY", "TAKEAWAY"), "Ready for pickup");
  assert.equal(orderStatusLabel("SERVED", "TAKEAWAY"), "Collected");
  assert.equal(orderStatusLabel("READY", "DELIVERY"), "Ready for dispatch");
  assert.equal(orderStatusLabel("READY", "DELIVERY", "ASSIGNED"), "Rider assigned");
  assert.equal(orderStatusLabel("READY", "DELIVERY", "ON_THE_WAY"), "Out for delivery");
  assert.equal(orderStatusLabel("SERVED", "DELIVERY", "DELIVERED"), "Delivered");
  assert.equal(orderStatusLabel("PREPARING", "DELIVERY", "ASSIGNED"), "Preparing");
  for (const status of ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED", "COMPLETED", "CANCELLED"]) assert.notEqual(orderStatusLabel(status, "DELIVERY"), "Served");
  assert.equal(servedAction("DELIVERY"), null);
});

test("names of order types are not accepted as tables", () => {
  for (const name of ["DELIVERY-01", "delivery", "Takeaway 2", "pick-up", "Online", "Counter 1", "walk-in"]) assert.equal(isTableName(name), false, name);
  for (const name of ["T-08", "VIP-02", "12", "Counter Seat A", "Patio 3"]) assert.equal(isTableName(name), true, name);
});
