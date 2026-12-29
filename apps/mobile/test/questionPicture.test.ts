import { KP, readPhoneLibrary } from "@app/shared";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BODY_RULES, BODY_SIZES } from "../src/camera/skeleton";
import { bodyShapes, cornersPath, STILL_SHRINK_LEAST, STILL_ZOOM_MOST, stillPlace, type StillPoint } from "../src/camera/stillBody";
import { CAMERA_EXERCISES, questionPictureOf } from "../src/camera/cameraExercises";
import { listFile, mediaNames } from "../src/library/store";

// The camera question's picture (ROADMAP Stage 5 53m-i; Kd's drawing docs/design/phone/pages/camera-question.webp), the rules
// that need no screen: the body drawn by the camera's own rules and sizes, where the picture sits so the body is seen whole on
// every phone, which file a list shows, and that the clean-up keeps both new pictures. The cases are the Library's own
// exercises with a picture, their points read by the phone's own model on the laptop, on four phones.

const FOLDER = `${__dirname}/../../../packages/shared/library/exercises/`;
interface RealTracked {
  id: string;
  width: number;
  height: number;
  points: StillPoint[] | null;
}
/** The Library's exercises that have a picture, by id: every one of them has its small picture and its question's picture too. */
const PICTURED: string[] = readdirSync(FOLDER).flatMap((name) => {
  const file = JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as { id: string; picture: object | null };
  return file.picture === null ? [] : [file.id];
});
/** How far across the picture's nose is, in its own pixels; none where it is not seen. */
const noseAcross = (real: RealTracked): number | null => {
  const nose = real.points?.[KP.nose];
  return nose === null || nose === undefined ? null : nose[0] * real.width;
};
/** From his nose to the end of his hair in the 45-degree hip extension's picture, of its corners' box's width: measured on the
 *  picture itself, never the code's own allowance. */
const NOSE_TO_HAIR = 89 / 632;
/** The corners' box across, and the head where it is out beyond it. */
const reachOf = (real: RealTracked, box: { left: number; right: number }) => {
  const nose = noseAcross(real);
  const past = (box.right - box.left) * NOSE_TO_HAIR;
  return { left: nose !== null && nose < box.left ? nose - past : box.left, right: nose !== null && nose > box.right ? nose + past : box.right };
};
const REAL: RealTracked[] = readdirSync(FOLDER).flatMap((name) => {
  const file = JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as { id: string; tracked?: { width: number; height: number; points: StillPoint[] | null } };
  return file.tracked === undefined ? [] : [{ id: file.id, ...file.tracked }];
});
/** Those with the camera's lines on them. */
const LINED = REAL.filter((r) => r.points !== null);

