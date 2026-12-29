import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cameraFileOf, movementOf } from "../src/camera/cameraExercises";
import { placesOf } from "../src/camera/bodyParts";
import { BODY_RULES } from "../src/camera/skeleton";
import { bodyShapes, stillPlace, type StillPoint } from "../src/camera/stillBody";
import { reportOf, type RepNumbers, type Wave } from "../src/screens/workout/formReport";
import { headOf, pastPoints, PAST, placeTags, reportBand, STRIP, STRIP_REPS, stripsOf, tagHeight, tagWidth, type Box } from "../src/screens/workout/reportShapes";

// Where the form report's drawings lie (ROADMAP 65i-c). THE WORST THING HERE: a wave as tall or as long as the camera never
// measured, or a tag pointing at the wrong part of the body, or lying over the body or another tag.

const wave = (over: Partial<Wave> = {}): Wave => ({ score: 100, depth: 100, back: 100, at: 0, outMs: 1000, backMs: 1000, ...over });
const set = (n: number, over: (i: number) => Partial<Wave> = () => ({})): Wave[] => Array.from({ length: n }, (_, i) => wave({ at: i * 2500, ...over(i) }));
/** Every y the line reaches, its bends' own ends left out: "M x y C cx cy cx cy x y ...". */
const ends = (path: string): [number, number][] => {
  const [move = "", ...curves] = path.split("C");
  const pair = (text: string): [number, number] => { const v = text.replace("M", "").trim().split(/\s+/).map(Number); return [v[v.length - 2] ?? NaN, v[v.length - 1] ?? NaN]; };
  return [pair(move), ...curves.map(pair)];
};

