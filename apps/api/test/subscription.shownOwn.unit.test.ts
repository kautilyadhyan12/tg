// What a person is told of their own KWAZO Pro when Kd has given them some free (ROADMAP Stage 2 item 14c), over every kind
// of plan of their own: a plan they can manage or must fix is never hidden by the gift, and the day shown is never before
// the day they really stop having KWAZO Pro.
import { describe, expect, it } from "vitest";
import type { OwnSubscription } from "@app/shared";
import { shownOwn } from "../src/modules/subscription/service.js";

const at = (day: number) => `2027-01-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const own = (over: Partial<OwnSubscription> = {}): OwnSubscription => ({ interval: "month", from: "google_play", status: "active", renews: true, periodEnd: at(14), ...over });
const gift = (day: number): OwnSubscription => ({ interval: "month", from: "gift", status: "active", renews: false, periodEnd: at(day) });

describe("Your plan with KWAZO Pro free from Kd", () => {
  const cancelled = own({ renews: false });
  const failing = own({ status: "past_due", periodEnd: at(3) });
  const noEnd = own({ renews: false, periodEnd: null });
  const cases: { what: string; own: OwnSubscription | null; giftDay: number | null; shown: OwnSubscription | null }[] = [
    { what: "nothing at all", own: null, giftDay: null, shown: null },
    { what: "a plan and no gift", own: own(), giftDay: null, shown: own() },
    { what: "a gift alone", own: null, giftDay: 28, shown: gift(28) },
    { what: "a plan that renews, the gift ending later", own: own(), giftDay: 28, shown: own() },
    { what: "a plan that renews, the gift ending first", own: own(), giftDay: 5, shown: own() },
    { what: "a payment the store could not take: it must be fixed", own: failing, giftDay: 28, shown: failing },
    { what: "cancelled, ending before the gift", own: cancelled, giftDay: 28, shown: gift(28) },
    { what: "cancelled, ending with the gift", own: cancelled, giftDay: 14, shown: cancelled },
    { what: "cancelled, ending after the gift", own: cancelled, giftDay: 5, shown: cancelled },
    { what: "a plan with no end written", own: noEnd, giftDay: 28, shown: noEnd },
    { what: "RevenueCat's gift ending before Kd's", own: gift(5), giftDay: 28, shown: gift(28) },
    { what: "RevenueCat's gift ending after Kd's", own: gift(30), giftDay: 28, shown: gift(30) },
  ];
  for (const c of cases) {
    it(c.what, () => {
      expect(shownOwn(c.own, c.giftDay === null ? null : new Date(at(c.giftDay)))).toEqual(c.shown);
    });
  }
});
