// A low phone's foot points (ROADMAP 54w; spec Part 2 §12.5 "As built, a low phone's foot points"). From a phone low near
// the floor the pose model guesses a foot as the shins fold over it, stretching or squashing it on the picture, and once
// threw both feet apart for a fifth of a second while a man stood still. So a foot is read only as far as it moved whole,
// and the feet's travel only inside the rep. The worst thing that could do: let a foot that truly moved (feet that shift
// out as a person goes down, a squat jack's wide stance) pass as a squat's planted feet. So the first tests draw such moves
// onto real squats, from the low camera, from the floor man's phone on the floor and raised, and from about hip height, on
// every foot the camera reads there, and none may count.
import type { MovementFrame } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { runChecks, runSteady, type Video } from "../scripts/bodyCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { LEAD_IN, countedTimes, replayed, runMovement, withLeadIn } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { editPeople } from "./helpers/body.js";
import { SQUAT, VIDEOS } from "./helpers/replays.js";

const videoOf = (label: string): { video: Video; reps: number } => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined || v.entry.reps === null) throw new Error(`no video ${label} with a count by eye`);
  return { video: v.video, reps: v.entry.reps };
};

/** Each leg below the hip: knee, ankle, heel, toes. */
const LEGS = { left: [25, 27, 29, 31], right: [26, 28, 30, 32] } as const;
type Move = "left foot" | "right foot" | "both feet apart" | "both feet one way";
/** "shifts": out over the first 40 in 100 of the rep's time, as feet that shift do on the way down, still out once the
 *  person is back up and for 0.7 s after, then back over 0.3 s; drawn on every other rep, so the rep after it starts from
 *  feet back where they stood. "at the bottom": out over the rep's first fifth, held, and back over its last fifth, so the
 *  foot is back where it stood before the person is up; drawn on every rep. */
type Shape = "shifts" | "at the bottom";

/** The body's size, picture heights a metre, while standing in the half second before `t`: the matcher measures the feet
 *  against it (the video's middle size, taken at the bottoms too, is smaller from the front, and drew 8 cm as 6). */
function standingSize(video: Video, t: number): number {
  const sizes = runSteady(runChecks(video.frames))
    .filter((b) => b.t >= t - 500 && b.t <= t && b.size !== null)
    .map((b) => b.size ?? 0)
    .sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)] ?? 0;
}

/** The counted reps a shape is drawn on, video times, each with the body's size standing before it. */
function drawnReps(video: Video, shape: Shape): { start: number; end: number; size: number }[] {
  return countedTimes(SQUAT, video)
    .filter((_, k) => shape === "at the bottom" || k % 2 === 0)
    .map((r) => ({ ...r, size: standingSize(video, r.start) }));
}

/** The video with `move` drawn on the picture at every counted rep, `shape` in time: the leg below the hip carried
 *  `metres` across the picture at the body's size standing before that rep; the bones keep their length on the picture.
 *  Nothing else changes. */
function moved(video: Video, metres: number, move: Move, shape: Shape): Video {
  const reps = drawnReps(video, shape);
  const at = (t: number): number => {
    for (const r of reps) {
      const long = r.end - r.start;
      if (shape === "at the bottom" && t >= r.start && t <= r.end) return r.size * Math.min(1, (t - r.start) / (long / 5), (r.end - t) / (long / 5));
      if (shape === "shifts" && t >= r.start && t <= r.end + 1000) return r.size * Math.max(0, Math.min(1, (t - r.start) / (0.4 * long), (r.end + 1000 - t) / 300));
    }
    return 0;
  };
  const way = (i: number): number => {
    const left = (LEGS.left as readonly number[]).includes(i);
    const right = (LEGS.right as readonly number[]).includes(i);
    if (move === "left foot") return left ? 1 : 0;
    if (move === "right foot") return right ? 1 : 0;
    if (move === "both feet apart") return left ? 1 : right ? -1 : 0;
    return left || right ? 1 : 0;
  };
  const frames: MovementFrame[] = editPeople(video.frames, (p, f) => {
    const dx = (at(f.t) * metres) / f.aspect;
    return dx === 0 ? p : { ...p, points: p.points.map(([x, y, z, v, pr], i) => [x + way(i) * dx, y, z, v, pr]) };
  });
  return { ...video, frames };
}

