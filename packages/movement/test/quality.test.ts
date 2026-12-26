// A counted rep's score (ROADMAP 65i-a; spec Part 2 §13.10.3). A rule that thresholds a person's reps ships with a table over
// every class of case (CLAUDE.md §4). THE WORST THING HERE: a member told that a good rep was poor. That every proper video
// scores as one is the proof's (quality*Proof.test.ts); here is the rule itself, on reps made by hand.
import { describe, expect, it } from "vitest";
import { movementSchema, type Movement } from "@app/shared/movement";
import { numbersOf, qualityOf, type FormStatus, type RepDrive, type RepResult, type SetNumbers } from "../src/index.js";
import { readMovement } from "../scripts/movementCheck.js";

const FILE = readMovement("squat");
/** The squat with round numbers, so that a change of the file's own numbers moves no case here. */
const SQUAT: Movement = {
  ...FILE,
  rules: FILE.rules.map((r) => (r.name === "feet stay in place" ? { ...r, atMost: 0.1 } : r)),
  quality: {
    range: { room: 0.1, from: "here" },
    back: { room: 0.1, said: "Not stood all the way up", next: "Stand all the way up after every squat.", from: "here" },
    tempo: { full: 0.6, none: 0.2, from: "here" },
    steady: [{ rule: "feet stay in place", room: 0.5, said: "Feet shifted", next: "Keep your feet in one place.", from: "here" }],
  },
};

interface Made extends Partial<RepDrive> {
  /** How far the hips went, how long the rep took, and how far the feet moved in it. */
  readonly went?: number | null;
  readonly ms?: number;
  readonly feet?: number | null;
  readonly form?: readonly FormStatus[];
  readonly side?: RepResult["side"];
  readonly verdict?: RepResult["verdict"];
  /** Where it came back to before the next one began, 1 standing tall; null where the camera lost it on the way. */
  readonly to?: number | null;
}
const rep = (m: Made, start = 0): RepResult => ({
  start,
  end: start + (m.ms ?? 2000),
  verdict: m.verdict ?? "counted",
  rule: null,
  reason: null,
  readings: { depth: m.went === undefined ? 0.5 : m.went, "feet stay in place": m.feet === undefined ? 0.01 : m.feet },
  standing: {},
  form: (m.form ?? []).map((status, k) => ({ mistake: `m${String(k)}`, reading: status === "unseen" ? null : 1, status })),
  turn: 0.3,
  side: m.side ?? null,
  bottom: start + 1000,
  drive: { stood: m.stood ?? 1, arm: m.arm ?? null, place: m.place ?? 0, furthestSeen: m.furthestSeen ?? true, cameBack: m.cameBack ?? true, before: m.before ?? [], other: m.other ?? null },
});
/** The reps one after another, ten seconds apart, each telling how far the one before it on the same arm came back, as the matcher's do. */
const inTurn = (reps: readonly Made[]): RepResult[] =>
  reps.map((m, k) => {
    const before = reps.slice(0, k).map((x, j) => ({ x, start: 10_000 * j })).filter(({ x }) => (x.arm ?? null) === (m.arm ?? null)).at(-1);
    return rep({ before: before === undefined ? [] : [{ arm: m.arm ?? null, start: before.start, to: before.x.to === undefined ? 1 : before.x.to }], ...m }, 10_000 * k);
  });
const of = (reps: readonly Made[], movement = SQUAT) => qualityOf(inTurn(reps), movement);
const times = (n: number, m: Made = {}): Made[] => Array.from({ length: n }, () => m);

