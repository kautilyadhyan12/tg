// The one rule for extra photo scans (ROADMAP Stage 5 21i-i), over every class of case, before review. The record's
// shape is RevenueCat's own sample answer first (revenuecat.com/docs/api-v1/customer-info-model, read 2026-12-15),
// then the shapes it can hold that the sample does not show: a Test Store purchase, a gift's, another product, a
// list it cannot be, no list at all.
import { describe, expect, it } from "vitest";
import { revenueCatCustomerSchema, SCAN_PACK_ON_SALE, SCAN_PACK_PRODUCTS, type RevenueCatCustomer } from "@app/shared";
import { decidePacks, readScanPacks, scansLeft, unusedByPack, usableToday, type HeldPack } from "../src/modules/scanPacks/rule.js";

/** The products by the names the stores hold, written here by hand and never read from the list under test. */
const NOW = "kwazo_scans_150";
const BEFORE = "kwazo_scans_100";

/** RevenueCat's sample answer, as its page prints it, with only the product renamed to ours. */
const SAMPLE = {
  request_date: "2019-07-26T17:40:10Z",
  request_date_ms: 1564162810884,
  subscriber: {
    entitlements: { pro_cat: { expires_date: null, grace_period_expires_date: null, product_identifier: "onetime", purchase_date: "2019-04-05T21:52:45Z" } },
    first_seen: "2019-02-21T00:08:41Z",
    management_url: "https://apps.apple.com/account/subscriptions",
    non_subscriptions: { onetime: [{ id: "cadba0c81b", is_sandbox: true, purchase_date: "2019-04-05T21:52:45Z", store: "app_store" }] },
    original_app_user_id: "XXX-XXXXX-XXXXX-XX",
    original_application_version: "1.0",
    original_purchase_date: "2019-01-30T23:54:10Z",
    other_purchases: {},
    subscriptions: {},
  },
};

const record = (nonSubscriptions: unknown, at = 1_765_800_000_000): RevenueCatCustomer =>
  revenueCatCustomerSchema.parse({ ...SAMPLE, request_date_ms: at, subscriber: { ...SAMPLE.subscriber, non_subscriptions: nonSubscriptions } });
const purchase = (id: string, store = "play_store", sandbox = false) => ({ id, is_sandbox: sandbox, purchase_date: "2026-12-15T10:00:00Z", store });

describe("WORST THING (21l): a purchase gives its own product's scans, never another's and never none", () => {
  const given = (list: unknown) => {
    return readScanPacks(record(list)).packs.map((p) => [p.purchaseRef, p.productId, p.scans]);
  };

  it.each<[string, unknown, unknown[]]>([
    ["$1.99's product gives 150", { [NOW]: [purchase("a")] }, [["a", NOW, 150]]],
    ["the one before it still gives 100", { [BEFORE]: [purchase("b")] }, [["b", BEFORE, 100]]],
    ["both in one record: each its own", { [BEFORE]: [purchase("b")], [NOW]: [purchase("a"), purchase("c", "app_store")] }, [["b", BEFORE, 100], ["a", NOW, 150], ["c", NOW, 150]]],
    ["with Google Play's purchase option after each", { [`${NOW}:worldwide`]: [purchase("a")], [`${BEFORE}:india`]: [purchase("b")] }, [["a", NOW, 150], ["b", BEFORE, 100]]],
    ["round one's L1: the 100's list cannot be read: the 150 bought beside it is given", { [BEFORE]: [{ id: 42 }], [NOW]: [purchase("a")] }, [["a", NOW, 150]]],
    ["...nor is it a list at all", { [BEFORE]: "x", [NOW]: [purchase("a")] }, [["a", NOW, 150]]],
    ["one purchase that cannot be read beside two that can, in one list: the two are given", { [NOW]: [purchase("a"), { ...purchase("bad"), purchase_date: "yesterday" }, purchase("c")] }, [["a", NOW, 150], ["c", NOW, 150]]],
    ["a name that only begins like ours is another product", { kwazo_scans_1500: [purchase("x")], kwazo_scans_15: [purchase("y")], kwazo_scans_150_india: [purchase("z")] }, []],
  ])("%s", (_why, list, want) => {
    expect(given(list)).toEqual(want);
  });

  it("no product ever leaves the list, and the 150 is the one on sale", () => {
    // Whoever takes a product off the list leaves everybody who bought it, and is told later, with nothing.
    expect(Object.fromEntries(SCAN_PACK_PRODUCTS.map((p) => [p.productId, p.scans]))).toMatchObject({ [NOW]: 150, [BEFORE]: 100 });
    expect(SCAN_PACK_ON_SALE).toEqual({ productId: NOW, scans: 150 });
  });

  it.each<[string, unknown, { unknownProducts: string[]; listed: string[] }]>([
    ["a store sold a product we do not know: named, so it is logged", { kwazo_scans_500: [purchase("x")] }, { unknownProducts: ["kwazo_scans_500"], listed: ["x"] }],
    ["the same from the Test Store, which sells for nothing: not named", { kwazo_scans_500: [purchase("x", "test_store")] }, { unknownProducts: [], listed: ["x"] }],
    ["a product we do not know, in a shape we cannot read: named", { kwazo_scans_500: [{ id: "x" }, { id: 7 }, null] }, { unknownProducts: ["kwazo_scans_500"], listed: ["x"] }],
    ["...not even a list: named", { kwazo_scans_500: "x" }, { unknownProducts: ["kwazo_scans_500"], listed: [] }],
    ["a product we do not know with nothing bought: not named", { kwazo_scans_500: [] }, { unknownProducts: [], listed: [] }],
    ["beside ours: ours is read, the other named", { kwazo_scans_500: [purchase("x")], [NOW]: [purchase("a")] }, { unknownProducts: ["kwazo_scans_500"], listed: ["a", "x"] }],
  ])("%s", (_why, list, want) => {
    const read = readScanPacks(record(list));
    expect(read.whole).toBe(true); // another product's shape is never a reason to doubt ours
    expect(read.unknownProducts).toEqual(want.unknownProducts);
    expect([...read.listed].sort()).toEqual(want.listed);
    expect(read.packs.some((p) => p.purchaseRef === "x")).toBe(false); // it gives nothing
  });
});

