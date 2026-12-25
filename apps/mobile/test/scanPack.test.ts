// What the camera says about photo scans, and what it offers, once extra ones can be bought (ROADMAP Stage 5 21i-ii and 21l;
// Kd's drawing of 2026-12-15, rulings/2026-12-15-21i-ii.md, and rulings/2026-12-25-india-pro-price-plan.md). A rule that picks who is offered what: every class of person, as the
// server answers for them (`GET /v1/nutrition/photo-scans` and `GET /v1/nutrition/scan-packs`, as 21i-i built them).
//
// THE WORST THING: Priya pays $1.99 and the camera hides the scans she bought, or says she has scans she cannot use (Kd set
// her scans himself on the admin page, 21i-i's H1); or it says a price in the wrong money; or somebody who may not buy them
// (KWAZO Pro, the free plan) is offered them; or a member of a business is sent to KWAZO Pro (Kd, 2026-12-13).
import { describe, expect, it } from "vitest";
import type { PhotoScansLeft, ScanPacksView } from "@app/shared";
import { PACK_WAIT_MS, buttonWords, canScanPhoto, labelCostWords, packWaitingFor, readPacksAfterPaying, scanFoot, wholePrice, type PackWaiting, type ScanFoot } from "../src/screens/food/scanPack";
import type { Session } from "../src/session/session";
import type { ProNow } from "../src/screens/pro/ProState";

const DECEMBER = new Date(2026, 11, 15, 20, 0);
const day = (left: number | null, limit = 3): PhotoScansLeft => ({ window: "day", limit, left });
const month = (left: number | null): PhotoScansLeft => ({ window: "month", limit: 3, left });
const trial = (left: number, afterADay: number | null = 7): PhotoScansLeft => ({ window: "trial", limit: 5, left, gymName: "Iron Temple", afterADay });
const trialUnread: PhotoScansLeft = { window: "trial", limit: 5, left: null, gymName: "Iron Temple", afterADay: 7 };
const TRIAL_NOTE = "You have KWAZO through Iron Temple: 5 photo scans during its free trial, then 7 a day once its plan starts.";
const TRIAL_USED = "You’ve used the 5 photo scans in Iron Temple’s free trial. Members get 7 a day once its plan starts.";
const ON_SALE = { productId: "kwazo_scans_150", scans: 150 };
const packs = (over: Partial<ScanPacksView>): ScanPacksView => ({ offered: false, onSale: ON_SALE, left: 0, usableToday: 0, mostADay: 15, ...over });

type Row = [name: string, scans: PhotoScansLeft | null, packs: ScanPacksView | null, pro: ProNow, sells: boolean, foot: ScanFoot];
const NONE_LEFT_TODAY = "No photo scans left today. More tomorrow.";

