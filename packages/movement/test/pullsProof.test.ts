// The pulls' proof (ROADMAP 54o-ii; spec Part 2 §12.5), minutes long, so it runs with the other proof files (vitest.config.ts
// `PROOF_FILES`). Every other movement's video under the three is in pullsOthersProof.test.ts.
//   - Every judged set under every replay that must hold: each pull counted by eye (a passer-by hides at most one), nothing said, none
//     counted as another pull, a row, a press or a curl; and from a phone on the floor.
//   - The laptop's and the phone's readings with every point shaken 1 cm, twenty draws of each, and with the phone further round: no pull
//     is ever counted as two.
//   - From seven tenths of its time to four times it, turned and not, the arms held higher or lower, an arm hidden about the bottom: never
//     one more.
//   - The three corrections, drawn on real pulls: said past their lines, never short of them, never on a good pull.
//   - Every pull video, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement, MovementFrame } from "@app/shared/movement";
import type { RepResult } from "../src/index.js";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken, tempo } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { armsRaised, drawnTo, elbowsBentPulling, elbowsDropped, leanBackPulling, perRep } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, slowed, turnedBy, wholeInView } from "./helpers/shakenAndTurned.js";

const LAT = readMovement("lat-pulldown");
const STRAIGHT = readMovement("straight-arm-pulldown");
const FACE = readMovement("face-pull");
const PULLS = [LAT, STRAIGHT, FACE] as const;
const NEAR = ["seated-row", "overhead-press", "machine-press", "curl"].map(readMovement);
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
/** The camera file a video's own exercise has: what it marks and says is checked on every proper pull, not the count alone (round one, T2). */
const fileOf = (v: ProofVideo, movement: Movement): ExerciseCamera => readExercise(movement === STRAIGHT ? "straight_arm_lat_pulldown" : movement === FACE ? "cable_face_pull" : v.video.label.startsWith("reverse") ? "reverse_grip_lat_pulldown" : "lat_pulldown", movement);
/** What a proper pull must never have: a word of the movement's, a mistake marked, a line of the coach's. */
const wrongly = (reps: readonly RepResult[], file: ExerciseCamera, movement: Movement): string[] => [...told(reps), ...reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake)), ...saidOf(reps, speaking(file, movement)).map((s) => s.words)];
const judged = (name: string): ProofVideo[] =>
  proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === name)).filter((v) => {
    const e = forMovement(v.entry, name);
    return e.reps !== null && e.open === undefined;
  });
const EVERY: (readonly [string, Movement, ProofVideo])[] = PULLS.flatMap((m) => judged(m.name).map((v) => [v.video.label, m, v] as const));
/** The face pull filmed from behind counts as filmed and is lost under some replays and angles, written on its video: the coach sends
 *  the phone to the side. It is held here only never to count one too many. */
const BEHIND = "face_pull_4 0-7 s";
const SETS = EVERY.filter(([label]) => label !== BEHIND);

