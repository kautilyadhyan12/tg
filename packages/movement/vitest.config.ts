import { configDefaults, defineConfig } from "vitest/config";

/** The movement proof (spec Part 2 §12.5): every kept video replayed and jumped, a few minutes and up to 2.7 GB a file
 *  (measured 2026-11-19). It runs on its own (`test:proof`, vitest.proof.config.ts), after every package's other tests
 *  on GitHub, on machines of its own (PROOF_PARTS), never beside timed tests. */
export const PROOF_FILES = [
  "test/replaysOnSquat.test.ts",
  "test/replaysOnSquatKin.test.ts",
  "test/replaysOnPresses.test.ts",
  "test/replaysOnHinges.test.ts",
  "test/replaysOnArms.test.ts",
  "test/replaysOnChestAndBack.test.ts",
  "test/replaysOnEveryday.test.ts",
  "test/replaysOnRest.test.ts",
  "test/replayTables.test.ts",
  "test/thrusterTable.test.ts",
  "test/movementKinds.test.ts",
  "test/movementReplays.test.ts",
  "test/movementHops.test.ts",
  "test/movementHopsHidden.test.ts",
  "test/movementWalkBack.test.ts",
  "test/movementFloorView.test.ts",
  "test/movementFormProof.test.ts",
  "test/movementKindsReplaysWholes.test.ts",
  "test/movementHoldReplays.test.ts",
  "test/weightedSquatsProof.test.ts",
  "test/smithMachineProof.test.ts",
  "test/smithSplitSquatProof.test.ts",
  "test/weightPlatesProof.test.ts",
  "test/calfRaiseProof.test.ts",
  "test/lungesStepUpProof.test.ts",
  "test/hipThrustsSitUpProof.test.ts",
  "test/deadliftsProof.test.ts",
  "test/goodMorningsProof.test.ts",
  "test/curlsProof.test.ts",
  "test/tricepsExtensionsProof.test.ts",
  "test/benchPressesProof.test.ts",
  "test/fliesProof.test.ts",
  "test/machineChestProof.test.ts",
  "test/rowsProof.test.ts",
  "test/legMachinesProof.test.ts",
  "test/pullsProof.test.ts",
  "test/pullsOthersProof.test.ts",
  "test/pullsTurnedProof.test.ts",
  "test/dipsProof.test.ts",
  "test/legRaisesProof.test.ts",
  "test/legRaisesTurnedProof.test.ts",
  "test/legRaisesOthersProof.test.ts",
  "test/straightArmsProof.test.ts",
  "test/straightArmsOthersProof.test.ts",
  "test/straightArmsTurnedProof.test.ts",
  "test/plateArmsProof.test.ts",
  "test/overheadPressesProof.test.ts",
  "test/pushPressesProof.test.ts",
  "test/thrustersProof.test.ts",
  "test/swingsProof.test.ts",
  "test/cleansProof.test.ts",
  "test/snatchesProof.test.ts",
  "test/burpeeProof.test.ts",
  "test/onePersonProof.test.ts",
  "test/movementCamera.test.ts",
  "test/phoneMovedProof.test.ts",
  "test/qualitySquatProof.test.ts",
  "test/qualityLegsProof.test.ts",
  "test/qualityArmsProof.test.ts",
  "test/qualityDrawnProof.test.ts",
];

/** GitHub runs the proof on seventeen machines at once (.github/workflows/ci.yml, PROOF_PART), where a part past 25 minutes is
 *  red. Since 54x the replay tables are worked out video by video, each replayed video read once and every movement counted
 *  on that reading (test/helpers/replayProofs.ts): eight files, each one group of videos, on three machines. Until then
 *  every movement had a table of its own, each reading every video again, on a machine of its own: 20 of the proof's 26
 *  machines and 226 of its 280 machine minutes a run (2026-12-12). A new movement's videos join the "rest" group by themselves;
 *  its references join one of the "references" parts. "rest" is whatever the named parts leave, and a part named here has
 *  to be in ci.yml's matrix, or the proof refuses to start (vitest.proof.config.ts). */