describe("range: as far as the set's own first reps", () => {
  it.each([
    ["every rep alike", times(5), [100, 100, 100, 100, 100]],
    ["one rep: nothing to be held against", times(1), [100]],
    ["a tenth less deep loses nothing", [...times(4), { went: 0.45 }], [100, 100, 100, 100, 100]],
    ["a fifth less deep, three tenths, and half", [...times(7), { went: 0.4 }, { went: 0.35 }, { went: 0.25 }], [...times(7).map(() => 100), 75, 50, 0]],
    ["a set that fades from its first rep on: held against its best, never its first alone", [{ went: 0.5 }, { went: 0.5 }, { went: 0.5 }, { went: 0.4 }, { went: 0.35 }], [100, 100, 100, 75, 50]],
    ["two reps: against the middle of the two, since there is no telling which was right", [{ went: 0.5 }, { went: 0.4 }], [100, 97]],
    ["a third of the reps read deeper than the rest, or a quarter: the rest are no worse for it", [{}, {}, { went: 0.7 }, {}, {}, { went: 0.7 }, {}, {}, { went: 0.7 }, {}, {}], times(11).map(() => 100)],
    ["a set swung further once it was under way: its strict first reps lose nothing", [...times(4), ...times(8, { went: 0.7 })], times(12).map(() => 100)],
    ["nor a strict one after the swung ones", [...times(3), ...times(5, { went: 0.7 }), {}], times(9).map(() => 100)],
    // 65k: held to what four in ten of all the reps did, such a set was held to its own tired reps, and scored 100.
    ["a set that tires from its fourth rep on and stays so: every tired rep is held against the first ones", [...times(3), ...times(9, { went: 0.35 })], [100, 100, 100, ...times(9).map(() => 50)]],
    ["one that shrinks a little every rep", [0.5, 0.5, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25].map((went) => ({ went })), [100, 100, 100, 100, 75, 50, 25, 0]],
    ["one that tires at its fourth, of four", [...times(3), { went: 0.35 }], [100, 100, 100, 50]],
    ["one that changes at its third rep of four, or of five: less sure which were right, so they lose less than they would", [{}, {}, ...times(3, { went: 0.35 })], [100, 100, 88, 88, 88]],
    ["one short from its second rep on: the first alone is no mark", [{}, ...times(6, { went: 0.35 })], times(7).map(() => 100)],
    ["nearly half a set faded: the reps still held against the first", [...times(5), ...times(4, { went: 0.4 })], [100, 100, 100, 100, 100, 75, 75, 75, 75]],
    ["two of the first three misread as far too deep, and no more of the first five: the others lose a tenth by it, not a third", [{ went: 0.7 }, {}, { went: 0.7 }, {}, {}, { went: 0.7 }, {}, {}, {}, {}, {}], [100, 91, 100, 91, 91, 100, 91, 91, 91, 91, 91]],
    ["one rep the camera misread as far too deep is no mark for the others (Kd's kettlebell lunge)", [{}, {}, { went: 0.9 }, {}, {}], [100, 100, 100, 100, 100]],
    ["a first rep begun part way down that got as low as the others (his Zercher squat, a kettlebell press)", [{ went: 0.35, stood: 0.85 }, {}, {}], [100, 100, 100]],
    ["a person who stepped back and now stands lower on the picture, and goes as far", [{}, {}, { stood: 0.8 }, { stood: 0.8 }], [100, 100, 100, 100]],
    ["one start misread as far too tall lifts nobody's mark", [{}, {}, {}, { stood: 1.6 }], [100, 100, 100, 100]],
    ["and hides no shallow rep", [{}, {}, {}, { stood: 1.6 }, { went: 0.35 }], [100, 100, 100, 100, 50]],
    ["a rep whose furthest the camera did not see loses nothing", [{}, {}, {}, { went: 0.2, furthestSeen: false }], [100, 100, 100, 100]],
    ["and is no mark for the others", [{ went: 0.9, furthestSeen: false }, { went: 0.9, furthestSeen: false }, {}, {}], [100, 100, 100, 100]],
    ["nor do the tired ones after it stand in for it among the first", [{ furthestSeen: false }, {}, {}, ...times(7, { went: 0.35 })], [100, 100, 100, ...times(7).map(() => 61)]],
    ["how far it went not read at all", [{}, {}, { went: null }], [100, 100, 100]],
    ["no rep's read", times(3, { went: null }), [100, 100, 100]],
    ["the phone moved, or the person turned, and every rep after it reads shorter", [...times(3), ...times(3, { went: 0.3, place: 1 })], [100, 100, 100, 100, 100, 100]],
    ["a shallow rep after the phone moved is still seen", [...times(3), ...times(3, { went: 0.3, place: 1 }), { went: 0.21, place: 1 }], [100, 100, 100, 100, 100, 100, 50]],
    ["two arms taking turns, the far one read shorter", [{ arm: "left" }, { arm: "right", went: 0.3 }, { arm: "left" }, { arm: "right", went: 0.3 }], [100, 100, 100, 100]],
    ["a lunge's two legs, one read shorter", [{ side: "left" }, { side: "right", went: 0.3 }, { side: "left" }, { side: "right", went: 0.3 }], [100, 100, 100, 100]],
  ] as const)("%s", (_name, reps, scores) => {
    const q = of(reps as readonly Made[]);
    expect(q.reps.map((r) => r.range)).toEqual(scores);
    // No other part is touched, and the rep's score is this one.
    expect(q.reps.map((r) => [r.tempo, r.stability, r.technique, r.score])).toEqual(scores.map((s) => [100, 100, null, s]));
  });

  it("how far each rep went, as a share of the set's best, never more than all of it", () => {
    expect(of([{}, {}, {}, { went: 0.4 }, { went: 0.7 }]).reps.map((r) => r.depth)).toEqual([1, 1, 1, 0.8, 1]);
  });
});