describe("the camera's own drawing, on a still picture", () => {
  const seen = (given: Partial<Record<number, [number, number]>>): StillPoint[] => Array.from({ length: 33 }, (_, k) => given[k] ?? null);
  const same = (p: readonly [number, number]) => p;

  it("a line only where both its ends are seen, a ring on each joint seen, none on a point not seen", () => {
    const shapes = bodyShapes(seen({ [KP.left_shoulder]: [10, 10], [KP.left_elbow]: [10, 20], [KP.left_hip]: [20, 40] }), BODY_RULES, same);
    // The upper arm (both ends seen) and the trunk's side (shoulder to hip); not the forearm, its wrist unseen.
    expect(shapes.lines).toEqual([[10, 20, 10, 10], [10, 10, 20, 40]]);
    expect(shapes.joints).toEqual([[10, 10], [10, 20], [20, 40]]);
  });

  it("the corners once four joints are seen, standing out a share of the body's height, twice that above, the head inside", () => {
    expect(bodyShapes(seen({ [KP.left_shoulder]: [10, 10], [KP.left_elbow]: [10, 20], [KP.left_hip]: [20, 40] }), BODY_RULES, same).box).toBeNull();
    const four = seen({ [KP.nose]: [30, 0], [KP.left_shoulder]: [10, 20], [KP.right_shoulder]: [50, 20], [KP.left_ankle]: [10, 100], [KP.right_ankle]: [50, 100] });
    const room = 100 * BODY_RULES.room;
    expect(bodyShapes(four, BODY_RULES, same).box).toEqual({ left: 10 - room, top: 0 - room * 2, right: 50 + room, bottom: 100 + room });
    // The nose reaches the box up, never across: the camera's own (BodyOverlay).
    const nosey = seen({ [KP.nose]: [99, 0], [KP.left_shoulder]: [10, 20], [KP.right_shoulder]: [50, 20], [KP.left_ankle]: [10, 100], [KP.right_ankle]: [50, 100] });
    expect(bodyShapes(nosey, BODY_RULES, same).box?.right).toBe(50 + room);
  });

  it("each corner's arm is the camera's, never past a quarter of the box either way, and turns round", () => {
    const corners = (right: number, bottom: number) => cornersPath({ left: 0, top: 0, right, bottom }, BODY_SIZES.arm, BODY_SIZES.turn);
    expect(corners(200, 300)).toBe("M0 46L0 14Q0 0 14 0L46 0M154 0L186 0Q200 0 200 14L200 46M200 254L200 286Q200 300 186 300L154 300M46 300L14 300Q0 300 0 286L0 254");
    expect(corners(40, 300)).toBe("M0 10L0 5Q0 0 5 0L10 0M30 0L35 0Q40 0 40 5L40 10M40 290L40 295Q40 300 35 300L30 300M10 300L5 300Q0 300 0 295L0 290");
    // Somebody lying down: a low box, its corners still four and never one line down its side.
    expect(corners(300, 40)).toBe("M0 10L0 5Q0 0 5 0L10 0M290 0L295 0Q300 0 300 5L300 10M300 30L300 35Q300 40 295 40L290 40M10 40L5 40Q0 40 0 35L0 30");
  });

  it("its sizes are the camera's own: the camera screen and the question draw one body", () => {
    const kotlin = readFileSync(`${__dirname}/../modules/pose-camera/android/src/main/java/expo/modules/posecamera/PoseCameraView.kt`, "utf8");
    const dp = (name: string) => Number(new RegExp(`private const val ${name} = ([0-9.]+)f`).exec(kotlin)?.[1]);
    expect(BODY_SIZES).toEqual({ halo: dp("HALO_DP"), glow: dp("GLOW_DP"), line: dp("LINE_DP"), ring: dp("RING_DP"), ringLine: dp("RING_LINE_DP"), dot: dp("DOT_DP"), corner: dp("CORNER_DP"), edge: dp("CORNER_EDGE_DP"), arm: dp("CORNER_ARM_DP"), turn: dp("CORNER_TURN_DP") });
  });
});

