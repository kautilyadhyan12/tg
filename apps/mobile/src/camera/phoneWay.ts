import { phoneTiltSchema } from "@app/shared";

// Which way the member holds or stands the phone, for the camera screen to turn with it as a phone's own camera does (ROADMAP Stage 5
// 53q-i): upright, or on its side with its top to the left or to the right. Read from the phone's own sensor, so it turns also where
// the phone's screen turning is switched off. Pure: the reading and its time come in, the way comes out. Unsure is never a turn: with
// no reading, a phone lying nearly flat, one between two ways or upside down, the way stays what it was, upright before the first.

/** `left`: the phone's top to the left, a quarter turn to the left (Android's ROTATION_90, Apple's "landscape right"); `right`: its
 *  top to the right (ROTATION_270, "landscape left"). */
export type Way = "upright" | "left" | "right";

/** A phone nearer flat than this has no way up: the pull across its face is under this share of the whole, 37 degrees from flat. Tipped
 *  30 degrees sideways in the hand, as it is read lying in it, a phone reads 0.50, and it is not on its side (Android's own turning
 *  says it is, from 0.45); leaning 45 degrees back on a shoe or a wall it reads 0.71, and further back its camera sees the ceiling. */
export const FACE_LEAST = 0.6;
/** The phone is held a way only within this of it, degrees: half way between two is 45, and a phone leaning a little on its edge is
 *  not one turned. */
export const WAY_WITHIN = 30;
/** Held the new way this long, ms, before the screen turns: a phone passed from hand to hand goes through ways it is not held. */
export const WAY_HELD_MS = 300;

/** The way the phone is held by one reading (gravity in the phone's own axes as Android reads it: x to the right across the screen, y
 *  up it, z out of it, pointing up), or null when it says none. */
export function wayOf(gravity: unknown): Way | null {
  const tilt = phoneTiltSchema.safeParse({ gravity });
  if (!tilt.success) return null;
  const [x, y, z] = tilt.data.gravity;
  const size = Math.hypot(x, y, z);
  if (!(size > 0) || Math.hypot(x, y) / size < FACE_LEAST) return null;
  // 0 upright, 90 with the top to the left (its right side up), -90 with the top to the right, 180 upside down.
  const turned = (Math.atan2(x, y) * 180) / Math.PI;
  if (Math.abs(turned) <= WAY_WITHIN) return "upright";
  if (Math.abs(turned - 90) <= WAY_WITHIN) return "left";
  if (Math.abs(turned + 90) <= WAY_WITHIN) return "right";
  return null;
}

/** The way the screen is shown, reading by reading. The first reading that says one is taken at once: the camera screen has just opened,
 *  and the phone is where it is. After that a new way is taken once it has been held `WAY_HELD_MS`, and only while `mayTurn` (before the set
 *  counts, or while the phone itself moves: `LiveSet.mayTurn`), so that a phone standing in a set never turns its screen. */
export class PhoneWay {
  private known = false;
  private next: { readonly way: Way; readonly since: number } | null = null;

  /** `shown`: how the screen is shown as the readings begin. */
  constructor(private shown: Way = "upright") {}

  /** One reading at `t`, ms; the way to show after it. */
  read(gravity: unknown, t: number, mayTurn: boolean): Way {
    const way = wayOf(gravity);
    if (way !== null && !this.known) {
      this.known = true;
      this.shown = way;
      return this.shown;
    }
    if (way === null || way === this.shown || !mayTurn) {
      this.next = null;
      return this.shown;
    }
    if (this.next === null || this.next.way !== way || t < this.next.since) this.next = { way, since: t };
    if (t - this.next.since >= WAY_HELD_MS) {
      this.shown = way;
      this.next = null;
    }
    return this.shown;
  }
}
