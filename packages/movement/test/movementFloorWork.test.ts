// Floor work (ROADMAP 52c-ii; spec Part 2 §12.3): a rep counted from a body lying or seated low, its drive rising or
// falling on an angle as well as a height: the sit-up (the trunk rising from lying) and the hip thrust (the hips rising
// from low, the shoulders on a bench). The worst thing they could do to a person: count a rep nobody did. So the first
// tests are every other movement Kd's folders hold, standing and lying, which must count 0 and be told nothing under
// each, with its own numbers and with every set of numbers made with one person left out.
import { beforeAll, describe, expect, it } from "vitest";
import { movementSchema, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MovementMatcher, checkMovement, type RepResult } from "../src/index.js";
import { LEAD_IN, proofTable, proofVideos, readMovement, runMovement, withLeadIn } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { MOVEMENT_VIDEOS, isOther } from "../scripts/movementVideos.js";
import { asWritten, phoneRowsFor, type PhoneRow } from "../scripts/phoneCounts.js";
import { countOf } from "../scripts/videoCounts.js";

const SIT_UP = readMovement("sit-up");
const HIP_THRUST = readMovement("hip-thrust");
const VIDEOS = proofVideos();
const TABLES = new Map([SIT_UP, HIP_THRUST].map((m) => [m.name, proofTable(m, VIDEOS)]));
const tableOf = (m: Movement) => {
  const t = TABLES.get(m.name);
  if (t === undefined) throw new Error(`no table for ${m.name}`);
  return t;
};
const counted = (r: { readonly reps: readonly RepResult[] }): RepResult[] => r.reps.filter((x) => x.verdict === "counted");

describe.each([SIT_UP, HIP_THRUST])("the worst thing: no other movement is counted as a $name, or told anything", (movement) => {
  const rows = tableOf(movement).rows;
  const others = rows.filter((r) => isOther(r.entry, movement.name));

  it("every movement Kd's folders hold but this one is tried, from every side: standing, lying and seated, the squat's own among them", () => {
    expect(others.length).toBeGreaterThanOrEqual(110);
    expect(new Set(others.map((r) => r.entry.view))).toEqual(new Set(["side", "front", "between"]));
    expect(others.filter((r) => r.entry.movement === "squat").length).toBeGreaterThanOrEqual(25);
    // Lying or seated low: the crunches, the floor presses, a lying triceps extension, his own floor videos sitting and on all
    // fours, and under the hip thrust the sit-ups (lying, the trunk coming up), his own among them.
    const low = ["bicycle_crunch_reference", "floor_press_kettlebell_0", "reverse_crunch_decline_1 0.6-12.27 s", "triceps_extension_lying_ez", "usual_v05", "usual_v06"];
    const lowHere = movement.name === "hip-thrust" ? [...low, "sit_up_plate_1", "decline_sit_up_1 2.9-9 s", "usual_v07", "usual_v13"] : low;
    expect(lowHere.filter((l) => !others.some((r) => r.label === l))).toEqual([]);
  });

  it("each counts 0, but the open cases written on their videos", () => {
    const wrong = others.filter((r) => r.entry.open === undefined && r.count !== 0).map((r) => [r.label, r.count]);
    expect(wrong).toEqual([]);
  });

  it("and each is told nothing at all: no word for a movement of another kind", () => {
    const said = others.flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.label, (x.start - LEAD_IN) / 1000, x.reason]));
    expect(said).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(tableOf(movement).worstOther).toBe(0);
  });
});