describe("range: and as far back as the set's first reps came (65k)", () => {
  it.each<[string, readonly Made[], readonly number[]]>([
    ["every rep all the way back", times(5), [100, 100, 100, 100, 100]],
    ["a tenth of the way short loses nothing", [...times(3), { to: 0.95 }, {}], [100, 100, 100, 100, 100]],
    ["a fifth short, three tenths, and half", [...times(3), { to: 0.9 }, { to: 0.85 }, { to: 0.75 }, {}], [100, 100, 100, 75, 50, 0, 100]],
    ["from the fourth rep on never all the way back, and most of the set so", [...times(3), ...times(6, { to: 0.875 }), {}], [100, 100, 100, 63, 63, 63, 63, 63, 63, 100]],
    ["a set short of it from its very first rep: nobody can tell, and nobody loses", times(6, { to: 0.8 }), times(6).map(() => 100)],
    ["the set's last rep is not compared: the weight is put down after it", [...times(4), { to: 0.6 }], [100, 100, 100, 100, 100]],
    ["nor where it is followed by something that was no rep", [...times(4), { to: 0.6 }, { verdict: "other", to: 0.5 }, { verdict: "short" }], [100, 100, 100, 100, 100]],
    ["a wobble on the way back taken for another movement for a moment: the way back goes on to the next rep that counts", [...times(3), { to: 0.7 }, { verdict: "other", went: 0.2 }, {}], [100, 100, 100, 100, 100]],
    ["two of them", [...times(3), { to: 0.7 }, { verdict: "other", to: 0.8 }, { verdict: "short" }, {}], [100, 100, 100, 100, 100]],
    ["and one that never came all the way back even so", [...times(3), { to: 0.7 }, { verdict: "other", to: 0.8 }, {}], [100, 100, 100, 25, 100]],
    ["the camera lost it on the way back: it may have come further", [...times(3), { to: null }, {}], [100, 100, 100, 100, 100]],
    ["or on the way back after a wobble", [...times(3), { to: 0.7 }, { verdict: "other", to: null }, {}], [100, 100, 100, 100, 100]],
    ["one it lost is no mark for the others", [{ to: null }, {}, {}, { to: 0.85 }, {}], [100, 100, 100, 50, 100]],
    // On Kd's phone the first of nine curls was lost so, and the six not straightened after the third lost next to nothing.
    ["and the short ones after it never stand in for it among the first", [{ to: null }, {}, {}, ...times(6, { to: 0.85 }), {}], [100, 100, 100, ...times(6).map(() => 65), 100]],
    ["none of the first five read: the first that were are the mark", [...times(5, { to: null }), {}, {}, {}, { to: 0.85 }, {}], [...times(8).map(() => 100), 50, 100]],
    ["one of the first five read, and that one far too tall: it is no mark alone", [{ to: null }, { to: 1.6 }, ...times(3, { to: null }), ...times(5)], times(10).map(() => 100)],
    ["how far it went not seen: nothing is known of its way back either", [...times(3), { to: 0.7, furthestSeen: false }, {}], [100, 100, 100, 100, 100]],
    ["one of the first three stopped short: the others are the mark", [{ to: 0.85 }, {}, {}, {}], [50, 100, 100, 100]],
    ["one start read far too tall lifts nobody's mark", [{}, { to: 1.6 }, {}, {}, {}], [100, 100, 100, 100, 100]],
    ["a jump that gets higher, or a lockout longer than the first ones", [...times(3), { to: 1.2 }, {}], [100, 100, 100, 100, 100]],
    ["a person who stepped back and stands lower on the picture travels as far back as before", [...times(3), { stood: 0.8, to: 0.8 }, { stood: 0.8, to: 0.8 }, { stood: 0.8 }], [100, 100, 100, 100, 100, 100]],
    ["the person turned, or the phone was moved, before the next rep", [...times(3), { to: 0.6 }, { place: 1 }, { place: 1 }], [100, 100, 100, 100, 100, 100]],
    ["from the new place its own first reps are the mark", [...times(3), ...times(3, { place: 1, to: 0.7 }), { place: 1, to: 0.6 }, { place: 1 }], [100, 100, 100, 100, 100, 100, 75, 100]],
    ["two arms taking turns, the far one read lower: each is held against its own", [{ arm: "left" }, { arm: "right", to: 0.7 }, { arm: "left" }, { arm: "right", to: 0.7 }, { arm: "left", to: 0.85 }, { arm: "right", to: 0.55 }, { arm: "left" }, { arm: "right" }], [100, 100, 100, 100, 50, 50, 100, 100]],
    ["short of both ends: the lower of the two", [...times(3), { went: 0.4, to: 0.85 }, {}], [100, 100, 100, 50, 100]],
  ])("%s", (_name, reps, scores) => {
    const q = of(reps);
    expect(q.reps.map((r) => r.range)).toEqual(scores);
    expect(q.reps.map((r) => [r.tempo, r.stability, r.score])).toEqual(scores.map((s) => [100, 100, s]));
  });

  it("a rep told late, after the one that followed it: each still has its own way back", () => {
    const reps = inTurn([...times(3), { to: 0.85 }, {}, {}]);
    const [a, b, c, d, e, f] = reps;
    if (a === undefined || b === undefined || c === undefined || d === undefined || e === undefined || f === undefined) throw new Error("six reps");
    expect(qualityOf([a, b, c, e, d, f], SQUAT).reps.map((r) => r.range)).toEqual([100, 100, 100, 100, 50, 100]);
  });

  it("a movement whose file asks nothing of it loses nothing by it, and keeps no numbers of it", () => {
    const none: Movement = { ...SQUAT, quality: { ...SQUAT.quality, back: null } };
    const reps = inTurn([...times(3), { to: 0.75 }, {}]);
    expect(qualityOf(reps, none).reps.map((r) => [r.range, r.back])).toEqual([[100, 1], [100, 1], [100, 1], [100, 0.5], [100, null]]);
    expect(numbersOf(reps, none, 0).back).toBeNull();
    expect(numbersOf(reps, SQUAT, 0).back).toEqual([100, 100, 100, 50, null]);
  });
});

