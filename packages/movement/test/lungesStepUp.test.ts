// The lunges and the step-up (ROADMAP 54k-iii; spec Part 2 §12.5 "As built, the lunges and the step-up"): Kd's kettlebell
// and barbell forward lunges and dumbbell reverse lunge, three exercises on the lunge's movement, and his dumbbell step-up, a
// movement of its own. The worst thing: a proper lunge or step-up refused or told to fix its form, or a jump, a calf raise, a
// squat or a walk counted as a step-up. The real videos first; then each rule the job added, drawn on its own by its own name.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const LUNGE = readMovement("lunge");
const STEP_UP = readMovement("step-up");
const VIDEOS = proofVideos();
const TABLE = proofTable(STEP_UP, VIDEOS);
const LUNGE_IDS = ["kettlebell_forward_lunge", "barbell_forward_lunge", "dumbbell_reverse_lunge"] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: string) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement);
    return e.movement === movement && e.reps !== null && e.open === undefined && e.replayOpen === undefined;
  });

describe("the worst thing: a proper lunge or step-up is never miscounted, nor told to change its form", () => {
  const lunges = judgedOf(LUNGE.name);
  const steps = judgedOf(STEP_UP.name);

  it("every lunge and split squat Kd's folders hold with a count by eye, nothing open on it, is tried; and both step-up people", () => {
    expect(lunges.length).toBeGreaterThanOrEqual(10);
    expect(steps.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["fresh_step_up_dumbbell_1", 2],
      ["step_up_dumbbell", 2],
    ]);
  });

  it.each(LUNGE_IDS)("under %s: each lunge set counts every lunge counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file = readExercise(id, LUNGE);
    for (const v of lunges) {
      const run = runMovement(LUNGE, v.video, file);
      const said = saidOf(run.reps, speaking(file, LUNGE)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("under the dumbbell step-up: each step-up set counts every step-up counted by eye, nothing marked, nothing said", () => {
    const file: ExerciseCamera = readExercise("dumbbell_step_up", STEP_UP);
    for (const v of steps) {
      const run = runMovement(STEP_UP, v.video, file);
      const said = saidOf(run.reps, speaking(file, STEP_UP)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });
});

describe("the worst thing next: no other movement is counted as a step-up, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, STEP_UP.name) && r.entry.open === undefined);

  it("every other video of Kd's folders is tried: the jumps, the squat jacks, the calf raises, the squats, the lunges and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/^squat_jump/, /^squat_jack/, /calf_raise/, /^prisoner_squat/, /lunge/, /^usual_v/, /^floor_phone_test/, /split_squat/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing", () => {
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
    expect(TABLE.worstOther).toBe(0);
  });
});
