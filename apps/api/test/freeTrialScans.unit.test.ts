// THE FREE TRIAL'S SCANS (ROADMAP Stage 3 4a-i; Kd, 2026-12-16, rulings/2026-12-16-4a-i.md), as a table over every
// class of business subscription a member can be under, and every pair of limits the merge can meet. Pure.
//
// The rule picks, so it is swept here before review (CLAUDE.md §4, Tests): which subscriptions give the trial's 5 for
// the whole trial (only a business's own free trial, begun with that number), and which limit wins when a person has
// two (a day's beats a trial's, which beats a month's).
import { describe, expect, it } from "vitest";
import { GYM_TRIAL_SCANS, ownPlanExtraWords, type Entitlements } from "@app/shared";
import { freeTrialMeter, mergeEntitlements, ownPlanExtras } from "../src/modules/entitlements/service.js";
import type { GymTrialFacts } from "../src/modules/entitlements/repo.js";
import { quotaKey, resetsAt } from "../src/modules/quotas/service.js";

const SUB = "11111111-1111-4111-8111-111111111111";
const SUB2 = "22222222-2222-4222-8222-222222222222";
const GYM = "33333333-3333-4333-8333-333333333333";
const ENDS = new Date("2027-01-01T10:00:00.000Z");
const GYM_DOC = { meal_scan: { window: "day", limit: 7 }, route_gen: { window: "day", limit: 2 } };
const PRO_DOC = { meal_scan: { window: "day", limit: 15 }, route_gen: { window: "day", limit: 2 } };
const FREE_DOC = { meal_scan: { window: "month", limit: 3 }, route_gen: { window: "month", limit: 2 } };

const facts = (over: Partial<GymTrialFacts> = {}): GymTrialFacts => ({
  subscriptionId: SUB,
  gymId: GYM,
  status: "trialing",
  provider: "none",
  trialEndsAt: ENDS,
  trialMemberScans: GYM_TRIAL_SCANS,
  ...over,
});
const trialMeter = (id = SUB, limit = GYM_TRIAL_SCANS, endsAt = ENDS.toISOString()) =>
  ({ window: "trial", limit, trial: { id, gymId: GYM, endsAt } }) as const;

describe("which business subscriptions give the trial's scans for the whole trial", () => {
  it.each([
    { name: "a business's own free trial, begun with its number", facts: facts(), trial: true },
    { name: "a free trial begun before 2026-12-16 (no number kept)", facts: facts({ trialMemberScans: null }), trial: false },
    { name: "a free trial with no end written", facts: facts({ trialEndsAt: null }), trial: false },
    { name: "a hand-sold pilot", facts: facts({ provider: "pilot" }), trial: false },
    { name: "a trial paid through Paddle", facts: facts({ provider: "paddle" }), trial: false },
    { name: "a trial paid through Razorpay", facts: facts({ provider: "razorpay" }), trial: false },
    { name: "a paying plan", facts: facts({ status: "active", provider: "paddle" }), trial: false },
    { name: "a paying plan a free trial's number was left on", facts: facts({ status: "active" }), trial: false },
    { name: "a plan in its grace after a failed payment", facts: facts({ status: "past_due", provider: "paddle" }), trial: false },
    { name: "a trial that has ended", facts: facts({ status: "expired" }), trial: false },
    { name: "no business at all", facts: null, trial: false },
  ])("$name: trial scans $trial", ({ facts: f, trial }) => {
    expect(freeTrialMeter(f)).toEqual(trial ? trialMeter() : null);
  });

  it("the number kept on the trial is the one given, not today's constant", () => {
    expect(freeTrialMeter(facts({ trialMemberScans: 3 }))?.limit).toBe(3);
  });
});

