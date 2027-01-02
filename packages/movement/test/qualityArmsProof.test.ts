// The form score's proof on the presses, the curls and the lifts overhead (test/helpers/qualityProofs.ts), and that every
// movement counted by reps is in one of the three files.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { movementFileSchema } from "@app/shared/movement";
import { MOVEMENTS } from "../scripts/movementCheck.js";
import { qualityProof } from "./helpers/qualityProofs.js";

qualityProof(["curl", "triceps-extension", "bench-press", "chest-fly", "machine-fly", "machine-press", "bent-over-row", "seated-row", "lat-pulldown", "straight-arm-pulldown", "face-pull", "halo", "pass-through", "reverse-fly", "front-raise", "overhead-press", "push-press", "sots-press", "thruster", "clean", "clean-and-jerk", "high-pull", "snatch", "squat-snatch", "dip"], 163);

it("every movement counted by reps is proven in one of the three files", () => {
  const every = readdirSync(MOVEMENTS).flatMap((f) => {
    const m = movementFileSchema.parse(JSON.parse(readFileSync(join(MOVEMENTS, f), "utf8")));
    return m.counting === "hold" || m.counting === "timed only" ? [] : [m.name];
  });
  const proven = ["Squat", "Legs", "Arms"].flatMap((g) => /qualityProof\(\[([^\]]+)\]/.exec(readFileSync(join(import.meta.dirname, `quality${g}Proof.test.ts`), "utf8"))?.[1]?.split(",").map((s) => s.trim().replaceAll('"', "")) ?? []);
  expect([...proven].sort()).toEqual([...every].sort());
});