describe("readScanPacks: what RevenueCat's record says was bought", () => {
  it("RevenueCat's own sample, its product renamed to ours, is one pack of 150", () => {
    const sample = record({ [NOW]: SAMPLE.subscriber.non_subscriptions.onetime });
    expect(readScanPacks(sample)).toEqual({
      whole: true,
      answeredAt: new Date(1_765_800_000_000),
      listed: new Set(["cadba0c81b"]),
      unknownProducts: [],
      packs: [{ purchaseRef: "cadba0c81b", productId: NOW, store: "app_store", sandbox: true, scans: 150, boughtAt: new Date("2019-04-05T21:52:45Z") }],
    });
    // As printed, with RevenueCat's own product name, it is no pack of ours.
    expect(readScanPacks(revenueCatCustomerSchema.parse(SAMPLE))).toMatchObject({ whole: true, packs: [] });
  });

  const cases: [string, unknown, { refs: string[]; whole: boolean }][] = [
    ["Google Play, a tester's purchase with Google's test card", { [NOW]: [purchase("a", "play_store", true)] }, { refs: ["a"], whole: true }],
    ["Google Play and the App Store, two packs", { [NOW]: [purchase("a"), purchase("b", "app_store")] }, { refs: ["a", "b"], whole: true }],
    ["RevenueCat's Test Store: bought for nothing by any copy holding its key", { [NOW]: [purchase("t", "test_store")] }, { refs: [], whole: true }],
    ["a gift's store: a gift is an entitlement, never scans", { [NOW]: [purchase("p", "promotional")] }, { refs: [], whole: true }],
    ["a store RevenueCat adds later", { [NOW]: [purchase("s", "stripe")] }, { refs: [], whole: true }],
    ["the store's name in capitals, as a webhook writes it", { [NOW]: [purchase("c", "PLAY_STORE")] }, { refs: [], whole: true }],
    ["another product", { kwazo_scans_1000: [purchase("o")], "kwazo_pro:monthly": [purchase("m")] }, { refs: [], whole: true }],
    ["an empty list", {}, { refs: [], whole: true }],
    ["no list at all (a record that never bought one)", undefined, { refs: [], whole: true }],
    ["null", null, { refs: [], whole: true }],
    ["one bad purchase beside a good one: the good one read, and not the whole", { [NOW]: [purchase("a"), { id: 42 }] }, { refs: ["a"], whole: false }],
    ["a purchase with no id", { [NOW]: [{ is_sandbox: false, purchase_date: "2026-12-15T10:00:00Z", store: "play_store" }] }, { refs: [], whole: false }],
    ["an id that is a number", { [NOW]: [{ ...purchase("x"), id: 42 }] }, { refs: [], whole: false }],
    ["a date that is no date", { [NOW]: [{ ...purchase("x"), purchase_date: "yesterday" }] }, { refs: [], whole: false }],
    ["a list that is not a list", { [NOW]: purchase("x") }, { refs: [], whole: false }],
    ["a string", "kwazo_scans_150", { refs: [], whole: false }],
    ["a malformed purchase of another product does not stop ours being read", { kwazo_scans_1000: [{ id: null }], [NOW]: [purchase("a")] }, { refs: ["a"], whole: true }],
    ["our product with one of Google Play's purchase options after it, as its plans carry a base plan (21e-v)", { "kwazo_scans_150:worldwide": [purchase("a")] }, { refs: ["a"], whole: true }],
    ["...beside the plain name: both", { [NOW]: [purchase("a")], "kwazo_scans_150:worldwide": [purchase("b")] }, { refs: ["a", "b"], whole: true }],
    ["...in a shape we cannot read", { "kwazo_scans_150:worldwide": "x" }, { refs: [], whole: false }],
    ["the whole list an array, not an object", [purchase("a")], { refs: [], whole: false }],
  ];
  it.each(cases)("%s", (_why, list, want) => {
    const read = readScanPacks(record(list));
    expect({ refs: read.packs.map((p) => p.purchaseRef), whole: read.whole }).toEqual(want);
  });
});

