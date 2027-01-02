// The curls' proof (ROADMAP 54m-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the barbell curl's Barbell Biceps Curl.mp4, the
//     standing EZ-bar curl's Standing EZ-Bar Biceps Curl2, the seated dumbbell curl's Seated Dumbbell Biceps Curl correct, the
//     incline dumbbell curl's Incline Dumbbell Biceps Curlcorrect2, the EZ-bar preacher curl's EZ-Bar Preacher Curl3 before its
//     cut, the dumbbell preacher curl's Dumbbell Preacher Curl1, the hammer preacher curl's Dumbbell Hammer Preacher Curl2, the
//     cable preacher curl's Cable Preacher Curl2). Under every replay that must hold and from a phone on the floor: every rep
//     counted by eye (a passer-by hides at most one), nothing marked, nothing said.
//   - Every curl video, as the phone's own pose model read it (test/phone-points): counted, marked and said as the laptop's
//     reading is.
//   - Every judged curl set redrawn as a phone on the floor would see it (shown, not held: movementFloorView.test.ts): each
//     counts by eye but the four written here with the rule that loses each, and nothing is said.
//   - 54m-i-b: the elbows drifting forward drawn on Kd's proper side-on curls (scripts/mistakes.ts `elbowsForward`), each curl
//     after the set's first: swung just past the curl's own line, refused and told "Keep your elbows at your sides.", and the
//     coach says it; just short of it, counted, nothing marked, nothing said.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { MATCH_LIMITS, MovementMatcher } from "../src/index.js";
import { runOf } from "../scripts/measureCheck.js";
import { proofList, readExercise, readMovement, replayTable, runMovement, withLeadIn } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { drawnTo, elbowsForward, perRep } from "../scripts/mistakes.js";

