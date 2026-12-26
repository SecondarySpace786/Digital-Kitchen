import assert from "node:assert/strict";
import test from "node:test";
import { beginLoad } from "../lib/motion/loader";
import { interpolateStat } from "../lib/motion/number";
import { DEFAULT_PREFERENCES, parsePreferences, toBoot } from "../lib/motion/preferences";

test("counts currency while keeping symbol, separators and decimals", () => {
  assert.equal(interpolateStat("0", "PKR 25,750.50", 0), "PKR 0.00");
  assert.equal(interpolateStat("0", "PKR 25,750.50", 0.5), "PKR 12,875.25");
  assert.equal(interpolateStat("0", "PKR 25,750.50", 1), "PKR 25,750.50");
});

test("counts from the previous value, up or down", () => {
  assert.equal(interpolateStat("12", "9", 0.5), "11");
  assert.equal(interpolateStat("PKR 25,000.00", "PKR 27,500.00", 0.5), "PKR 26,250.00");
});

test("handles fractions, percentages and lakh grouping", () => {
  assert.equal(interpolateStat("0", "8 / 13", 0.5), "4 / 7");
  assert.equal(interpolateStat("0", "85%", 0.2), "17%");
  assert.equal(interpolateStat("0", "1,23,456", 1), "1,23,456");
  assert.equal(interpolateStat("0", "12,34,567", 0.5), "6,17,284");
});

test("leaves text without numbers alone", () => {
  assert.equal(interpolateStat("0", "Premium", 0.3), "Premium");
});

test("falls back to defaults for missing or invalid preferences", () => {
  assert.deepEqual(parsePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences("{bad"), DEFAULT_PREFERENCES);
  const parsed = parsePreferences(JSON.stringify({ speed: "warp", loaderDuration: 500, features: { cards: false } }));
  assert.equal(parsed.speed, "normal");
  assert.equal(parsed.loaderDuration, 500);
  assert.equal(parsed.features.cards, false);
  assert.equal(parsed.features.sidebar, true);
});

test("turns preferences into document settings", () => {
  const boot = toBoot({ ...DEFAULT_PREFERENCES, speed: "fast", features: { ...DEFAULT_PREFERENCES.features, loader: false } });
  assert.deepEqual(boot, { none: false, reduce: "system", off: "loader", scale: 0.7, loaderMs: 2000 });
  assert.equal(toBoot({ ...DEFAULT_PREFERENCES, enabled: false }).none, true);
  assert.equal(toBoot({ ...DEFAULT_PREFERENCES, reducedMotion: "on" }).none, true);
});

test("restarts the loader only for a different page", () => {
  const idle = { id: 0, path: "/dashboard", active: false };
  const loading = beginLoad(idle, "/dashboard/orders");
  assert.deepEqual(loading, { id: 1, path: "/dashboard/orders", active: true });
  assert.equal(beginLoad(loading, "/dashboard/orders"), loading);
  assert.equal(beginLoad(loading, "/dashboard/menu").id, 2);
});
