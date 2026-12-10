import { describe, expect, it } from "vitest";
import { forSaleItem, pageMembership, type ForSaleIncluded, type ForSaleType } from "../src/forSale.js";
import { JOIN_WORDS, joinButtonWords } from "../src/gymPage.js";

// A line of the price list as the business's own page shows it (ROADMAP Stage 2 item 29, Q1; spec Part 3 §16.11). The page,
// the phone's list and the agreement give one answer: each price is checked against the Price line the phone's list and
// the agreement show for the same line (`forSaleItem`), and lengths are said as lengths, since the person joins on a later
// day.

const ALL: ForSaleIncluded = { access: "all_classes", bookingsLimit: null, bookingsPeriod: null, classNames: null, includesPt: false, ptLimit: null, ptPeriod: null };
const BASE: ForSaleType = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Gold Monthly",
  description: null,
  kind: "recurring",
  priceMinor: 4500,
  currency: "USD",
  termCount: 1,
  termUnit: "month",
  packClasses: null,
  packDays: null,
  joiningFeeMinor: 0,
  contractPeriods: null,
  contractThen: null,
  noticeDays: null,
  leaveFeeMinor: null,
  coolingOffDays: null,
};
const type = (over: Partial<ForSaleType>): ForSaleType => ({ ...BASE, ...over });
const GST = [{ id: "22222222-2222-4222-8222-222222222222", name: "GST", pcm: 5000 }];
const page = (t: ForSaleType, taxes = [] as typeof GST, taxIncluded = false) => pageMembership({ type: t, included: { lines: ALL, orgType: "gym" }, taxes, taxIncluded });

