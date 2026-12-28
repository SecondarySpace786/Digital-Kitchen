import assert from "node:assert/strict";
import { test } from "node:test";
import { allocateTenders, changeDue, OverpaymentError, splitEqually } from "../lib/pos/payments";
import { OptionError, priceDish, type PricedDish } from "../lib/pos/pricing";
import { slipHtml, type SlipData } from "../lib/pos/receipt";
import { posTotals } from "../lib/pos/totals";

const rates = { taxRate: 5, serviceRate: 2 };

test("the reference bill: discount, tax and service on what is left, tip on top", () => {
  const totals = posTotals({ lines: [{ unitPrice: 1000, quantity: 3 }], discount: { type: "PERCENT", value: 10 }, tip: 100, ...rates });
  assert.deepEqual(
    [totals.subtotal, totals.discount, totals.tax, totals.serviceCharge, totals.total, totals.payable],
    [3000, 300, 135, 54, 2889, 2989],
  );
  assert.equal(changeDue(3000, totals.payable), 11);
});

test("a discount never exceeds the bill, and loyalty comes off first", () => {
  const huge = posTotals({ lines: [{ unitPrice: 100, quantity: 1 }], discount: { type: "FIXED", value: 500 }, ...rates });
  assert.equal(huge.total, 0);
  const both = posTotals({ lines: [{ unitPrice: 1000, quantity: 1 }], loyaltyPercent: 15, discount: { type: "PERCENT", value: 10 }, taxRate: 0, serviceRate: 0 });
  assert.deepEqual([both.loyaltyDiscount, both.manualDiscount, both.total], [150, 85, 765]);
});

test("mixed, partial and split payments stay exact", () => {
  const bill = [{ orderId: "a", due: 5000 }];
  const paid = allocateTenders(bill, [{ method: "CASH", amount: 2000 }, { method: "CARD", amount: 1500 }, { method: "JAZZCASH", amount: 1500 }]);
  assert.equal(paid.reduce((sum, p) => sum + p.amount, 0), 5000);
  const part = allocateTenders([{ orderId: "a", due: 3000 }], [{ method: "CASH", amount: 1000 }, { method: "CASH", amount: 1500 }]);
  assert.equal(3000 - part.reduce((sum, p) => sum + p.amount, 0), 500);
  assert.deepEqual(splitEqually(1000, 3), [333.33, 333.33, 333.34]);
  assert.throws(() => allocateTenders(bill, [{ method: "CASH", amount: 5000.01 }]), OverpaymentError);
});

test("money for a table is spread over its orders, oldest first", () => {
  const shares = allocateTenders([{ orderId: "a", due: 300 }, { orderId: "b", due: 200 }], [{ method: "CASH", amount: 400 }, { method: "CARD", amount: 100 }]);
  assert.deepEqual(shares.map((s) => [s.orderId, s.method, s.amount]), [["a", "CASH", 300], ["b", "CASH", 100], ["b", "CARD", 100]]);
});

const burger: PricedDish = {
  name: "Chicken Burger",
  basePrice: 650,
  variants: [],
  modifiers: [
    { id: "cheese", name: "Extra cheese", priceDelta: 80, groupName: "Extras", isRequired: false, maxSelect: 2 },
    { id: "sauce", name: "Extra sauce", priceDelta: 30, groupName: "Extras", isRequired: false, maxSelect: 2 },
    { id: "fries", name: "Large fries", priceDelta: 200, groupName: "Side", isRequired: true, maxSelect: 1 },
  ],
};

test("options are priced from the menu and their rules enforced", () => {
  assert.equal(priceDish(burger, null, ["cheese", "sauce", "fries"]).unitPrice, 960);
  assert.throws(() => priceDish(burger, null, []), OptionError);
  assert.throws(() => priceDish(burger, null, ["fries", "made-up"]), OptionError);
  assert.throws(() => priceDish({ ...burger, variants: [{ id: "l", name: "Large", priceDelta: 100 }] }, null, ["fries"]), OptionError);
});

test("a receipt escapes what people typed and marks reprints", () => {
  const slip: SlipData = {
    restaurant: { name: "<b>Cafe</b>", address: null, phone: null, taxRegistrationNumber: null, footer: null, taxLabel: "Tax" },
    currency: "PKR", receiptNumber: "RCP-1", orderNumber: "POS-1", orderType: "DINE_IN", tableNumber: "T-1", cashier: null,
    customer: null, date: "now", items: [{ name: "<script>", options: "", notes: null, quantity: 1, unitPrice: 1, total: 1 }],
    subtotal: 1, discount: 0, tax: 0, serviceCharge: 0, deliveryFee: 0, total: 1, tip: 0, payments: [], balance: 1,
  };
  const html = slipHtml(slip, 58, true);
  assert.ok(!html.includes("<script>") && !html.includes("<b>Cafe"));
  assert.ok(html.includes("DUPLICATE COPY") && html.includes("BALANCE DUE") && html.includes("size: 58mm"));
});