describe("what a member gets, through the merge", () => {
  const gymRow = (f: GymTrialFacts | null) => ({ rank: 10, entitlements: null, memberEntitlements: GYM_DOC, gym: f });
  const ownRow = (doc: object) => ({ rank: 10, entitlements: doc, memberEntitlements: null, gym: null });
  const scans = (rows: Parameters<typeof mergeEntitlements>[1]): Entitlements["meal_scan"] => mergeEntitlements(FREE_DOC, rows).entitlements.meal_scan;

  it.each([
    { name: "a member of a business on its free trial", rows: [gymRow(facts())], want: trialMeter() },
    { name: "a member of a paying business", rows: [gymRow(facts({ status: "active", provider: "paddle" }))], want: { window: "day", limit: 7 } },
    { name: "a member of a trial with KWAZO Pro of their own", rows: [gymRow(facts()), ownRow(PRO_DOC)], want: { window: "day", limit: 15 } },
    { name: "a member of a trial and of a paying business", rows: [gymRow(facts()), gymRow(null)], want: { window: "day", limit: 7 } },
    { name: "a paying business listed first, then a trial", rows: [gymRow(null), gymRow(facts())], want: { window: "day", limit: 7 } },
    { name: "a member of two trials, one with more", rows: [gymRow(facts({ trialMemberScans: 3 })), gymRow(facts({ subscriptionId: SUB2 }))], want: trialMeter(SUB2) },
    {
      name: "a member of two trials of one number: the one that runs longer",
      rows: [gymRow(facts({ subscriptionId: SUB2, trialEndsAt: new Date("2027-01-05T00:00:00.000Z") })), gymRow(facts())],
      want: trialMeter(SUB2, GYM_TRIAL_SCANS, "2027-01-05T00:00:00.000Z"),
    },
    { name: "two trials alike in all but id, either order", rows: [gymRow(facts({ subscriptionId: SUB2 })), gymRow(facts())], want: trialMeter(SUB) },
    { name: "the same, the other order", rows: [gymRow(facts()), gymRow(facts({ subscriptionId: SUB2 }))], want: trialMeter(SUB) },
    { name: "a trial beside a plan counted by the month", rows: [gymRow(facts()), ownRow(FREE_DOC)], want: trialMeter() },
    { name: "the same, the other order", rows: [ownRow(FREE_DOC), gymRow(facts())], want: trialMeter() },
    { name: "a member of no business", rows: [], want: { window: "month", limit: 3 } },
  ])("$name", ({ rows, want }) => {
    expect(scans(rows)).toEqual(want);
  });

  it("the trial changes only the scans: everything else is the business's plan", () => {
    const withTrial = mergeEntitlements(FREE_DOC, [gymRow(facts())]).entitlements;
    const paying = mergeEntitlements(FREE_DOC, [gymRow(null)]).entitlements;
    expect({ ...withTrial, meal_scan: null }).toEqual({ ...paying, meal_scan: null });
    expect(withTrial.pro_features).toBe(true);
  });
});

describe("what a person's own plan still adds beside a business on its trial (the Join screen)", () => {
  const read = (rows: Parameters<typeof mergeEntitlements>[1]) => mergeEntitlements(FREE_DOC, rows).entitlements;
  const gym = read([{ rank: 10, entitlements: null, memberEntitlements: GYM_DOC, gym: facts() }]);

  it("KWAZO Pro's 15 a day, said against the trial's 5, and never which trial", () => {
    const own = read([{ rank: 10, entitlements: PRO_DOC, memberEntitlements: null, gym: null }]);
    const extra = ownPlanExtras(own, gym).find((e) => e.feature === "meal_scan");
    expect(extra).toEqual({ feature: "meal_scan", own: { window: "day", limit: 15 }, gym: { window: "trial", limit: 5 } });
    expect(extra === undefined ? null : ownPlanExtraWords(extra)).toBe("15 photo scans a day instead of 5 during the free trial");
  });
  it("a plan counted by the month adds nothing over the trial's", () => {
    const own = read([{ rank: 10, entitlements: FREE_DOC, memberEntitlements: null, gym: null }]);
    expect(ownPlanExtras(own, gym).find((e) => e.feature === "meal_scan")).toBeUndefined();
  });
});

describe("the trial's count", () => {
  const now = new Date("2026-12-20T18:30:00Z");
  it("is the trial's own, the same every day of it, and another trial's is another", () => {
    const key = quotaKey("meal_scan", "u1", trialMeter(), now);
    expect(key).toBe(`quota:meal_scan:u1:trial:${SUB}`);
    expect(quotaKey("meal_scan", "u1", trialMeter(), new Date("2026-12-30T01:00:00Z"))).toBe(key);
    expect(quotaKey("meal_scan", "u1", trialMeter(SUB2), now)).not.toBe(key);
    expect(quotaKey("meal_scan", "u1", { window: "day", limit: 7 }, now)).toBe("quota:meal_scan:u1:20261220");
  });
  it("stops counting when the trial ends: never 'more tomorrow'", () => {
    expect(resetsAt(trialMeter(), now)).toBe(ENDS.toISOString());
    expect(resetsAt({ window: "day", limit: 7 }, now)).toBe("2026-12-21T00:00:00.000Z");
  });
});