export const PROOF_PARTS: Record<string, string[]> = {
  // The hinges are here for the time, and the arms on the presses' part: see "replays-rest".
  "replays-squat": ["test/replaysOnSquat.test.ts", "test/replaysOnEveryday.test.ts", "test/replaysOnChestAndBack.test.ts", "test/replaysOnHinges.test.ts"],
  // The thruster's table is here for the time: 12.5 minutes, begun last, in a tests' part that took 22.6 of its 25 (54o-i).
  "replays-presses": ["test/replaysOnSquatKin.test.ts", "test/replaysOnPresses.test.ts", "test/thrusterTable.test.ts", "test/replaysOnArms.test.ts"],
  // Two files, so both begin at once. vitest begins the biggest file on disk first, and replaysOnRest, the longest to run, is
  // one of the smallest: with the hinges and the arms here too it began 11.5 minutes in and was cut off at 25 (2026-12-29).
  "replays-rest": ["test/replaysOnRest.test.ts", "test/movementKinds.test.ts"],
  // Each exercise's references (its camera file on its own videos), by the kind of movement.
  "references-squats": ["test/weightedSquatsProof.test.ts", "test/smithMachineProof.test.ts", "test/smithSplitSquatProof.test.ts", "test/weightPlatesProof.test.ts", "test/burpeeProof.test.ts"],
  // The pulls from above (54o-ii) and the dips (54q-ii), a machine of their own: beside either, the squats' references took 16 to 18 of the 25 minutes.
  "references-pulls": ["test/pullsProof.test.ts", "test/pullsOthersProof.test.ts", "test/dipsProof.test.ts"],
  // Every other movement's video from further round, read four times each (54p): off the pulls' part, which took 22.8 of its 25 minutes.
  "references-turned": ["test/pullsTurnedProof.test.ts", "test/straightArmsTurnedProof.test.ts"],
  // The straight arms (54p).
  "references-shoulders": ["test/straightArmsProof.test.ts", "test/straightArmsOthersProof.test.ts"],
  "references-legs": ["test/calfRaiseProof.test.ts", "test/lungesStepUpProof.test.ts", "test/hipThrustsSitUpProof.test.ts", "test/snatchesProof.test.ts"],
  // Off the legs' part since 54t-ii, which took 18.9 minutes with the cleans' (every judged set from the floor since its round one).
  "references-hinges": ["test/deadliftsProof.test.ts", "test/goodMorningsProof.test.ts", "test/swingsProof.test.ts", "test/cleansProof.test.ts"],
  "references-arms": ["test/curlsProof.test.ts", "test/tricepsExtensionsProof.test.ts", "test/plateArmsProof.test.ts", "test/fliesProof.test.ts", "test/machineChestProof.test.ts"],
  // The rows are here for the time: the arms' part took 15.5 minutes without them, this one 7.3.
  "references-presses": ["test/rowsProof.test.ts", "test/overheadPressesProof.test.ts", "test/benchPressesProof.test.ts", "test/pushPressesProof.test.ts", "test/thrustersProof.test.ts"],
  // Out of "rest" since 54q-i, as 54q-ii asked: the leg machines' file alone took 9 to 15 minutes of a part that reached 22.3.
  "references-machines": ["test/legMachinesProof.test.ts", "test/legRaisesProof.test.ts", "test/legRaisesTurnedProof.test.ts", "test/legRaisesOthersProof.test.ts"],
  // The lock's numbers set from every counted set and its replays ("person", 52d-i), and the proof's run against the camera's
  // own with every set under a still phone's real readings ("camera", 53c), a machine each.
  person: ["test/onePersonProof.test.ts"],
  // The replays' tables are here for the time (54u): their own part took 23.8 of its 25 minutes, this one 5.9.
  camera: ["test/movementCamera.test.ts", "test/phoneMovedProof.test.ts", "test/replayTables.test.ts"],
  // The holds' replays and the floor view, the two longest files "rest" held.
  "holds-floor": ["test/movementHoldReplays.test.ts", "test/movementFloorView.test.ts"],
  // The form score on every proper video, as filmed and under every held replay, and drawn on them (65i-a).
  quality: ["test/qualitySquatProof.test.ts", "test/qualityLegsProof.test.ts", "test/qualityArmsProof.test.ts", "test/qualityDrawnProof.test.ts"],
};

export default defineConfig({
  test: {
    pool: "forks",
    exclude: [...configDefaults.exclude, ...PROOF_FILES],
    // On the laptop, five test files at a time: two folders share its 16 GB (Kd, 2026-11-08). On GitHub, three: these
    // tests have a machine of 4 cores to themselves.
    poolOptions: { forks: process.env.CI ? { maxForks: 3, minForks: 1 } : { maxForks: 5, minForks: 1 } },
  },
});
