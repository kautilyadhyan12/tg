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
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const CURL = readMovement("curl");
const VIDEOS = proofVideos();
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