describe("decidePacks: what to give, take back and give back", () => {
  const T0 = new Date("2026-12-15T10:00:00Z");
  const later = new Date("2026-12-15T10:05:00Z");
  const earlier = new Date("2026-12-15T09:55:00Z");
  const held = (id: string, more: Partial<HeldPack> = {}): HeldPack => ({ id: `row-${id}`, purchaseRef: id, recordId: "rec-priya", scans: 100, takenBack: 0, answeredAt: T0, refunded: null, ...more });
  /** `also`: purchases the record lists under a product this server does not know. */
  const read = (refs: string[], answeredAt = later, also: string[] = [], whole = true) => ({
    whole,
    answeredAt,
    listed: new Set([...refs, ...also]),
    unknownProducts: also.length > 0 ? ["kwazo_scans_500"] : [],
    packs: refs.map((r) => ({ purchaseRef: r, productId: NOW, store: "play_store" as const, sandbox: false, scans: 150, boughtAt: T0 })),
  });
  const refs = (d: ReturnType<typeof decidePacks>) => ({ give: d.give.map((p) => p.purchaseRef), refund: d.refund.map((p) => p.purchaseRef), restore: d.restore.map((p) => p.purchaseRef) });

  const cases: [string, HeldPack[], Parameters<typeof decidePacks>[0]["reading"], { give: string[]; refund: string[]; restore: string[] }][] = [
    ["a new purchase is given", [], read(["a"]), { give: ["a"], refund: [], restore: [] }],
    ["one purchase listed twice in one answer is given once", [], read(["a", "a"]), { give: ["a"], refund: [], restore: [] }],
    ["a purchase already held is not given again", [held("a")], read(["a"]), { give: [], refund: [], restore: [] }],
    ["one new beside one held: the new one alone", [held("a")], read(["a", "b"]), { give: ["b"], refund: [], restore: [] }],
    ["gone from a newer answer: refunded", [held("a")], read([]), { give: [], refund: ["a"], restore: [] }],
    ["WORST THING (21l): listed under a product this server does not know (an older server after a newer one): never refunded", [held("a")], read([], later, ["a"]), { give: [], refund: [], restore: [] }],
    ["WORST THING (round one's L1): an answer with a purchase that does not read: a new one is given, and a held one missing is never refunded", [held("a")], read(["b"], later, [], false), { give: ["b"], refund: [], restore: [] }],
    ["...and one refunded before that is back is given back", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read(["a"], later, [], false), { give: [], refund: [], restore: ["a"] }],
    ["a purchase of a product this server does not know: nothing given", [], read([], later, ["x"]), { give: [], refund: [], restore: [] }],
    ["...beside a pack really gone: that one is refunded", [held("a")], read([], later, ["x"]), { give: [], refund: ["a"], restore: [] }],
    ["refunded, then listed only under a product this server does not know: nothing given back", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read([], later, ["a"]), { give: [], refund: [], restore: [] }],
    ["gone from an OLDER answer than the one that gave it: kept", [held("a")], read([], earlier), { give: [], refund: [], restore: [] }],
    ["gone from an answer at the same instant: kept", [held("a")], read([], T0), { give: [], refund: [], restore: [] }],
    ["gone, but read from another record: not this record's to take back", [held("a", { recordId: "rec-other" })], read([]), { give: [], refund: [], restore: [] }],
    ["already refunded and still gone: nothing again", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read([]), { give: [], refund: [], restore: [] }],
    ["refunded, then back in a newer answer: given back", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read(["a"]), { give: [], refund: [], restore: ["a"] }],
    ["refunded, back only in an older answer: stays refunded", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read(["a"], earlier), { give: [], refund: [], restore: [] }],
    ["refunded, back in an answer at the same instant as the refund's: stays refunded", [held("a", { refunded: { answeredAt: T0 }, takenBack: 40 })], read(["a"], T0), { give: [], refund: [], restore: [] }],
    ["refunded from another record, back in this one: not this record's", [held("a", { recordId: "rec-other", refunded: { answeredAt: T0 } })], read(["a"]), { give: [], refund: [], restore: [] }],
  ];
  it.each(cases)("%s", (_why, have, reading, want) => {
    expect(refs(decidePacks({ held: have, elsewhere: [], reading, recordId: "rec-priya" }))).toEqual(want);
  });

  // RevenueCat's restore on another account moves the purchase: "transfer" (its restore behaviour page).
  const elsewhere = (id: string, more: Partial<HeldPack> = {}) => ({ ...held(id, { recordId: "rec-leo", ...more }), userId: "leo" });
  it.each<[string, ReturnType<typeof elsewhere>[], ReturnType<typeof read>, string[]]>([
    ["Leo's purchase in Priya's record now, Leo's own not read yet: it comes to her", [elsewhere("a")], read(["a"]), ["a"]],
    ["...Leo's read first, so it looked refunded there: it comes to her still", [elsewhere("a", { refunded: { answeredAt: later }, takenBack: 100 })], read(["a"]), ["a"]],
    ["in an answer older than the one that gave it to Leo: his", [elsewhere("a")], read(["a"], earlier), []],
    ["in an answer at the same instant: his", [elsewhere("a")], read(["a"], T0), []],
    ["not in her record: nothing to do with her", [elsewhere("a")], read([]), []],
  ])("%s", (_why, theirs, reading, moved) => {
    const decided = decidePacks({ held: [], elsewhere: theirs, reading, recordId: "rec-priya" });
    expect(decided.move.map((m) => m.from.purchaseRef)).toEqual(moved);
    expect(decided.give).toEqual([]); // one purchase is never given twice
  });

  it("an answer whose list cannot be read at all gives, takes back and gives back nothing", () => {
    expect(decidePacks({ held: [held("a"), held("b", { refunded: { answeredAt: T0 } })], elsewhere: [elsewhere("c")], reading: read([], later, [], false), recordId: "rec-priya" })).toEqual({ give: [], move: [], refund: [], restore: [] });
  });
});

