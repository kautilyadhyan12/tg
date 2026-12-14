// P2.4 — PURE unit tests: §4.1 merge rule, quota key/reset math, and the
// in-memory Redis adapter semantics (fake clock — no sleeps).
import { shownHistoryDays } from "@app/shared";
import { describe, expect, it } from "vitest";
import { mergeEntitlements } from "../src/modules/entitlements/service.js";
import { quotaKey, resetsAt } from "../src/modules/quotas/service.js";
import { createMemoryRedis } from "../src/redis.js";

// The Part 4 §3.3 seed documents, as fixtures.
const FREE_DOC = {
  exercises: { mode: "tier", tier: "T1" },
  meal_scan: { window: "month", limit: 3 },
  route_gen: { window: "month", limit: 2 },
  history_days: 7,
  programs: "starter",
  global_leaderboards: false,
  share_watermark: true,
};
const PRO_DOC = {
  exercises: { mode: "all" },
  meal_scan: { window: "day", limit: 8 },
  route_gen: { window: "day", limit: 5 },
  history_days: -1,
  programs: "all",
  global_leaderboards: true,
  share_watermark: false,
};

// What only KWAZO Pro has (ROADMAP 21e-iii): every class of who a person is, against what the merge gives them. A
// person's own plan, a business's plan for its members, both at once, a lower plan beside a higher one, and plan rows
// written before the key existed: a paid plan gives it unless its document says no (its review, H2); only the free
// plan's document, the base, is read as not giving it.
describe("what only KWAZO Pro has, through the merge (21e-iii)", () => {
  const FREE_SEED = { ...FREE_DOC, pro_features: false };
  const PRO_SEED = { ...PRO_DOC, pro_features: true };
  const MEMBER_SEED = { ...PRO_SEED, meal_scan: { window: "day", limit: 7 } };
  const NO_PRO = { ...PRO_DOC, pro_features: false };
  const cases: { who: string; candidates: Parameters<typeof mergeEntitlements>[1]; pro: boolean }[] = [
    { who: "nobody's plan: free", candidates: [], pro: false },
    { who: "their own KWAZO Pro", candidates: [{ rank: 10, entitlements: PRO_SEED, memberEntitlements: null }], pro: true },
    { who: "a member of a paying business", candidates: [{ rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], pro: true },
    { who: "both their own and a business's", candidates: [{ rank: 10, entitlements: PRO_SEED, memberEntitlements: null }, { rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], pro: true },
    { who: "two businesses, one plan written before the key", candidates: [{ rank: 10, entitlements: null, memberEntitlements: PRO_DOC }, { rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], pro: true },
    { who: "a business plan written before the key, alone", candidates: [{ rank: 10, entitlements: null, memberEntitlements: PRO_DOC }], pro: true },
    { who: "a business plan with an empty member document", candidates: [{ rank: 10, entitlements: null, memberEntitlements: {} }], pro: true },
    { who: "their own plan written before the key (a retired plan)", candidates: [{ rank: 10, entitlements: PRO_DOC, memberEntitlements: null }], pro: true },
    { who: "a business plan with no member document at all", candidates: [{ rank: 10, entitlements: null, memberEntitlements: null }], pro: false },
    { who: "a business plan that says no", candidates: [{ rank: 10, entitlements: null, memberEntitlements: NO_PRO }], pro: false },
    { who: "two businesses, one of which says no", candidates: [{ rank: 10, entitlements: null, memberEntitlements: NO_PRO }, { rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], pro: true },
    { who: "a lower plan that gives it, under a higher one that says no", candidates: [{ rank: 5, entitlements: PRO_SEED, memberEntitlements: null }, { rank: 10, entitlements: null, memberEntitlements: NO_PRO }], pro: false },
    { who: "a higher plan that gives it, over a lower one that says no", candidates: [{ rank: 10, entitlements: PRO_SEED, memberEntitlements: null }, { rank: 5, entitlements: NO_PRO, memberEntitlements: null }], pro: true },
  ];
  it.each(cases)("$who", ({ candidates, pro }) => {
    expect(mergeEntitlements(FREE_SEED, candidates).entitlements.pro_features).toBe(pro);
  });

  it("a free document written before the key is read as free", () => {
    expect(mergeEntitlements(FREE_DOC, []).entitlements.pro_features).toBe(false);
  });
});

// How many days back a person reads their past (ROADMAP 21e-iv-a): every class of who a person is, as above. A paid plan
// reads every day unless its document says how many; a plan row written before the key never reads back only the free 7.
// The free plan's own document is the base; with none at all, the free 7.
describe("how many days a plan's history_days shows (21e-iv-a review, L4)", () => {
  it.each([
    [-1, null],
    [7, 7],
    [30, 30],
    [1, 1],
    [0, 1],
    [-5, 1],
  ] as const)("%d shows %s", (days, shown) => {
    expect(shownHistoryDays(days)).toBe(shown);
  });
});

describe("how many days of the past, through the merge (21e-iv-a)", () => {
  const FREE_SEED = { ...FREE_DOC, pro_features: false };
  const PRO_SEED = { ...PRO_DOC, pro_features: true };
  const MEMBER_SEED = { ...PRO_SEED, meal_scan: { window: "day", limit: 7 } };
  const NO_KEY: Record<string, unknown> = { ...PRO_SEED };
  delete NO_KEY["history_days"];
  const MONTH = { ...PRO_SEED, history_days: 30 };
  const cases: { who: string; free: unknown; candidates: Parameters<typeof mergeEntitlements>[1]; days: number }[] = [
    { who: "nobody's plan: the free 7", free: FREE_SEED, candidates: [], days: 7 },
    { who: "no free document at all: the free 7", free: null, candidates: [], days: 7 },
    { who: "their own KWAZO Pro: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: PRO_SEED, memberEntitlements: null }], days: -1 },
    { who: "a member of a paying business: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], days: -1 },
    { who: "their own plan written before the key: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: NO_KEY, memberEntitlements: null }], days: -1 },
    { who: "a business plan written before the key: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: null, memberEntitlements: NO_KEY }], days: -1 },
    { who: "a business plan with an empty member document: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: null, memberEntitlements: {} }], days: -1 },
    { who: "a business plan with no member document at all: the free 7", free: FREE_SEED, candidates: [{ rank: 10, entitlements: null, memberEntitlements: null }], days: 7 },
    { who: "a plan that says 30: 30", free: FREE_SEED, candidates: [{ rank: 10, entitlements: MONTH, memberEntitlements: null }], days: 30 },
    { who: "30 beside every day, of one rank: every day", free: FREE_SEED, candidates: [{ rank: 10, entitlements: MONTH, memberEntitlements: null }, { rank: 10, entitlements: null, memberEntitlements: MEMBER_SEED }], days: -1 },
    { who: "a lower plan of every day under a higher one of 30: 30", free: FREE_SEED, candidates: [{ rank: 5, entitlements: PRO_SEED, memberEntitlements: null }, { rank: 10, entitlements: MONTH, memberEntitlements: null }], days: 30 },
  ];
  it.each(cases)("$who", ({ free, candidates, days }) => {
    expect(mergeEntitlements(free, candidates).entitlements.history_days).toBe(days);
  });
});

describe("entitlements merge (Part 4 §4.1 + GAP-1)", () => {
  it("no candidates → the free document, source 'free'", () => {
    const r = mergeEntitlements(FREE_DOC, []);
    expect(r.source).toBe("free");
    expect(r.entitlements.route_gen).toEqual({ window: "month", limit: 2 });
    expect(r.entitlements.history_days).toBe(7);
  });

  it("own Pro replaces feature blocks wholesale (GAP-1: no cross-window max)", () => {
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: PRO_DOC, memberEntitlements: null },
    ]);
    expect(r.source).toBe("own_subscription");
    expect(r.entitlements.route_gen).toEqual({ window: "day", limit: 5 });
    expect(r.entitlements.history_days).toBe(-1);
    expect(r.entitlements.exercises).toEqual({ mode: "all" });
    expect(r.entitlements.share_watermark).toBe(false);
  });

  it("gym member_entitlements grant with source 'gym_membership'", () => {
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: null, memberEntitlements: PRO_DOC },
    ]);
    expect(r.source).toBe("gym_membership");
    expect(r.entitlements.meal_scan).toEqual({ window: "day", limit: 8 });
  });

  it("equal-rank tie merges per-key: max limit, OR booleans, all>tier, no-watermark wins", () => {
    const gymDoc = { ...PRO_DOC, route_gen: { window: "day", limit: 3 }, share_watermark: true };
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: PRO_DOC, memberEntitlements: null },
      { rank: 10, entitlements: null, memberEntitlements: gymDoc },
    ]);
    expect(r.source).toBe("own_subscription"); // own wins the label on ties
    expect(r.entitlements.route_gen.limit).toBe(5);
    expect(r.entitlements.share_watermark).toBe(false);
    expect(r.entitlements.exercises).toEqual({ mode: "all" });
  });

  it("equal-rank tie across DIFFERENT windows: the day-window block wins (GAP-1)", () => {
    const monthDoc = { ...PRO_DOC, route_gen: { window: "month", limit: 100 } };
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: PRO_DOC, memberEntitlements: null },
      { rank: 10, entitlements: monthDoc, memberEntitlements: null },
    ]);
    expect(r.entitlements.route_gen).toEqual({ window: "day", limit: 5 });
  });

  it("higher rank beats lower rank outright", () => {
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: PRO_DOC, memberEntitlements: null },
      { rank: 0, entitlements: FREE_DOC, memberEntitlements: null },
    ]);
    expect(r.entitlements.route_gen.limit).toBe(5);
  });

  it("sparse candidate docs fall back to free values per key (R6.5 defaults)", () => {
    const r = mergeEntitlements(FREE_DOC, [
      { rank: 10, entitlements: { history_days: -1 }, memberEntitlements: null },
    ]);
    expect(r.entitlements.history_days).toBe(-1);
    expect(r.entitlements.route_gen).toEqual({ window: "month", limit: 2 }); // default = free
    expect(r.entitlements.share_watermark).toBe(true);
  });

  it("a stored plan still holding the deleted chat coach's limit parses, and the limit is not handed on (ROADMAP 9b)", () => {
    const r = mergeEntitlements({ ...FREE_DOC, coach: { window: "month", limit: 5 } }, [
      { rank: 10, entitlements: { ...PRO_DOC, coach: { window: "day", limit: 30 } }, memberEntitlements: null },
    ]);
    expect(r.entitlements.route_gen).toEqual({ window: "day", limit: 5 });
    expect(Object.keys(r.entitlements)).not.toContain("coach");
  });
});

