import { KP, type SeenPerson } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { proofVideos, readMovement } from "../scripts/movementCheck.js";
import { inPicture, type BodyNeeded } from "../src/index.js";
import { readFiles, ruleWords } from "../scripts/voiceLines.js";

// What of the person the picture holds (ROADMAP Stage 5 53l; Kd, 2026-12-17: "some exercises do not need whole body").

/** A body whole in the picture, standing. */
const BODY: SeenPerson = { points: Array.from({ length: 33 }, (_, i) => [0.5, 0.1 + (0.8 * i) / 33, 0, 0.99, 0.99] as [number, number, number, number, number]), world: null };
/** The same body with these parts given so: [x, y, visibility, presence]. */
const withParts = (parts: readonly number[], at: readonly [number, number, number, number]): SeenPerson => ({
  ...BODY,
  points: BODY.points.map((p, i) => (parts.includes(i) ? ([at[0], at[1], 0, at[2], at[3]] as [number, number, number, number, number]) : p)),
});
const ANKLES = [KP.left_ankle, KP.right_ankle];
const KNEES = [KP.left_knee, KP.right_knee];
const HIPS = [KP.left_hip, KP.right_hip];
const WRISTS = [KP.left_wrist, KP.right_wrist];
const BELOW = [0.5, 1.1, 0.9, 0.9] as const;

describe("which parts an exercise needs in the picture", () => {
  it.each([
    ["all of them in it", BODY, true, true],
    ["the ankles below it", withParts(ANKLES, BELOW), false, true],
    ["the legs below it, the knees too", withParts([...KNEES, ...ANKLES], BELOW), false, true],
    ["the legs and the hips below it", withParts([...HIPS, ...KNEES, ...ANKLES], BELOW), false, false],
    ["both hands out to the side of it", withParts(WRISTS, [1.2, 0.5, 0.9, 0.9]), true, false],
    ["one hand out of it, the other in", withParts([KP.left_wrist], [-0.1, 0.5, 0.9, 0.9]), true, true],
    ["one foot out of it, the other in", withParts([KP.left_ankle], BELOW), true, true],
    ["the ankles inside its edge, which the model says are not there", withParts(ANKLES, [0.5, 0.99, 0.2, 0.1]), false, true],
    ["the ankles hidden behind a bench: there, and not seen", withParts(ANKLES, [0.5, 0.9, 0.05, 0.95]), true, true],
    ["the hands hidden behind the head: there, and not seen", withParts(WRISTS, [0.5, 0.1, 0.05, 0.95]), true, true],
  ] as const)("%s", (_, person, whole, upper) => {
    expect([inPicture(person, "whole"), inPicture(person, "upper")]).toEqual([whole, upper]);
  });
});

describe("real videos", () => {
  const files = new Set(["overhead_press_barbell_1", "shoulder_press_dumbbell_2", "bicep_curl_reference", "triceps_extension_lying_ez", "bench_flat_barbell", "prisoner_squat_1"].map((f) => `movement-points/${f}`));
  const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => files.has(v.file) || v.file.endsWith("bicep_curl_reference")));
  /** The share of a video's pictures, in 100, that hold what is needed. */
  const share = (file: string, needs: BodyNeeded): number => {
    const frames = VIDEOS.filter((v) => v.entry.file.endsWith(file)).flatMap((v) => v.video.frames.flatMap((f) => f.people.slice(0, 1)));
    if (frames.length === 0) throw new Error(file);
    return Math.round((100 * frames.filter((p) => inPicture(p, needs)).length) / frames.length);
  };
  it.each([
    ["overhead_press_barbell_1", "whole", 0, "a press filmed from the thighs up"],
    ["shoulder_press_dumbbell_2", "whole", 0, "another"],
    ["bicep_curl_reference", "whole", 0, "a curl filmed from the knees up: not her whole body"],
    ["bicep_curl_reference", "upper", 100, "but all a curl needs"],
    ["triceps_extension_lying_ez", "upper", 95, "a lying triceps extension, the legs out of the picture"],
    ["bench_flat_barbell", "upper", 100, "a bench press from the head end, the legs behind him"],
    ["prisoner_squat_1", "whole", 100, "a squat, head to feet"],
  ] as const)("%s, %s: about %i in 100 pictures (%s)", (file, needs, about, why) => {
    expect(Math.abs(share(file, needs) - about), why).toBeLessThanOrEqual(5);
  });
});

it("the words for a rep the camera could not see are the arms' own for a movement that must read the arms and the trunk alone", () => {
  const unseen = new Map(readFiles().movements.map(({ name, file }) => [name, "rules" in file ? [...new Set(file.rules.flatMap((r) => r.unseen ?? []))] : "unseen" in file ? [file.unseen] : []]));
  const upper = [...unseen].filter(([, w]) => w.includes("Keep your upper body in view.")).map(([name]) => name);
  expect(upper.sort()).toEqual(["bench-press", "bent-over-row", "chest-fly", "curl", "dip", "face-pull", "halo", "machine-fly", "machine-press", "pass-through", "reverse-fly", "seated-row", "straight-arm-pulldown", "triceps-extension"]);
  for (const name of upper) {
    expect(unseen.get(name)).toEqual(["Keep your upper body in view."]);
    const m = readMovement(name);
    // The machine press reads the thighs, sat down, only where the camera sees them (54n-iii): never a part it needs.
    const reads = [...m.ready, ...m.rules].filter((r) => r.seen !== "when-seen").flatMap((r) => ("measures" in r.read ? r.read.measures : [])).concat(m.drive.measure);
    expect(reads.filter((r) => /knee|shin|thigh|ankle|heel|foot|feet/.test(r))).toEqual([]);
  }
  expect(ruleWords(readFiles())).toContain("Keep your whole body in view.");
});