// Round one of 65k, H1: scored on whichever arm each rep was told as, a set of both arms fell into two, the later one's tired reps its own
// first ones, and it scored 100.
describe("two arms working together: the whole set is scored on one arm, whichever each rep was told as", () => {
  /** Reps of both arms joined in one, as the matcher joins them: told as the arm that counted, of two the one that went further, the
   *  other's own kept, and each arm's way back before it. */
  const both = (pairs: readonly { readonly left: Made; readonly right: Made }[]): RepResult[] => {
    const own = pairs.map(({ left, right }, k) => [rep({ ...left, arm: "left" }, 10_000 * k), rep({ ...right, arm: "right" }, 10_000 * k + 10)] as const);
    return own.map(([l, r], k) => {
      const was = own[k - 1];
      const pair = pairs[k - 1];
      const before = was === undefined || pair === undefined ? [] : [{ arm: "left" as const, start: was[0].start, to: pair.left.to === undefined ? 1 : pair.left.to }, { arm: "right" as const, start: was[1].start, to: pair.right.to === undefined ? 1 : pair.right.to }];
      const left = r.verdict !== "counted" || (l.verdict === "counted" && (l.readings.depth ?? 0) >= (r.readings.depth ?? 0));
      const [told, other] = left ? [l, r] : [r, l];
      return { ...told, drive: { ...told.drive, before, other } };
    });
  };
  const pairs = (left: readonly Made[], right: readonly Made[]) => left.map((l, k) => ({ left: l, right: right[k] ?? {} }));
  const went = (...of: readonly number[]): Made[] => of.map((v) => ({ went: v }));
  const other: Made = { verdict: "other", went: 0.1 };

  it.each<[string, readonly Made[], readonly Made[], string, readonly number[]]>([
    ["every rep from the fourth on less deep on both arms, told by turns: every one of them loses", went(0.5, 0.48, 0.5, 0.33, 0.35, 0.33, 0.35), went(0.48, 0.5, 0.48, 0.35, 0.33, 0.35, 0.33), "lrlrlrl", [100, 100, 100, 57, 47, 57, 47]],
    ["one arm misread by turns, the other steady, a proper set (his cable preacher curl): nobody loses", went(0.66, 0.41, 0.66, 0.41, 0.66), went(0.53, 0.51, 0.53, 0.51, 0.53), "lrlrl", [100, 100, 100, 100, 100]],
    ["the tired reps of one arm mostly not seen whole: it is no mark, however kind", [{}, {}, {}, ...times(3, { went: 0.35, furthestSeen: false })], went(0.49, 0.49, 0.49, 0.343, 0.343, 0.343), "llllll", [100, 100, 100, 50, 50, 50]],
    ["one rep of the steady arm not seen whole: still as good a mark as the other", [{}, {}, {}, { furthestSeen: false }, {}, {}], went(0.66, 0.41, 0.66, 0.41, 0.66, 0.41), "rlrlrl", times(6).map(() => 100)],
    ["one arm tires and the other goes on as before: nobody can call the rep a poor one", went(0.5, 0.5, 0.5, 0.35, 0.35), went(0.49, 0.49, 0.49, 0.49, 0.49), "lllrr", [100, 100, 100, 100, 100]],
    ["a rep the scored arm did not count is held against the other arm's own first ones", [{}, {}, {}, {}, other, {}], went(0.45, 0.45, 0.45, 0.45, 0.315, 0.45), "llllrl", [100, 100, 100, 100, 50, 100]],
    ["an arm hidden behind the body, whose wobbles were no rep of it, is no mark, however alike they are", went(0.5, 0.5, 0.5, 0.35, 0.35), times(5, other), "lllll", [100, 100, 100, 50, 50]],
    ["both arms stopping short of straight, told by turns", [{}, { went: 0.49 }, {}, { went: 0.49, to: 0.85 }, { to: 0.85 }, {}], [{ went: 0.49 }, {}, { went: 0.49 }, { to: 0.85 }, { went: 0.49, to: 0.85 }, { went: 0.49 }], "lrlrll", [100, 100, 100, 50, 52, 100]],
    ["one arm stopping short of straight, the other straightened every time", [{}, {}, {}, { to: 0.8 }, { to: 0.8 }, {}], went(0.49, 0.49, 0.49, 0.49, 0.49, 0.49), "llllll", times(6).map(() => 100)],
    ["the person turned, and from there the other arm is the steady one", [...times(4), ...[0.66, 0.41, 0.66, 0.41].map((v) => ({ went: v, place: 1 }))], [...went(0.66, 0.41, 0.66, 0.41), ...times(4, { place: 1 })], "rlrllrlr", times(8).map(() => 100)],
  ])("%s", (_name, left, right, told, scores) => {
    const reps = both(pairs(left, right));
    expect(reps.map((r) => r.drive.arm?.[0]).join("")).toBe(told);
    expect(qualityOf(reps, SQUAT).reps.map((r) => [r.range, r.score])).toEqual(scores.map((s) => [s, s]));
    // What is kept says the same: how far each went and came back, on the arm its score was read on.
    const n = numbersOf(reps, SQUAT, 0);
    expect(n.range).toEqual(scores);
    for (const [k, s] of scores.entries()) if (s < 100) expect(Math.min(n.depth[k] ?? 100, n.back?.[k] ?? 100)).toBeLessThan(90);
  });

  it("what stays still is read on that arm too, against its own first three reps", () => {
    const feet = (v: number, went: number): Made => ({ feet: v, went });
    const left = [feet(0.01, 0.5), feet(0.01, 0.49), feet(0.01, 0.5), feet(0.085, 0.49), feet(0.085, 0.5), feet(0.085, 0.49)];
    const right = [feet(0.01, 0.49), feet(0.01, 0.5), feet(0.01, 0.49), feet(0.085, 0.5), feet(0.085, 0.49), feet(0.085, 0.5)];
    const q = qualityOf(both(pairs(left, right)), SQUAT);
    expect([q.reps.map((r) => r.stability), q.moved]).toEqual([[100, 100, 100, 50, 50, 50], "feet stay in place"]);
  });
});

