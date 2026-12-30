import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { getPublicAppUrl } from "@/lib/app-url";
import { renderReceiptEmail, type ReceiptModel } from "@/lib/receipt/template";
import { isValidSvixSignature } from "@/lib/receipt/webhook-signature";

const model: ReceiptModel = {
  restaurant: {
    name: "Digital Restaurant",
    logoUrl: null,
    address: "12 Mall Road",
    phone: "+92 300 0000000",
    email: null,
    taxRegistrationNumber: null,
  },
  currency: "PKR",
  receiptNumber: "RCP-TEST",
  orderNumber: "ORD-TEST",
  customerName: "<script>alert(1)</script>",
  tableNumber: "T-10",
  orderType: "DINE_IN",
  method: "EASYPAISA",
  billType: "Full Bill",
  status: "Paid in full",
  paidAt: "Dec 25, 2026, 8:25 PM",
  items: [
    { name: "Truffle Burger", details: ["Add-on: Cheese"], quantity: 3, unitPrice: 980, lineTotal: 2940 },
  ],
  subtotal: 2940,
  taxLabel: "Tax",
  taxAmount: 24.99,
  serviceCharge: 49.98,
  deliveryFee: 0,
  discounts: [{ label: "Loyalty discount", amount: 441 }],
  discountAmount: 441,
  orderTotal: 2573.97,
  billShare: 2573.97,
  tipAmount: 128.7,
  totalPaid: 2702.67,
  reviewUrl: "https://example.com/reviews/digital",
};

const plain = (value: string) => value.replaceAll("\u00a0", " ");

test("renders subject, amounts and escaped content with inline table layout", () => {
  const { subject, html, text } = renderReceiptEmail(model);
  assert.equal(plain(subject), "Payment Successful — PKR 2,702.67 | Digital Restaurant");
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!/display:\s*(flex|grid)/.test(html));
  assert.ok(html.includes("Loyalty discount"));
  assert.ok(html.includes("Rate Your Experience"));
  assert.match(plain(text), /Total Paid: PKR 2,702\.67/);
  assert.ok(!html.includes("Delivery fee"));
  assert.ok(!html.includes("Tax registration"));
});

test("separates the full order from a split share and hides missing fields", () => {
  const { html } = renderReceiptEmail({
    ...model,
    billShare: 1286.99,
    tipAmount: 0,
    totalPaid: 1286.99,
    tableNumber: null,
    reviewUrl: null,
  });
  assert.ok(html.includes("Full table order"));
  assert.ok(html.includes("Your share"));
  assert.ok(!html.includes(">Tip<"));
  assert.ok(!html.includes(">Table<"));
  assert.ok(!html.includes("Rate Your Experience"));
});

test("never links to localhost in production", () => {
  const env = process.env as Record<string, string | undefined>;
  env.NODE_ENV = "production";
  env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  delete env.VERCEL_PROJECT_PRODUCTION_URL;
  assert.equal(getPublicAppUrl(), null);
  env.VERCEL_PROJECT_PRODUCTION_URL = "cafe.vercel.app";
  assert.equal(getPublicAppUrl(), "https://cafe.vercel.app");
  env.NEXT_PUBLIC_APP_URL = "https://cafe.example.com/";
  assert.equal(getPublicAppUrl(), "https://cafe.example.com");
});

test("accepts only correctly signed, fresh webhook calls", () => {
  const key = Buffer.from("secret-key");
  const secret = `whsec_${key.toString("base64")}`;
  const now = 1_700_000_000_000;
  const timestamp = String(now / 1000);
  const body = '{"type":"email.delivered"}';
  const signature = createHmac("sha256", key).update(`msg_1.${timestamp}.${body}`).digest("base64");
  const call = { secret, id: "msg_1", timestamp, signatures: `v1,${signature}`, body, now };

  assert.ok(isValidSvixSignature(call));
  assert.ok(!isValidSvixSignature({ ...call, body: "{}" }));
  assert.ok(!isValidSvixSignature({ ...call, now: now + 3_600_000 }));
});