const CURL = readMovement("curl");
/** The list the replay tables read, not one more of this file's own: each takes 1.2 GB of the run's 4 (measured 2027-01-01, 54r). */
const VIDEOS = proofList();
const PLACES = [
  { label: "fresh_curl_barbell", id: "barbell_curl", reps: 2 },
  { label: "curl_ez_bar_2", id: "standing_ez_bar_curl", reps: 3 },
  { label: "curl_seated_dumbbell_1", id: "seated_dumbbell_curl", reps: 2 },
  { label: "curl_incline_dumbbell_2", id: "incline_dumbbell_curl", reps: 2 },
  { label: "preacher_curl_ez_bar_3 0-4.2 s", id: "ez_bar_preacher_curl", reps: 1 },
  { label: "preacher_curl_dumbbell_1", id: "dumbbell_preacher_curl", reps: 2 },
  { label: "preacher_curl_hammer_2", id: "dumbbell_hammer_preacher_curl", reps: 1 },
  { label: "preacher_curl_cable_2", id: "cable_preacher_curl", reps: 2 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay (measured 2026-12-10). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  fresh_curl_barbell: [],
  curl_ez_bar_2: [],
  curl_seated_dumbbell_1: [],
  curl_incline_dumbbell_2: [],
  // Its one curl in the part played is the one a passer-by between reps walks in front of: hidden, never counted, nothing said.
  "preacher_curl_ez_bar_3 0-4.2 s": ["passer-by 0"],
  preacher_curl_dumbbell_1: [],
  // The video begins mid-set, the dumbbell up, and his arm turns at the bottom with no pause before his one curl: at 30 pictures a
  // second the counter finds him still there, at 15 and 8, with pictures dropped unevenly or the curl done faster, it does not, and
  // the curl has no start, silently. A live set begins held still (the camera screen asks it, and the first curl starts from there).
  preacher_curl_hammer_2: ["15 a second 0", "8 a second 0", "uneven 0", "faster 0"],
  // Filmed close from her front left, her hips and legs below the picture: redrawn as a phone on the floor would see her, her body
  // has nothing under the hips to stand on, and both curls are lost, silently. A phone on the floor would film her whole.
  preacher_curl_cable_2: ["on the floor 0"],
};

describe("where each curl's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, CURL);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, CURL)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(CURL, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(CURL, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const lost = (r: (typeof rows)[number]): boolean => LOST[label].includes(`${r.replay.name} ${String(r.count)}`);
    const wrong = rows.filter((r) => (!lost(r) && (r.count < r.least || r.count > r.most)) || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

/** Of every judged curl set, the reps a phone on the floor loses, each "<label> <count of eye>" with the rule that loses it
 *  (measured 2026-12-11, round one). The floor's redraw is shown, not held (movementFloorView.test.ts); written here so that
 *  none is lost unseen. No job yet: an incline and a preacher bench seen from the floor (54m-i's handoff). */
const FLOOR_LOST = [
  // From the floor the incline bench's angle carries his hips up the picture past "hips stay" (0.37) on his first curl.
  "curl_incline_dumbbell_5 3 of 4: hips stay",
  // From below, his second curl's elbow is read straighter at its top than "elbow bends" (133) allows.
  "preacher_curl_ez_bar_1 1 of 2: elbow bends",
  // The video begins mid-set with no pause at the bottom (as under fewer pictures, `replayOpen`): from the floor no curl begins.
  "preacher_curl_dumbbell_2 0 of 2: no curl begins",
  // Her hips and legs below the picture (LOST above): her hips move past "hips stay".
  "preacher_curl_cable_2 0 of 2: hips stay",
];

describe("every judged curl set from a phone on the floor (shown, not held)", () => {
  it("counts every curl by eye, but the four written, and says nothing", () => {
    const floor = REPLAYS.filter((r) => r.name === "on the floor");
    const judged = VIDEOS.filter((v) => v.entry.movement === CURL.name && v.entry.reps !== null && v.video.sets && v.entry.floor !== true);
    const rows = replayTable(CURL, judged, floor);
    const why = (r: (typeof rows)[number]): string => r.reps.find((x) => x.verdict !== "counted")?.rule ?? "no curl begins";
    expect(rows.filter((r) => r.count < r.most).map((r) => `${r.label} ${String(r.count)} of ${String(r.most)}: ${why(r)}`)).toEqual(FLOOR_LOST);
    expect(rows.filter((r) => r.count > r.most).map((r) => r.label)).toEqual([]);
    expect(rows.flatMap((r) => r.reps.flatMap((x) => (x.reason === null ? [] : [`${r.label}: ${x.reason}`])))).toEqual([]);
  });
});

describe("every curl video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => p.id))("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, CURL);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === CURL.name).map((e) => forMovement(e, CURL.name));
    const rows = phoneTable(CURL, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});

describe("the elbows drifting forward, drawn on Kd's proper side-on curls (54m-i-b)", () => {
  const ELBOWS = "Keep your elbows at your sides.";
  // The four curls without a pad read the elbows alike (curls.test.ts): the barbell curl's file stands for them.
  const file = readExercise("barbell_curl", CURL);
  /** Each counted curl after the set's first drawn to read `target`; then the set as the coach hears it. */
  const drawnSet = (label: string, target: number, want: "counted" | "refused") => {
    const v = videoOf(label);
    const reps = drawnTo(CURL, file, v.video, "elbows_drift", elbowsForward, target, 120, 1.5, want, 1);
    const frames = elbowsForward(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(CURL, { ...v.video, frames }, file);
    return { reps, said: saidOf(run.reps, file).map((x) => x.words) };
  };
  const SIDE_ON = ["fresh_curl_barbell", "curl_ez_bar_2", "curl_seated_dumbbell_1", "curl_incline_dumbbell_2", "curl_incline_dumbbell_5"];

  it.each(SIDE_ON)("%s: each later curl swung to read 53 (past 51) is not counted and is told the words, and the coach says them", (label) => {
    const { reps, said } = drawnSet(label, 53, "refused");
    expect(reps.length).toBe((videoOf(label).entry.reps ?? 0) - 1);
    expect(reps.map((r) => [r.verdict, r.rule, r.reason, r.made])).toEqual(reps.map(() => ["refused", "upper arm stays", ELBOWS, ["elbows_drift"]]));
    expect(said).toContain(ELBOWS);
  });

  const UNPADDED = ["barbell_curl", "standing_ez_bar_curl", "seated_dumbbell_curl", "incline_dumbbell_curl"] as const;
  /** Under each file, the other movements' videos told the words: as filmed, and taken as having counted (the matcher's `countedBefore`, as
   *  when the phone stands again in a counted set), the gate "a curl has counted" open, so every rule the refusal reads is tried. Each video
   *  is read once, for all four, on pictures of its own, so its reading is let go as the next begins: kept to the file's end, every video's
   *  ran GitHub's machine out of memory at 354 videos (54r). */
  const toldOthers = (): ReadonlyMap<string, { readonly opened: string[]; readonly filmed: string[] }> => {
    const files = UNPADDED.map((id) => ({ id, own: readExercise(id, CURL), opened: [] as string[], filmed: [] as string[] }));
    const toldIn = (reps: readonly { reason: string | null; verdict: string; start: number }[], label: string): string[] =>
      reps.flatMap((r) => (r.reason === ELBOWS || r.verdict === "refused" ? [`${label} ${String(r.start)}`] : []));
    const others = VIDEOS.filter((v) => v.entry.movement !== CURL.name);
    expect(others.length).toBeGreaterThan(150);
    for (const { video: kept } of others) {
      const video = { ...kept, frames: [...kept.frames] };
      const { steady, measured } = runOf(withLeadIn(video));
      for (const f of files) {
        const m = new MovementMatcher(CURL, MATCH_LIMITS, f.own, true);
        const reps = steady.flatMap((body, i) => {
          const at = measured[i];
          const rep = at === undefined ? null : m.next(body, at).rep;
          return rep === null ? [] : [rep];
        });
        f.opened.push(...toldIn(reps, video.label));
        f.filmed.push(...toldIn(runMovement(CURL, video, f.own).reps, video.label));
      }
    }
    return new Map(files.map((f) => [f.id, { opened: f.opened, filmed: f.filmed }]));
  };
  let heard: ReturnType<typeof toldOthers> | null = null;

  it.each(UNPADDED)("the worst thing: under %s, no other movement's video, as filmed, is told the words, even with the set taken as having counted a curl already", (id) => {
    heard ??= toldOthers();
    expect(heard.get(id)).toEqual({ opened: [], filmed: [] });
  });

  it.each(SIDE_ON)("%s: each later curl swung to read 49 (short of 51) counts, nothing marked, nothing said", (label) => {
    const { reps, said } = drawnSet(label, 49, "counted");
    expect(reps.map((r) => [r.verdict, r.made, (r.reading ?? 0) > 47])).toEqual(reps.map(() => ["counted", [], true]));
    expect(said).toEqual([]);
  });
});