describe("tempo: not rushed against the set's own pace", () => {
  it.each([
    ["a slow rep never loses anything", [2000, 2000, 2000, 9000], [100, 100, 100, 100]],
    ["six tenths of the pace loses nothing; four tenths half; a fifth all", [2000, 2000, 2000, 2000, 1200, 800, 400], [100, 100, 100, 100, 100, 50, 0]],
    ["a whole set done fast is its own pace, never a stranger's", [600, 600, 600], [100, 100, 100]],
    ["two reps have no pace", [6700, 2100], [100, 100]],
    // The bar rested on the floor between later deadlifts, or later squats paused at the bottom.
    ["the first reps are never rushed because the later ones were held", [2000, 2000, 2000, 5000, 5000, 5000, 5000, 5000], [100, 100, 100, 100, 100, 100, 100, 100]],
    ["nor are the later ones, held at first and not since, against anything but the set's own pace", [5000, 5000, 5000, 2000, 2000, 2000, 2000, 2000], [100, 100, 100, 100, 100, 100, 100, 100]],
    ["one slow first rep sets no pace", [6000, 2000, 2000, 2000, 2000], [100, 100, 100, 100, 100]],
  ] as const)("%s", (_name, ms, scores) => {
    const q = of(ms.map((m) => ({ ms: m })));
    expect(q.reps.map((r) => r.tempo)).toEqual(scores);
    expect(q.reps.map((r) => [r.range, r.stability, r.score])).toEqual(scores.map((s) => [100, 100, s]));
  });

  it("a rep still out as the set ended (a sit-up's last), or not seen whole, is not timed, and sets no pace", () => {
    expect(of([{}, {}, {}, { ms: 400, cameBack: false }, { ms: 400, furthestSeen: false }]).reps.map((r) => r.tempo)).toEqual([100, 100, 100, 100, 100]);
    expect(of([{ ms: 400, cameBack: false }, {}, {}, { ms: 400 }]).reps.map((r) => r.tempo)).toEqual([100, 100, 100, 0]);
    expect(of([{}, {}, { ms: 400, cameBack: false }]).reps.map((r) => r.tempo)).toEqual([100, 100, 100]);
  });
});

