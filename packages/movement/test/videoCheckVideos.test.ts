// Kd's real videos under the video check (ROADMAP 54j): every kept video's check (test/video-checks, written on the laptop
// by measure-points --keep or keep-video-checks, the videos themselves never in git) judged here as the command judges it.
// The made-up classes of case are in videoCheck.test.ts.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readKept, type KeptFile } from "../scripts/bodyCheck.js";
import { KEPT_VIDEOS } from "../scripts/keptVideos.js";
import { MOVEMENT_VIDEOS, type Checked } from "../scripts/movementVideos.js";
import { FAULTS, judgePart, judgeVideo, readKeptCheck, type FindingKind, type VideoFinding, type VideoVerdict } from "../scripts/videoCheck.js";

const DIRS = ["body-points", "movement-points"].map((d) => join(import.meta.dirname, d));
const KEPT_FILES = DIRS.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".bodypoints")).map((f) => ({ label: f.slice(0, -".bodypoints".length), path: join(dir, f) })));

const kept = new Map<string, KeptFile>();
const keptOf = (label: string): KeptFile => {
  const file = KEPT_FILES.find((f) => f.label === label);
  if (file === undefined) throw new Error(`${label} is not a kept file`);
  let k = kept.get(label);
  if (k === undefined) {
    k = readKept(new Uint8Array(readFileSync(file.path)));
    kept.set(label, k);
  }
  return k;
};
const verdicts = new Map<string, VideoVerdict | null>();
/** A kept video's verdict, or null when it has no check. */
const verdictOf = (label: string): VideoVerdict | null => {
  if (!verdicts.has(label)) {
    const check = readKeptCheck(label);
    verdicts.set(label, check === null ? null : judgeVideo(check, keptOf(label).frames));
  }
  return verdicts.get(label) ?? null;
};
const isFault = (kind: FindingKind): boolean => FAULTS.includes(kind);
/** The faults in the part of a kept video an exercise plays (its cut, or the whole video), judged as its own video; null
 *  when it has no check. */