describe("a line on the business's own page", () => {
  it.each([
    ["a monthly membership", type({}), "join", "$45.00 every month", ["Unlimited classes", "Renews every month until you cancel"]],
    ["every 3 months", type({ termCount: 3 }), "join", "$45.00 every 3 months", ["Unlimited classes", "Renews every 3 months until you cancel"]],
    ["a yearly one", type({ priceMinor: 50000, termUnit: "year" }), "join", "$500.00 every year", ["Unlimited classes", "Renews every year until you cancel"]],
    [
      "a joining fee and a minimum term that renews",
      type({ joiningFeeMinor: 2000, contractPeriods: 12, contractThen: "renews" }),
      "join",
      "$45.00 every month",
      ["Unlimited classes", "$20.00 joining fee", "Minimum term 12 months, then renews every month until you cancel"],
    ],
    ["a 24-month term", type({ contractPeriods: 24, contractThen: "renews" }), "join", "$45.00 every month", ["Unlimited classes", "Minimum term 2 years, then renews every month until you cancel"]],
    ["a term that ends", type({ contractPeriods: 6, contractThen: "ends" }), "join", "$45.00 every month", ["Unlimited classes", "Ends after 6 months"]],
    ["paid once", type({ kind: "one_time", priceMinor: 1500, termCount: 1, termUnit: "month" }), "join", "$15.00, paid once", ["Unlimited classes", "Lasts 1 month"]],
    ["a pack", type({ kind: "pack", priceMinor: 9000, termCount: null, termUnit: null, packClasses: 10, packDays: 60 }), "join", "$90.00 for 10 classes", ["Any class", "Use within 60 days"]],
    ["a day pass", type({ kind: "pack", priceMinor: 1500, termCount: null, termUnit: null, packClasses: 1, packDays: 1 }), "join", "$15.00 for 1 class", ["The gym or any class", "Use it on the day"]],
    ["a free trial", type({ kind: "trial", priceMinor: 0, termCount: 7, termUnit: "day" }), "trial", "Free", ["Unlimited classes", "Lasts 7 days"]],
    ["a paid trial", type({ kind: "trial", priceMinor: 1000, termCount: 1, termUnit: "week" }), "trial", "$10.00", ["Unlimited classes", "Lasts 1 week"]],
  ])("%s", (_name, t, ask, price, details) => {
    const shown = page(t);
    expect(shown).toMatchObject({ typeId: t.id, name: t.name, ask, price, details, free: t.priceMinor === 0 });
  });

  it("says its tax as the agreement does, on the price and on the joining fee", () => {
    const shown = page(type({ joiningFeeMinor: 2000 }), GST, false);
    expect(shown.price).toBe("$45.00 every month, plus GST 5%");
    expect(shown.details).toContain("$20.00 joining fee, plus GST 5%");
    expect(page(type({}), GST, true).price).toBe("$45.00 every month, GST 5% included");
  });

  it("gives the same price the phone's list and the agreement give, for every line the app sells", () => {
    const sold = [
      type({}),
      type({ termCount: 3, joiningFeeMinor: 2000 }),
      type({ kind: "one_time", priceMinor: 1500 }),
      type({ kind: "pack", priceMinor: 9000, termCount: null, termUnit: null, packClasses: 10, packDays: 60 }),
    ];
    for (const t of sold) {
      for (const [taxes, included] of [[[], false], [GST, false], [GST, true]] as const) {
        const item = forSaleItem({
          type: t,
          taxes,
          taxIncluded: included,
          billDay: null,
          today: "2026-12-08",
          gym: { name: "Iron House", postalAddress: null, contactPhone: null, contactEmail: null },
          personName: "",
        });
        expect(item, t.name).not.toBeNull();
        expect(page(t, [...taxes], included).price).toBe(item?.facts.find((f) => f.label === "Price")?.value);
      }
    }
  });

  it("shows the price as its amount and what it is for, the two parts joined being the price word for word (Q3)", () => {
    const cases = [
      [type({}), [], false, "$45.00", "every month", "$45.00 every month"],
      [type({ termCount: 3 }), GST, false, "$45.00", "every 3 months, plus GST 5%", "$45.00 every 3 months, plus GST 5%"],
      [type({}), GST, true, "$45.00", "every month, GST 5% included", "$45.00 every month, GST 5% included"],
      [type({ kind: "one_time", priceMinor: 1500 }), [], false, "$15.00", "paid once", "$15.00, paid once"],
      [type({ kind: "one_time", priceMinor: 1500 }), GST, false, "$15.00", "paid once, plus GST 5%", "$15.00, paid once, plus GST 5%"],
      [type({ kind: "pack", priceMinor: 9000, termCount: null, termUnit: null, packClasses: 10, packDays: 60 }), [], false, "$90.00", "for 10 classes", "$90.00 for 10 classes"],
      [type({ kind: "pack", priceMinor: 1500, termCount: null, termUnit: null, packClasses: 1, packDays: 1 }), GST, true, "$15.00", "for 1 class, GST 5% included", "$15.00 for 1 class, GST 5% included"],
      [type({ kind: "trial", priceMinor: 1000, termCount: 1, termUnit: "week" }), [], false, "$10.00", "", "$10.00"],
      [type({ kind: "trial", priceMinor: 1000, termCount: 1, termUnit: "week" }), GST, false, "$10.00", "plus GST 5%", "$10.00, plus GST 5%"],
      [type({ kind: "trial", priceMinor: 0, termCount: 7, termUnit: "day" }), GST, false, "Free", "", "Free"],
      [type({ priceMinor: 0 }), [], false, "Free", "", "Free"],
      [type({ priceMinor: 149900, currency: "INR" }), [], false, "₹1,499.00", "every month", "₹1,499.00 every month"],
    ] as const;
    for (const [t, taxes, included, amount, per, price] of cases) {
      const shown = page(t, [...taxes], included);
      expect({ amount: shown.amount, per: shown.per, price: shown.price }, price).toEqual({ amount, per, price });
    }
  });

  it("keeps the business's description, and none for one left blank", () => {
    expect(page(type({ description: "  Our most popular plan.  " })).description).toBe("Our most popular plan.");
    expect(page(type({ description: "   " })).description).toBeNull();
  });
});

describe("what Join's box says, for every kind of line (round one's H2)", () => {
  // A free membership said "pay when you visit": a free line never asks anybody to pay, and a paid one always says so.
  const cases = [
    { ask: "join", free: false, button: "Join", intro: "Send your details, then pay when you visit Iron House.", done: "Done. Visit Iron House to pay and start." },
    { ask: "join", free: true, button: "Join", intro: "Send your details and Iron House will be in touch to arrange it.", done: "Done. Iron House will be in touch to get you started." },
    { ask: "trial", free: false, button: "Book a trial", intro: "Send your details, then pay when you visit Iron House.", done: "Done. Visit Iron House to pay and start." },
    { ask: "trial", free: true, button: "Book a free trial", intro: "Send your details and Iron House will be in touch to arrange it.", done: "Done. Iron House will be in touch to arrange your free trial." },
  ] as const;
  it.each(cases)("$ask, free $free", ({ ask, free, button, intro, done }) => {
    expect(joinButtonWords(ask, free)).toBe(button);
    expect(JOIN_WORDS.intro("Iron House", ask, free)).toBe(intro);
    expect(JOIN_WORDS.done("Iron House", ask, free)).toBe(done);
    for (const words of [JOIN_WORDS.intro("Iron House", ask, free), JOIN_WORDS.done("Iron House", ask, free)]) expect(/pay/i.test(words)).toBe(!free);
  });
});
