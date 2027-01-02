// What the straight arms' two proof files share (ROADMAP 54p; spec Part 2 §12.5): the three movements, each judged set with its movement, its
// camera file and both its readings, and what a proper rep must never have.
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import type { RepResult } from "../../src/index.js";
import { proofVideos, readExercise, readMovement, type ProofVideo } from "../../scripts/movementCheck.js";
import { saidOf, speaking } from "../../scripts/coachCheck.js";
import { MOVEMENT_VIDEOS, forMovement } from "../../scripts/movementVideos.js";
import { phoneFrames } from "./shakenAndTurned.js";

export const HALO = readMovement("halo");
export const PASS = readMovement("pass-through");
export const FLY = readMovement("reverse-fly");
export const MINE = [HALO, PASS, FLY] as const;
export const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
/** The camera file a video's own exercise has: what it marks and says is checked on every proper rep, not the count alone. */
export const fileOf = (v: ProofVideo, movement: Movement): ExerciseCamera =>
  readExercise(movement === PASS ? "pvc_shoulder_pass_through" : movement === FLY ? "chest_supported_dumbbell_reverse_fly" : v.video.label.startsWith("halo_plate") ? "weight_plate_halo" : "kettlebell_halo", movement);
/** What a proper rep must never have: a word of the movement's, a mistake marked, a line of the coach's. */
export const wrongly = (reps: readonly RepResult[], file: ExerciseCamera, movement: Movement): string[] => [...told(reps), ...reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake)), ...saidOf(reps, speaking(file, movement)).map((s) => s.words)];
export const SETS: (readonly [string, Movement, ProofVideo])[] = MINE.flatMap((m) =>
  proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === m.name))
    .filter((v) => {
      const e = forMovement(v.entry, m.name);
      return e.reps !== null && e.open === undefined;
    })
    .map((v) => [v.video.label, m, v] as const),
);
export const readings = (v: ProofVideo) => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const;
