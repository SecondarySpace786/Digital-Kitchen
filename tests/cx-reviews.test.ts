import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkReview, combineChecks, dishNamed, redact, type ReviewCheck } from "@/lib/cx/review-check";

const check = (text: string, rating: number, extra: object = {}) => checkReview({ rating, text, ...extra }, { lowRating: 2, readText: true });
const seen = (c: ReviewCheck) => (c.verdict === "COMPLAINT" ? c.categories.join(",") : c.verdict);

/** Review, stars, and the complaint categories or verdict it must produce. */
const SAMPLES: [string, number, string][] = [
  ["Everything was amazing.", 5, "NORMAL"],
  ["Roll thanda tha.", 5, "Cold food"],
  ["Waiter bohat late aya tha.", 4, "Slow service"],
  ["Pizza acha tha lekin drink missing thi.", 4, "Missing item"],
  ["Food was excellent but delivery was very late.", 5, "Late delivery"],
  ["Bill main extra charges lagaye hain.", 4, "Incorrect bill"],
  ["Order galat mila.", 3, "Incorrect dish"],
  ["کھانا ٹھنڈا تھا۔", 3, "Cold food"],
  ["Service slow nahi thi, sab acha tha.", 5, "NORMAL"],
  ["Roll thanda tha aur waiter bhi bohat late aya tha.", 2, "Cold food,Slow service"],
  ["Food acha tha lekin delivery late thi.", 4, "Late delivery"],
  ["Everything was excellent.", 5, "NORMAL"],
  ["Food wasn't cold and service was not slow", 5, "NORMAL"],
  ["Khana thanda nahi hona chahiye tha", 4, "Cold food"],
  ["cold drink was great", 5, "NORMAL"],
  ["Cold coffee bohat achi thi", 5, "NORMAL"],
  ["No complaints at all, loved it", 5, "NORMAL"],
  ["koi shikayat nahi", 5, "NORMAL"],
  ["It was average", 4, "UNSURE"],
  ["waiter nahi aya", 3, "Waiter unavailable"],
  ["khana garam nahi tha", 4, "Cold food"],
  ["The food was not hot", 4, "Cold food"],
  ["burger thandaaa tha", 4, "Cold food"],
  ["سروس بہت سست تھی", 4, "Slow service"],
  ["ویٹر دیر سے آیا", 3, "Slow service"],
  ["", 1, "Other complaints"],
  ["", 5, "NORMAL"],
  ["Fries hamari nahi mili", 4, "Missing item"],
  ["never late, always hot", 5, "NORMAL"],
  ["there was a hair in my soup", 4, "Food safety concern"],
  ["biryani theek thi", 3, "NORMAL"],
  ["der se aya khana", 3, "Slow service"],
  ["not only cold but late", 2, "Cold food,Slow service"],
  ["Delivery on time thi", 5, "NORMAL"],
  ["AC band tha", 4, "Air conditioning"],
  ["ڈیلیوری لیٹ تھی", 4, "Late delivery"],
  ["کھانا ٹھنڈا نہیں تھا، سب اچھا تھا", 5, "NORMAL"],
  ["parcel thanda tha", 3, "Food temperature"],
  ["washroom ganda tha", 4, "Washroom cleanliness"],
  ["I love how fast it was, no wait", 5, "NORMAL"],
  ["Great food, will come again", 5, "NORMAL"],
  ["staff rude tha", 3, "Staff behaviour"],
  ["extra cheese was great", 5, "NORMAL"],
  ["Bill theek tha", 5, "NORMAL"],
  ["Par burger jala hua tha", 4, "Overcooked food"],
  ["Waiter ka rawaiya theek nahi tha.", 3, "Staff behaviour"],
];

describe("review check", () => {
  for (const [text, rating, expected] of SAMPLES) {
    it(`${rating} stars: ${text || "(no words)"}`, () => assert.equal(seen(check(text, rating)), expected));
  }

  it("always records one and two stars, and leaves unclear words to a manager", () => {
    assert.equal(check("", 1).verdict, "COMPLAINT");
    assert.equal(check("All good", 2).verdict, "COMPLAINT");
    assert.equal(check("It was average", 4).verdict, "UNSURE");
  });

  it("uses the weakest score when no words were written", () => {
    assert.deepEqual(check("", 2, { food: 5, service: 1 }).categories, ["Slow service"]);
  });

  it("follows the owner's low-rating setting", () => {
    assert.equal(checkReview({ rating: 1, text: "" }, { lowRating: 0, readText: true }).verdict, "NORMAL");
  });
});

describe("combining with Gemini", () => {
  const ai = (verdict: ReviewCheck["verdict"], confidence = 90): ReviewCheck => ({ verdict, confidence, method: "GEMINI", categories: verdict === "COMPLAINT" ? ["Slow service"] : [], title: "", summary: "", priority: "LOW", dish: null });

  it("keeps the local result when Gemini is unavailable", () => {
    const local = check("Roll thanda tha", 5);
    assert.equal(combineChecks(local, null), local);
  });
  it("sends a disagreement to a manager instead of dropping a complaint", () => {
    assert.equal(combineChecks(check("Roll thanda tha", 5), ai("NORMAL")).verdict, "UNSURE");
  });
  it("accepts a confident finding the local rules missed", () => {
    assert.equal(combineChecks(check("Everything was excellent", 5), ai("COMPLAINT")).verdict, "COMPLAINT");
    assert.equal(combineChecks(check("Everything was excellent", 5), ai("COMPLAINT", 40)).verdict, "UNSURE");
  });
});

describe("review text", () => {
  it("removes names, numbers, addresses and order numbers before it leaves the server", () => {
    const safe = redact("I am Bilal Ahmed call 0300-1234567 or a@b.com ORD-9OUX7Y roll thanda", ["Bilal Ahmed"]);
    for (const secret of ["Bilal", "Ahmed", "1234567", "a@b.com", "9OUX7Y"]) assert.ok(!safe.includes(secret), secret);
    assert.ok(safe.includes("roll thanda"));
  });
  it("names a dish only when exactly one fits", () => {
    assert.equal(dishNamed("Roll thanda tha", [{ name: "Roll Shawarma" }, { name: "Pepsi" }])?.name, "Roll Shawarma");
    assert.equal(dishNamed("Roll thanda tha", [{ name: "Chicken Roll" }, { name: "Beef Roll" }]), null);
  });
});