describe("what reaches the hip thrust's depth and its hips' opening, but is no hip thrust, is held apart by two lines, each with room (54f), but one rep by one line, with room (54m-i)", () => {
  const lineOf = (name: string) => HIP_THRUST.rules.find((r) => r.name === name);
  const reached = (rows: ReturnType<typeof tableOf>["rows"]) => rows.flatMap((r) => r.reps.flatMap((x) => {
    const depth = x.readings["depth"] ?? null;
    const open = x.readings["hips open"] ?? null;
    const passes = depth !== null && open !== null && depth >= (lineOf("depth")?.atLeast ?? Infinity) && open >= (lineOf("hips open")?.atLeast ?? Infinity);
    return passes ? [{ label: r.label, verdict: x.verdict, bench: x.readings["back on the bench"] ?? null, shoulders: x.readings["shoulders stay"] ?? null }] : [];
  }));
  const rows = tableOf(HIP_THRUST).rows;
  const others = reached(rows.filter((r) => isOther(r.entry, HIP_THRUST.name)));
  const thrusts = reached(rows.filter((r) => r.entry.movement === HIP_THRUST.name)).filter((x) => x.verdict === "counted");
  const most = (xs: readonly (number | null)[]) => Math.max(...xs.filter((x): x is number => x !== null));
  const least = (xs: readonly (number | null)[]) => Math.min(...xs.filter((x): x is number => x !== null));
  // Measured 2026-12-03, as filmed. Moving either line, or a change to how a trunk or the shoulders are read, fails here:
  // the room on each side is then looked at again, never assumed.
  const CHAIR_STAND_BENCH = 34.5; // Kd's own sit-and-stand on a chair, the phone on the floor, side on (usual_v10)
  const REFERENCE_BENCH = 57.6; // Kd's Smith machine reference, from the front (hip_thrust_smith_1)
  const CHAIR_STAND_SHOULDERS = 0.291; // the same chair stand (usual_v10); until 54q-i played its clip from where she hangs, a knee raise on bars, 0.288
  // 54m-i: a cable preacher curl seen close, its legs out of the picture, moves its shoulders less than the line and is held
  // apart by the bench line alone, by far: 21.1 as filmed (41.0 under every held replay, helpers/floorWorkReplays.ts).
  const CABLE_CURL = "preacher_curl_cable_1 1.1-7 s";
  const CABLE_CURL_SHOULDERS = 0.189;
  const CABLE_CURL_BENCH = 21.1;
  // 54q-i: so is a man raising his knees on bars out of doors, his shoulders as still as a hip thruster's and his trunk hanging upright.
  const STILL_KNEE_RAISE = "parallel_bar_knee_raise_2 4.9-10.7 s";
  const STILL_KNEE_RAISE_BENCH = 11.2;
  const BARBELL_SHOULDERS = 0.164; // the barbell man, from in front and above (hip_thrust_barbell)

  it("such reps are found on other movements' videos, standing up from a chair among them, and every one is refused", () => {
    expect(others.length).toBeGreaterThanOrEqual(10);
    expect(others.some((x) => x.label === "usual_v10")).toBe(true);
    expect(others.filter((x) => x.verdict === "counted")).toEqual([]);
  });

  it("\"back on the bench\" (49): the furthest such rep reads 34.5, a counted hip thrust 57.6 at the least", () => {
    const line = lineOf("back on the bench")?.atLeast ?? Number.NaN;
    expect(most(others.map((x) => x.bench))).toBeCloseTo(CHAIR_STAND_BENCH, 1);
    expect(least(thrusts.map((x) => x.bench))).toBeCloseTo(REFERENCE_BENCH, 1);
    expect([CHAIR_STAND_BENCH < line, line < REFERENCE_BENCH]).toEqual([true, true]);
  });

  it("\"shoulders stay\" (0.21): such a rep moves its shoulders 0.291 at the least, a counted hip thrust 0.164 at the most, but the cable preacher curl and one knee raise, held by the bench line alone", () => {
    const line = lineOf("shoulders stay")?.atMost ?? Number.NaN;
    const curl = others.filter((x) => x.label === CABLE_CURL);
    expect(curl.map((x) => [x.shoulders?.toFixed(3), x.bench?.toFixed(1), x.verdict])).toEqual([[CABLE_CURL_SHOULDERS.toFixed(3), CABLE_CURL_BENCH.toFixed(1), "other"]]);
    expect([CABLE_CURL_SHOULDERS < line, CABLE_CURL_BENCH < (lineOf("back on the bench")?.atLeast ?? Number.NaN)]).toEqual([true, true]);
    const raise = others.filter((x) => x.label === STILL_KNEE_RAISE);
    expect(raise.map((x) => x.verdict)).toEqual(["other", "other"]);
    expect(most(raise.map((x) => x.bench))).toBeCloseTo(STILL_KNEE_RAISE_BENCH, 1);
    expect(least(others.filter((x) => x.label !== CABLE_CURL && x.label !== STILL_KNEE_RAISE).map((x) => x.shoulders))).toBeCloseTo(CHAIR_STAND_SHOULDERS, 3);
    expect(most(thrusts.map((x) => x.shoulders))).toBeCloseTo(BARBELL_SHOULDERS, 3);
    expect([BARBELL_SHOULDERS < line, line < CHAIR_STAND_SHOULDERS]).toEqual([true, true]);
  });
});