describe("stability: what stays still, against the set's first three reps", () => {
  it.each([
    ["as still as the first", [0.01, 0.01, 0.01, 0.01, 0.01], [100, 100, 100, 100, 100], null],
    ["half the rule's line past the first reps loses nothing; three quarters, half; stiller, nothing", [0.01, 0.01, 0.01, 0.06, 0.085, 0], [100, 100, 100, 100, 50, 100], "feet stay in place"],
    ["the first three reps are never marked, and one of them alone moves no mark", [0.01, 0.09, 0.01, 0.085], [100, 100, 100, 50], "feet stay in place"],
    ["nor where the odd one is the very first", [0.09, 0.01, 0.01, 0.085], [100, 100, 100, 50], "feet stay in place"],
    ["not seen in a rep, or in the first ones", [null, null, null, 0.09, null], [100, 100, 100, 100, 100], null],
    ["seen in one of the first three alone", [null, 0.01, null, 0.085], [100, 100, 100, 50], "feet stay in place"],
  ] as const)("%s", (_name, feet, scores, moved) => {
    const q = of(feet.map((f) => ({ feet: f })));
    expect(q.reps.map((r) => r.stability)).toEqual(scores);
    expect(q.reps.map((r) => [r.range, r.tempo, r.score])).toEqual(scores.map((s) => [100, 100, s]));
    expect(q.moved).toBe(moved);
  });

  it("once the phone has moved, the first three reps from there are the first ones", () => {
    const after = times(4, { feet: 0.085, place: 1 });
    expect(of([...times(3), ...after]).reps.map((r) => r.stability)).toEqual([100, 100, 100, 100, 100, 100, 100]);
  });

  it("the rule that cost the set most is the one named, and the worst of them is the rep's part", () => {
    const two: Movement = { ...SQUAT, rules: SQUAT.rules.map((r) => (r.name === "feet stay down" ? { ...r, atMost: 0.1 } : r)), quality: { ...SQUAT.quality, steady: [...SQUAT.quality.steady, { rule: "feet stay down", room: 0.5, said: "Feet lifted", next: "Keep your feet flat on the floor.", from: "here" }] } };
    const made = times(5).map((m, k) => {
      const r = rep(m);
      return k < 3 ? { ...r, readings: { ...r.readings, "feet stay down": 0.01 } } : { ...r, readings: { ...r.readings, "feet stay in place": 0.07, "feet stay down": 0.085 } };
    });
    const q = qualityOf(made, two);
    expect([q.reps.map((r) => r.stability), q.moved]).toEqual([[100, 100, 100, 50, 50], "feet stay down"]);
  });

  it("the rule named is the one that cost the whole set most, not the one that cost one rep most", () => {
    const two: Movement = { ...SQUAT, rules: SQUAT.rules.map((r) => (r.name === "feet stay down" ? { ...r, atMost: 0.1 } : r)), quality: { ...SQUAT.quality, steady: [...SQUAT.quality.steady, { rule: "feet stay down", room: 0.5, said: "Feet lifted", next: "Keep your feet flat on the floor.", from: "here" }] } };
    const down = [0.01, 0.01, 0.01, 0.01, 0.08, 0.08, 0.08];
    const made = down.map((v, k) => {
      const r = rep({ feet: k === 3 ? 0.095 : 0.01 });
      return { ...r, readings: { ...r.readings, "feet stay down": v } };
    });
    expect(qualityOf(made, two).moved).toBe("feet stay down");
  });

  it("a movement with nothing the camera can compare for staying still has no such part, never a good one", () => {
    const none = of(times(4), { ...SQUAT, quality: { ...SQUAT.quality, steady: [] } });
    expect(none.reps.map((r) => [r.stability, r.score])).toEqual(times(4).map(() => [null, 100]));
  });
});