describe("quota key/reset math (v1 §7.2/§9.3, UTC)", () => {
  const now = new Date("2026-07-11T18:30:00Z");
  it("day and month buckets", () => {
    expect(quotaKey("meal_scan", "u1", "day", now)).toBe("quota:meal_scan:u1:20260711");
    expect(quotaKey("meal_scan", "u1", "month", now)).toBe("quota:meal_scan:u1:202607");
  });
  it("resets at next UTC midnight / first of next month", () => {
    expect(resetsAt("day", now)).toBe("2026-07-12T00:00:00.000Z");
    expect(resetsAt("month", now)).toBe("2026-08-01T00:00:00.000Z");
    expect(resetsAt("month", new Date("2026-12-05T00:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("in-memory Redis adapter", () => {
  it("incrWithTtl counts within the window and resets after expiry (fake clock)", async () => {
    let t = 1_000_000;
    const r = createMemoryRedis(() => t);
    expect(await r.incrWithTtl("k", 60)).toBe(1);
    expect(await r.incrWithTtl("k", 60)).toBe(2);
    t += 61_000; // window passed
    expect(await r.incrWithTtl("k", 60)).toBe(1);
  });
  it("decrIfPositive takes one off a live counter above zero and keeps its window; never below zero, never a counter that is gone", async () => {
    let t = 1_000_000;
    const r = createMemoryRedis(() => t);
    expect(await r.decrIfPositive("k")).toBe(false);
    expect(await r.get("k")).toBeNull();
    await r.incrWithTtl("k", 60);
    await r.incrWithTtl("k", 60);
    expect(await r.decrIfPositive("k")).toBe(true);
    expect(await r.get("k")).toBe("1");
    expect(await r.decrIfPositive("k")).toBe(true);
    expect(await r.decrIfPositive("k")).toBe(false);
    expect(await r.get("k")).toBe("0");
    t += 59_000; // still the window the first count opened
    expect(await r.incrWithTtl("k", 60)).toBe(1);
    t += 1_000; // that window has ended: nothing to take off, and nothing made
    expect(await r.decrIfPositive("k")).toBe(false);
    expect(await r.get("k")).toBeNull();
    r.down = true;
    expect(await r.decrIfPositive("k")).toBeNull();
  });
  it("down switch simulates an outage: every op degrades to null/no-op", async () => {
    const r = createMemoryRedis();
    await r.setex("k", 60, "v");
    r.down = true;
    expect(await r.incrWithTtl("k2", 60)).toBeNull();
    expect(await r.get("k")).toBeNull();
    r.down = false;
    expect(await r.get("k")).toBe("v");
  });
});
