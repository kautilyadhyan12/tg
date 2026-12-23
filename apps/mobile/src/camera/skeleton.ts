import { KP } from "@app/shared";

// The camera screen's drawing of the person it follows (ROADMAP Stage 5 53a, Kd's drawing of 2026-11-26): the body's
// lines and joints, and the corners round the person. Drawn by the phone itself, over the very picture the model read and
// in the same moment (modules/pose-camera's BodyOverlay): drawn here, by the app's script, the lines reached the screen
// after the picture and fell further behind (Kd at 53a's run, "the lines lagging a lot again"). These are its rules,
// handed to the phone once. Pure.

/** The lines drawn, as the drawing has them: the arms, the shoulders and hips, the trunk's sides, the legs. */
export const BODY_LINES: readonly (readonly [number, number])[] = [
  [KP.left_wrist, KP.left_elbow],
  [KP.left_elbow, KP.left_shoulder],
  [KP.left_shoulder, KP.right_shoulder],
  [KP.right_shoulder, KP.right_elbow],
  [KP.right_elbow, KP.right_wrist],
  [KP.left_shoulder, KP.left_hip],
  [KP.right_shoulder, KP.right_hip],
  [KP.left_hip, KP.right_hip],
  [KP.left_hip, KP.left_knee],
  [KP.left_knee, KP.left_ankle],
  [KP.right_hip, KP.right_knee],
  [KP.right_knee, KP.right_ankle],
];

/** The joints drawn as rings: the big joints, the ankles included. */
export const BODY_JOINTS: readonly number[] = [
  KP.left_shoulder,
  KP.right_shoulder,
  KP.left_elbow,
  KP.right_elbow,
  KP.left_wrist,
  KP.right_wrist,
  KP.left_hip,
  KP.right_hip,
  KP.left_knee,
  KP.right_knee,
  KP.left_ankle,
  KP.right_ankle,
];

/** A point the model gives less than an even chance of being seen, or of being in the picture, is not drawn: the engine
 *  uses it for nothing either (its "hidden"). */
const SURE = 0.5;
/** The corners stand this far out from the body, a share of its height. */
const ROOM = 0.06;

/** The drawing's rules as the phone takes them (modules/pose-camera's `BodyDrawing`): the lines as pairs of points one
 *  after the other, the ringed joints, the head (the corners reach up to it), how sure, and the corners' room. */
export interface BodyRules {
  readonly lines: readonly number[];
  readonly joints: readonly number[];
  readonly nose: number;
  readonly sure: number;
  readonly room: number;
}

export const BODY_RULES: BodyRules = { lines: BODY_LINES.flat(), joints: BODY_JOINTS, nose: KP.nose, sure: SURE, room: ROOM };

/** The camera's own sizes for the drawing, in the screen's points, as modules/pose-camera's BodyOverlay draws them (HALO_DP
 *  and the rest, its own numbers; test/questionPicture.test.ts holds the two together): the camera question's picture (53m-i)
 *  draws the body as the camera does. Since 53p the corners are thicker, turn round rather than sharp (`turn`) and lie on a
 *  wider dark line (`edge`). */
export const BODY_SIZES = { halo: 16, glow: 7, line: 2.5, ring: 7, ringLine: 2, dot: 2.5, corner: 5.5, edge: 9, arm: 46, turn: 14 } as const;

/** The words over the corners, on a tag (53p): how large, how far apart their letters, and how tall the tag is. */
export const TAG_WORDS = { size: 12, line: 24, spacing: 1.4 } as const;
/** How far from the screen's left the tag stays: past the torch's lane (8 from the side, 50 wide). */
export const TAG_LEFT = 66;
