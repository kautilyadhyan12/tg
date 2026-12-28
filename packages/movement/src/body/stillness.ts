// Whether the person moves at all, whatever the movement (ROADMAP Stage 5 53l): the matcher says somebody is "ready" for as long as
// it knows where they stand, and to a curl a person doing deadlifts, their arms hanging, stands ready all the while. The camera
// screen tells the one who stands still, and is left in peace, from the one who moves and whose reps do not count.
//
// Not every part that moves is the person moving. Somebody standing with a bar on their back moves a hand, and the model guesses an
// arm it cannot see: on one barbell squatter standing still the hidden elbow and wrist wandered 14 and 16 cm, every other joint 4 or
// less (53l's review, L1). So the trunk and the legs say it; the hands only where the exercise is the arms' own work (a curl, a
// press), whose trunk stands still through every rep, and only by more than a hand wanders.
import { KP, type Movement, type SeenPerson } from "@app/shared/movement";
import { LIMITS } from "./possible.js";
import { bodySize } from "./size.js";

/** Two of the shoulders, hips and knees this far across the picture from where they were when the person last moved, metres: they moved. Real
 *  people standing still, the second furthest of the six: 2 to 5 cm; a calf raise's whole rise, the smallest movement the camera
 *  counts: 7 to 13. The smallest of those may be missed, its rise read from half way up: then nothing is said, as for a rest. */
export const MOVED_M = 0.06;
/** A hand this far, where the exercise is the arms' own work: 4 to 13 cm standing ready for one, 16 to 73 in one rep of the 44 such sets
 *  whose hands the model saw (two of them under 20). */
export const HAND_MOVED_M = 0.2;

/** Which parts do an exercise's work, by what drives its reps (`Movement.drive`). */
export type Works = "body" | "arms";
const ARMS_OWN = /arm|elbow|hands/;
export const worksOf = (movement: Pick<Movement, "drive">): Works => (ARMS_OWN.test(movement.drive.measure) ? "arms" : "body");

const BODY: readonly number[] = [KP.left_shoulder, KP.right_shoulder, KP.left_hip, KP.right_hip, KP.left_knee, KP.right_knee];
const HANDS: readonly number[] = [KP.left_wrist, KP.right_wrist];

export class Stillness {
  private was = new Map<number, readonly [number, number]>();

  constructor(private readonly works: Works) {}

  /** Whether the person in this picture has moved since they last did; somebody just found, or not read, has not. */
  moved(person: SeenPerson | null, aspect: number): boolean {
    if (person === null) {
      this.was.clear();
      return false;
    }
    const sure = person.points.map((p) => p[3] >= LIMITS.sure && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1);
    const size = bodySize(person, aspect, sure);
    if (size === null) return false;
    const here = new Map<number, readonly [number, number]>();
    for (const i of this.works === "arms" ? [...BODY, ...HANDS] : BODY) {
      const p = person.points[i];
      if (p !== undefined && sure[i] === true) here.set(i, [p[0] * aspect, p[1]]);
    }
    const past = (joints: readonly number[], metres: number): number =>
      joints.filter((i) => {
        const now = here.get(i);
        const before = this.was.get(i);
        return now !== undefined && before !== undefined && Math.hypot(now[0] - before[0], now[1] - before[1]) / size > metres;
      }).length;
    // Two parts of the trunk and the legs: one alone may be a guess too, of a knee hidden behind the other.
    const far = past(BODY, MOVED_M) >= 2 || past(HANDS, HAND_MOVED_M) > 0;
    // Moved, every joint is taken from where it is now; else only one not read before.
    if (far) this.was = here;
    else for (const [i, at] of here) if (!this.was.has(i)) this.was.set(i, at);
    return far;
  }
}