describe("each set's reps as waves", () => {
  it("as tall as the rep went, and as wide as it took", () => {
    const [strip = []] = stripsOf(set(4, (i) => (i === 1 ? { depth: 50 } : i === 2 ? { outMs: 500, backMs: 500 } : {})), 360);
    const tops = strip.map((r) => ends(r.path ?? "")[1]?.[1]);
    expect(tops).toEqual([STRIP.best, (STRIP.best + STRIP.floor) / 2, STRIP.best, STRIP.best]);
    const wide = strip.map((r) => r.to - r.from);
    expect((wide[2] ?? 0) / (wide[0] ?? 1)).toBeCloseTo(0.5, 5);
  });

  it("a rep the camera did not see in full has no wave at all, only its mark, and the others keep theirs", () => {
    const [strip = []] = stripsOf(set(3, (i) => (i === 1 ? { depth: null, back: null, outMs: null, backMs: null } : {})), 360);
    expect(strip.map((r) => r.path === null)).toEqual([false, true, false]);
    expect(strip[1]?.to).toBeGreaterThan(strip[1]?.from ?? 0);
    expect(strip[2]?.from).toBeGreaterThan(strip[1]?.to ?? 0);
  });

  it("a rep still out as the set ended stops at its top", () => {
    const [strip = []] = stripsOf(set(3, (i) => (i === 2 ? { backMs: null, back: null } : {})), 360);
    expect(ends(strip[2]?.path ?? "")).toHaveLength(2);
    expect(ends(strip[2]?.path ?? "").at(-1)?.[1]).toBe(STRIP.best);
  });

  it("a rep that stopped short on its way back ends above the floor, and the next begins there", () => {
    const [strip = []] = stripsOf(set(3, (i) => (i === 0 ? { back: 60 } : {})), 360);
    const foot = ends(strip[0]?.path ?? "").at(-1)?.[1] ?? 0;
    expect(foot).toBe(STRIP.floor - (STRIP.floor - STRIP.best) * 0.4);
    expect(ends(strip[1]?.path ?? "")[0]?.[1]).toBe(foot);
    // All the way back, or not compared (a set's last rep), it ends at the floor.
    for (const back of [100, null]) expect(ends(stripsOf(set(2, () => ({ back })), 360)[0]?.[0]?.path ?? "").at(-1)?.[1]).toBe(STRIP.floor);
  });

  it.each([1, 2, 12, 20, 21, 45, 200])("%i reps: every one once, in order, inside the strip and apart, none wider than a thumb", (n) => {
    for (const width of [250, 360, 900]) {
      const strips = stripsOf(set(n), width);
      expect(strips.flat().map((r) => r.rep)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      for (const strip of strips) {
        expect(strip.length).toBeLessThanOrEqual(STRIP_REPS);
        strip.forEach((r, i) => {
          expect(r.from).toBeGreaterThanOrEqual(i === 0 ? 0 : (strip[i - 1]?.to ?? 0));
          expect(r.to).toBeLessThanOrEqual(width + 0.001);
          expect(r.to - r.from).toBeLessThanOrEqual(64.001);
        });
      }
    }
  });

  it("the phone paused for ten minutes between two reps: a short gap, not a flat strip", () => {
    const [strip = []] = stripsOf([wave(), wave({ at: 600_000 })], 360);
    expect((strip[1]?.from ?? 0) - (strip[0]?.to ?? 0)).toBeLessThan(20);
  });

  it("no reps, or no room yet: nothing", () => {
    expect(stripsOf([], 360)).toEqual([]);
    expect(stripsOf(set(3), 0)).toEqual([]);
  });
});

describe("the tags, on every exercise's own picture and every shape of phone", () => {
  const FOLDER = join(import.meta.dirname, "..", "..", "..", "packages", "shared", "library", "exercises");
  interface Entry { id: string; set: { changeHandsEachSet?: boolean }; tracked?: { width: number; height: number; points: StillPoint[] | null } }
  const entries = readdirSync(FOLDER).map((f) => JSON.parse(readFileSync(join(FOLDER, f), "utf8")) as Entry).filter((e) => e.tracked !== undefined && movementOf(e.id) !== null);
  // Kd's phone, a small one at the largest text, an opened folding phone, a tall narrow one.
  const PHONES: readonly (readonly [string, number, number, number, number])[] = [["Kd's phone", 432, 960, 40, 1.15], ["a small phone, largest text", 360, 760, 24, 1.3], ["an opened folding phone", 690, 829, 32, 1], ["a cover screen", 280, 650, 24, 1.3]];
  const over = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  const placedOn = (e: Entry, width: number, height: number, clock: number, scale: number) => {
    const t = e.tracked;
    if (t === undefined || t.points === null) return null;
    const { points } = t;
    const band = reportBand(width, height, clock);
    const inPicture = bodyShapes(points, BODY_RULES, ([x, y]) => [x * t.width, y * t.height]);
    const nose = points[BODY_RULES.nose] ?? null;
    const place = stillPlace({ width, height: band.height, clearTop: band.clearTop, clearFoot: band.clearFoot }, t, inPicture.box, nose === null ? null : nose[0] * t.width);
    const on = ([x, y]: readonly [number, number]): readonly [number, number] => [place.left + x * place.width, place.top + y * place.height];
    const body = bodyShapes(points, BODY_RULES, on);
    const m = movementOf(e.id);
    const checks = (cameraFileOf(e.id)?.mistakes ?? []).some((x) => x.camera === "checked");
    const all = (v: number): number[] => Array.from({ length: 6 }, () => v);
    const q: RepNumbers = { range: all(100), tempo: all(100), stability: m?.quality.steady.length === 0 ? null : all(100), technique: checks ? all(100) : null, depth: all(100), back: null, at: all(0), outMs: all(900), backMs: all(900), steadyRule: null, short: {} };
    const tags = reportOf(e.id, [{ exercise: e.id, score: 100, check: { repsJudged: 6, mistakes: {} }, numbers: q }], { movement: m, camera: cameraFileOf(e.id) })?.tags ?? [];
    const toPlace = tags.map((x) => ({ key: x.key, width: tagWidth(x.label, scale), at: placesOf(x.part, points, e.set.changeHandsEachSet === true).map(on) }));
    const tall = tagHeight(scale);
    const got = placeTags(toPlace, tall, band.room, [band.back], { ...body, head: headOf(points, on, place.scale * t.height) });
    return { band, toPlace, got, tall, body };
  };

  it("there is a picture for nearly every exercise the camera scores", () => {
    expect(entries.length).toBeGreaterThanOrEqual(76);
    expect(entries.filter((e) => e.tracked?.points === null).map((e) => e.id).sort()).toEqual(["flat_bench_press_close_grip", "flat_bench_press_medium_grip", "flat_bench_press_wide_grip"]);
  });

  it.each(PHONES)("%s: every tag has its place, inside the picture, off Back and the others, at its own part of the body", (_, width, height, clock, scale) => {
    const lost: string[] = [];
    const hiding: string[] = [];
    for (const e of entries) {
      const p = placedOn(e, width, height, clock, scale);
      if (p === null) continue;
      if (p.got.length !== p.toPlace.length) lost.push(`${e.id}: ${p.toPlace.map((t) => t.key).join()} -> ${p.got.map((t) => t.key).join()}`);
      const boxes = p.got.map((g): Box & { key: string } => ({ key: g.key, left: g.left, top: g.top, right: g.left + (p.toPlace.find((t) => t.key === g.key)?.width ?? 0), bottom: g.top + p.tall }));
      for (const [i, b] of boxes.entries()) {
        expect(b.left >= p.band.room.left && b.right <= p.band.room.right && b.top >= p.band.room.top && b.bottom <= p.band.room.bottom, `${e.id} ${b.key} inside`).toBe(true);
        expect(over(b, p.band.back), `${e.id} ${b.key} over Back`).toBe(false);
        expect(boxes.slice(i + 1).some((o) => over(b, o)), `${e.id} ${b.key} over another`).toBe(false);
        const joints = p.body.joints.filter(([x, y]) => x > b.left && x < b.right && y > b.top && y < b.bottom).length;
        if (joints > 0) hiding.push(`${e.id} ${b.key} hides ${String(joints)}`);
      }
      for (const g of p.got) expect(p.toPlace.find((t) => t.key === g.key)?.at).toContainEqual(g.from);
    }
    expect(lost).toEqual([]);
    // Only a folding phone's cover, 280 points wide at the largest text, has too little room for a few: one joint at the most.
    expect(hiding.length).toBeLessThanOrEqual(width < 300 ? 5 : 0);
    expect(hiding.filter((h) => !h.endsWith("hides 1"))).toEqual([]);
  });

  // By eye on each picture (54t-iii's walk: the Dumbbell Squat Snatch's Range pointed at the empty hand held out in front; 65l: the kettlebell
  // row's bell is drawn to the hip, no hand raised, and its Range had no tag at all).
  it("the worst thing here: an exercise of one hand a set is pointed at on the arm that holds the weight, never the empty one", () => {
    const LEFT = { hands: 15, elbows: 13 };
    const RIGHT = { hands: 16, elbows: 14 };
    const HOLDS = { dumbbell_squat_snatch: RIGHT, kettlebell_push_press: LEFT, kettlebell_snatch: RIGHT, one_arm_kettlebell_row: RIGHT, one_handed_kettlebell_swing: LEFT };
    const oneHand = entries.filter((e) => e.set.changeHandsEachSet === true);
    expect(oneHand.map((e) => e.id).sort()).toEqual(Object.keys(HOLDS).sort());
    for (const [id, arm] of Object.entries(HOLDS)) {
      const points = oneHand.find((e) => e.id === id)?.tracked?.points ?? [];
      for (const part of ["hands", "elbows"] as const) expect(placesOf(part, points, true), `${id} ${part}`).toEqual([points[arm[part]]]);
      // The rest of the body has no empty side, and an exercise of both hands is pointed at on either.
      for (const part of ["trunk", "shoulders", "hips", "knees", "feet"] as const) expect(placesOf(part, points, true)).toEqual(placesOf(part, points));
    }
    const both = entries.find((e) => e.id === "barbell_power_snatch")?.tracked?.points ?? [];
    expect(placesOf("hands", both, false)).toHaveLength(2);
    // The holding arm's own elbow or hand unread, or its shoulder: no tag, sooner than one on the empty arm (round one, L3).
    for (const [id, arm] of Object.entries(HOLDS)) {
      const points = oneHand.find((e) => e.id === id)?.tracked?.points ?? [];
      const without = (k: number): StillPoint[] => points.map((p, i) => (i === k ? null : p));
      expect(placesOf("elbows", without(arm.elbows), true), `${id}, its elbow unread`).toEqual([]);
      for (const part of ["hands", "elbows"] as const) for (const k of [arm.hands, arm === LEFT ? 11 : 12]) expect(placesOf(part, without(k), true), `${id} ${part}, point ${String(k)} unread`).toEqual([]);
    }
  });

  it("a part the picture does not show has no tag, and the others keep theirs", () => {
    const room: Box = { left: 12, top: 40, right: 400, bottom: 250 };
    const got = placeTags([{ key: "range", width: 70, at: [[200, 150]] }, { key: "mistake", width: 70, at: [] }], 26, room, [], { lines: [], joints: [], head: null });
    expect(got.map((t) => t.key)).toEqual(["range"]);
  });
});

describe("the line of the last workouts", () => {
  const scores = (...v: number[]) => v.map((score, i) => ({ score, here: i === v.length - 1 }));

  it("higher scores lie higher, inside the line's own height", () => {
    const got = pastPoints(scores(76, 80, 79, 83, 84, 89), 352, 44);
    const ys = got.map((p) => p.y);
    expect([...ys].sort((a, b) => b - a)).toEqual([76, 79, 80, 83, 84, 89].map((v) => ys[[76, 80, 79, 83, 84, 89].indexOf(v)]));
    for (const y of ys) expect(y >= PAST.roof && y <= PAST.foot).toBe(true);
  });

  it("a change of two never looks like a fall off a cliff", () => {
    const [a, b] = pastPoints(scores(90, 88), 352, 44);
    expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeLessThan(5);
  });

  it.each([[100, 100], [0, 0], [0, 100], [100]])("scores %j stay on it", (...v: number[]) => {
    for (const p of pastPoints(scores(...v), 300, 44)) expect(p.y >= PAST.roof - 0.001 && p.y <= PAST.foot + 0.001 && p.x >= 0 && p.x <= 300).toBe(true);
  });

  it("on a narrow phone at the largest text the days never touch, and this workout's is always there", () => {
    const got = pastPoints(scores(70, 71, 72, 73, 74, 75, 76, 77), 220, 57);
    const shown = got.filter((p) => p.dayShown);
    for (const [i, p] of shown.entries()) if (i > 0) expect(p.x - (shown[i - 1]?.x ?? 0)).toBeGreaterThanOrEqual(57);
    expect(got.at(-1)?.dayShown).toBe(true);
    const older = pastPoints([{ score: 70, here: false }, { score: 72, here: true }, { score: 74, here: false }], 100, 57);
    expect(older.map((p) => p.dayShown)).toEqual([false, true, false]);
  });
});