describe("the picture sits so the body is seen whole, on every phone (the Library's own)", () => {
  // In the screen's points: a phone held upright (411 × 914), Kd's opened folding phone's shape (1812 × 2176 at 420 dpi), a
  // small phone (720 × 1520 at 320 dpi); the band from its tallest (short words) to the least it is given (the largest text).
  const PHONES = [
    ["upright", 411, 914],
    ["opened folding", 690, 829],
    ["small", 360, 760],
  ] as const;
  const SHARES = [0.62, 0.5, 0.38];

  it("the Library's exercises with a picture each have one, with their points, but for the three flat bench presses, whose legs the model reads on the head", () => {
    expect(PICTURED.length).toBeGreaterThanOrEqual(77);
    expect(REAL.map((r) => r.id)).toEqual(PICTURED);
    expect(REAL.filter((r) => r.points === null).map((r) => r.id)).toEqual(["flat_bench_press_close_grip", "flat_bench_press_medium_grip", "flat_bench_press_wide_grip"]);
  });

  it.each(PHONES)("%s: every joint and the head lie in the room, under the clock and over the darkened foot; the picture runs to the band's edges wherever it is as large", (_, width, tall) => {
    for (const share of SHARES) {
      const height = Math.round(tall * share);
      const clearTop = 36;
      const clearFoot = Math.round(height * 0.18);
      for (const real of REAL) {
        const points = real.points ?? [];
        const box = bodyShapes(points, BODY_RULES, ([x, y]) => [x * real.width, y * real.height]).box;
        const place = stillPlace({ width, height, clearTop, clearFoot }, real, box, noseAcross(real));
        const why = `${real.id} on ${String(width)}×${String(height)}`;
        expect(place.top, why).toBeLessThanOrEqual(clearTop);
        // As tall as the band: its foot reaches the band's darkened foot, and it comes down from the top only for a head near its own top.
        if (place.height >= height) expect(place.top + place.height, why).toBeGreaterThanOrEqual(height - clearFoot - 1e-9);
        if (place.height >= height && place.top > 0 && box !== null) expect(place.top + box.top * place.scale, why).toBeCloseTo(clearTop, 6);
        expect(place.scale, why).toBeLessThanOrEqual(Math.max(width / real.width, height / real.height) * STILL_ZOOM_MOST + 1e-9);
        const reach = box === null ? real.width : reachOf(real, box).right - reachOf(real, box).left;
        expect(place.scale, why).toBeGreaterThanOrEqual(Math.min((height / real.height) * STILL_SHRINK_LEAST, (width / reach) * 0.98) - 1e-9);
        const drawn = bodyShapes(points, BODY_RULES, ([x, y]) => [place.left + x * place.width, place.top + y * place.height]);
        const head = points[KP.nose];
        const all = [...drawn.joints, ...(head === null || head === undefined ? [] : [[place.left + head[0] * place.width, place.top + head[1] * place.height] as const])];
        for (const [x, y] of all) {
          expect(x, why).toBeGreaterThanOrEqual(0);
          expect(x, why).toBeLessThanOrEqual(width);
          expect(y, why).toBeGreaterThanOrEqual(clearTop);
          expect(y, why).toBeLessThanOrEqual(height - clearFoot);
        }
      }
    }
  });

  it("never narrower than the band but where the body would not fit at its width; Kd's drawing's squat runs edge to edge", () => {
    for (const [, width, tall] of PHONES) {
      const height = Math.round(tall * 0.62);
      const band = { width, height, clearTop: 36, clearFoot: Math.round(height * 0.18) };
      for (const real of LINED) {
        const box = bodyShapes(real.points ?? [], BODY_RULES, ([x, y]) => [x * real.width, y * real.height]).box;
        if (box === null) throw new Error(`${real.id} has no body`);
        const place = stillPlace(band, real, box, noseAcross(real));
        const atWidth = width / real.width;
        const fitsAtWidth = (box.bottom - box.top) * atWidth <= height - band.clearTop - band.clearFoot && height <= real.height * atWidth;
        if (fitsAtWidth) expect(place.width, `${real.id} on ${String(width)}`).toBeGreaterThanOrEqual(width - 0.5);
      }
    }
    const squat = REAL.find((r) => r.id === "squat");
    if (squat === undefined) throw new Error("the squat has no picture");
    const box = bodyShapes(squat.points ?? [], BODY_RULES, ([x, y]) => [x * squat.width, y * squat.height]).box;
    const place = stillPlace({ width: 411, height: 567, clearTop: 36, clearFoot: 102 }, squat, box);
    expect([place.left <= 0, place.left + place.width >= 411]).toEqual([true, true]);
  });

  it("a body taller than its room (the calf raises standing at full height): its corners, body and head start under the clock", () => {
    for (const id of ["calf_raise", "smith_machine_standing_calf_raise", "standing_dumbbell_calf_raise"]) {
      const real = REAL.find((r) => r.id === id);
      if (real === undefined) throw new Error(`${id} has no picture`);
      const box = bodyShapes(real.points ?? [], BODY_RULES, ([x, y]) => [x * real.width, y * real.height]).box;
      if (box === null) throw new Error(`${id} has no body`);
      for (const [, width, tall] of PHONES) {
        const height = Math.round(tall * 0.62);
        const place = stillPlace({ width, height, clearTop: 36, clearFoot: Math.round(height * 0.18) }, real, box);
        expect(place.top + box.top * place.scale, `${id}'s corners on ${String(width)}`).toBeGreaterThanOrEqual(36 - 1e-9);
        const drawn = bodyShapes(real.points ?? [], BODY_RULES, ([x, y]) => [place.left + x * place.width, place.top + y * place.height]);
        const nose = real.points?.[KP.nose];
        const ys = [...drawn.joints.map(([, y]) => y), ...(nose === null || nose === undefined ? [] : [place.top + nose[1] * place.height])];
        expect(Math.min(...ys), `${id}'s body on ${String(width)}`).toBeGreaterThanOrEqual(36);
      }
    }
  });

  it("65d: a head out at the side of the corners (the hip extension's, lying across the picture) is whole on every phone, and no exercise whose head was in already moves", () => {
    const moved = new Set<string>();
    for (const [, width, tall] of PHONES) {
      for (const share of SHARES) {
        const height = Math.round(tall * share);
        const band = { width, height, clearTop: 36, clearFoot: Math.round(height * 0.18) };
        for (const real of LINED) {
          const box = bodyShapes(real.points ?? [], BODY_RULES, ([x, y]) => [x * real.width, y * real.height]).box;
          if (box === null) throw new Error(`${real.id} has no body`);
          const place = stillPlace(band, real, box, noseAcross(real));
          const reach = reachOf(real, box);
          const why = `${real.id} on ${String(width)}×${String(height)}`;
          expect(place.left + reach.left * place.scale, why).toBeGreaterThanOrEqual(-1e-6);
          expect(place.left + reach.right * place.scale, why).toBeLessThanOrEqual(width + 1e-6);
          const before = stillPlace(band, real, box);
          const headWasIn = before.left + reach.left * before.scale >= 0 && before.left + reach.right * before.scale <= width;
          if (headWasIn) expect(place, why).toEqual(before);
          if (Math.abs(place.left - before.left) > 1e-6 || Math.abs(place.scale - before.scale) > 1e-9) moved.add(real.id);
        }
      }
    }
    // Those whose heads were cut, the kettlebell deadlift's by its hair alone, 65e's floor press lying across its picture, 65l's burpee at the
    // top of its push-up, and no other.
    expect([...moved].sort()).toEqual(["bar_facing_burpee", "close_grip_kettlebell_floor_press", "hip_extension_45_degree", "kettlebell_deadlift"]);
  });

  it("65e: the three flat bench presses, shown with no lines: the lifter, measured on the pictures, is whole in the room on every phone", () => {
    /** His skin's reach over the three pictures, as shares of them, read from their own pixels: from foot to foot, and from hands to feet.
     *  Measured again when one of the three is made again: its new name turns `LOOKED_AT` red (`cameraLibraryJoin.test.ts`). */
    const LIFTER = { left: 0.374, right: 0.628, top: 0.456, bottom: 0.753 };
    const bare = REAL.filter((r) => r.points === null);
    expect(bare).toHaveLength(3);
    for (const [, width, tall] of PHONES) {
      for (const share of SHARES) {
        const height = Math.round(tall * share);
        const clearFoot = Math.round(height * 0.18);
        for (const real of bare) {
          const place = stillPlace({ width, height, clearTop: 36, clearFoot }, real, null, null);
          const why = `${real.id} on ${String(width)}×${String(height)}`;
          expect(place.left + LIFTER.left * place.width, why).toBeGreaterThanOrEqual(0);
          expect(place.left + LIFTER.right * place.width, why).toBeLessThanOrEqual(width);
          expect(place.top + LIFTER.top * place.height, why).toBeGreaterThanOrEqual(36);
          expect(place.top + LIFTER.bottom * place.height, why).toBeLessThanOrEqual(height - clearFoot);
        }
      }
    }
  });

  it("with no points (lines that read wrong): the picture fills the band from its top, centred across", () => {
    expect(stillPlace({ width: 411, height: 560, clearTop: 36, clearFoot: 100 }, { width: 720, height: 1280 }, null)).toEqual({ scale: 411 / 720, left: 0, top: 0, width: 411, height: 1280 * (411 / 720) });
    const wide = stillPlace({ width: 690, height: 400, clearTop: 36, clearFoot: 72 }, { width: 720, height: 1280 }, null);
    expect([wide.left, wide.top, wide.width]).toEqual([0, 0, 690]);
    // A wide picture on a tall phone: its middle in the phone's, as much cut from either side.
    const lying = stillPlace({ width: 411, height: 560, clearTop: 36, clearFoot: 100 }, { width: 1280, height: 720 }, null);
    expect(lying.left).toBeCloseTo((411 - 1280 * (560 / 720)) / 2, 6);
    // On a short, wide band (an opened folding phone at the largest text) as much is cut above it as below.
    const short = stillPlace({ width: 690, height: 315, clearTop: 36, clearFoot: 57 }, { width: 1280, height: 720 }, null);
    expect([short.left, short.top + short.height - 315]).toEqual([0, expect.closeTo(-short.top, 6)]);
  });

  it("a small body far to one side is brought in, but no edge of the picture ever comes inside the band", () => {
    const place = stillPlace({ width: 411, height: 560, clearTop: 36, clearFoot: 100 }, { width: 720, height: 1280 }, { left: 20, top: 400, right: 120, bottom: 700 });
    expect(place.scale).toBeCloseTo((411 / 720) * STILL_ZOOM_MOST, 9);
    expect(place.left).toBe(0);
    expect(place.top).toBeLessThanOrEqual(0);
    expect(place.top + place.height).toBeGreaterThanOrEqual(560);
  });
});

