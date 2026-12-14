import { answerOf, frameOf } from "../src/camera/poseFrame";
import { IPHONE_LIBRARY, type LaptopReading } from "./poseTrial";

// The iPhone check's camera trial (ROADMAP Stage 5 41g), judged: the camera screen's own iPhone code read
// test/fixtures/pose-trial/clip.mp4 in Apple's simulator as if it were the selfie camera (modules/pose-camera/ios/Trial),
// live, again and again, and every answer it handed the screen was written down with the clip's frame it was read from.
// Each answer must be one the app's own code takes (`answerOf`, `frameOf`), its picture the clip's own size and upright, and
// its points the laptop's reading of that frame (laptop.json), as near as live reading allows. The limits were set before
// the iPhone read anything: the live mode follows the person across the clip's loop and smooths by its own clock, never the
// laptop's frame times, so each answer is held looser than the pose trial's frames; a picture mirrored, turned or squeezed
// is ten times further off.

/** The clip's own picture: 640 by 512, upright. */
export const CLIP = { width: 640, height: 512 } as const;
/** Answers the trial waits for: the clip seen through more than once. */
export const ANSWERS = 60;
/** The mean distance of one answer's points from the laptop's reading of its frame, as a share of the picture. */
export const ANSWER_LIMIT = 0.05;
/** The middle answer's mean distance. */
export const MIDDLE_LIMIT = 0.02;
/** Answers that may find nobody (the first, while the model finds the person). */
const NOBODY_MOST = 3;
const POINTS = 33;

export interface CameraVerdict {
  ok: boolean;
  /** Why it failed, each in one line; empty when it passed. */
  faults: string[];
  answers: number;
  /** The middle answer's mean distance, and the farthest answer's. */
  middle: number;
  farthest: number;
  /** How many of the clip's frames some answer was read from. */
  framesSeen: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The iPhone's file against the laptop's reading, and the model the build put in the app against the pinned one. */
export function judgeCameraTrial(laptop: LaptopReading, model: { bytes: number; sha256: string }, iphone: unknown): CameraVerdict {
  const failed = (why: string): CameraVerdict => ({ ok: false, faults: [why], answers: 0, middle: Number.NaN, farthest: Number.NaN, framesSeen: 0 });
  if (!isRecord(iphone)) return failed("The iPhone's file is not an object.");
  if (typeof iphone["error"] === "string") return failed(`The iPhone's camera could not read the clip: ${iphone["error"]}`);
  if (iphone["library"] !== IPHONE_LIBRARY) return failed(`The iPhone used ${JSON.stringify(iphone["library"])}, not ${IPHONE_LIBRARY}.`);
  const kept = iphone["model"];
  if (!isRecord(kept) || kept["bytes"] !== model.bytes || kept["sha256"] !== model.sha256) {
    return failed(`The model in the app is not the pinned one: ${JSON.stringify(kept)}.`);
  }
  const answers = iphone["answers"];
  if (!Array.isArray(answers)) return failed("The iPhone's file has no answers.");
  if (answers.length < ANSWERS) return failed(`The iPhone's camera gave ${String(answers.length)} answers; the trial waits for ${String(ANSWERS)}.`);

  const faults: string[] = [];
  const means: number[] = [];
  const seen = new Set<number>();
  let nobody = 0;
  let firstT: number | null = null;
  let lastT = Number.NEGATIVE_INFINITY;
  answers.forEach((raw: unknown, k) => {
    const name = `Answer ${String(k + 1)}`;
    const frameNumber = isRecord(raw) ? raw["frame"] : undefined;
    // The app's own reading of it, as the camera screen reads every answer.
    const answer = answerOf(raw);
    if (answer === null) {
      faults.push(`${name} is not an answer the app takes.`);
      return;
    }
    const start = (firstT ??= answer.t);
    if (frameOf(answer, answer.t - start) === null) faults.push(`${name} is not a frame the movement engine takes.`);
    if (!(answer.t > lastT)) faults.push(`${name} is not later than the one before.`);
    lastT = answer.t;
    if (answer.width !== CLIP.width || answer.height !== CLIP.height) {
      faults.push(`${name}'s picture is ${String(answer.width)} by ${String(answer.height)}, not the clip's ${String(CLIP.width)} by ${String(CLIP.height)}.`);
    }
    if (answer.turn !== 0) faults.push(`${name} says the screen is turned ${String(answer.turn)}.`);
    if (typeof frameNumber !== "number" || !Number.isInteger(frameNumber) || frameNumber < 0 || frameNumber >= laptop.frames.length) {
      faults.push(`${name} names no frame of the clip.`);
      return;
    }
    seen.add(frameNumber);
    const person = answer.people[0];
    if (answer.people.length > 1) faults.push(`${name} found ${String(answer.people.length)} people.`);
    const expected = laptop.frames[frameNumber]?.points ?? null;
    if (person === undefined || expected === null) {
      nobody += 1;
      return;
    }
    let sum = 0;
    for (let n = 0; n < POINTS; n++) {
      const want = expected[n];
      const x = person.points[n * 5];
      const y = person.points[n * 5 + 1];
      if (want === undefined || x === undefined || y === undefined) continue;
      sum += Math.hypot(x - want[0], y - want[1]);
    }
    means.push(sum / POINTS);
  });

  if (nobody > NOBODY_MOST) faults.push(`${String(nobody)} answers found nobody; the clip has a person in every frame.`);
  const sorted = [...means].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
  const farthest = sorted[sorted.length - 1] ?? Number.NaN;
  if (sorted.length === 0) faults.push("No answer could be compared.");
  if (middle > MIDDLE_LIMIT) faults.push(`The middle answer's points are ${middle.toFixed(4)} of the picture from the laptop's; the limit is ${String(MIDDLE_LIMIT)}.`);
  if (farthest > ANSWER_LIMIT) faults.push(`An answer's points are ${farthest.toFixed(4)} of the picture from the laptop's; the limit is ${String(ANSWER_LIMIT)}.`);
  return { ok: faults.length === 0, faults, answers: answers.length, middle, farthest, framesSeen: seen.size };
}