const faultsPlayed = (label: string, cut: readonly [number, number] | undefined): VideoFinding[] | null => {
  const check = readKeptCheck(label);
  if (check === null) return null;
  const v = cut === undefined ? verdictOf(label) : judgePart(check, keptOf(label).frames, cut);
  return (v?.findings ?? []).filter((f) => isFault(f.kind));
};
/** A video's faults its `checked` does not name, and the kinds it names that are no longer found. */
const againstNote = (faults: readonly VideoFinding[], checked: Checked | undefined): { readonly unnamed: string[]; readonly gone: string[] } => {
  const named: readonly FindingKind[] = checked?.kinds ?? [];
  return {
    unnamed: faults.filter((f) => !named.includes(f.kind)).map((f) => f.what),
    gone: named.filter((k) => !faults.some((f) => f.kind === k)),
  };
};
/** The entries of both video lists that `which` picks, each with the part of its video it plays. */
const entries = (which: (e: { readonly sets: boolean; readonly checked?: Checked }) => boolean): { readonly name: string; readonly label: string; readonly cut: readonly [number, number] | undefined; readonly checked: Checked | undefined }[] => [
  ...MOVEMENT_VIDEOS.filter(which).map((e) => {
    const label = e.file.replace(/^(movement|body)-points\//, "");
    return { name: e.cut ? `${label} ${String(e.cut[0])}-${String(e.cut[1])} s` : label, label, cut: e.cut, checked: e.checked };
  }),
  ...Object.entries(KEPT_VIDEOS)
    .filter(([, k]) => which(k))
    .map(([label, k]) => ({ name: label, label, cut: undefined, checked: k.checked })),
];

/** Kept videos with no check, and why: their video is not on Kd's laptop any more. Each was looked at by eye when kept. */
const NO_CHECK: Readonly<Record<string, string>> = {};

describe("the worst thing: a video with another take or a moving camera passes as clean", () => {
  // Every case here was seen by eye: by the job named, or on 2026-12-03 when this check first found it (54j). None comes
  // from the check's own limits: they are what a person saw in the pictures.
  const SEEN: readonly { readonly label: string; readonly kind: FindingKind; readonly near?: readonly [number, number]; readonly seen: string }[] = [
    { label: "hip_thrust_smith_1", kind: "take", near: [8.2, 8.4], seen: "two pictures of another take at 8.27 and 8.33 s (54f)" },
    { label: "prisoner_squat_1", kind: "take", near: [8.4, 8.47], seen: "her hands behind her head, then at her sides, in one frame at 8.43 s" },
    { label: "l_sit_bars_2", kind: "take", near: [3.1, 3.17], seen: "an L-sit on the bars, then a cut to him in a bent-leg hold at 3.13 s (52c-ii)" },
    { label: "squat_jump_4", kind: "take", near: [5.47, 5.53], seen: "cut to a nearer picture of her at 5.5 s" },
    { label: "fresh_lunge_forward_barbell_2", kind: "fade", near: [3, 4], seen: "the rooftop lunges fade into another take near 3.5 s" },
    { label: "fresh_deadlift_kettlebell_1", kind: "fade", near: [6.7, 9.3], seen: "fades to white and back between 6.7 and 9.3 s" },
    { label: "smith_squat_2", kind: "camera", seen: "the camera moves (54f)" },
    { label: "deadlift_barbell", kind: "camera", seen: "the camera zooms in on him" },
    { label: "fresh_front_squat_kettlebell", kind: "camera", seen: "the camera moves" },
    { label: "fresh_back_squat_barbell", kind: "camera", seen: "the camera moves" },
    // A hand's slow drift (54j round one), each also measured from its first picture to its last: 3 to 4 cm at the person.
    { label: "sit_up_plate_1", kind: "camera", seen: "a hand's drift: the posters and the rack slide to the right" },
    { label: "l_sit_bars_1", kind: "camera", seen: "a hand's drift: the DIGITAL BARBELL sign and the rack sit lower at the end" },
    { label: "squat_jack_2", kind: "camera", seen: "a hand's drift: the painting and the furniture on the right slide left" },
  ];

  it.each(SEEN)("$label: $seen", ({ label, kind, near }) => {
    const v = verdictOf(label);
    expect(v, `${label} has no check`).not.toBeNull();
    const found = (v?.findings ?? []).filter((f) => f.kind === kind && (near === undefined || (f.from <= near[1] && f.to >= near[0])));
    expect(found.map((f) => f.what), JSON.stringify(v?.findings.map((f) => f.what))).not.toEqual([]);
  });

  // Seen by eye as one take from a still phone: what changes the picture there is a caption, a title, a screen
  // recording's taskbar or a mirror, never another take.
  const NOT_A_TAKE: readonly { readonly label: string; readonly near: readonly [number, number]; readonly seen: string }[] = [
    { label: "halo_kettlebell", near: [2.5, 2.7], seen: "its caption changes from KETTLEBELL HALO to SETUP, STAND TALL at 2.60 s" },
    { label: "goblet_squat_kettlebell", near: [2.2, 4.2], seen: "its caption changes at 2.33 and 4.07 s" },
    { label: "sumo_squat_2b", near: [4.7, 8.2], seen: "its caption changes and a red line appears under him, at 4.80 and 8.10 s" },
    { label: "fresh_lunge_forward_plate", near: [14.9, 15.1], seen: "a screen recording: the taskbar appears at the bottom at 15.00 s" },
    { label: "sit_up_plate_0", near: [9.5, 9.7], seen: "a screen recording: the taskbar appears at the bottom at 9.60 s" },
    { label: "calf_raise", near: [9.3, 9.5], seen: "a screen recording: the taskbar appears at the bottom at 9.43 s" },
    { label: "fresh_deadlift_kettlebell_2", near: [1.5, 1.65], seen: "its title Kettlebell Deadlift goes at 1.57 s" },
    { label: "fresh_goblet_squat_plate", near: [2.6, 2.8], seen: "the same picture before and after 2.70 s" },
    { label: "squat_jump_2", near: [0, 60], seen: "one take beside a mirror, the same picture often shown twice" },
  ];

  it.each(NOT_A_TAKE)("$label is no take: $seen", ({ label, near }) => {
    const v = verdictOf(label);
    expect(v, `${label} has no check`).not.toBeNull();
    expect((v?.findings ?? []).filter((f) => f.kind === "take" && f.from <= near[1] && f.to >= near[0]).map((f) => f.what)).toEqual([]);
  });

  // Seen by eye as a phone standing still, its room on the same place in its first picture and its last, and measured
  // so (each picture's room lined up on the other's: 0.2 to 0.8 cm at the person). What the check adds up second by
  // second for them is the most a still phone reads: the drift limit stands above it.
  const STILL: readonly { readonly label: string; readonly seen: string }[] = [
    { label: "usual_v11", seen: "the phone on the floor, the bed and the wall still for 41 s as he walks up to it" },
    { label: "floor_press_kettlebell_2", seen: "the plates and the painted wall still behind her" },
    { label: "fresh_row_kettlebell", seen: "the rack and the flag still behind him" },
  ];

  it.each(STILL)("$label is a phone standing still, its room never moving: $seen", ({ label }) => {
    const v = verdictOf(label);
    expect(v, `${label} has no check`).not.toBeNull();
    // A person walking to the phone grows in the picture, which the check also tells as a camera finding; the room's own
    // move is every other.
    const roomMoves = (v?.findings ?? []).filter((f) => f.kind === "camera" && !/^the person (grows|shrinks) /.test(f.what));
    expect(roomMoves.map((f) => f.what)).toEqual([]);
  });

  it("every video that sets an exercise's numbers has nothing in the part played, or its entry names each kind the check found there and why it stands", () => {
    const unwritten: string[] = [];
    for (const { name, label, cut, checked } of entries((e) => e.sets)) {
      const played = faultsPlayed(label, cut);
      if (played === null) {
        if (NO_CHECK[label] === undefined) unwritten.push(`${name}: no check`);
        continue;
      }
      const { unnamed } = againstNote(played, checked);
      if (unnamed.length > 0) unwritten.push(`${name}: ${unnamed.join("; ")}`);
    }
    expect(unwritten).toEqual([]);
  });

  it("each kind a note names is still found: a video measured again and clean of it says so by losing it", () => {
    const stale: string[] = [];
    for (const { name, label, cut, checked } of entries((e) => e.checked !== undefined)) {
      const played = faultsPlayed(label, cut);
      if (played === null) continue;
      const { gone } = againstNote(played, checked);
      if (gone.length > 0) stale.push(`${name}: ${gone.join(", ")}`);
    }
    expect(stale).toEqual([]);
  });
});

describe("every kept video has its check, read beside that very file", () => {
  it("each kept body-points file has a check whose sum is that file's, or is named with why it has none", () => {
    const wrong: string[] = [];
    for (const { label } of KEPT_FILES) {
      const check = readKeptCheck(label);
      if (check === null) {
        if (NO_CHECK[label] === undefined) wrong.push(`${label}: no check (corepack pnpm --filter @app/movement keep-video-checks ${label})`);
        continue;
      }
      if (check.points !== keptOf(label).sha256) wrong.push(`${label}: its check was read beside another body-points file (keep-video-checks ${label})`);
      if (check.frames.length !== keptOf(label).frames.length) wrong.push(`${label}: its check and its body points hold different frames`);
    }
    expect(wrong).toEqual([]);
  });

  it("no check is left for a file no longer kept, and every name with no check is a kept file", () => {
    const checks = readdirSync(join(import.meta.dirname, "video-checks")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length));
    expect(checks.filter((c) => !KEPT_FILES.some((k) => k.label === c))).toEqual([]);
    expect(Object.keys(NO_CHECK).filter((l) => !KEPT_FILES.some((k) => k.label === l))).toEqual([]);
  });
});
