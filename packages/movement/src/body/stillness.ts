// Whether the person moves at all, whatever the movement (ROADMAP Stage 5 53l): the matcher says somebody is "ready" for as long as
// it knows where they stand, and to a curl a person doing deadlifts, their arms hanging, stands ready all the while. The camera
// screen tells the one who stands still, and is left in peace, from the one who moves and whose reps do not count.
import { KP, type SeenPerson } from "@app/shared/movement";
import { LIMITS } from "./possible.js";
import { bodySize } from "./size.js";

/** A joint this far across the picture from where it was when the person last moved, metres: they moved. Under a calf raise's
 *  rise, the smallest movement the camera counts; over a standing person's sway, 2 to 3 cm. */
export const MOVED_M = 0.06;

const JOINTS: readonly number[] = [KP.left_shoulder, KP.right_shoulder, KP.left_elbow, KP.right_elbow, KP.left_wrist, KP.right_wrist, KP.left_hip, KP.right_hip, KP.left_knee, KP.right_knee];

export class Stillness {
  private was = new Map<number, readonly [number, number]>();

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
    for (const i of JOINTS) {
      const p = person.points[i];
      if (p !== undefined && sure[i] === true) here.set(i, [p[0] * aspect, p[1]]);
    }
    const far = [...here].some(([i, [x, y]]) => {
      const before = this.was.get(i);
      return before !== undefined && Math.hypot(x - before[0], y - before[1]) / size > MOVED_M;
    });
    // Moved, every joint is taken from where it is now; else only one not read before.
    if (far) this.was = here;
    else for (const [i, at] of here) if (!this.was.has(i)) this.was.set(i, at);
    return far;
  }
}
