import { configDefaults, defineConfig } from "vitest/config";

/** The movement proof (spec Part 2 §12.5): every kept video replayed and jumped, a few minutes and up to 2.7 GB a file
 *  (measured 2026-11-19). It runs on its own (`test:proof`, vitest.proof.config.ts), after every package's other tests
 *  on GitHub, on machines of its own (PROOF_PARTS), never beside timed tests. */
export const PROOF_FILES = [
  "test/movementReplays.test.ts",
  "test/movementReplaysOthers1.test.ts",
  "test/movementReplaysOthers2.test.ts",
  "test/movementHops.test.ts",
  "test/movementHopsHidden.test.ts",
  "test/movementWalkBack.test.ts",
  "test/movementFloorView.test.ts",
  "test/movementFormProof.test.ts",
  "test/movementKindsReplaysSquatJump.test.ts",
  "test/movementKindsReplaysSquatJack.test.ts",
  "test/movementKindsReplaysLunge.test.ts",
  "test/movementKindsReplaysStepUp.test.ts",
  "test/lungesStepUpProof.test.ts",
  "test/movementKindsReplaysDeadlift.test.ts",
  "test/deadliftsProof.test.ts",
  "test/movementKindsReplaysGoodMorning.test.ts",
  "test/movementKindsReplaysHipExtension.test.ts",
  "test/goodMorningsProof.test.ts",
  "test/movementKindsReplaysCurl.test.ts",
  "test/curlsProof.test.ts",
  "test/movementKindsReplaysTriceps.test.ts",
  "test/tricepsExtensionsProof.test.ts",
  "test/movementKindsReplaysBench.test.ts",
  "test/benchPressesProof.test.ts",
  "test/movementKindsReplaysPushPress.test.ts",
  "test/pushPressesProof.test.ts",
  "test/movementKindsReplaysThruster.test.ts",
  "test/movementKindsReplaysThrusterOthers.test.ts",
  "test/movementKindsReplaysLungeOthers1.test.ts",
  "test/movementKindsReplaysLungeOthers2.test.ts",
  "test/thrustersProof.test.ts",
  "test/movementKindsReplaysSotsPress.test.ts",
  "test/weightPlatesProof.test.ts",
  "test/weightPlatesOthersProof.test.ts",
  "test/movementKindsReplaysFrontRaise.test.ts",
  "test/movementKindsReplaysOverheadPress.test.ts",
  "test/plateArmsProof.test.ts",
  "test/overheadPressesProof.test.ts",
  "test/smithMachineProof.test.ts",
  "test/smithSplitSquatProof.test.ts",
  "test/calfRaiseProof.test.ts",
  "test/weightedSquatsProof.test.ts",
  "test/movementKindsReplaysCalfRaise.test.ts",
  "test/movementKindsReplaysWholes.test.ts",
  "test/movementFloorWorkReplaysSitUp.test.ts",
  "test/movementFloorWorkReplaysHipThrust.test.ts",
  "test/hipThrustsSitUpProof.test.ts",
  "test/movementHoldReplays.test.ts",
  "test/onePersonProof.test.ts",
  "test/movementCamera.test.ts",
  "test/phoneMovedProof.test.ts",
];

/** GitHub runs the proof on twenty-seven machines at once (.github/workflows/ci.yml, PROOF_PART): the squat jump's (beside the squats with a weight's references, 54k-i), the squat
 *  jack's (54b), the calf raise's (54h, its own machine since 54k-iv), the lunge's, the weight plates' references (a machine of their own since 54m-i) and every other movement under their lunge (since 54s-i), the step-up's (54k-iii), the deadlift's (54l), the good morning's and the hip extension's (54l-ii, a machine each), the curl's (54m-i), the triceps extension's (54m-ii), the bench press's (54n-i), the push press's (54s-i), the thruster's and the Sots press's (54s-ii), the front raise's and the overhead press's (54d) tables each alone (the press's beside the Smith machine's references, 54f and 54g), the sit-up's and the hip thrust's, a machine each since 54s-i, with their exercises' references (52c-ii and 54k-iv), the lock's numbers
 *  set from every counted set and its replays, the proof's run against the camera's own, and every set under a still
 *  phone's real readings ("person" and "camera", 52d-i and 53c, a machine each since 54s-i; about 4, 3.5 and 1.5 minutes on the laptop, "rest" already 18 on GitHub, where a part past 25 is red), and "rest", every other proof file. "rest" is whatever the named parts leave, and a part named here has
 *  to be in ci.yml's matrix, or the proof refuses to start (vitest.proof.config.ts). */