describe("the sit-up and the hip thrust count every rep a person counts by eye", () => {
  it.each([SIT_UP, HIP_THRUST].flatMap((m) => tableOf(m).rows.filter((r) => r.entry.movement === m.name && r.entry.reps !== null && r.entry.open === undefined).map((r) => [m.name, r.label, r] as const)))(
    "%s: %s",
    (_name, _label, r) => {
      expect(r.count).toBe(r.entry.reps);
      // With the person's own videos left out of the numbers: the same, or the case written on the video, never more.
      if (r.leftOut !== null) {
        // A written case counts exactly what it writes, fewer than by eye (round one: "fewer" alone let any lower count pass).
        const known = r.entry.leftOutOpen;
        if (known?.fewer === true) {
          expect(r.leftOut).toBeLessThan(r.entry.reps ?? 0);
          expect(r.leftOut).toBe(known.count);
        } else expect(r.leftOut).toBe(r.entry.reps);
      }
    },
  );

  it.each([SIT_UP, HIP_THRUST].map((m) => [m.name, m] as const))("the numbers in movements/%s.json are the ones movement-check sets, so these tests prove the file the phone runs", (_name, m) => {
    expect(tableOf(m).fitted.map((f) => [f.rule, f.bound])).toEqual(m.rules.map((r) => [r.name, r.atLeast ?? r.atMost]));
  });

  it("the sit-up from six people, filmed from the side, from the feet and from a phone on the floor; the hip thrust from three, side on, half turned and facing the phone", () => {
    const judged = (m: Movement) => tableOf(m).rows.filter((r) => r.entry.movement === m.name && r.entry.reps !== null);
    expect(new Set(judged(SIT_UP).map((r) => r.entry.person)).size).toBe(countOf("sit-up people counted by eye"));
    expect(counted({ reps: judged(SIT_UP).flatMap((r) => r.reps) })).toHaveLength(16);
    expect(judged(SIT_UP).some((r) => r.entry.floor === true)).toBe(true);
    // Three since 54f, when the hip thrust came to be counted by its hips opening: the barbell man, whose hips' height the
    // picture loses at the top of each thrust, is judged; the second Smith machine video stays reported (written on it).
    // With each person left out of the numbers every one still counts every thrust ("back on the bench" set from its
    // standard), and it shows floor work rising, never only falling.
    expect(new Set(judged(HIP_THRUST).map((r) => r.entry.person)).size).toBe(countOf("hip thrust people counted by eye"));
    expect(new Set(judged(HIP_THRUST).map((r) => r.entry.view))).toEqual(new Set(["side", "between", "front"]));
    expect(counted({ reps: judged(HIP_THRUST).flatMap((r) => r.reps) })).toHaveLength(8);
  });
});

