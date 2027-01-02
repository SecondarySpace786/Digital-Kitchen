import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { mergeDish, type DishValues } from "@/lib/organization/menu";
import { branchOpening, branchValue } from "@/lib/finance/posting";
import { ACCOUNT } from "@/lib/finance/accounts";
import { tabMoved } from "@/features/organization/switch";
import { lastTabBranch } from "@/lib/organization/tab-branch";

function useStorage() {
  const kept = new Map<string, string>();
  (globalThis as { sessionStorage?: unknown }).sessionStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}
afterEach(() => { delete (globalThis as { sessionStorage?: unknown }).sessionStorage; });

describe("the branch of a browser tab", () => {
  it("has moved only when the same person sees another branch", () => {
    useStorage();
    assert.equal(tabMoved("ali", "gujrat"), false);
    assert.equal(tabMoved("ali", "gujrat"), false);
    assert.equal(tabMoved("ali", "lahore"), true);
    assert.equal(tabMoved("sana", "gujrat"), false, "somebody else signed in");
    assert.equal(lastTabBranch(), "gujrat");
  });

  it("is unknown without storage", () => {
    assert.equal(tabMoved("ali", "gujrat"), false);
    assert.equal(lastTabBranch(), null);
  });
});

describe("a price the branch chose itself", () => {
  const dish = (basePrice: number) => ({ basePrice }) as DishValues;
  const publish = (price: number, current: number, published: Partial<DishValues>) => mergeDish(dish(price), dish(current), published, { mode: "KEEP", fields: ["basePrice"], stations: new Set() });

  it("survives an update that happens to send the same price", () => {
    const same = publish(1450, 1450, { basePrice: 1200 });
    assert.deepEqual(same.next, {});
    assert.deepEqual(publish(1500, 1450, same.published).next, {}, "1,450 stays when head office moves on to 1,500");
  });

  it("follows head office while the branch never changed it", () => {
    assert.deepEqual(publish(1500, 1200, { basePrice: 1200 }).next, { basePrice: 1500 });
  });
});

describe("an entry between branches from before the books were opened", () => {
  const entry = (kind: string) => ({ id: "e", date: new Date(), value: 500, refNumber: "TRF-00001", accountCode: null, kind }) as Parameters<typeof branchValue>[0];
  for (const kind of ["STOCK_OUT", "STOCK_IN", "STOCK_LOSS", "MONEY_OUT", "MONEY_IN", "MONEY_LOSS"]) {
    it(`${kind} only adds what the branches owe each other`, () => {
      const [late, early] = [branchValue(entry(kind))!, branchOpening(entry(kind))!];
      const between = (lines: typeof late.lines) => lines.find((l) => l.account === ACCOUNT.interbranch);
      assert.deepEqual(between(early.lines), between(late.lines));
      assert.deepEqual(early.lines.map((l) => l.account).sort(), [ACCOUNT.interbranch, ACCOUNT.openingEquity]);
    });
  }
});