export const PROOF_PARTS: Record<string, string[]> = {
  "squat-jump": ["test/movementKindsReplaysSquatJump.test.ts", "test/weightedSquatsProof.test.ts"],
  "squat-jack": ["test/movementKindsReplaysSquatJack.test.ts"],
  // 54k-iv: the calf raise's replays and references, a machine of their own: beside the squat jack's replays that machine took
  // 23.4 minutes on master and once ran past its 25 (the calf raise's two files 3.6 and 11.8 minutes on GitHub).
  "calf-raise": ["test/movementKindsReplaysCalfRaise.test.ts", "test/calfRaiseProof.test.ts"],
  // 54m-i: the lunge's replays and the weight plates' references, a machine each: together they took 16.7 to 20.8 minutes on
  // GitHub, then 24.2 and 25.3 once the curls' 20 videos joined every table, and were cut off at 25.
  // 54s-ii: once the thrusters' and the triceps extensions' 22 videos joined, the lunge's one file took 23.9 minutes and then ran
  // past its 25: its own videos with the first half of the others, and the second half on a machine of its own.
  lunge: ["test/movementKindsReplaysLunge.test.ts", "test/movementKindsReplaysLungeOthers1.test.ts"],
  "lunge-others": ["test/movementKindsReplaysLungeOthers2.test.ts"],
  "weight-plates": ["test/weightPlatesProof.test.ts"],
  // 54s-i: every other movement under the weight-plate lunge, its own machine: with the plates' references it took 24.1 minutes
  // on GitHub once the push presses' 13 videos joined every table, too near its 25.
  "weight-plates-others": ["test/weightPlatesOthersProof.test.ts"],
  // 54k-iv: the hip thrusts' and the decline sit-up's references beside their movements' replays (this machine 10.4 minutes on
  // GitHub before them). 54s-i: the sit-up's and the hip thrust's on a machine each: the two together took 23 minutes on master
  // before the push presses' videos joined every table, too near its 25.
  "sit-up": ["test/movementFloorWorkReplaysSitUp.test.ts", "test/hipThrustsSitUpProof.test.ts"],
  "hip-thrust": ["test/movementFloorWorkReplaysHipThrust.test.ts"],
  // 54k-iii: the step-up's replays and the lunges' and step-up's references, a machine of their own: beside the sit-up's and the
  // hip thrust's they took that machine past its 25 minutes (10.2 and 5.1 minutes on GitHub, where nothing read is kept).
  "step-up": ["test/movementKindsReplaysStepUp.test.ts", "test/lungesStepUpProof.test.ts"],
  // 54l: the deadlift's replays and its seven exercises' references, a machine of their own, as each new movement since 54h.
  deadlift: ["test/movementKindsReplaysDeadlift.test.ts", "test/deadliftsProof.test.ts"],
  // 54l-ii: the good morning's replays and the two exercises' references, and the hip extension's replays, a machine each: the
  // three on one machine took 23.6 minutes on GitHub, too near its 25.
  "good-morning": ["test/movementKindsReplaysGoodMorning.test.ts", "test/goodMorningsProof.test.ts"],
  "hip-extension": ["test/movementKindsReplaysHipExtension.test.ts"],
  // 54m-i: the curl's replays and its eight exercises' references, a machine of their own.
  curl: ["test/movementKindsReplaysCurl.test.ts", "test/curlsProof.test.ts"],
  // 54m-ii: the triceps extension's replays and its three exercises' references, a machine of their own, as each new movement since 54h.
  triceps: ["test/movementKindsReplaysTriceps.test.ts", "test/tricepsExtensionsProof.test.ts"],
  // 54n-i: the bench press's replays and its seven exercises' references, a machine of their own, as each new movement since 54h.
  "bench-press": ["test/movementKindsReplaysBench.test.ts", "test/benchPressesProof.test.ts"],
  // 54s-i: the push press's replays and its four exercises' references, a machine of their own, as each new movement since 54h.
  "push-press": ["test/movementKindsReplaysPushPress.test.ts", "test/pushPressesProof.test.ts"],
  // 54s-ii: the thruster's replays on its own videos with the three exercises' references, its replays on every other movement's
  // videos, and the Sots press's replays, a machine each: the thruster's whole table in one file ran past a test's 4 GB.
  thruster: ["test/movementKindsReplaysThruster.test.ts", "test/thrustersProof.test.ts"],
  "thruster-others": ["test/movementKindsReplaysThrusterOthers.test.ts"],
  "sots-press": ["test/movementKindsReplaysSotsPress.test.ts"],
  "front-raise": ["test/movementKindsReplaysFrontRaise.test.ts", "test/plateArmsProof.test.ts", "test/overheadPressesProof.test.ts"],
  // 54s-i: the press's replays alone, and the Smith machine's references on a machine of their own: the three took 17.0 and
  // 20.5 minutes on GitHub on two runs of the same code once the push presses' 13 videos joined, too near its 25.
  "overhead-press": ["test/movementKindsReplaysOverheadPress.test.ts"],
  smith: ["test/smithMachineProof.test.ts", "test/smithSplitSquatProof.test.ts"],
  // 54s-i: the one-person proof alone, and the camera's own run and the moved phone on a machine of their own: the three took 20.5
  // minutes on GitHub once the push presses' 13 videos joined, too near its 25.
  person: ["test/onePersonProof.test.ts"],
  camera: ["test/movementCamera.test.ts", "test/phoneMovedProof.test.ts"],
  // 54k-ii: "rest" ran past its 25 minutes once 22 more videos joined every table (18 to 19 minutes before, then 25), so the
  // holds' replays and the floor view, its two longest files (5.2 and 4.2 minutes), run on a machine of their own.
  "holds-floor": ["test/movementHoldReplays.test.ts", "test/movementFloorView.test.ts"],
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
