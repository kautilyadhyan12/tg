// The Smith machine split squat's proof (ROADMAP 54g; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the
// other proof files (vitest.config.ts `PROOF_FILES`).
//   - Its reference video, the clip members are shown and so where they stand the phone (Kd, 2026-12-03: "make sure things
//     from these direction is proper accurate"), under every replay that must hold, from a phone on the floor and on the
//     phone's own reading: every rep counted by eye, nothing marked, nothing said.
//   - The two other split squats judged by eye, filmed from other sides ("the othr direction are also added for your
//     helfulness ... so that even if there is some chnage counting and analsysis has no effect"), the same way.
import { describe, expect, it } from "vitest";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const LUNGE = readMovement("lunge");
const FILE = readExercise("smith_machine_split_squat", LUNGE);
const SPLIT_SQUATS = [
  { label: "fresh_split_squat_smith_2", reps: 3, what: "the reference, facing the phone and half turned" },
  { label: "fresh_split_squat_smith_0 0-8.63 s", reps: 3, what: "side on, his back half to the phone" },
  { label: "split_squat_smith", reps: 1, what: "from behind, the phone low on the floor" },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(FILE, LUNGE)).map((s) => s.words);

describe("each split squat judged by eye: exact under every replay that must hold, on the floor and on the phone", () => {
  it.each(SPLIT_SQUATS.map((s) => [s.label, s.what, s.reps] as const))("%s (%s): %i reps counted, nothing marked, nothing said", (label, _what, reps) => {
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const filmed = runMovement(LUNGE, v.video, FILE);
    expect([filmed.count, made(filmed.reps), said(filmed.reps)]).toEqual([reps, [], []]);
    // Every replay that must hold (a passer-by may hide one rep, never add one), and the phone on the floor.
    const rows = replayTable(LUNGE, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), FILE);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")}`)).toEqual([]);
    // With this person's own videos left out of the numbers, too.
    expect(rows.filter((r) => r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)).map((r) => `${r.replay.name} ${String(r.leftOut)}`)).toEqual([]);
    expect(rows.find((r) => r.replay.name === "on the floor")?.count).toBe(reps);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });

  it.each(SPLIT_SQUATS.map((s) => [s.label, s.what] as const))("%s (%s): the phone's own reading counts, marks and says what the laptop does", (label) => {
    const entry = MOVEMENT_VIDEOS.find((e) => labelOf(e, e.file.split("/").pop() ?? "") === label);
    if (entry === undefined) throw new Error(`no entry ${label}`);
    const [row] = phoneTable(LUNGE, [forMovement(entry, LUNGE.name)], undefined, FILE);
    expect([row?.verdict, row?.why]).toEqual(["same", []]);
  });
});

/** The reps each loses under a replay: only ever one a passer-by hides, silently. The woman's one split squat
 *  is the rep the passer-by walking past covers (a replay may hide a rep, never add one). */
const LOST: Record<(typeof SPLIT_SQUATS)[number]["label"], string[]> = {
  fresh_split_squat_smith_2: [],
  "fresh_split_squat_smith_0 0-8.63 s": [],
  split_squat_smith: ["passer-by 0"],
};
