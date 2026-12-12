// The calf raise's proof (ROADMAP 54h; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof
// files (vitest.config.ts `PROOF_FILES`).
//   - Its three references, the clips members are shown and so where they stand the phone (Kd: "make sure things from
//     these direction is proper accurate"), under every replay that must hold, from a phone on the floor and on the phone's
//     own reading: every calf raise counted by eye and nothing said, but the one case written on the Smith machine's.
//   - The three other calf raises judged by eye, filmed from other sides ("the othr direction are also added for your
//     helfulness ... so that even if there is some chnage counting and analsysis has no effect"), the same way, each case
//     written on its video.
// Every other movement under every replay that must hold is the group files' (helpers/replayProofs.ts).
import { describe, expect, it } from "vitest";
import { holds, openRow, proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const CALF = readMovement("calf-raise");
const SMITH = readExercise("smith_machine_standing_calf_raise", CALF);
const PLAIN = readExercise("calf_raise", CALF);
const DUMBBELL = readExercise("standing_dumbbell_calf_raise", CALF);

const CALF_RAISES = [
  { label: "calf_raise_smith_2 0-11.5 s", reps: 2, file: SMITH, what: "the Smith machine's reference, from behind and a little to his left" },
  { label: "calf_raise", reps: 3, file: PLAIN, what: "the calf raise's reference, side on" },
  { label: "fresh_calf_raise_dumbbell_1", reps: 4, file: DUMBBELL, what: "the dumbbell calf raise's reference, from the front and a little turned" },
  { label: "calf_raise_smith_1 0-8.7 s", reps: 2, file: SMITH, what: "from behind and to his left" },
  { label: "calf_raise_smith_3", reps: 2, file: SMITH, what: "from straight behind" },
  { label: "fresh_calf_raise_2 0-10.8 s", reps: 2, file: PLAIN, what: "side on, at a wall" },
] as const;

/** Each one's counts under a replay that differ from its count by eye: those written on its video (`replayOpen`, under the
 *  calf raise), the rep a passer-by at the bottom hides (as that replay allows), and from a phone on the floor (shown, not
 *  held) the straight-behind man's second, which reads as another movement, silently. */
const DIFFERS: Record<(typeof CALF_RAISES)[number]["label"], string[]> = {
  "calf_raise_smith_2 0-11.5 s": ["uneven 3"],
  calf_raise: [],
  fresh_calf_raise_dumbbell_1: [],
  "calf_raise_smith_1 0-8.7 s": ["passer-by at the bottom 1", "twice as slow 1"],
  calf_raise_smith_3: ["on the floor 1"],
  "fresh_calf_raise_2 0-10.8 s": [],
};

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};

describe("each calf raise judged by eye: exact under every replay that must hold, on the floor and on the phone, but the cases written on it", () => {
  it.each(CALF_RAISES.map((c) => [c.label, c.what, c.reps, c.file] as const))("%s (%s): %i calf raises counted, nothing said", (label, _what, reps, file) => {
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, CALF)).map((s) => s.words);
    const filmed = runMovement(CALF, v.video, file);
    expect([filmed.count, said(filmed.reps)]).toEqual([reps, []]);
    // Every replay that must hold (a passer-by may hide one rep, never add one), and the phone on the floor.
    const rows = replayTable(CALF, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const held = rows.filter((r) => r.replay.hold);
    expect(held.filter((r) => !holds(r) && !openRow(r)).map((r) => `${r.replay.name}: ${String(r.count)} (left out ${String(r.leftOut)})`)).toEqual([]);
    // Nothing is ever said: no reason, no correction.
    expect(rows.flatMap((r) => said(r.reps).map((w) => `${r.replay.name}: ${w}`))).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(DIFFERS[label]);
  });

  it.each(CALF_RAISES.map((c) => [c.label, c.what, c.file] as const))("%s (%s): the phone's own reading counts and says what the laptop does", (label, _what, file) => {
    const entry = MOVEMENT_VIDEOS.find((e) => labelOf(e, e.file.split("/").pop() ?? "") === label);
    if (entry === undefined) throw new Error(`no entry ${label}`);
    const [row] = phoneTable(CALF, [forMovement(entry, CALF.name)], undefined, file);
    expect([row?.verdict, row?.why]).toEqual(["same", []]);
  });
});

// The draft of 2026-12-04 counted these, each the worst thing: a man's own squats from a phone on the floor (as he stood up,
// the model settled his foot points anew and his heels read raised, measured from where he stood before the squat), and a
// kettlebell snatch's top seen from farther. A calf raise told by its drive alone forgets where the person stood once they
// did something else, and takes their standing only with the body still too.
describe("what the drive alone needs: a standing seen since the body last did something else, the body still in it", () => {
  it.each([
    ["floor_phone_test 0-12 s", "chip's gap"],
    ["floor_phone_test 22.3-31.4 s", "twice as slow"],
    ["fresh_snatch_kettlebell", "farther"],
  ])("%s, %s: 0 calf raises, nothing said", (label, replay) => {
    const rows = replayTable(CALF, [videoOf(label)], REPLAYS.filter((r) => r.name === replay), SMITH);
    expect(rows.map((r) => [r.replay.name, r.count, saidOf(r.reps, speaking(SMITH, CALF)).length])).toEqual([[replay, 0, 0]]);
  });
});
