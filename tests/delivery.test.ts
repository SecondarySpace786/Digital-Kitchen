import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateDeliveryFee,
  haversineDistanceKm,
} from "../lib/delivery/pricing";
import {
  isGpsLocationFresh,
  recommendRiderForOrder,
} from "../lib/delivery/assignment";
import {
  calculateCodChange,
  calculateDeliveryEarning,
  calculateRiderSettlement,
} from "../lib/delivery/settlement";

test("calculateDeliveryFee computes zone base + extra per km and rejects out-of-zone", () => {
  const quote = calculateDeliveryFee({
    distanceKm: 5,
    orderSubtotal: 1500,
    zones: [
      {
        id: "z",
        name: "Zone Test",
        isActive: true,
        priority: 1,
        minKm: 0,
        maxKm: 10,
        minOrderAmount: 500,
        baseCharge: 100,
        includedKm: 2,
        extraPerKm: 30,
        codAllowed: true,
        estimatedMinutesMin: 20,
        estimatedMinutesMax: 35,
      },
    ],
  });
  assert.equal(quote.eligible, true);
  assert.equal(quote.originalFee, 190);
  assert.equal(quote.finalFee, 190);

  const free = calculateDeliveryFee({
    distanceKm: 5,
    orderSubtotal: 1500,
    membershipFreeDelivery: true,
  });
  assert.equal(free.eligible, true);
  assert.equal(free.finalFee, 0);
  assert.ok(free.discountApplied > 0);

  const out = calculateDeliveryFee({ distanceKm: 25, orderSubtotal: 2000 });
  assert.equal(out.eligible, false);
  assert.ok(haversineDistanceKm(32.5731, 74.075, 32.5831, 74.085) > 0);
});

test("recommendRiderForOrder picks closest fresh GPS rider and falls back to workload", () => {
  const now = Date.now();
  const fresh = new Date(now - 60_000).toISOString();
  const stale = new Date(now - 20 * 60_000).toISOString();

  assert.equal(isGpsLocationFresh(fresh, 5, now), true);
  assert.equal(isGpsLocationFresh(stale, 5, now), false);

  const gps = recommendRiderForOrder(
    [
      { id: "r1", name: "Rider A", availability: "AVAILABLE", activeDeliveries: 0, maxSimultaneousDeliveries: 2, distanceFromRestaurantKm: 1.2, lastLocationAt: fresh },
      { id: "r2", name: "Rider B", availability: "AVAILABLE", activeDeliveries: 0, maxSimultaneousDeliveries: 2, distanceFromRestaurantKm: 0.5, lastLocationAt: fresh },
      { id: "r3", name: "Rider C", availability: "BUSY", activeDeliveries: 2, maxSimultaneousDeliveries: 2, distanceFromRestaurantKm: 0.1, lastLocationAt: fresh },
    ],
    "ord_1",
    { nowMs: now }
  );
  assert.equal(gps.mode, "GPS_DISTANCE");
  assert.equal(gps.riderId, "r2");

  const fallback = recommendRiderForOrder(
    [
      { id: "r1", name: "Rider A", availability: "AVAILABLE", activeDeliveries: 1, maxSimultaneousDeliveries: 3, lastLocationAt: stale },
      { id: "r2", name: "Rider B", availability: "AVAILABLE", activeDeliveries: 0, maxSimultaneousDeliveries: 3, lastLocationAt: null },
    ],
    "ord_2",
    { nowMs: now }
  );
  assert.equal(fallback.mode, "WORKLOAD_FALLBACK");
  assert.equal(fallback.riderId, "r2");
});

test("calculateCodChange and calculateRiderSettlement keep COD separate from earnings", () => {
  const cod = calculateCodChange({ totalPayable: 2750, cashReceived: 3000 });
  assert.equal(cod.changeToReturn, 250);
  assert.equal(cod.netCollected, 2750);
  assert.equal(cod.shortfall, 0);

  const earning = calculateDeliveryEarning(
    { model: "FIXED_PER_DELIVERY", fixedPerDelivery: 100, perKmRate: 20, orderPercent: 5, baseSalaryShare: 0 },
    { subtotal: 2500, distanceKm: 4 }
  );
  assert.equal(earning, 100);

  const settlement = calculateRiderSettlement({
    completedDeliveries: 10,
    totalCodCollected: 15000,
    cashAlreadySubmitted: 10000,
    totalDeliveryEarnings: 1000,
    totalTips: 200,
  });
  assert.equal(settlement.outstandingCodCash, 5000);
  assert.equal(settlement.netPayableToRider, 1200);
});
