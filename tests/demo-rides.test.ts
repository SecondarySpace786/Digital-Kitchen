import assert from "node:assert/strict";
import test from "node:test";
import { straightKm } from "@/lib/delivery/geo";
import { advance, DEMO_PICKUP, DEMO_PLACES, endOf, newRide, pathTo, pointAlong } from "@/lib/demo/rides";

test("a ride starts at the restaurant, moves forward and ends at the door", () => {
  for (const place of DEMO_PLACES) {
    const home = endOf(place);
    const path = pathTo(home);
    let ride = newRide();
    const left: number[] = [];
    for (let i = 0; i < 10; i++) {
      ride = advance(ride);
      left.push(ride.part);
      assert.ok(straightKm(pointAlong(path, ride.part), DEMO_PICKUP) > 0);
    }
    assert.deepEqual(left, [...left].sort((a, b) => a - b));
    assert.deepEqual([pointAlong(path, 0), pointAlong(path, ride.part)], [DEMO_PICKUP, home]);
  }
});

test("a delayed rider stands still, and a silent phone keeps moving", () => {
  assert.equal(advance({ part: 0.3, silent: 0, waiting: 2 }).part, 0.3);
  assert.deepEqual(advance({ part: 0.3, silent: 2, waiting: 0 }), { part: 0.4, silent: 1, waiting: 0 });
});

test("an address typed by hand still gets a way to it", () => {
  const home = { lat: 32.6, lng: 74.1 };
  assert.deepEqual(pointAlong(pathTo(home), 1), home);
});