describe("unusedByPack and scansLeft: spent oldest pack first, a refund never moving the others", () => {
  const pack = (id: string, takenBack = 0, scans = 100) => ({ id, scans, takenBack });
  const cases: [string, ReturnType<typeof pack>[], number, Record<string, number>, number][] = [
    ["nothing used", [pack("a")], 0, { a: 100 }, 100],
    ["some used", [pack("a")], 30, { a: 70 }, 70],
    ["all used", [pack("a")], 100, { a: 0 }, 0],
    ["more used than held (no store does this): never below nothing", [pack("a")], 130, { a: 0 }, 0],
    ["two packs, the first spent first", [pack("a"), pack("b")], 120, { a: 0, b: 80 }, 80],
    ["two packs, the first part spent", [pack("a"), pack("b")], 30, { a: 70, b: 100 }, 170],
    ["the first refunded with 30 spent: it keeps its 30, the second untouched", [pack("a", 70), pack("b")], 30, { a: 0, b: 100 }, 100],
    ["the first refunded whole when unused", [pack("a", 100), pack("b")], 0, { a: 0, b: 100 }, 100],
    ["a 100 and a 150, 130 spent: the 100 first, whatever is sold now", [pack("a"), pack("b", 0, 150)], 130, { a: 0, b: 120 }, 120],
    ["a 150 refunded with 40 spent keeps its 40; the 100 beside it untouched", [pack("a", 110, 150), pack("b")], 40, { a: 0, b: 100 }, 100],
    ["the second refunded: the first's spending stays the first's", [pack("a"), pack("b", 100)], 30, { a: 70, b: 0 }, 70],
    ["a negative count read (no database gives one): taken as none", [pack("a")], -5, { a: 100 }, 100],
  ];
  it.each(cases)("%s", (_why, packs, used, unused, left) => {
    expect(Object.fromEntries(unusedByPack(packs, used))).toEqual(unused);
    expect(scansLeft(packs, used)).toBe(left);
  });
});

describe("usableToday: never past the most in a day", () => {
  const cases: [number, number, number][] = [
    [100, 0, 15],
    [100, 7, 8],
    [100, 14, 1],
    [100, 15, 0],
    [100, 20, 0],
    [3, 7, 3],
    [0, 0, 0],
  ];
  it.each(cases)("%i left, %i made today: %i", (left, today, want) => {
    expect(usableToday(left, today)).toBe(want);
  });
});