describe("technique: of the mistakes the camera could see, the share that were fine", () => {
  it.each([
    ["every mistake seen and fine", ["fine", "fine"], 100, 100],
    ["one made, one fine", ["made", "fine"], 50, 50],
    ["every mistake seen and made", ["made", "made"], 0, 0],
    ["one fine, the other not seen: scored on what was seen", ["fine", "unseen"], 100, 100],
    ["one made, the other not seen: the unseen one never lifts it", ["made", "unseen"], 0, 0],
    ["one fine of three seen, one unseen", ["fine", "made", "made", "unseen"], 33, 33],
    ["nothing seen: no part of it, never a good one, and the rep is scored on the rest", ["unseen", "unseen"], null, 100],
    ["an exercise with no mistake the camera checks: no part of it", [], null, 100],
  ] as const)("%s", (_name, form, technique, score) => {
    expect(of([{ form }]).reps.map((r) => [r.technique, r.score])).toEqual([[technique, score]]);
  });
});

describe("a rep's score is its lowest part, and only counted reps have one", () => {
  it("shallow, rushed, unsteady and a mistake made, in one rep: the lowest of them", () => {
    const [last] = of([...times(6), { went: 0.4, ms: 1000, feet: 0.085, form: ["made", "fine", "fine"] }]).reps.slice(-1);
    expect(last).toEqual({ range: 75, tempo: 75, stability: 50, technique: 67, score: 50, depth: 0.8, back: null });
  });

  it.each(["short", "other", "unseen", "refused"] as const)("a rep that did not count (%s) has no score, sets no mark and lowers nobody's", (verdict) => {
    const bad: Made = { verdict, went: 0.9, ms: 100, feet: 0.09, form: ["made"] };
    expect(of([bad, ...times(3), bad, {}]).reps.map((r) => r.score)).toEqual([100, 100, 100, 100]);
    expect(of([bad])).toEqual({ reps: [], moved: null });
  });

  it("whatever the readings, each part and score is a whole number from 0 to 100", () => {
    const odd: Made[] = [{ went: 0 }, { went: -0.2, stood: -3 }, { ms: 0 }, { ms: -5 }, { feet: -1 }, { feet: 5 }, { went: 1e9, stood: 1e9 }, { stood: Number.EPSILON }];
    for (const reps of [odd, odd.slice(0, 2), times(4, { went: 0, ms: 0, feet: 0 }), times(3, { went: -1 })]) {
      for (const r of of(reps).reps) for (const v of [r.range, r.tempo, r.stability ?? 0, r.score]) expect([Number.isInteger(v), v >= 0, v <= 100]).toEqual([true, true, true]);
    }
  });
});

