// The one rule for extra photo scans (ROADMAP Stage 5 21i-i), over every class of case, before review. The record's
// shape is RevenueCat's own sample answer first (revenuecat.com/docs/api-v1/customer-info-model, read 2026-12-15),
// then the shapes it can hold that the sample does not show: a Test Store purchase, a gift's, another product, a
// list it cannot be, no list at all.
import { describe, expect, it } from "vitest";
import { revenueCatCustomerSchema, SCAN_PACK, type RevenueCatCustomer } from "@app/shared";
import { decidePacks, readScanPacks, scansLeft, unusedByPack, usableToday, type HeldPack } from "../src/modules/scanPacks/rule.js";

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

describe("readScanPacks: what RevenueCat's record says was bought", () => {
  it("RevenueCat's own sample, its product renamed to ours, is one pack of 100", () => {
    const sample = record({ [SCAN_PACK.productId]: SAMPLE.subscriber.non_subscriptions.onetime });
    expect(readScanPacks(sample)).toEqual({
      kind: "read",
      answeredAt: new Date(1_765_800_000_000),
      packs: [{ purchaseRef: "cadba0c81b", productId: SCAN_PACK.productId, store: "app_store", sandbox: true, scans: 100, boughtAt: new Date("2019-04-05T21:52:45Z") }],
    });
    // As printed, with RevenueCat's own product name, it is no pack of ours.
    expect(readScanPacks(revenueCatCustomerSchema.parse(SAMPLE))).toMatchObject({ kind: "read", packs: [] });
  });

  const cases: [string, unknown, { kind: "read"; refs: string[] } | { kind: "unknown" }][] = [
    ["Google Play, a tester's purchase with Google's test card", { [SCAN_PACK.productId]: [purchase("a", "play_store", true)] }, { kind: "read", refs: ["a"] }],
    ["Google Play and the App Store, two packs", { [SCAN_PACK.productId]: [purchase("a"), purchase("b", "app_store")] }, { kind: "read", refs: ["a", "b"] }],
    ["RevenueCat's Test Store: bought for nothing by any copy holding its key", { [SCAN_PACK.productId]: [purchase("t", "test_store")] }, { kind: "read", refs: [] }],
    ["a gift's store: a gift is an entitlement, never scans", { [SCAN_PACK.productId]: [purchase("p", "promotional")] }, { kind: "read", refs: [] }],
    ["a store RevenueCat adds later", { [SCAN_PACK.productId]: [purchase("s", "stripe")] }, { kind: "read", refs: [] }],
    ["the store's name in capitals, as a webhook writes it", { [SCAN_PACK.productId]: [purchase("c", "PLAY_STORE")] }, { kind: "read", refs: [] }],
    ["another product", { kwazo_scans_1000: [purchase("o")], "kwazo_pro:monthly": [purchase("m")] }, { kind: "read", refs: [] }],
    ["an empty list", {}, { kind: "read", refs: [] }],
    ["no list at all (a record that never bought one)", undefined, { kind: "read", refs: [] }],
    ["null", null, { kind: "read", refs: [] }],
    ["a purchase with no id", { [SCAN_PACK.productId]: [{ is_sandbox: false, purchase_date: "2026-12-15T10:00:00Z", store: "play_store" }] }, { kind: "unknown" }],
    ["an id that is a number", { [SCAN_PACK.productId]: [{ ...purchase("x"), id: 42 }] }, { kind: "unknown" }],
    ["a date that is no date", { [SCAN_PACK.productId]: [{ ...purchase("x"), purchase_date: "yesterday" }] }, { kind: "unknown" }],
    ["a list that is not a list", { [SCAN_PACK.productId]: purchase("x") }, { kind: "unknown" }],
    ["a string", "kwazo_scans_100", { kind: "unknown" }],
    ["a malformed purchase of another product does not stop ours being read", { kwazo_scans_1000: [{ id: null }], [SCAN_PACK.productId]: [purchase("a")] }, { kind: "read", refs: ["a"] }],
    ["our product with one of Google Play's purchase options after it, as its plans carry a base plan (21e-v)", { "kwazo_scans_100:india": [purchase("a")] }, { kind: "read", refs: ["a"] }],
    ["...beside the plain name: both", { [SCAN_PACK.productId]: [purchase("a")], "kwazo_scans_100:india": [purchase("b")] }, { kind: "read", refs: ["a", "b"] }],
    ["...in a shape we cannot read", { "kwazo_scans_100:india": "x" }, { kind: "unknown" }],
    ["the whole list an array, not an object", [purchase("a")], { kind: "unknown" }],
  ];
  it.each(cases)("%s", (_why, list, want) => {
    const read = readScanPacks(record(list));
    if (want.kind === "unknown") expect(read.kind).toBe("unknown");
    else expect(read.kind === "read" ? read.packs.map((p) => p.purchaseRef) : read).toEqual(want.refs);
  });
});

describe("decidePacks: what to give, take back and give back", () => {
  const T0 = new Date("2026-12-15T10:00:00Z");
  const later = new Date("2026-12-15T10:05:00Z");
  const earlier = new Date("2026-12-15T09:55:00Z");
  const held = (id: string, more: Partial<HeldPack> = {}): HeldPack => ({ id: `row-${id}`, purchaseRef: id, recordId: "rec-priya", scans: 100, takenBack: 0, answeredAt: T0, refunded: null, ...more });
  const read = (refs: string[], answeredAt = later) => ({
    kind: "read" as const,
    answeredAt,
    packs: refs.map((r) => ({ purchaseRef: r, productId: SCAN_PACK.productId, store: "play_store" as const, sandbox: false, scans: 100, boughtAt: T0 })),
  });
  const refs = (d: ReturnType<typeof decidePacks>) => ({ give: d.give.map((p) => p.purchaseRef), refund: d.refund.map((p) => p.purchaseRef), restore: d.restore.map((p) => p.purchaseRef) });

  const cases: [string, HeldPack[], Parameters<typeof decidePacks>[0]["reading"], { give: string[]; refund: string[]; restore: string[] }][] = [
    ["a new purchase is given", [], read(["a"]), { give: ["a"], refund: [], restore: [] }],
    ["one purchase listed twice in one answer is given once", [], read(["a", "a"]), { give: ["a"], refund: [], restore: [] }],
    ["a purchase already held is not given again", [held("a")], read(["a"]), { give: [], refund: [], restore: [] }],
    ["one new beside one held: the new one alone", [held("a")], read(["a", "b"]), { give: ["b"], refund: [], restore: [] }],
    ["gone from a newer answer: refunded", [held("a")], read([]), { give: [], refund: ["a"], restore: [] }],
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

  it("a list it cannot read gives, takes back and gives back nothing", () => {
    expect(decidePacks({ held: [held("a"), held("b", { refunded: { answeredAt: T0 } })], elsewhere: [elsewhere("c")], reading: { kind: "unknown", answeredAt: later }, recordId: "rec-priya" })).toEqual({ give: [], move: [], refund: [], restore: [] });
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