describe("the question's picture is asked for ahead only where the camera counts the exercise (review D3)", () => {
  it("each real exercise with one: its own file where a camera file names it at its measure, none where none does", () => {
    const real = readdirSync(FOLDER).map((name) => JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as { id: string; set: { measuredIn: string }; tracked?: { file: string } });
    for (const e of real) {
      const counted = CAMERA_EXERCISES.some((c) => c.libraryId === e.id && c.measuredIn === e.set.measuredIn);
      expect(questionPictureOf({ ...e, tracked: e.tracked ?? null }), e.id).toBe(counted && e.tracked !== undefined ? e.tracked.file : null);
    }
  });

  it("one the camera does not count (another measure, or no camera file), its picture made all the same: none", () => {
    const file = `${"a".repeat(64)}.webp`;
    expect(questionPictureOf({ id: "squat", set: { measuredIn: "reps" }, tracked: { file } })).toBe(file);
    expect(questionPictureOf({ id: "squat", set: { measuredIn: "time" }, tracked: { file } })).toBeNull();
    expect(questionPictureOf({ id: "a_count_by_hand_exercise", set: { measuredIn: "reps" }, tracked: { file } })).toBeNull();
    expect(questionPictureOf({ id: "squat", set: { measuredIn: "reps" }, tracked: null })).toBeNull();
  });
});