describe("each rep's numbers, kept for the form report (65i-b)", () => {
  /** A rep begun at `start`, at its furthest `out` ms later and back `back` ms after that. */
  const timed = (start: number, out: number, back: number, m: Made = {}): RepResult => ({ ...rep({ ...m, ms: out + back }), start, bottom: start + out, end: start + out + back });
  const short = (rule: string | null): RepResult => ({ ...rep({ verdict: "short" }), rule });

  it("one of every number for each counted rep, in order: its parts, how far it went, when it began, down and back", () => {
    const reps = [timed(1000, 1200, 800), timed(4000, 1200, 800), timed(7000, 1200, 800), timed(10_000, 500, 300, { went: 0.4, feet: 0.085, form: ["made", "fine"] })];
    expect(numbersOf(reps, SQUAT, 400)).toEqual({
      range: [100, 100, 100, 75], tempo: [100, 100, 100, 50], stability: [100, 100, 100, 50], technique: [null, null, null, 50], depth: [100, 100, 100, 80], back: [null, null, null, null],
      at: [600, 3600, 6600, 9600], outMs: [1200, 1200, 1200, 500], backMs: [800, 800, 800, 300], steadyRule: "feet stay in place", short: {},
    });
  });

  it("the parts are the score's own: the lowest of a rep's parts is its score, whatever the reps", () => {
    const made = [{}, {}, {}, { went: 0.4 }, { ms: 900 }, { feet: 0.08 }, { form: ["made"] }, { to: 0.8 }, { went: 0.3, ms: 700, feet: 0.09, form: ["fine", "made"] }];
    const reps = inTurn(made as readonly Made[]);
    const n = numbersOf(reps, SQUAT, 0);
    const lowest = n.range.map((r, k) => Math.min(r, n.tempo[k] ?? 0, n.stability?.[k] ?? 100, n.technique?.[k] ?? 100));
    expect(lowest).toEqual(qualityOf(reps, SQUAT).reps.map((q) => q.score));
    expect(new Set(lowest).size).toBeGreaterThan(3);
  });

  it("reps that did not count have no numbers; those that tried and fell short are counted by their rule", () => {
    const n = numbersOf([rep({}), short("depth"), rep({ verdict: "other" }), short("depth"), short("knees bent"), rep({ verdict: "refused", form: ["made"] }), short(null), rep({ verdict: "unseen" })], SQUAT, 0);
    expect([n.range.length, n.at.length, n.short]).toEqual([1, 1, { depth: 2, "knees bent": 1 }]);
  });

  it("no rep counted: empty lists, never a made-up rep", () => {
    expect(numbersOf([short("depth")], SQUAT, 0)).toEqual({ range: [], tempo: [], stability: [], technique: null, depth: [], back: [], at: [], outMs: [], backMs: [], steadyRule: null, short: { depth: 1 } });
  });

  it("a movement with nothing that stays still says so for the whole set, never a list of good marks", () => {
    expect(numbersOf(inTurn(times(3)), { ...SQUAT, quality: { ...SQUAT.quality, steady: [] } }, 0).stability).toBeNull();
  });

  it("whole numbers only, never below nothing", () => {
    const n = numbersOf([timed(1000.4, 1200.3, 800.6), timed(100, 50.5, 20.2)], SQUAT, 500);
    expect([n.at, n.outMs, n.backMs]).toEqual([[500, 0], [1200, 51], [801, 20]]);
  });

  // Round one, L1: kept as measured, such a rep would be drawn as tall as the best and timed to the end of the set. Kept numbers
  // cannot be mended afterwards.
  it.each<[string, Partial<RepDrive>, Pick<SetNumbers, "depth" | "outMs" | "backMs">]>([
    ["seen whole", {}, { depth: [100, 100, 100, 80], outMs: [1200, 1200, 1200, 500], backMs: [800, 800, 800, 2300] }],
    ["its furthest not seen: how far it went and both its times", { furthestSeen: false }, { depth: [100, 100, 100, null], outMs: [1200, 1200, 1200, null], backMs: [800, 800, 800, null] }],
    ["never came back: its way back alone", { cameBack: false }, { depth: [100, 100, 100, 80], outMs: [1200, 1200, 1200, 500], backMs: [800, 800, 800, null] }],
    ["neither", { furthestSeen: false, cameBack: false }, { depth: [100, 100, 100, null], outMs: [1200, 1200, 1200, null], backMs: [800, 800, 800, null] }],
  ])("what the camera did not measure is null, never a number: %s", (_name, drive, want) => {
    const last = timed(10_000, 500, 2300, { went: 0.4 });
    const n = numbersOf([timed(1000, 1200, 800), timed(4000, 1200, 800), timed(7000, 1200, 800), { ...last, drive: { ...last.drive, ...drive } }], SQUAT, 0);
    expect({ depth: n.depth, outMs: n.outMs, backMs: n.backMs }).toEqual(want);
    // When it began is known all the same, and it loses nothing it was not seen to lose.
    expect([n.at[3], n.range[3], n.tempo[3]]).toEqual([10_000, drive.furthestSeen === false ? 100 : 75, 100]);
  });

  it("no rep's furthest seen, or how far it went not read: no rep has a depth, and none loses for it", () => {
    for (const reps of [times(3, { furthestSeen: false }), times(3, { went: null })]) {
      const n = numbersOf(inTurn(reps), SQUAT, 0);
      expect([n.depth, n.back, n.range]).toEqual([[null, null, null], [null, null, null], [100, 100, 100]]);
    }
  });
});

describe("a movement's file says how its reps are scored, and nothing it cannot", () => {
  const steady = (rule: string) => ({ ...FILE, quality: { ...FILE.quality, steady: [{ rule, room: 0.5, said: "Feet shifted", next: "Keep your feet in one place.", from: "here" }] } });
  it.each([
    ["none at all", { ...FILE, quality: undefined }],
    ["a rule it does not have", steady("hips stay")],
    ["a rule on where the body is, not on what stays still", steady("chest up")],
    ["a count rule", steady("depth")],
    ["a rep that loses everything at a longer time than it loses nothing", { ...FILE, quality: { ...FILE.quality, tempo: { full: 0.2, none: 0.6, from: "here" } } }],
    ["the same rule twice", { ...FILE, quality: { ...FILE.quality, steady: [...FILE.quality.steady, ...FILE.quality.steady] } }],
    ["nothing on how far a rep comes back, neither asked nor said not to be", { ...FILE, quality: { ...FILE.quality, back: undefined } }],
    ["how far it comes back with no words for it", { ...FILE, quality: { ...FILE.quality, back: { room: 0.1, from: "here" } } }],
    ["words with a full stop where a few words are asked", { ...FILE, quality: { ...FILE.quality, steady: FILE.quality.steady.map((s) => ({ ...s, said: "Your feet shifted." })) } }],
  ])("%s: refused", (_name, file) => {
    expect(movementSchema.safeParse(FILE).success).toBe(true);
    expect(movementSchema.safeParse(file).success).toBe(false);
  });
});