describe("the camera's line and offer, for every kind of person", () => {
  it.each<Row>([
    // A member of a paying business (offered), bought nothing yet.
    ["Indian member, today's scans left", day(2), packs({ offered: true }), "pro", true, { line: "2 of 3 photo scans left today.", note: null, offer: "none" }],
    ["Indian member, today's used: the pack is offered", day(0), packs({ offered: true }), "pro", true, { line: NONE_LEFT_TODAY, note: null, offer: "buy" }],
    ["Indian member on an iPhone, which sells nothing yet: no offer", day(0), packs({ offered: true }), "pro", false, { line: NONE_LEFT_TODAY, note: null, offer: "none" }],
    // The same, with extra scans bought.
    ["WORST THING: bought, today's left: both counts said", day(2), packs({ offered: true, left: 100, usableToday: 13 }), "pro", true, { line: "2 of 3 photo scans left today · 100 extra scans.", note: null, offer: "none" }],
    ["WORST THING: bought, today's used: the extra ones said, never the offer", day(0), packs({ offered: true, left: 100, usableToday: 12 }), "pro", true, { line: "100 extra photo scans left.", note: null, offer: "none" }],
    ["one extra scan left: one scan", day(0), packs({ offered: true, left: 1, usableToday: 1 }), "pro", true, { line: "1 extra photo scan left.", note: null, offer: "none" }],
    ["15 made today: the extra ones are kept for tomorrow, and none is sold", day(0), packs({ offered: true, left: 85, usableToday: 0 }), "pro", true, {
      line: "You’ve reached 15 scans today, the daily maximum. Your 85 extra scans are saved for tomorrow.",
      note: null,
      offer: "none",
    }],
    ["15 made today, one extra kept", day(0), packs({ offered: true, left: 1, usableToday: 0 }), "pro", true, {
      line: "You’ve reached 15 scans today, the daily maximum. Your 1 extra scan is saved for tomorrow.",
      note: null,
      offer: "none",
    }],
    // Kd set the person's scans himself: the server offers nothing and lets none be used; the scans bought are not shown.
    ["WORST THING: Kd set her scans: bought scans never shown as usable", day(0, 0), packs({ offered: false, left: 50, usableToday: 0 }), "pro", true, { line: NONE_LEFT_TODAY, note: null, offer: "none" }],
    ["WORST THING: Kd set her scans to 3, one left: no extra ones beside it", day(1, 3), packs({ offered: false, left: 50, usableToday: 0 }), "pro", true, { line: "1 of 3 photo scans left today.", note: null, offer: "none" }],
    // A member of a business outside India (7 a day, the dollar list): offered the pack too (Kd, 2026-12-25), never KWAZO Pro.
    ["a business outside India, today's used: the pack is offered", day(0, 7), packs({ offered: true }), "pro", true, { line: NONE_LEFT_TODAY, note: null, offer: "buy" }],
    ["a business outside India, today's left: nothing offered yet", day(1, 7), packs({ offered: true }), "pro", true, { line: "1 of 7 photo scans left today.", note: null, offer: "none" }],
    ["WORST THING: the server offers it nothing: no pack, and no KWAZO Pro", day(0, 7), packs({ offered: false }), "pro", true, { line: NONE_LEFT_TODAY, note: null, offer: "none" }],
    // KWAZO Pro: 15 a day; packs bought before still show while they can be used.
    ["KWAZO Pro, all 15 used: nothing offered", day(0, 15), packs({ offered: false }), "pro", true, { line: NONE_LEFT_TODAY, note: null, offer: "none" }],
    ["KWAZO Pro with scans bought before", day(4, 15), packs({ offered: false, left: 30, usableToday: 4 }), "pro", true, { line: "4 of 15 photo scans left today · 30 extra scans.", note: null, offer: "none" }],
    // The free plan: 3 a month; KWAZO Pro is offered once they are used.
    ["the free plan, scans left", month(2), packs({ offered: false }), "free", true, { line: "2 of 3 photo scans left this month.", note: null, offer: "none" }],
    ["the free plan, the month's 3 used: See KWAZO Pro", month(0), packs({ offered: false }), "free", true, { line: "No photo scans left this month. More on 1 January.", note: null, offer: "see_pro" }],
    ["the free plan on a server before 21i: See KWAZO Pro", month(0), null, "free", true, { line: "No photo scans left this month. More on 1 January.", note: null, offer: "see_pro" }],
    ["the free plan on an iPhone: KWAZO Pro is still the way", month(0), packs({ offered: false }), "free", false, { line: "No photo scans left this month. More on 1 January.", note: null, offer: "see_pro" }],
    ["the plan not known yet: nobody is sent to KWAZO Pro", month(0), packs({ offered: false }), "loading", true, { line: "No photo scans left this month. More on 1 January.", note: null, offer: "none" }],
    ["the plan not readable: nobody is sent to KWAZO Pro", month(0), packs({ offered: false }), "unknown", true, { line: "No photo scans left this month. More on 1 January.", note: null, offer: "none" }],
    // Counts not read.
    ["a server before 21i: as before", day(2), null, "pro", true, { line: "2 of 3 photo scans left today.", note: null, offer: "none" }],
    ["today's count not read: nothing said", day(null), packs({ offered: true }), "pro", true, { line: null, note: null, offer: "none" }],
    ["no count read, extra ones usable: they are said", null, packs({ offered: true, left: 40, usableToday: 10 }), "pro", true, { line: "40 extra photo scans left.", note: null, offer: "none" }],
    ["nothing read at all", null, null, "pro", true, { line: null, note: null, offer: "none" }],
    // A member of a business on its free trial (4a-i; Kd, 2026-12-16): the trial's 5 for the whole trial, whose trial it
    // is under the line, and what comes once its plan starts; never "more tomorrow", never who pays.
    ["a business's free trial, scans left", trial(3), packs({ offered: false }), "pro", true, { line: "3 of 5 photo scans left.", note: TRIAL_NOTE, offer: "none" }],
    ["WORST THING: a business's free trial, all 5 used: no 'more tomorrow', no KWAZO Pro", trial(0), packs({ offered: false }), "pro", true, { line: "No photo scans left.", note: TRIAL_USED, offer: "none" }],
    ["an Indian business's free trial, all 5 used: the pack is offered", trial(0), packs({ offered: true }), "pro", true, { line: "No photo scans left.", note: TRIAL_USED, offer: "buy" }],
    ["an Indian business's free trial, scans bought: both counts said", trial(2), packs({ offered: true, left: 100, usableToday: 13 }), "pro", true, { line: "2 of 5 photo scans left · 100 extra scans.", note: TRIAL_NOTE, offer: "none" }],
    ["a business's free trial whose plan counts by the month: no number a day", trial(3, null), packs({ offered: false }), "pro", true, {
      line: "3 of 5 photo scans left.",
      note: "You have KWAZO through Iron Temple: 5 photo scans during its free trial.",
      offer: "none",
    }],
    ["a business's free trial, its count not read: nothing said", trialUnread, packs({ offered: false }), "pro", true, { line: null, note: null, offer: "none" }],
  ])("%s", (_name, scans, packsView, pro, sells, foot) => {
    expect(scanFoot(scans, packsView, pro, sells, DECEMBER)).toEqual(foot);
  });

  it("the month's scans come again on the server's 1st, said on the phone's calendar", () => {
    expect(scanFoot(month(0), null, "free", true, new Date(2026, 0, 15, 9, 0)).line).toBe("No photo scans left this month. More on 1 February.");
    // The last evening of a month, on this laptop (India) and on GitHub's machines (UTC) alike, the 1st is tomorrow; India's
    // 5:30 turn itself is scanPackIndia.test.ts'.
    expect(scanFoot(month(0), null, "free", true, new Date(2026, 2, 31, 21, 0)).line).toBe("No photo scans left this month. More tomorrow.");
  });

  it("the pack is offered again once the extra scans are used too (Kd: they buy again)", () => {
    expect(scanFoot(day(0), packs({ offered: true, left: 0, usableToday: 0 }), "pro", true, DECEMBER).offer).toBe("buy");
    expect(scanFoot(day(0), packs({ offered: true, left: 1, usableToday: 1 }), "pro", true, DECEMBER).offer).toBe("none");
  });
});