describe("under every replay that must hold", () => {
  it.each(EVERY)("%s: every pull counted as its own movement, none as another pull, a row, a press or a curl, nothing said", (_label, own, v) => {
    const others = [...PULLS.filter((m) => m !== own), ...NEAR];
    const [mine = [], ...theirs] = replayTables([{ movement: own, exercise: fileOf(v, own) }, ...others.map((movement) => ({ movement, exercise: null }))], [v], HELD);
    expect([mine.length, ...theirs.map((t) => t.length)]).toEqual([HELD.length, ...others.map(() => HELD.length)]);
    const written = forMovement(v.entry, own.name).replayOpen?.replays ?? [];
    const wrong = mine.filter((r) => r.count < r.least || r.count > r.most || (r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || wrongly(r.reps, fileOf(v, own), own).length > 0);
    expect(wrong.filter((r) => !written.includes(r.replay.name)).map((r) => `${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${wrongly(r.reps, fileOf(v, own), own).join(" / ")}`)).toEqual([]);
    // A known case is still one, never more than by eye, and told nothing.
    expect(wrong.map((r) => r.replay.name)).toEqual(written);
    expect(wrong.filter((r) => r.count > r.most || wrongly(r.reps, fileOf(v, own), own).length > 0)).toEqual([]);
    expect(theirs.flat().filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it("from a phone on the floor: every pull of every set counts, nothing said", () => {
    const rows = SETS.map(([label, own, v]) => {
      const [[row] = []] = replayTables([{ movement: own, exercise: fileOf(v, own) }], [v], FLOOR);
      return [label, row?.count, wrongly(row?.reps ?? [], fileOf(v, own), own)];
    });
    expect(rows).toEqual(SETS.map(([label, , v]) => [label, v.entry.reps, []]));
  });
});

describe("one pull never counts as two, and none is lost unseen: shaken, and the phone further round", () => {
  const readings = (v: ProofVideo) => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const;

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of the laptop's reading and twenty of the phone's: its own count", (_label, own, v) => {
    expect(phoneFrames(v.entry)).not.toBeNull();
    const file = fileOf(v, own);
    const runs = readings(v).flatMap(([who, frames]) => Array.from({ length: 20 }, (_, k) => ({ who, ...runMovement(own, { ...v.video, frames: shaken(0.01)(frames, k + 1) }, file) })));
    expect([...new Set(runs.map((r) => `${r.who} ${String(r.count)}`))]).toEqual([`laptop ${String(v.entry.reps)}`, `phone ${String(v.entry.reps)}`]);
    expect(runs.flatMap((r) => wrongly(r.reps, file, own))).toEqual([]);
  });

  /** Every angle at which a set counts fewer than by eye, or says a word, and how many it counts there. Each of the ten sets was turned a
   *  degree at a time, 36 either way, on both readings (1,460 runs, 2027-01-02): these two alone, the degrees either side of each counting
   *  all three. At that one degree the reading goes over from the picture to 3D as a pull begins. */
  const FEWER: Readonly<Record<string, readonly string[]>> = {
    straight_arm_pulldown_2: ["phone -30: 2"],
    straight_arm_pulldown_4: ["phone -24: 2, told"],
  };
  /** The angles tried here: some of those, and the two above. */
  const ANGLES = [-35, -30, -24, -16, -12, -8, -4, 4, 8, 12, 16, 23, 30, 35];

  it.each(SETS)("%s, the phone at fourteen angles 4 to 35 degrees further round, either way: its own count, never more, nothing said, but where written", (label, own, v) => {
    const file = fileOf(v, own);
    const got = readings(v).flatMap(([who, frames]) =>
      ANGLES.map((degrees) => {
        const run = runMovement(own, { ...v.video, frames: turnedBy(frames, degrees) }, file);
        const said = wrongly(run.reps, file, own);
        return { at: `${who} ${String(degrees)}: ${String(run.count)}${said.length > 0 ? ", told" : ""}`, count: run.count, said };
      }),
    );
    expect(got.filter((g) => g.count > (v.entry.reps ?? 0)).map((g) => g.at)).toEqual([]);
    expect(got.filter((g) => g.count !== v.entry.reps || g.said.length > 0).map((g) => g.at)).toEqual(FEWER[label] ?? []);
  });

  it("the face pull filmed from behind, shaken and turned: never one too many, never a word", () => {
    const [, own, v] = EVERY.find(([label]) => label === BEHIND) ?? [];
    if (own === undefined || v === undefined) throw new Error(BEHIND);
    const runs = readings(v).flatMap(([, frames]) => [...Array.from({ length: 20 }, (_, k) => shaken(0.01)(frames, k + 1)), ...[-35, -16, -8, 8, 16, 35].map((d) => turnedBy(frames, d))]).map((frames) => runMovement(own, { ...v.video, frames }));
    expect(runs.filter((r) => r.count > (v.entry.reps ?? 0) || told(r.reps).length > 0).length).toBe(0);
  });
});

// The re-check's H2: the one face pull filmed from the side cuts his legs off, and a line that read them lost good pulls wherever a phone
// saw them, with no test to say so.
describe("the face pull filmed from the side, his legs out of the picture as filmed and drawn in it", () => {
  const [, , pull] = EVERY.find(([label]) => label === "face_pull_1 0.5-10.6 s") ?? [];
  if (pull === undefined) throw new Error("no face_pull_1");
  const WAYS: readonly (readonly [string, (frames: readonly MovementFrame[]) => readonly MovementFrame[]])[] = [
    ["as it is", (f) => f],
    ...[1, 2, 3, 4, 5, 6].map((k) => [`shaken, draw ${String(k)}`, (f: readonly MovementFrame[]) => shaken(0.01)(f, k)] as const),
    ...[-35, -25, -16, -8, 8, 16, 25, 35].map((d) => [`${String(d)} degrees further round`, (f: readonly MovementFrame[]) => turnedBy(f, d)] as const),
    ...[-14, -10, -5, 5, 10, 14].map((d) => [`the arms ${String(d)} degrees higher`, armsRaised(d)] as const),
    ...[0.7, 1.5, 2].map((k) => [`${String(k)} times its time`, tempo(k)] as const),
  ];
  it.each([
    ["the laptop's reading, as filmed", pull.video.frames, {}],
    // Left, by name: his arms read coming back in for 0.6 s as the second pull begins.
    ["the laptop's reading, his legs in view", wholeInView(pull.video.frames), { "-25 degrees further round": ["Pull the rope to your face to count.", "That one counts."] }],
    ["the phone's reading, as filmed", phoneFrames(pull.entry) ?? [], {}],
    ["the phone's reading, his legs in view", wholeInView(phoneFrames(pull.entry) ?? []), {}],
  ] as readonly (readonly [string, readonly MovementFrame[], Readonly<Record<string, readonly string[]>>])[])("%s: both pulls count twenty-four ways, nothing marked or said but where written", (_name, frames, left) => {
    const file = fileOf(pull, FACE);
    const got = WAYS.map(([way, change]) => {
      const run = runMovement(FACE, { ...pull.video, frames: change(frames) }, file);
      return [way, run.count, wrongly(run.reps, file, FACE)] as const;
    });
    expect(got.map(([way, count, words]) => [way, count, [...new Set(words)]])).toEqual(WAYS.map(([way]) => [way, pull.entry.reps, left[way] ?? []]));
  });
});

describe("no older movement counts a pull seen from further round (round one, H4)", () => {
  // The front raise allowed a lean of 20 degrees: the second woman reads 18 with the bar at her thighs, and 1 or 2 of her 3 counted.
  it.each(SETS.filter(([, own]) => own === STRAIGHT))("%s, 12 to 30 degrees further round either way, under the front raise: 0, and told nothing, on both readings", (_label, _own, v) => {
    const raise = readMovement("front-raise");
    const runs = [v.video.frames, phoneFrames(v.entry) ?? []].flatMap((frames) => [-30, -20, -12, 12, 16, 20, 24, 30].map((d) => runMovement(raise, { ...v.video, frames: turnedBy(frames, d) })));
    expect(runs.map((r) => [r.count, told(r.reps)])).toEqual(runs.map(() => [0, []]));
  });
});

describe("done slowly", () => {
  // The straight-arm woman of the clip takes about 5 s a pull: four times as slowly each is over the 15 s a rep may take.
  it.each(SETS)("%s, three and four times as slowly (the longest pulls two and three): its own count, nothing said", (label, own, v) => {
    const got = (label === "straight_arm_pulldown_1" ? [2, 3] : [3, 4]).map((k) => runMovement(own, { ...v.video, frames: slowed(v.video.frames, k) }, fileOf(v, own)));
    expect(got.map((r) => [r.count, wrongly(r.reps, fileOf(v, own), own)])).toEqual([
      [v.entry.reps, []],
      [v.entry.reps, []],
    ]);
  });
});

describe("a proper pull at another speed, on another machine, or with an arm out of sight for a moment: never one more", () => {
  const bothReadings = (v: ProofVideo) => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const;

  it.each(SETS)("%s, from seven tenths of its time to four times it, on both readings, turned 12 degrees and not", (_label, own, v) => {
    const more = bothReadings(v).flatMap(([who, frames]) =>
      [0.7, 0.9, 1.7, 3, 4].flatMap((k) =>
        [-12, 0, 12].flatMap((degrees) => {
          const { count } = runMovement(own, { ...v.video, frames: turnedBy(tempo(k)(frames), degrees) });
          return count > (v.entry.reps ?? 0) ? [`${who}, ${String(k)} times, ${String(degrees)} degrees: ${String(count)}`] : [];
        }),
      ),
    );
    expect(more).toEqual([]);
  });

  it.each(SETS)("%s, both arms held 10 and 14 degrees higher and lower all through, on both readings: its own count, nothing said", (_label, own, v) => {
    const got = bothReadings(v).flatMap(([who, frames]) =>
      [-14, -10, 10, 14].flatMap((degrees) => {
        const run = runMovement(own, { ...v.video, frames: armsRaised(degrees)(frames) }, fileOf(v, own));
        return run.count === v.entry.reps && wrongly(run.reps, fileOf(v, own), own).length === 0 ? [] : [`${who} ${String(degrees)}: ${String(run.count)}`];
      }),
    );
    expect(got).toEqual([]);
  });

  /** An arm's points from the elbow on, left and right. */
  const ARMS = [[13, 15, 17, 19, 21], [14, 16, 18, 20, 22]] as const;

  it.each(EVERY)("%s, one arm or both out of sight about the bottom for 0.2 to 1 s, on both readings: never one more, and told nothing but that it was not seen", (_label, own, v) => {
    const unseen = own.rules.flatMap((r) => r.unseen ?? []);
    const runs = bothReadings(v).flatMap(([, frames]) => {
      const first = frames[0]?.t ?? 0;
      // A rep's own clock runs from the second its first picture is held for (`withLeadIn`).
      const middles = runMovement(own, { ...v.video, frames }).reps.flatMap((r) => (r.verdict === "counted" ? [(r.start + r.end) / 2 - LEAD_IN + first] : []));
      return [200, 400, 600, 800, 1000].flatMap((ms) =>
        [[0], [1], [0, 1]].map((arms) => {
          const gone = new Set<number>(arms.flatMap((a) => ARMS[a] ?? []));
          const hidden = frames.map((f) =>
            middles.some((t) => Math.abs(f.t - t) <= ms / 2) ? { ...f, people: f.people.map((p, n) => (n > 0 ? p : { ...p, points: p.points.map((q, i): typeof q => (gone.has(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) } : f,
          );
          return runMovement(own, { ...v.video, frames: hidden });
        }),
      );
    });
    expect(runs.filter((r) => r.count > (v.entry.reps ?? 0)).length).toBe(0);
    expect([...new Set(runs.flatMap((r) => told(r.reps)))].filter((w) => !unseen.includes(w))).toEqual([]);
  });
});

describe("the corrections, drawn on Kd's proper side-on pulls", () => {
  const setOf = (label: string): ProofVideo => {
    const v = EVERY.find(([l]) => l === label)?.[2];
    if (v === undefined) throw new Error(label);
    return v;
  };
  const elbows = readExercise("straight_arm_lat_pulldown", STRAIGHT);
  const ELBOWS = "Keep your arms almost straight.";
  const bent = (label: string, target: number) => {
    const v = setOf(label);
    const reps = drawnTo(STRAIGHT, elbows, v.video, "elbows_bend_pulling", elbowsBentPulling, target, 90, 1.5);
    const frames = elbowsBentPulling(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(STRAIGHT, { ...v.video, frames }, elbows);
    return { eye: v.entry.reps, reps, count: run.count, said: saidOf(run.reps, elbows).map((x) => x.words) };
  };
  const WOMEN = ["straight_arm_pulldown_1", "straight_arm_pulldown_2", "straight_arm_pulldown_4"];

  it.each(WOMEN)("%s: each pull's elbows drawn bent to 66 (past 60) still counts, is marked, and the coach says it after the second", (label) => {
    const { eye, reps, count, said } = bent(label, 66);
    expect([count, reps.map((r) => r.made)]).toEqual([eye, reps.map(() => ["elbows_bend_pulling"])]);
    expect(said).toEqual([ELBOWS]);
  });

  it.each(WOMEN)("%s: each pull's elbows drawn bent to 57 counts, and nothing is marked or said", (label) => {
    const { eye, reps, count, said } = bent(label, 57);
    expect([count, reps.map((r) => r.made), said]).toEqual([eye, reps.map(() => []), []]);
  });

  it("the back thrown back on the second lat pulldown, past the movement's own line: not counted, told the words; short of it, counted, nothing said", () => {
    const file = readExercise("lat_pulldown", LAT);
    const v = setOf("reverse_pulldown_4 0-4.2 s");
    const at = (target: number, want: "counted" | "refused") => drawnTo(LAT, file, v.video, "leans_back_swinging", leanBackPulling, target, 70, 1.5, want, 1).map((r) => [r.verdict, r.reason, r.made]);
    expect([at(45, "refused"), at(35, "counted")]).toEqual([[["refused", "Keep your back still as you pull.", ["leans_back_swinging"]]], [["counted", null, []]]]);
  });

  it("the elbows let drop on the second face pull: still high enough, counted, nothing said; dropped as in a row, not counted, told the words or nothing at all", () => {
    const file = readExercise("cable_face_pull", FACE);
    const v = setOf("face_pull_1 0.5-10.6 s");
    const dropped = (size: number) => {
      const run = runMovement(FACE, { ...v.video, frames: elbowsDropped((t) => (t > 7000 ? size : 0))(v.video.frames) }, file);
      return [run.count, saidOf(run.reps, file).map((x) => x.words)];
    };
    expect([dropped(10), dropped(20), dropped(30)]).toEqual([[2, []], [1, ["Keep your elbows high."]], [1, ["Keep your elbows high."]]]);
    // The picture does not always show it well enough to be sure: then nothing is counted and nothing said.
    expect([dropped(15), dropped(40), dropped(50)]).toEqual([[1, []], [1, []], [1, []]]);
  });
});

describe("every pull video, as the phone's own pose model read it", () => {
  it.each([
    ["lat_pulldown", LAT],
    ["reverse_grip_lat_pulldown", LAT],
    ["straight_arm_lat_pulldown", STRAIGHT],
    ["cable_face_pull", FACE],
  ] as const)("under %s: the phone counts and says what the laptop does", (id, movement) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => PULLS.some((m) => m.name === e.movement)).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, readExercise(id, movement));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
