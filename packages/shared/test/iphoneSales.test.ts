// WHAT THE IPHONE APP DOES NOT SELL: the rule, over every class of case (ROADMAP Stage 5 item 41l-ii; `iphoneSales.ts`).
// A membership type books what the booking rule lets it book (`pickCover`): a gym-floor membership the open-gym class
// types alone, any other every class type or the ones it names. It is kept out of the iPhone app where one of those has an
// online class on the timetable, at a business outside the United States. The expected answers are written out case by
// case from Apple's rule and the booking rule's words, then checked against the booking rule itself. The routes' own test
// (`apps/api/test/iphoneSales.routes.test.ts`) runs it on a real timetable.
import { describe, expect, it } from "vitest";
import {
  SQUARE_COUNTRIES,
  booksAnOnlineClass,
  giveHeldMembership,
  iphoneKeepsOnlineOut,
  pickCover,
  type ClassCover,
  type HeldMembership,
  type OnlineClassType,
} from "../src/index.js";

const YOGA = "00000000-0000-4000-8000-00000000000a";
const SPIN = "00000000-0000-4000-8000-00000000000b";
const FLOOR = "00000000-0000-4000-8000-00000000000c";

const yoga: OnlineClassType = { id: YOGA, openGym: false };
const spin: OnlineClassType = { id: SPIN, openGym: false };
const floor: OnlineClassType = { id: FLOOR, openGym: true };

const gymFloor: ClassCover = { access: "gym_only", coversAllClasses: true, classTypeIds: [] };
const everyClass: ClassCover = { access: "all_classes", coversAllClasses: true, classTypeIds: [] };
const yogaPack: ClassCover = { access: "all_classes", coversAllClasses: false, classTypeIds: [YOGA] };
const spinPack: ClassCover = { access: "all_classes", coversAllClasses: false, classTypeIds: [SPIN] };
const eightAMonth: ClassCover = { access: "limited", coversAllClasses: false, classTypeIds: [YOGA, SPIN] };
const trainingAlone: ClassCover = { access: "all_classes", coversAllClasses: false, classTypeIds: [] };

const CASES: [string, ClassCover, OnlineClassType[], boolean][] = [
  ["no online class: every class is sold", everyClass, [], false],
  ["no online class: the gym floor is sold", gymFloor, [], false],
  ["every class, yoga online", everyClass, [yoga], true],
  ["every class, an open-gym slot online (it includes that class type too)", everyClass, [floor], true],
  ["yoga's pack, yoga online", yogaPack, [yoga], true],
  ["spin's pack, yoga online", spinPack, [yoga], false],
  ["spin's pack, yoga and spin online", spinPack, [yoga, spin], true],
  ["8 a month of yoga and spin, spin online", eightAMonth, [spin], true],
  ["8 a month of yoga and spin, the open gym online", eightAMonth, [floor], false],
  ["gym floor, yoga online", gymFloor, [yoga], false],
  ["gym floor, yoga and spin online", gymFloor, [yoga, spin], false],
  ["gym floor, the open gym online", gymFloor, [floor], true],
  ["personal training alone (no class), every class type online", trainingAlone, [yoga, spin, floor], false],
];

function given(): HeldMembership {
  const made = giveHeldMembership({ kind: "recurring", termCount: 1, termUnit: "month", packClasses: null, packDays: null, priceMinor: 4999 }, "2026-12-01", true, "2026-12-01");
  if (!made.ok) throw new Error(`not given: ${made.reason}`);
  return made.membership;
}

describe("booksAnOnlineClass", () => {
  it.each(CASES)("%s", (_name, cover, online, kept) => {
    expect(booksAnOnlineClass(cover, online)).toBe(kept);
  });

  // The booking rule's own answer: kept out exactly where a membership of this type could book one of the online classes.
  it.each(CASES)("as the booking rule books: %s", (_name, cover, online, kept) => {
    const membership = given();
    const books = online.some((type) => {
      const coversClass = cover.coversAllClasses || cover.classTypeIds.includes(type.id);
      const held = { id: "h1", membership, access: cover.access, coversClass, bookingsLimit: cover.access === "limited" ? 8 : null, bookingsPeriod: cover.access === "limited" ? ("month" as const) : null, used: 0 };
      return pickCover({ gymHasTypes: true, openGym: type.openGym, classDay: "2026-12-14", held: [held] }).ok;
    });
    expect(books).toBe(kept);
  });
});

describe("iphoneKeepsOnlineOut", () => {
  it("only the United States lets the app sell what books an online class, of every country Square takes payments in", () => {
    expect(Object.fromEntries(SQUARE_COUNTRIES.map((c) => [c, iphoneKeepsOnlineOut(c)]))).toEqual({ US: false, CA: true, GB: true, IE: true, FR: true, ES: true, AU: true, JP: true });
  });
  it("India (Razorpay, when it comes) and a business with no country are kept out too", () => {
    expect(iphoneKeepsOnlineOut("IN")).toBe(true);
    expect(iphoneKeepsOnlineOut(null)).toBe(true);
  });
});