describe("a body lying or seated low: the drive rises or falls, on an angle or a height", () => {
  it("the sit-up's drive is the trunk's lean, falling from lying as the trunk comes up; the hip thrust's the angle at both hips, opening (54f)", () => {
    expect([SIT_UP.drive, HIP_THRUST.drive]).toEqual([
      { measure: "trunk lean", toward: "lower" },
      { measure: "both hips", toward: "higher" },
    ]);
  });

  it("the files parse, each a rep", () => {
    expect([SIT_UP, HIP_THRUST].map((m) => [m.counting, movementSchema.safeParse(m).success])).toEqual([
      ["rep", true],
      ["rep", true],
    ]);
  });

  it("refuses a drive on the hips' own line or a left-against-right measure, by its name: only a turn, or one side against the other, changes them", () => {
    for (const measure of ["hips apart", "knees, left against right"]) {
      const m: Movement = { ...SIT_UP, drive: { measure, toward: "lower" } };
      expect(() => {
        checkMovement(m);
      }).toThrow(new RegExp(`the drive, ${measure}, is not a height, an angle or a width`));
      expect(() => new MovementMatcher(m)).toThrow();
    }
  });
});

describe("a set may end sat up after its last sit-up, held there: that sit-up is counted (the movement's lastRep)", () => {
  const plate2 = VIDEOS.find((v) => v.video.label === "sit_up_plate_2");

  it("his third sit-up, still sat up as the video ends, counts: 3 of 3", () => {
    expect(plate2).toBeDefined();
    if (plate2 === undefined) return;
    expect(runMovement(SIT_UP, plate2.video).count).toBe(3);
  });

  it("without lastRep it is not judged, as a squat whose set ends low did not stand up: 2", () => {
    if (plate2 === undefined) throw new Error("no video");
    const without: Movement = { ...SIT_UP };
    delete (without as { lastRep?: string }).lastRep;
    expect(runMovement(without, plate2.video).count).toBe(2);
  });

  it("a sit-up still on its way up when the set ends is never counted", () => {
    if (plate2 === undefined) throw new Error("no video");
    // The set ends while he rises into his third sit-up (7.4 to 7.9 s: his trunk 68 to 16 degrees), his first picture held a
    // second before as every video's is, but never his last after it: nothing held still at the end, 2.
    const t0 = plate2.video.frames[0]?.t ?? 0;
    const led = withLeadIn(plate2.video);
    const lead = (led.frames.length - plate2.video.frames.length) / 2;
    const start = led.frames[lead]?.t ?? t0;
    const frames = led.frames.slice(0, led.frames.length - lead).filter((f, k) => k < lead || f.t - start <= 7700);
    const { steady, measured } = runOf({ ...plate2.video, frames });
    const matcher = new MovementMatcher(SIT_UP, MATCH_LIMITS);
    let count = 0;
    steady.forEach((b, i) => {
      const m = measured[i];
      if (m !== undefined) count = matcher.next(b, m).count;
    });
    expect([count, matcher.finish()?.count ?? count]).toEqual([2, 2]);
  });
});
describe("the phone's own runs of every proof video (test/phone-points), judged under each by what a person would be told", () => {
  const rowsOf = new Map<string, PhoneRow[]>();
  beforeAll(() => {
    for (const m of [SIT_UP, HIP_THRUST]) rowsOf.set(m.name, phoneRowsFor(m));
  }, 600_000);

  it.each([SIT_UP, HIP_THRUST].map((m) => [m.name] as const))("under the %s the phone counts and says what the laptop does on every video, but the cases written on them", (name) => {
    const rows = rowsOf.get(name) ?? [];
    expect(rows).toHaveLength(MOVEMENT_VIDEOS.length);
    expect(rows.filter((r) => r.verdict !== "same" && !asWritten(r)).map((r) => [r.label, r.verdict, r.why])).toEqual([]);
  });

  it("the sit-up the same on every video; the hip thrust differs on its second Smith machine video, reported, exactly as written on it", () => {
    expect((rowsOf.get(SIT_UP.name) ?? []).filter((r) => r.verdict !== "same").map((r) => r.label)).toEqual([]);
    // The barbell man until 54f: counted by its hips opening, the phone reads him as the laptop does, and the second Smith
    // machine man's first thrust, which the laptop's reading loses for longer than a break, is the one difference.
    expect((rowsOf.get(HIP_THRUST.name) ?? []).filter((r) => r.verdict !== "same").map((r) => r.label)).toEqual(["hip_thrust_smith_2"]);
  });
});