describe("the lists' picture, and what the clean-up keeps (53m-i)", () => {
  const sha = (c: string) => c.repeat(64);
  const picture = { file: `${sha("a")}.webp`, width: 720, height: 1280, ground: "#C0C0C0", wall: null, floor: null };

  it("a list shows the small picture where there is one, else the picture itself (an exercise published before)", () => {
    expect(listFile({ ...picture, small: { file: `${sha("b")}.webp`, width: 244, height: 432 } })).toBe(`${sha("b")}.webp`);
    expect(listFile({ ...picture, small: null })).toBe(`${sha("a")}.webp`);
    expect(listFile(null)).toBeNull();
  });

  it("every file the Library names stays, the small picture and the question's picture with them, of the real folder too", () => {
    const real = readdirSync(FOLDER).map((name) => ({ ...(JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as Record<string, unknown>), status: "live", met: 3 }));
    const library = readPhoneLibrary({ fingerprint: "c".repeat(64), version: 1, list: { exercises: real, camera: [] } });
    if (library === null) throw new Error("the real folder cannot be read as the phone reads it");
    const names = mediaNames(library);
    const smalls = library.exercises.flatMap((e) => (e.picture?.small === null || e.picture?.small === undefined ? [] : [e.picture.small.file]));
    const questions = library.exercises.flatMap((e) => (e.tracked === null ? [] : [e.tracked.file]));
    expect([smalls.length, questions.length]).toEqual([PICTURED.length, PICTURED.length]);
    for (const file of [...smalls, ...questions]) expect(names.has(file), file).toBe(true);
  });
});
