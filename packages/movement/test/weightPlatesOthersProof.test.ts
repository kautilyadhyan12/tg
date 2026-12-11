// The weight-plate lunge's camera file (ROADMAP 54c; spec Part 2 §12.5) under every other movement Kd's folders hold, as filmed and
// under every replay, held or shown: never told "Keep your chest up.". A file of its own since 54s-i, on a GitHub machine of its own
// ("weight-plates-others", vitest.config.ts): with the rest of weightPlatesProof.test.ts it took 24.1 minutes there, too near its 25,
// and it grows with every video any movement adds.
import { describe, expect, it } from "vitest";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { forMovement } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const LUNGE = readMovement("lunge");
const LUNGE_FILE = readExercise("weight_plate_forward_lunge", LUNGE);

describe("the lunge's lean: never marked on a proper lunge, marked past its line", () => {
  it("every other movement under the lunge, as filmed and under every replay, held or shown: never told to keep the chest up", () => {
    const others = VIDEOS.filter((v) => forMovement(v.entry, "lunge").movement !== "lunge");
    expect(others.length).toBeGreaterThan(100);
    const asFilmed = others.flatMap((v) => runMovement(LUNGE, v.video, LUNGE_FILE).reps.filter((r) => r.verdict === "refused").map((r) => `${v.video.label} ${String(r.start - LEAD_IN)}`));
    expect(asFilmed).toEqual([]);
    const replayed = replayTable(LUNGE, others, REPLAYS, LUNGE_FILE);
    expect(replayed.flatMap((r) => r.reps.filter((x) => x.verdict === "refused").map((x) => `${r.replay.name}: ${r.label} ${((x.start - LEAD_IN) / 1000).toFixed(2)} s`))).toEqual([]);
  });

});
