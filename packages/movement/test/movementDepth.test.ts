// How deep a squat must go, and why a rep did not count (ROADMAP 52b-i; spec Part 2 §12.5 "As built, how deep a squat
// must go, and why a rep did not count"). The worst thing this job could do to a person: they squat properly and are
// told "Go lower", or their good squat is not counted. So the first test is the real case from outside the code that the
// depth had let through: a kettlebell push press, whose dip is a quarter squat to the camera, counts 0 (it counted 3);
// then every proper squat in every video counts what was counted by eye, and none is told to go lower.
import { describe, expect, it } from "vitest";
import { MATCH_LIMITS, breakOf } from "../src/index.js";
import { asReplayed, fit, measuringMovement, proofVideos, readMovement, replayed, repsOf, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { countOf } from "../scripts/videoCounts.js";

const SQUAT = readMovement("squat");
const VIDEOS = proofVideos();
const runOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no video ${label}`);
  return runMovement(SQUAT, v.video);
};

describe("the worst thing: a quarter squat is not counted, and a proper squat is never told to go lower", () => {
  it("a real kettlebell push press, its dip a quarter squat to the camera, counts 0", () => {
    expect(runOf("fresh_push_press_kettlebell").count).toBe(0);
  });

  it("its dips that went most of the way are told to go lower, in the squat's own words; a smaller dip says nothing", () => {
    const reps = runOf("fresh_push_press_kettlebell").reps;
    expect(reps.map((r) => [r.verdict, r.reason]).filter(([v]) => v !== "other")).toEqual(reps.filter((r) => r.verdict !== "other").map(() => ["short", "Go lower to count."]));
    expect(reps.some((r) => r.verdict === "short")).toBe(true);
    expect(reps.filter((r) => r.verdict === "other").every((r) => r.reason === null)).toBe(true);
  });

  const squats = VIDEOS.filter((v) => v.entry.movement === "squat" && v.entry.reps !== null);

  it("every squat video with a count by eye is tried: the eight people, the twins, a man's own floor and raised sets, the plate goblet squats, the Smith machine squats", () => {
    // The list's own number (video-counts); a video whose camera moves is reported, with no count by eye.
    expect(squats.length).toBe(countOf("squat sets with a count by eye"));
  });

  it.each(squats.map((v) => [v.video.label, v] as const))("%s counts what was counted by eye, and no rep of it is told to go lower", (_label, v) => {
    const run = runMovement(SQUAT, v.video);
    // A known wrong count written on its video (54k-i's low camera, its feet read moving) counts as written there.
    if (v.entry.open === undefined) expect(run.count).toBe(v.entry.reps);
    expect(run.reps.filter((r) => r.verdict === "short").map((r) => [r.rule, r.reason])).toEqual([]);
  });
});

describe("how deep comes from the form standard, never from how shallow anybody went", () => {
  const rule = (name: string) => {
    const r = SQUAT.rules.find((x) => x.name === name);
    if (r === undefined) throw new Error(`no rule ${name}`);
    return r;
  };

  it("the knees: the quarter squat's deepest end (110 degrees, the source written in the file), plus the camera's own room", () => {
    const knees = rule("knees bent");
    expect([knees.standard?.at, knees.standard?.room, knees.standard?.source.includes("PMC11618833")]).toEqual([110, "camera", true]);
    // The room as measured: the same rep's bottom knee, as filmed and under each replay that sets numbers, paired by when
    // it happened, 4.99 degrees in 99 reps of 100 (round one: pinned, so a wrong room cannot move the line unseen). Since
    // 52b-ii-b the measuring run reads with the squat's own break, so uneven pictures and 8 a second give their reps too
    // (313 pairs and 3.88 degrees before, the line 114). Since 52e "15 a second" is evenly spaced (5.13, the line 116, before).
    const room = fit(SQUAT, VIDEOS.filter((v) => v.entry.movement === "squat" && v.video.sets)).find((f) => f.rule === "knees bent")?.room;
    expect(room?.pairs).toBe(387);
    expect(room?.size).toBeCloseTo(4.99, 2);
    expect(knees.atMost).toBe(Math.ceil(110 + (room?.size ?? 0)));
  });

  it("the run that sets the numbers reads with the squat's own break, which hides no 10 cm jump, never the plain 0.1 s", () => {
    expect(Math.round(breakOf(SQUAT))).toBe(202);
    // With no number on the feet the measuring movement alone would take the plain break: hence the limits it is given.
    expect(breakOf(measuringMovement(SQUAT))).toBe(MATCH_LIMITS.gap);
  });

  it("so every squat set that sets numbers gives reps to set them from under uneven pictures and at 8 a second (most gave none, 52b-i)", () => {
    const setting = VIDEOS.filter((v) => v.entry.movement === "squat" && v.video.sets);
    expect(setting.length).toBeGreaterThan(10);
    for (const name of ["uneven", "8 a second"]) {
      expect(REPLAYS.find((r) => r.name === name)?.fits).toBe(true);
      const empty = setting.filter((v) => repsOf(SQUAT, asReplayed(v).filter((x) => x.video.label.endsWith(`, ${name}`))).length === 0).map((v) => v.video.label);
      expect([name, empty]).toEqual([name, []]);
    }
  });

  it("the hips: the least a leg bent to 114 degrees lets them sink, 1 - sin 57, with no room of its own", () => {
    const depth = rule("depth");
    expect(depth.standard?.room).toBe("none");
    expect(depth.standard?.at).toBe(Math.round((1 - Math.sin(((114 / 2) * Math.PI) / 180)) * 1000) / 1000);
    expect(depth.atLeast).toBe(Math.floor((depth.standard?.at ?? 0) * 100) / 100);
    expect(depth.atLeast).toBe(0.16);
  });

  it("not the knees' 115 (0.157, 0.15): a rep starts and is back at lines set from the hips', and so low a man's own floor set at 15 a second loses a squat", () => {
    const knees = rule("knees bent").atMost ?? 0;
    expect(knees).toBe(115);
    const atKnees = Math.floor((1 - Math.sin(((knees / 2) * Math.PI) / 180)) * 100) / 100;
    expect(atKnees).toBe(0.15);
    const fifteen = REPLAYS.find((r) => r.name === "15 a second");
    const v = VIDEOS.find((x) => x.video.label === "floor_phone_test 0-12 s");
    if (fifteen === undefined || v === undefined) throw new Error("no replay or set");
    const lower: typeof SQUAT = { ...SQUAT, rules: SQUAT.rules.map((r) => (r.name === "depth" ? { ...r, atLeast: atKnees } : r)) };
    expect([replayed(SQUAT, v, fifteen).count, replayed(lower, v, fifteen).count]).toEqual([3, 2]);
  });
});