describe("whether a photo can be scanned now, and what a label's photo costs", () => {
  it.each<[string, PhotoScansLeft | null, ScanPacksView | null, boolean]>([
    ["today's left", day(1), null, true],
    ["today's used, none bought", day(0), packs({ offered: true }), false],
    ["today's used, extra ones usable", day(0), packs({ offered: true, left: 100, usableToday: 12 }), true],
    ["today's used, 15 made", day(0), packs({ offered: true, left: 85, usableToday: 0 }), false],
    ["Kd set them: none usable", day(0, 0), packs({ left: 50, usableToday: 0 }), false],
    ["a count not read never stops one", null, null, true],
    ["today's count not read", day(null), null, true],
  ])("%s", (_name, scans, packsView, can) => {
    expect(canScanPhoto(scans, packsView)).toBe(can);
  });

  it("a label's photo says which scan it uses", () => {
    expect(labelCostWords(day(5, 7), null)).toBe("Uses 1 photo scan. 5 of 7 left today.");
    expect(labelCostWords(day(0), packs({ offered: true, left: 100, usableToday: 12 }))).toBe("Uses 1 of your 100 extra photo scans.");
    expect(labelCostWords(day(2), packs({ offered: true, left: 100, usableToday: 12 }))).toBe("Uses 1 photo scan. 2 of 3 left today.");
    expect(labelCostWords(null, null)).toBe("Uses 1 photo scan.");
    expect(labelCostWords(trial(3), null)).toBe("Uses 1 photo scan. 3 of 5 left in Iron Temple’s free trial.");
    expect(canScanPhoto(trial(0), packs({ offered: false }))).toBe(false);
  });
});

describe("the store's price, said as the camera's button says it", () => {
  it.each([
    // As the two stores write prices in the countries they sell in.
    ["₹189.00", "₹189"],
    ["₹189", "₹189"],
    ["₹1,499.00", "₹1,499"],
    ["₹189.50", "₹189.50"],
    ["$1.99", "$1.99"],
    ["US$1.99", "US$1.99"],
    ["1,99 €", "1,99 €"],
    ["2,00 €", "2,00 €"],
    ["€2,00", "€2"],
    ["£1.99", "£1.99"],
    ["¥300", "¥300"],
    ["￥300", "￥300"],
    ["CHF 2.00", "CHF 2"],
    ["R$ 10,90", "R$ 10,90"],
    // Thousands, never a coin: nothing is cut from them.
    ["Rp 32.000", "Rp 32.000"],
    ["Rp\u00a032.000", "Rp\u00a032.000"],
    ["₫52,000", "₫52,000"],
    ["52.000 ₫", "52.000 ₫"],
    ["₩3,000", "₩3,000"],
    ["COP 8,000.00", "COP 8,000"],
    ["KWD 0.600", "KWD 0.600"],
  ])("%s is said %s", (store, said) => {
    expect(wholePrice(store)).toBe(said);
  });
});

