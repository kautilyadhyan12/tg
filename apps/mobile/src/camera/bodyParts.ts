import type { MeasureName } from "@app/movement";
import { KP, type ExerciseCamera, type Movement } from "@app/shared";
import type { At, StillPoint } from "./stillBody";

// Which part of the body each of the engine's measures is about (spec Part 2 §13.10.5; ROADMAP 65i-c), so the form report can
// point at it on the exercise's own picture: written once here, never in an exercise's or a movement's file. Pure.

export type BodyPart = "trunk" | "shoulders" | "elbows" | "hands" | "hips" | "knees" | "feet";

/** Every measure the engine has: one added there is an error here until it is said what it is about. */
const PART_OF: Readonly<Record<MeasureName, BodyPart>> = {
  "left elbow": "elbows",
  "right elbow": "elbows",
  "both elbows": "elbows",
  "higher arm elbow": "elbows",
  "straighter elbow": "elbows",
  "elbows, left against right": "elbows",
  "left upper arm lean": "elbows",
  "right upper arm lean": "elbows",
  "upper arms lean": "elbows",
  "higher upper arm lean": "elbows",
  "upper arms, left against right": "elbows",
  "left forearm lean": "hands",
  "right forearm lean": "hands",
  "forearms lean": "hands",
  "forearms, left against right": "hands",
  "left wrist height": "hands",
  "right wrist height": "hands",
  "wrists height": "hands",
  "wrist heights, left against right": "hands",
  "hands apart": "hands",
  "left hand up the picture": "hands",
  "right hand up the picture": "hands",
  "hands up the picture": "hands",
  "hands over shoulders": "hands",
  "left arm round": "hands",
  "right arm round": "hands",
  "arms round": "hands",
  "left shoulder": "shoulders",
  "right shoulder": "shoulders",
  "shoulders, left against right": "shoulders",
  "shoulders height": "shoulders",
  "shoulders up the picture": "shoulders",
  "shoulders over hands": "shoulders",
  "trunk lean": "trunk",
  "left hip": "hips",
  "right hip": "hips",
  "both hips": "hips",
  "hips, left against right": "hips",
  "hips height": "hips",
  "hips apart": "hips",
  "hips up the picture": "hips",
  "hips over the middle": "hips",
  "left hip over toes": "hips",
  "right hip over toes": "hips",
  "hips over toes": "hips",
  "left knee": "knees",
  "right knee": "knees",
  "both knees": "knees",
  "more bent knee": "knees",
  "knees, left against right": "knees",
  "knees apart": "knees",
  "left thigh lean": "knees",
  "right thigh lean": "knees",
  "thighs lean": "knees",
  "more bent knee thigh lean": "knees",
  "thighs, left against right": "knees",
  "left shin lean": "knees",
  "right shin lean": "knees",
  "shins lean": "knees",
  "shins, left against right": "knees",
  "left ankle": "feet",
  "right ankle": "feet",
  "ankles, left against right": "feet",
  "left ankle height": "feet",
  "right ankle height": "feet",
  "ankle heights, left against right": "feet",
  "feet apart": "feet",
  "left heel lift": "feet",
  "right heel lift": "feet",
  "heels lift": "feet",
};
const PARTS: ReadonlyMap<string, BodyPart> = new Map(Object.entries(PART_OF));

/** From the head down: of two parts a reading holds against each other, it is about the upper one (the knees against the feet, the
 *  trunk against the thighs). */
const FROM_THE_HEAD: readonly BodyPart[] = ["trunk", "shoulders", "elbows", "hands", "hips", "knees", "feet"];

/** The part a measure is about; null for a name the engine does not have. */
export const partOfMeasure = (name: string): BodyPart | null => PARTS.get(name) ?? null;

type Read = Movement["rules"][number]["read"] | Extract<ExerciseCamera["mistakes"][number], { camera: "checked" }>["read"];

/** The part a rule or a mistake reads; null where it reads none of its own (how far the drive went, a time). */
export function partOfRead(read: Read): BodyPart | null {
  if ("points" in read) return read.points;
  const names = "measures" in read ? read.measures : "from" in read ? [...read.from, ...read.less] : "measure" in read ? [read.measure] : [];
  const parts = new Set(names.flatMap((n) => partOfMeasure(n) ?? []));
  return FROM_THE_HEAD.find((p) => parts.has(p)) ?? null;
}

