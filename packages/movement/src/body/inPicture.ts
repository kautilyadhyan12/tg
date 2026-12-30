// What of the person the picture holds (ROADMAP Stage 5 53l): whether every part of the body an exercise needs lies in it, so
// that the camera screen says "Step back until your whole body is in view." to a squatter whose feet are cut off, and nothing to
// somebody curling with their legs out of the picture, whose reps count all the same.
//
// Out of the picture is not hidden. The pose model puts a part it thinks lies past the picture's edge outside the picture, or
// says it is not present; a part behind a bench, a plate or the body itself it puts inside, present, and is not sure it sees it.
// Measured on the 271 kept videos: the ankles of a lying triceps extension filmed from the waist up are outside in 95 to 99 in
// 100 pictures; a flat bench press's, behind the bench, inside and present in all of them. Only the first is told: stepping back
// shows nobody's hidden feet.
import { KP, type SeenPerson } from "@app/shared/movement";
import { LIMITS } from "./possible.js";

/** What of the body the camera needs to see for an exercise: "whole", from the shoulders to the ankles; "upper", one the arms
 *  alone do (a curl, a triceps extension, a bench press), from the shoulders to the hips, with the arms. */
export type BodyNeeded = "whole" | "upper";

/** Each part on either side: side on, the far one may be hidden behind the near one. */
const PARTS: Readonly<Record<BodyNeeded, readonly (readonly [number, number])[]>> = {
  whole: [
    [KP.left_shoulder, KP.right_shoulder],
    [KP.left_hip, KP.right_hip],
    [KP.left_knee, KP.right_knee],
    [KP.left_ankle, KP.right_ankle],
  ],
  upper: [
    [KP.left_shoulder, KP.right_shoulder],
    [KP.left_elbow, KP.right_elbow],
    [KP.left_wrist, KP.right_wrist],
    [KP.left_hip, KP.right_hip],
  ],
};

/** Room the turned picture must have over the highest part needed, and under the lowest, in shares of its height: it is said while the person
 *  is in one place, and the set moves them up and down. With none, a turned phone counted fewer of a sit-up's reps than the upright one from
 *  three places of the sweep in `setUpGuide.test.ts`; with a tenth from none; with 0.15 the hip extension's and the cable row's people, whom
 *  it helps, are told nothing (2026-12-30). */
const TURNED_ROOM = 0.1;

/** Whether the person, cut off at the sides of a picture taller than it is wide, would be held whole by the same phone turned on its side
 *  (ROADMAP 53q-ii): the picture then reaches as far to each side as it reached up and down, and up and down as far as it reached to
 *  each side, about the same middle. False where every part is in the picture already; where no part, left and right together, lies past one
 *  side (the model puts one cut off there past it: measured on four of Kd's sets cropped as a phone too near sees them); and where turning
 *  would lose a part, one cut off below or somebody lying low in the picture, or leave them no room to move up and down (`TURNED_ROOM`). */
export function turnedHolds(person: SeenPerson, needs: BodyNeeded, aspect: number): boolean {
  if (!(aspect > 0 && aspect < 1) || inPicture(person, needs)) return false;
  const at = (i: number): readonly [number, number] | null => {
    const p = person.points[i];
    return p === undefined ? null : [p[0] - 0.5, p[1] - 0.5];
  };
  const turned = PARTS[needs].every((sides) => sides.some((i) => {
    const p = at(i);
    return p !== null && Math.abs(p[0]) * aspect <= 0.5 && Math.abs(p[1]) <= (0.5 - TURNED_ROOM) * aspect;
  }));
  // Left and right past one and the same side: an end of somebody lying across the picture, or their hands before them. One past each side is
  // open arms, a fly's start, which come up and out of a turned phone's lower picture.
  const past = (i: number): number => {
    const x = at(i)?.[0] ?? 0;
    return Math.abs(x) > 0.5 ? Math.sign(x) : 0;
  };
  return turned && PARTS[needs].some(([left, right]) => past(left) !== 0 && past(left) === past(right));
}

/** Whether every part the exercise needs lies in the picture, hidden there or not. */
export function inPicture(person: SeenPerson, needs: BodyNeeded): boolean {
  const here = (i: number): boolean => {
    const p = person.points[i];
    return p !== undefined && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1 && p[4] >= LIMITS.sure;
  };
  return PARTS[needs].every((sides) => sides.some(here));
}