describe("the camera's button says the server's number of scans, and the store's price once it is read (round one, L3; 21l)", () => {
  it.each([
    ["WORST THING: before the store has answered, no price is said: never one in the wrong money", 150, null, "Get 150 more photo scans"],
    ["in India", 150, "₹189", "Get 150 more photo scans · ₹189"],
    ["in the United States", 150, "$1.99", "Get 150 more photo scans · $1.99"],
    ["another number on sale one day: said as the server says it", 200, "$2.49", "Get 200 more photo scans · $2.49"],
  ])("%s", (_name, scans, price, words) => {
    expect(buttonWords(scans, price)).toBe(words);
  });
});

describe("a payment on its way is said for the person who paid; a pending one for 15 minutes at most (round one, H1)", () => {
  const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
  const ASHA = "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c";
  const PAID = 1_800_000_000_000;
  const waiting: PackWaiting = { userId: RAVI, kind: "pending", before: 0, at: PAID };
  const taken: PackWaiting = { userId: RAVI, kind: "received", before: 0, at: PAID };

  it.each<[string, PackWaiting | null, string | null, number, PackWaiting | null]>([
    ["nothing paid", null, RAVI, PAID, null],
    ["WORST THING: Asha, signed in after Ravi paid, is never told of his payment", waiting, ASHA, PAID + 1000, null],
    ["nobody signed in", waiting, null, PAID + 1000, null],
    ["Ravi, a minute later", waiting, RAVI, PAID + 60_000, waiting],
    ["Ravi, a moment before 15 minutes", waiting, RAVI, PAID + PACK_WAIT_MS - 1, waiting],
    ["Ravi, at 15 minutes: Google never finished it, so the camera offers the scans again", waiting, RAVI, PAID + PACK_WAIT_MS, null],
    // The re-check's L4: Google took the money and the server has not counted it: never offered again, never paid twice.
    ["WORST THING: a payment Google took is still said after 15 minutes, never sold again", taken, RAVI, PAID + PACK_WAIT_MS * 4, taken],
    ["a payment Google took is still Ravi's alone", taken, ASHA, PAID + 1000, null],
  ])("%s", (_name, paid, me, now, said) => {
    expect(packWaitingFor(paid, me, now)).toEqual(said);
  });
});

describe("WORST THING: the count read after paying is the payer's alone", () => {
  const RAVI = { id: "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a" };
  const VIEW = { offered: true, onSale: ON_SALE, left: 150, usableToday: 12, mostADay: 15 };
  /** A session whose signed-in person the test moves between the two calls, as a sign-out and a sign-in would. */
  function sessionOf(steps: { after: (number | null)[]; answers?: unknown[] }) {
    const asked: string[] = [];
    let who: string | null = RAVI.id;
    const session = {
      signedIn: (call: { method: string; path: string }) => {
        asked.push(`${call.method} ${call.path}`);
        const next = steps.after[asked.length - 1];
        if (next !== undefined) who = next === null ? null : String(next);
        const answer = steps.answers?.[asked.length - 1];
        return Promise.resolve(answer ?? { kind: "ok", data: call.path.endsWith("check") ? { view: { own: null, businesses: [] }, read: "read" } : VIEW });
      },
      state: () => (who === null ? { kind: "out" } : { kind: "in", user: { id: who } }),
    } as unknown as Session;
    return { session, asked };
  }

  it("the server reads the purchase first, then the count is read, for Ravi", async () => {
    const { session, asked } = sessionOf({ after: [] });
    expect(await readPacksAfterPaying(session, RAVI.id)).toEqual(VIEW);
    expect(asked).toEqual(["POST /v1/subscription/check", "GET /v1/nutrition/scan-packs"]);
  });

  it("somebody else signed in by the time the count came: nothing is shown", async () => {
    const { session } = sessionOf({ after: [null, 7] });
    expect(await readPacksAfterPaying(session, RAVI.id)).toBeNull();
  });

  it("signed out by then: nothing is shown", async () => {
    const { session } = sessionOf({ after: [null, null] });
    expect(await readPacksAfterPaying(session, RAVI.id)).toBeNull();
  });

  it("a count not answered is no count, never 0", async () => {
    const { session } = sessionOf({ after: [], answers: [undefined, { kind: "no_answer" }] });
    expect(await readPacksAfterPaying(session, RAVI.id)).toBeNull();
  });
});