/** The video with both feet thrown 10 cm apart on the picture (at the body's size standing before that rep) from 0.15 s
 *  after each counted rep is back up, for `ms`: what the pose model did to the low camera's planted feet. */
function thrown(video: Video, ms: number): Video {
  const times = drawnReps(video, "at the bottom");
  const frames = editPeople(video.frames, (p, f) => {
    const after = times.find((r) => f.t > r.end + 150 && f.t <= r.end + 150 + ms);
    if (after === undefined) return p;
    const dx = (0.1 * after.size) / f.aspect;
    return { ...p, points: p.points.map(([x, y, z, v, pr], i) => [x + ((LEGS.left as readonly number[]).includes(i) ? dx : (LEGS.right as readonly number[]).includes(i) ? -dx : 0), y, z, v, pr]) };
  });
  return { ...video, frames };
}

/** Each set, and the moves drawn on it: only feet the camera reads there. Side on, the far foot hides behind the near one
 *  (on his first floor set his left foot's heel and toes are both used in 10 pictures of 100, on his half-turned floor set
 *  his right foot's in 7, the hip-height woman's right foot's in none: lowPhoneFeet's own count, below), and a foot the
 *  camera does not see decides nothing, moved or not. */
const SETS: readonly (readonly [string, string, readonly Move[]])[] = [
  ["overhead_squat_pvc_6", "the low camera, half turned", ["left foot", "right foot", "both feet apart", "both feet one way"]],
  ["floor_phone_test 0-12 s", "his phone on the floor, side on", ["right foot"]],
  ["floor_phone_test 13.9-21.1 s", "his phone on the floor, half turned", ["left foot"]],
  ["floor_phone_test 22.3-31.4 s", "his phone on the floor, facing it", ["left foot", "right foot", "both feet apart", "both feet one way"]],
  ["usual_v11 30-39 s", "his raised phone", ["left foot", "right foot", "both feet apart", "both feet one way"]],
  ["squat_reference", "hip height, side on", ["left foot"]],
  ["prisoner_squat_1", "hip height, facing the phone", ["left foot", "right foot", "both feet apart", "both feet one way"]],
];

describe("the worst thing: feet that truly moved in a rep are never read as a squat's planted feet", () => {
  it.each(SETS)("%s (%s) counts every squat as drawn with nothing moved, so the grid below proves something", (label) => {
    const { video, reps } = videoOf(label);
    expect(runMovement(SQUAT, moved(video, 0, "both feet apart", "shifts")).count).toBe(reps);
  });

  it.each(SETS.flatMap(([label, where, moves]) => moves.flatMap((move) => [0.08, 0.12].map((metres) => [label, where, move, metres] as const))))(
    "%s (%s): the %s shifting %s m out on the way down and still out when back up: no such squat counts, each another movement, nothing said",
    (label, _where, move, metres) => {
      const { video } = videoOf(label);
      const drawn = drawnReps(video, "shifts");
      const run = runMovement(SQUAT, moved(video, metres, move, "shifts"));
      const verdicts = drawn.map((d) => {
        const r = run.reps.find((x) => Math.abs(x.start - LEAD_IN - d.start) < 400);
        return r === undefined ? "none" : `${r.verdict}${r.reason === null ? "" : `: ${r.reason}`}`;
      });
      expect(drawn.length).toBeGreaterThan(0);
      expect(verdicts).toEqual(drawn.map(() => "other"));
    },
  );

  it.each([
    ["fresh_snatch_kettlebell", "farther", 3.3],
    ["squat_jump_2 1.86-7.2 s", "twice as slow", 4.3],
  ] as const)("%s seen %s: its dip at %s s passes every other rule of the squat, and its feet, read as given where no knee folds over them, refuse it", (label, name, at) => {
    // A kettlebell snatch's dip bends the knees to 102 degrees, its chest 48 from upright; a squat jump done twice as slowly
    // lifts its feet 3.2 cm in the moment after. Read only as far as each foot moved whole, as at a squat's bottom, their
    // one foot's parting heel and toes, all the camera has of them, read 3.5 and 4.7 cm and both were counted as squats.
    const v = VIDEOS.find((x) => x.video.label === label);
    const replay = REPLAYS.find((r) => r.name === name);
    if (v === undefined || replay === undefined) throw new Error(label);
    const row = replayed(SQUAT, v, replay);
    const dip = row.reps.find((r) => Math.abs((r.start - LEAD_IN) / 1000 - at) < 0.2);
    expect([row.count, dip?.verdict, dip?.rule]).toEqual([0, "other", "feet stay in place"]);
  });

  it("which feet the camera reads: each foot drawn is used in most pictures, and each left out in few", () => {
    // Of every 100 pictures, those in which the body check uses both the foot's heel and its toes (steady points).
    const used = (label: string, leg: "left" | "right"): number => {
      const [, , heel, toes] = LEGS[leg];
      const bodies = runSteady(runChecks(videoOf(label).video.frames));
      return Math.round((bodies.filter((b) => (b.points[heel] ?? null) !== null && (b.points[toes] ?? null) !== null).length / bodies.length) * 100);
    };
    expect([used("floor_phone_test 0-12 s", "left"), used("floor_phone_test 13.9-21.1 s", "right"), used("squat_reference", "right")].every((n) => n <= 15)).toBe(true);
    expect(SETS.flatMap(([label, , moves]) => moves.filter((m) => m.endsWith("foot")).map((m) => used(label, m === "left foot" ? "left" : "right"))).every((n) => n >= 60)).toBe(true);
  });
});

