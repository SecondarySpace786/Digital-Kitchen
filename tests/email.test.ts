import assert from "node:assert/strict";
import { test } from "node:test";
import {
  renderOrderConfirmationEmail,
  renderReservationConfirmationEmail,
  type OrderConfirmationEmailParams,
  type ReservationConfirmationEmailParams,
} from "@/lib/email";

const order: OrderConfirmationEmailParams = {
  restaurantId: "r1",
  to: "guest@example.com",
  restaurantName: "Cafe <One>",
  currency: "PKR",
  orderId: "order-1",
  orderNumber: "ORD-7",
  customerName: "<script>alert(1)</script>",
  orderType: "DELIVERY",
  paymentMethod: "CASH_ON_DELIVERY",
  deliveryAddress: "12 Mall Road",
  items: [{ name: "Truffle Burger", quantity: 2, unitPrice: 980 }],
  subtotal: 1960,
  taxAmount: 98,
  deliveryFee: 150,
  totalAmount: 2208,
  trackingUrl: "https://example.com/delivery/track/order-1",
};

const reservation: ReservationConfirmationEmailParams = {
  restaurantId: "r1",
  to: "guest@example.com",
  restaurantName: "Cafe One",
  bookingId: "booking-1",
  type: "RESERVATION",
  guestName: "Sam & Co",
  partySize: 2,
  reservedFor: "2026-12-31T20:30:00.000Z",
  timeZone: "Asia/Karachi",
  tableNumber: "10",
  notes: "<b>window</b>",
};

const rowPattern = (label: string, value: string) =>
  new RegExp(`<td[^>]*>${label}</td><td[^>]*>${value}</td>`);

function assertGmailSafe(html: string) {
  assert.doesNotMatch(html, /display:\s*(inline-)?(flex|grid)/);
}

test("order confirmation renders label/value rows as table cells", () => {
  const { subject, html, text } = renderOrderConfirmationEmail(order);

  assertGmailSafe(html);
  assert.match(html, rowPattern("Subtotal", "PKR\\s1,960\\.00"));
  assert.match(html, rowPattern("Payment method", "CASH ON DELIVERY"));
  assert.match(html, /href="https:\/\/example\.com\/delivery\/track\/order-1"/);
  assert.doesNotMatch(html, /<script>|<One>/);
  assert.match(subject, /Order Confirmed #ORD-7/);
  assert.match(text, /Subtotal: PKR\s1,960\.00/);
  assert.match(text, /2 x Truffle Burger/);
  assert.match(text, /Delivery address: 12 Mall Road/);
  assert.match(text, /https:\/\/example\.com\/delivery\/track\/order-1/);
});

test("reservation confirmation formats the date in the restaurant timezone", () => {
  const { subject, html, text } = renderReservationConfirmationEmail(reservation);

  assertGmailSafe(html);
  assert.match(html, rowPattern("Party size", "2 Guests"));
  assert.match(html, rowPattern("Date &amp; time", "Jan 1, 2027,\\s1:30\\sAM"));
  assert.doesNotMatch(html, /<b>window/);
  assert.match(subject, /Reservation Confirmed/);
  assert.match(text, /Date & time: Jan 1, 2027,\s1:30\sAM/);
  assert.match(text, /Table: Table 10/);
  assert.match(text, /Notes: <b>window<\/b>/);
});

test("waitlist confirmation omits missing fields and survives a bad timezone", () => {
  const { subject, text } = renderReservationConfirmationEmail({
    ...reservation,
    type: "WAITLIST",
    timeZone: "Not/AZone",
    tableNumber: null,
    queuePosition: 3,
    notes: null,
  });

  assert.match(subject, /Waitlist Confirmed/);
  assert.match(text, /Queue position: #3/);
  assert.match(text, /Dec 31, 2026,\s8:30\sPM/);
  assert.doesNotMatch(text, /Table:|Notes:/);
});
