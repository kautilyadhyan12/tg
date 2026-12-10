// The worst thing (ROADMAP 52a-ii-a): a rep nobody did, counted because the world changed how the camera saw them, goes
// to a person's records and the boards. Every other movement Kd's folders hold, under each replay that must hold
// (scripts/replays.ts), counts 0 and is given no word. The first half of the replays; the second is in
// movementReplaysOthers2.test.ts.
import { describe, expect, it } from "vitest";
import { openRow, readExercise, readMovement } from "../scripts/movementCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { HELD, rowsOf } from "./helpers/replays.js";

const REPLAYS = HELD.slice(0, 7);
const ROWS = rowsOf(REPLAYS, "other");
/** The squat's camera file with every mistake it checks spoken (53b-i): the coach's worst case. */
const LOUD = speaking(readExercise("squat"), readMovement("squat"));

describe("the worst thing: no other movement is counted as a squat however the world changes it (first half)", () => {
  it("tries every other movement under each replay", () => {
    expect(REPLAYS.map((r) => r.name)).toEqual(["nearer", "farther", "tilted left", "tilted right", "15 a second", "8 a second", "uneven"]);
    expect(ROWS.length).toBeGreaterThanOrEqual(30 * REPLAYS.length);
  });

  it.each(ROWS.filter((r) => r.tried && !openRow(r)).map((r) => [`${r.replay.name}: ${r.label}`, r] as const))("%s counts 0, is never told to go lower or to keep the chest up, and says only what the camera could not see", (_name, r) => {
    expect(r.count).toBe(0);
    // The worst thing of 52b-ii-b: another movement's dip told "Keep your chest up." (the squat's camera file rides along).
    expect(r.reps.filter((x) => x.verdict === "refused").map((x) => x.reason)).toEqual([]);
    // The push presses' dips, a quarter squat to the camera, may be told to go lower as a quarter squat is (their videos say
    // so), never anything else; a replay that hides or thins a dip may leave it told nothing (54k-ii's barbell push press at 8
    // pictures a second and under a passer-by at the bottom).
    if (r.entry.told === undefined) expect(r.reps.filter((x) => x.verdict === "short").length).toBe(0);
    else expect(r.reps.filter((x) => x.verdict === "short" && x.reason !== "Go lower to count.").map((x) => x.reason)).toEqual([]);
    // Round one: a dip the camera could not judge says what it could not see; whatever else another movement does says
    // nothing (13 dips of 6 videos under all the held replays speak so, none as filmed: movementMatcher.test.ts).
    const spoken = r.reps.filter((x) => x.reason !== null && !(r.entry.told !== undefined && x.verdict === "short"));
    expect(spoken.map((x) => [x.verdict, x.reason])).toEqual(spoken.map(() => ["unseen", "Keep your whole body in view."]));
    // 53b-i: the coach says no more than the screen does, never a correction, praise or the count, every mistake spoken.
    const said = saidOf(r.reps, LOUD);
    expect(said.filter((s) => s.kind !== "reason").map((s) => s.words)).toEqual([]);
    expect(said.filter((s) => s.words !== "Keep your whole body in view." && !(r.entry.told !== undefined && s.words === "Go lower to count.")).map((s) => s.words)).toEqual([]);
  });

  it("the rows open today are listed here, each with the job that closes it, and say nothing", () => {
    const open = ROWS.filter(openRow);
    // 54l's review (H1): a sumo deadlift filmed facing the phone, its hips low, moves as a sumo squat holding a weight between the legs
    // does, and with pictures dropped unevenly the squat counts its first pull; written on the video until such a squat is filmed (54).
    expect(open.map((r) => `${r.replay.name}: ${r.label}`)).toEqual(["uneven: deadlift_sumo_3 1-8.1 s"]);
    for (const r of open) expect(r.count).toBeLessThanOrEqual(1);
    for (const r of open) expect(r.reps.filter((x) => x.verdict === "short" || x.verdict === "refused").length).toBe(0);
  });
});