describe("a squat is no longer refused for what the camera misread of the feet near the floor", () => {
  it("the low camera's five proper squats each read the feet under 4 cm moved, under the squat's line, and all count", () => {
    const { video, reps } = videoOf("overhead_squat_pvc_6");
    const run = runMovement(SQUAT, video);
    const line = SQUAT.rules.find((r) => r.name === "feet stay in place")?.atMost ?? 0;
    const travel = run.reps.map((r) => Math.round((r.readings["feet stay in place"] ?? 1) * 1000) / 1000);
    expect([run.count, reps]).toEqual([5, 5]);
    expect(travel.every((t) => t < 0.04 && t < line)).toBe(true);
  });

  it.each(SETS)("%s (%s): both feet thrown 10 cm apart on the picture for 0.15 s just after each squat, as the low camera threw his, refuse no squat", (label) => {
    // From the low camera, 0.2 to 0.33 s after his second squat was back up, his feet planted in the video, both feet read
    // 7 to 9.5 cm moved: read picture by picture in the moment after, that squat was refused. Once back up the feet are
    // read as the middle of the moment after (0.4 s), so a throw the camera steadies over less than half of it decides
    // nothing; feet that land wide and stay there are another movement (movementRules.test.ts).
    const { video, reps } = videoOf(label);
    expect(runMovement(SQUAT, thrown(video, 150)).count).toBe(reps);
  });
});

describe("a member who walks to the phone as they stand from their last squat keeps that squat", () => {
  // Round one: side on and half turned on a phone on the floor the far foot is hidden, and the near foot alone read once
  // back up; a step towards the phone begun as the member stood refused their last proper squat. Since, a lone foot counts
  // after the rep only as far as it had already moved as the person came back up.
  /** The set's near foot (the one the camera reads) stepping `metres` across the picture over 0.3 s, begun `from` ms after
   *  the last counted squat is back up, and staying there to the end. */
  const walked = (label: string, leg: "left" | "right", metres: number, from: number): Video => {
    const { video } = videoOf(label);
    const last = drawnReps(video, "at the bottom").at(-1);
    if (last === undefined) throw new Error(label);
    const frames = editPeople(video.frames, (p, f) => {
      const s = Math.max(0, Math.min(1, (f.t - (last.end + from)) / 300));
      const dx = (s * metres * last.size) / f.aspect;
      return dx === 0 ? p : { ...p, points: p.points.map(([x, y, z, v, pr], i) => [x + ((LEGS[leg] as readonly number[]).includes(i) ? dx : 0), y, z, v, pr]) };
    });
    return { ...video, frames };
  };

  it.each([
    ["floor_phone_test 0-12 s", "right"],
    ["floor_phone_test 13.9-21.1 s", "left"],
  ] as const)("%s, its %s foot stepping 15 cm from 0.1 s before back up to 0.1 s after, or 30 cm from back up: every squat counts", (label, leg) => {
    const { reps } = videoOf(label);
    const counts = [
      ...[-100, 0, 100].map((from) => [0.15, from, runMovement(SQUAT, walked(label, leg, 0.15, from)).count]),
      ...[0, 100].map((from) => [0.3, from, runMovement(SQUAT, walked(label, leg, 0.3, from)).count]),
    ];
    expect(counts).toEqual(counts.map(([m, from]) => [m, from, reps]));
  });
});