/** The part's own name on a tag. */
export const PART_WORDS: Readonly<Record<BodyPart, string>> = {
  trunk: "Upper body",
  shoulders: "Shoulders",
  elbows: "Elbows",
  hands: "Hands",
  hips: "Hips",
  knees: "Knees",
  feet: "Feet",
};

const PAIRS: Readonly<Record<Exclude<BodyPart, "trunk">, readonly [number, number]>> = {
  shoulders: [KP.left_shoulder, KP.right_shoulder],
  elbows: [KP.left_elbow, KP.right_elbow],
  hands: [KP.left_wrist, KP.right_wrist],
  hips: [KP.left_hip, KP.right_hip],
  knees: [KP.left_knee, KP.right_knee],
  feet: [KP.left_ankle, KP.right_ankle],
};
/** These are pointed at in their middle, the line the picture draws between the two; the others at either side's own ring. */
const IN_THE_MIDDLE: ReadonlySet<BodyPart> = new Set<BodyPart>(["shoulders", "hips"]);

const middleOf = (at: readonly At[]): At => [at.reduce((n, p) => n + p[0], 0) / at.length, at.reduce((n, p) => n + p[1], 0) / at.length];

/** In a row neither hand comes up to its shoulder: the weight is drawn to the hip and the empty hand leans on a bench or a thigh, its arm
 *  hanging straight. The arm that pulls is the one whose elbow is drawn higher (65l). Read only where both arms are seen whole, so that
 *  with the pulling arm unread there is none, never the empty one. */
const pullingArm = (points: readonly StillPoint[]): 0 | 1 | null => {
  const whole = ([0, 1] as const).every((arm) => [PAIRS.shoulders[arm], PAIRS.elbows[arm], PAIRS.hands[arm]].every((k) => (points[k] ?? null) !== null));
  const [left, right] = [points[KP.left_elbow] ?? null, points[KP.right_elbow] ?? null];
  if (!whole || left === null || right === null || left[1] === right[1]) return null;
  return left[1] < right[1] ? 0 : 1;
};

/** The arm holding the weight in an exercise of one hand a set, 0 the left and 1 the right: the higher hand, the picture being the rep at its
 *  furthest, and one raised to its own shoulder at least; with neither raised, the one that pulls. The empty hand hangs or reaches out below
 *  it, so with the holding hand unread there is none (54t-iii, round one, L3). */
const holdingArm = (points: readonly StillPoint[]): 0 | 1 | null => {
  const raised = ([0, 1] as const).flatMap((arm) => {
    const [hand, shoulder] = [points[PAIRS.hands[arm]] ?? null, points[PAIRS.shoulders[arm]] ?? null];
    return hand === null || shoulder === null || hand[1] > shoulder[1] ? [] : [{ arm, height: hand[1] }];
  });
  return raised.reduce<(typeof raised)[number] | null>((a, r) => (a === null || r.height < a.height ? r : a), null)?.arm ?? pullingArm(points);
};

/** Where on the picture a part may be pointed at, as the points themselves are given; none where the picture shows none of it. `oneHand`:
 *  an exercise of one hand a set, whose hand and elbow are the holding arm's alone, never the empty one's (54t-iii). */
export function placesOf(part: BodyPart, points: readonly StillPoint[], oneHand = false): readonly At[] {
  const seen = (pair: readonly [number, number]): At[] => pair.flatMap((k) => { const p = points[k]; return p === null || p === undefined ? [] : [p]; });
  if (part === "trunk") {
    const [top, foot] = [seen(PAIRS.shoulders), seen(PAIRS.hips)];
    return top.length === 0 || foot.length === 0 ? [] : [middleOf([middleOf(top), middleOf(foot)])];
  }
  if (oneHand && (part === "hands" || part === "elbows")) {
    const arm = holdingArm(points);
    const holds = arm === null ? null : (points[PAIRS[part][arm]] ?? null);
    return holds === null ? [] : [holds];
  }
  const at = seen(PAIRS[part]);
  return at.length === 0 ? [] : IN_THE_MIDDLE.has(part) ? [middleOf(at)] : at;
}