describe("the limit, in plain sight: a foot moved only while the camera guesses at it is not seen moving", () => {
  // Moved out over the rep's first fifth and back over its last, a foot is out only while the shins fold over it at the
  // bottom; from a low phone the pose model distorts it then (his half-turned floor set: its heel and toes part 7 to 14 cm
  // on the picture), and while its knee is bent to 90 degrees or deeper a foot is read only as far as it moved whole. Real feet that shift are still out when the person
  // stands (above); this is written so that what the camera cannot see stays in sight. Before 54w, read picture by picture
  // without the foot's shape, two of the same grid counted (his facing floor set's right foot and his raised pair's left,
  // 8 cm, one squat each), one feet that shift counted too (his facing floor set's right foot, 8 cm), and the low camera's
  // own proper squats counted 1 of 5 (spec §12.5).
  it("of the grid above drawn so, the cases that count are these five, every other none", () => {
    const counted = SETS.flatMap(([label, , moves]) =>
      moves.flatMap((move) =>
        [0.08, 0.12].flatMap((metres) => {
          const n = runMovement(SQUAT, moved(videoOf(label).video, metres, move, "at the bottom")).count;
          return n === 0 ? [] : [`${label}: ${move} ${String(metres)} m, ${String(n)}`];
        }),
      ),
    );
    expect(counted).toEqual([
      // The low camera's right foot, distorted at every bottom (heel and toes up to 15 cm apart from their shape).
      "overhead_squat_pvc_6: right foot 0.08 m, 2",
      // His phone on the floor: side on, his near foot; half turned, his near foot, its heel and toes parting 7 to 14 cm
      // at each bottom; facing it, his right foot.
      "floor_phone_test 0-12 s: right foot 0.08 m, 1",
      "floor_phone_test 13.9-21.1 s: left foot 0.08 m, 3",
      "floor_phone_test 13.9-21.1 s: left foot 0.12 m, 2",
      "floor_phone_test 22.3-31.4 s: right foot 0.08 m, 1",
    ]);
  });
});

describe("a deep squat from a low phone: the counter reads it, the floor view's redraw does not", () => {
  // The Zercher squat counts 0 of 4 under the floor view (shown, never held): its hips' height is not read at its bottoms.
  // Whether that is the counter's or the redraw's, a real low camera answers: the low camera's squats go deeper still.
  /** Of the pictures with a knee bent to 90 degrees or deeper, those whose hips' height the picture gives, and all. */
  const deep = (frames: Video["frames"], label: string): [number, number] => {
    const { measured } = runOf(withLeadIn({ ...videoOf(label).video, frames }));
    const bent = measured.filter((m) => {
      const knees = ["left knee", "right knee"].map((n) => {
        const r = m.readings.get(n as "left knee");
        return r?.flat ?? r?.world ?? 180;
      });
      return Math.min(...knees) <= 90 && m.readings.get("hips height")?.world !== null;
    });
    return [bent.filter((m) => (m.readings.get("hips height")?.flat ?? null) !== null).length, bent.length];
  };
  const floor = REPLAYS.find((r) => r.name === "on the floor");

  it("the low camera, its knees down to about 20 degrees: the hips' height given in every deep picture, and every squat counts", () => {
    const { video } = videoOf("overhead_squat_pvc_6");
    const [given, all] = deep(video.frames, "overhead_squat_pvc_6");
    expect(all).toBeGreaterThan(100);
    expect(given).toBe(all);
  });

  it("the Zercher squat as filmed: every deep picture given; redrawn from the floor, most refused, as the hip-height phone's 3D points the redraw keeps part from its picture", () => {
    if (floor === undefined) throw new Error("no floor view");
    const { video } = videoOf("zercher_squat_1");
    const [given, all] = deep(video.frames, "zercher_squat_1");
    expect(given).toBe(all);
    const [onFloor, allFloor] = deep(floor.edit(video.frames, 1, []), "zercher_squat_1");
    expect(onFloor / allFloor).toBeLessThan(0.25);
  });
});
