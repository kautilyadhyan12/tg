// The burpee (ROADMAP 54u; spec Part 2 §12.5 "As built, the bar-facing burpee"): Kd's Bar-Facing Burpee folder, a movement of its own:
// the chest to the floor, back up on the feet, and a jump over the bar with both, with no still moment between two. The worst thing: a
// proper burpee not counted, or its member told to do what they did; or anything else counted as one, somebody who steps over the bar
// among them. The real videos first; then what no video shows, drawn onto them; then the readings the job added.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, movementSchema, type MovementFrame } from "@app/shared/movement";
import { BODY_MEASURES, CAMERA_SETTINGS, CameraSet, OnePerson, PERSON_LIMITS, lookAt, qualityOf } from "../src/index.js";
import { MOVEMENTS, proofVideos, readExercise, readMovement, replayTable, runMovement, withLeadIn } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { FLOOR_LENS, REPLAYS, onTheFloor } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { JUMPS, plankOnly, standingFootHidden, steppedOver } from "./helpers/burpees.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const BURPEE = readMovement("burpee");
const FILE = readExercise("bar_facing_burpee", BURPEE);
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === "burpee"));
type Proof = (typeof VIDEOS)[number];
const nameOf = (v: Proof): string => v.entry.file.split("/")[1] ?? "";
const video = (n: number): Proof => {
  const v = VIDEOS.find((x) => nameOf(x) === `burpee_bar_facing_${String(n)}`);
  if (v === undefined) throw new Error(`no burpee video ${String(n)}`);
  return v;
};
const run = (v: Proof, frames: readonly MovementFrame[] = v.video.frames, movement = BURPEE) => runMovement(movement, { ...v.video, frames }, movement === BURPEE ? FILE : null);
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const CHEST = "Lower your chest to the floor to count.";
const JUMP = "Jump over the bar with both feet to count.";
const WHOLE = "Keep your whole body in view.";

describe("the worst thing: a proper burpee is never missed nor miscounted, nor its member told anything", () => {
  it("Kd's four people, 11 burpees by eye, are tried", () => {
    expect(VIDEOS.map((v) => [nameOf(v), v.entry.reps])).toEqual([
      ["burpee_bar_facing_1", 3],
      ["burpee_bar_facing_2", 4],
      ["burpee_bar_facing_3", 2],
      ["burpee_bar_facing_4", 2],
    ]);
    expect(new Set(VIDEOS.map((v) => v.entry.person)).size).toBe(4);
  });

  it.each(VIDEOS.map((v) => [nameOf(v), v] as const))("%s: every burpee counted by eye counts, and the coach says only the count", (_name, v) => {
    const { count, reps } = run(v);
    expect([count, told(reps), saidOf(reps, speaking(FILE, BURPEE)).map((s) => s.words)]).toEqual([v.entry.reps, [], []]);
  });

  it("the other way: no other movement the engine has counts one of them, nor says a word", () => {
    const others = readdirSync(MOVEMENTS)
      .map((f) => f.replace(".json", ""))
      .filter((n) => !["burpee", "l-sit", "support-hold"].includes(n));
    expect(others.length).toBeGreaterThanOrEqual(30);
    const rows = others.flatMap((name) => {
      const movement = readMovement(name);
      return VIDEOS.map((v) => {
        const { count, reps } = runMovement(movement, v.video);
        return [name, nameOf(v), count, told(reps)] as const;
      });
    });
    expect(rows.filter(([, , count, words]) => count > 0 || words.length > 0)).toEqual([]);
  });
});

describe("what no video shows, drawn onto the real ones", () => {
  const DRAWN = Object.entries(JUMPS).map(([name, jumps]) => [name, VIDEOS.find((v) => nameOf(v) === name), jumps] as const);

  it.each([0, 0.3])("over the bar with one foot always down (%d of the jump kept): never counted, and told to jump", (kept) => {
    for (const [name, v, jumps] of DRAWN) {
      if (v === undefined) throw new Error(name);
      const { count, reps } = run(v, steppedOver(v.video.frames, jumps, kept));
      expect([name, count, told(reps).filter((w) => w !== WHOLE).every((w) => w === JUMP), told(reps).includes(JUMP)]).toEqual([name, 0, true, true]);
    }
  });

  // Round one, H1: with one ankle read, a person bent over between two burpees had only to stand up to step across.
  it.each(DRAWN.map(([name, v, jumps]) => [name, v, jumps] as const))("%s stepped over, the standing foot lost for up to 0.4 s, as filmed and from the floor, on both readings: never counted", (name, v, jumps) => {
    if (v === undefined) throw new Error(name);
    const phone = phoneFrames(v.entry);
    if (phone === null) throw new Error(`the phone has not read ${name}`);
    for (const frames of [v.video.frames, phone]) {
      const step = steppedOver(frames, jumps, 0);
      const rows = [
        ...[100, 200, 400].map((ms) => [`${String(ms)} ms`, standingFootHidden(step, jumps, ms)] as const),
        ...[6.4, 10, 12.6, 14, 15].map((lean) => [`from the floor at ${String(lean)}`, onTheFloor(FLOOR_LENS, lean)(step)] as const),
        ...[100, 200].map((ms) => [`from the floor, ${String(ms)} ms`, onTheFloor(FLOOR_LENS, 14)(standingFootHidden(step, jumps, ms))] as const),
      ];
      expect(rows.flatMap(([what, f]) => { const { count, reps } = run(v, f); return count === 0 && told(reps).length > 0 && told(reps).every((w) => w === JUMP || w === WHOLE) ? [] : [[what, count, told(reps)]]; })).toEqual([]);
    }
  });

  it.each(DRAWN.map(([name, v, jumps]) => [name, v, jumps] as const))("%s, the far foot lost for up to 0.4 s in each real jump: every one counts, and nothing is said", (name, v, jumps) => {
    if (v === undefined) throw new Error(name);
    expect([100, 200, 400].map((ms) => { const { count, reps } = run(v, standingFootHidden(v.video.frames, jumps, ms)); return [count, told(reps)]; })).toEqual([100, 200, 400].map(() => [v.entry.reps, []]));
  });

  it("a jump six tenths as high still counts, every one, and nothing is said", () => {
    for (const [name, v, jumps] of DRAWN) {
      if (v === undefined) throw new Error(name);
      const { count, reps } = run(v, steppedOver(v.video.frames, jumps, 0.6));
      expect([name, count, told(reps)]).toEqual([name, v.entry.reps, []]);
    }
  });

  it.each([
    [1, 1],
    [3, 1],
  ])("video %i, stopped in the plank in %i of its burpees, the one whose plank the pictures show: that one is not counted, and told to lower the chest", (n, planks) => {
    const v = video(n);
    const { count, reps } = run(v, plankOnly(v.video.frames));
    expect([count, told(reps)]).toEqual([(v.entry.reps ?? 0) - planks, Array.from({ length: planks }, () => CHEST)]);
  });

  it("the feet hidden all through a jump: the camera says it could not see, never that they did not jump", () => {
    const v = video(4);
    const [first] = JUMPS["burpee_bar_facing_4"] ?? [];
    if (first === undefined) throw new Error("no jump");
    const feet = new Set<number>([KP.left_ankle, KP.right_ankle, KP.left_heel, KP.right_heel, KP.left_foot_index, KP.right_foot_index]);
    const hidden = v.video.frames.map((f) =>
      f.t < (first[0] - 0.4) * 1000 || f.t > (first[1] + 0.6) * 1000 ? f : { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, vis, pr], i): (typeof p.points)[number] => [x, y, z, feet.has(i) ? 0 : vis, feet.has(i) ? 0 : pr]) })) },
    );
    const { count, reps } = run(v, hidden);
    expect([count, told(reps)]).toEqual([1, [WHOLE]]);
  });
});

describe("when the count comes: as they land, and a rest before the jump is waited for", () => {
  /** The picture at `at` seconds, or the one at `as`, held there for `ms` more. */
  const rest = (frames: readonly MovementFrame[], at: number, ms: number, as = at): MovementFrame[] => {
    const i = frames.findIndex((f) => f.t >= at * 1000);
    const [now, held] = [frames[i], frames.find((f) => f.t >= as * 1000)];
    const still = now === undefined || held === undefined ? undefined : { ...held, t: now.t };
    if (still === undefined) throw new Error("no picture there");
    const n = Math.round(ms / 33.3);
    return [...frames.slice(0, i), ...Array.from({ length: n }, (_, k) => ({ ...still, t: still.t + k * 33.3 })), ...frames.slice(i).map((f) => ({ ...f, t: f.t + n * 33.3 }))];
  };

  it.each(Object.entries(JUMPS))("%s: each burpee counts within a moment of the landing, never at the end of the wait", (name, jumps) => {
    const v = VIDEOS.find((x) => nameOf(x) === name);
    if (v === undefined) throw new Error(name);
    const lead = withLeadIn(v.video);
    const on = (lead.frames[0]?.t ?? 0) + 1000 - (v.video.frames[0]?.t ?? 0);
    const set = new CameraSet({ movement: BURPEE, exercise: FILE }, CAMERA_SETTINGS);
    const at = lead.frames.flatMap((f) => (set.next(f).match?.rep?.verdict === "counted" ? [(f.t - on) / 1000] : []));
    expect(at.length).toBe(jumps.length);
    at.forEach((t, k) => {
      expect(t).toBeGreaterThan(jumps[k]?.[0] ?? Number.POSITIVE_INFINITY);
      expect(t).toBeLessThan((jumps[k]?.[1] ?? 0) + 0.2);
    });
  });

  // Round one, H2: the wait ran while they rested bent over, and a tired person's jump came after it was over.
  it.each([
    [1, 6.2],
    [1, 10],
    [2, 3.7],
    [2, 5.6],
    [3, 8.35],
    [4, 7.05],
    [4, 7.3],
  ])("video %i, a rest bent over from %d s, 1 to 20 seconds of it, then the jump: every burpee counts, and nothing is said", (n, at) => {
    const v = video(n);
    const rests = [1, 3, 4, 6, 10, 20];
    expect(rests.map((s) => { const { count, reps } = run(v, rest(v.video.frames, at, s * 1000)); return [s, count, told(reps)]; })).toEqual(rests.map((s) => [s, v.entry.reps, []]));
  });

  // He stands upright where he will jump from as the video begins: that picture held, once he is up again.
  it("a rest stood upright, up to seven seconds, then the jump: it counts", () => {
    const v = video(4);
    expect([2, 4, 7].map((s) => { const { count, reps } = run(v, rest(v.video.frames, 2.4, s * 1000, 0.2)); return [count, told(reps)]; })).toEqual([2, 4, 7].map(() => [2, []]));
  });

  it("ten seconds of standing there: told to jump, once", () => {
    const v = video(4);
    const { count, reps } = run(v, rest(v.video.frames, 2.4, 10000, 0.2));
    expect([count, told(reps)]).toEqual([1, [JUMP]]);
  });
});

// Round one, H4: a counted burpee has had the chest on the floor, and the report told a member to lower it there, their shoulders a
// little higher on the picture that time.
// The re-check's N1: the longer wait held every squat, swing and deadlift open for 8 s of standing, as a burpee that wanted its jump, and
// three in a row were never three.
describe("somebody doing another exercise with the burpee chosen is told how to do a burpee", () => {
  it("each kept set of three reps or more of every other movement, whole: told in 95 of 100, and none counted", () => {
    const OTHERS = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement !== null && !["burpee", "l-sit", "support-hold", "calf-raise"].includes(e.movement))).filter((v) => (v.entry.reps ?? 0) >= 3);
    const runs = OTHERS.map((v) => {
      const set = new CameraSet({ movement: BURPEE, exercise: null }, CAMERA_SETTINGS);
      const seen = withLeadIn(v.video).frames.map((f) => set.next(f));
      return { label: v.video.label, told: seen.some((x) => x.others !== null), counted: seen.some((x) => (x.match?.count ?? 0) > 0) };
    });
    expect(runs.length).toBeGreaterThanOrEqual(100);
    expect(runs.filter((x) => x.counted)).toEqual([]);
    const missed = runs.filter((x) => !x.told).map((x) => x.label);
    expect(missed.length / runs.length, missed.join(" ")).toBeLessThanOrEqual(0.05);
  }, 240_000);
});

describe("the form report: every counted burpee went the whole way", () => {
  it("each has all of its range, the phone up to 24 degrees round, on both readings; held against each other by the picture, one had not", () => {
    const byPicture = movementSchema.parse({ ...BURPEE, quality: { ...BURPEE.quality, range: { room: BURPEE.quality.range.room, from: "Drawn." } } });
    const ranges = (movement: typeof BURPEE): number[] =>
      VIDEOS.flatMap((v) => [v.video.frames, phoneFrames(v.entry) ?? []].flatMap((frames) => [-24, 0, 24].flatMap((d) => qualityOf(run(v, d === 0 ? frames : turnedBy(frames, d)).reps, movement).reps.map((q) => q.range))));
    expect(ranges(BURPEE).filter((x) => x !== 100)).toEqual([]);
    expect(ranges(BURPEE).length).toBe(11 * 2 * 3);
    expect(ranges(byPicture).some((x) => x < 95)).toBe(true);
  });
});

describe("a person who travels is found again where they have been (`travels`)", () => {
  const stays = movementSchema.parse({ ...BURPEE, travels: undefined });

  // Kd's man in grey: in a fast blurred turn his legs are misread and his size with them, and he is found again on the far side of the bar,
  // over a stride from any one place: somebody else, and nothing he did after it counted.
  it("the man in grey, under every replay that must hold: without it he is somebody else for the rest of his set under three of them, and with it under none (a passer-by hides one, as one may)", () => {
    const v = video(2);
    // As the proof plays them (`replayTable`): the passer-by comes where the counted reps say, between two of them.
    const counts = (movement: typeof BURPEE): string[] => replayTable(movement, [v], REPLAYS.filter((r) => r.hold)).flatMap((r) => (r.count === 4 ? [] : [`${r.replay.name}: ${String(r.count)}`]));
    expect([counts(BURPEE), counts(stays)]).toEqual([["8 a second: 3", "passer-by: 3"], ["8 a second: 3", "passer-by: 2", "faster: 1", "twice as slow: 2"]]);
  });

  /** The set played with the burpee's file, then these pictures: how many counted, and whether anybody was the member once it was over. */
  const after = (movement: typeof BURPEE, more: (end: number) => readonly MovementFrame[]): readonly [count: number, taken: boolean] => {
    const lead = withLeadIn(video(4).video).frames;
    const end = lead.at(-1)?.t ?? 0;
    const set = new CameraSet({ movement, exercise: null }, CAMERA_SETTINGS);
    let count = 0;
    let taken = false;
    for (const f of [...lead, ...more(end)]) {
      const now = set.next(f);
      if (now.match?.rep?.verdict === "counted") count++;
      if (f.t > end + 200 && now.person.status === "person") taken = true;
    }
    return [count, taken];
  };
  const SEEN = withLeadIn(video(4).video).frames;
  const SIZE = SEEN.map((f) => { const p = f.people[0]; const l = p === undefined ? null : lookAt(p, f.aspect, f.t); return l?.size ?? 0; }).sort((a, b) => a - b)[Math.floor(SEEN.length / 2)] ?? 0;
  /** These pictures, the person in them `metres` further along, from `t` on. */
  const aside = (frames: readonly MovementFrame[], metres: number, t: number): MovementFrame[] =>
    frames.map((f) => ({ ...f, t: f.t - (frames[0]?.t ?? 0) + t, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, vis, pr]): (typeof p.points)[number] => [x + (metres * SIZE) / f.aspect, y, z, vis, pr]) })) }));
  const pictures = (from: number, to: number, of: (t: number) => MovementFrame): MovementFrame[] => Array.from({ length: Math.max(0, Math.round((to - from) / 33.3)) }, (_, k) => of(from + k * 33.3));
  const [standing, last] = [SEEN[3], SEEN.at(-1)];
  if (standing === undefined || last === undefined) throw new Error("no picture");
  const nobody = (from: number, to: number): MovementFrame[] => pictures(from, to, (t) => ({ ...standing, t, people: [] }));

  // Round one, H3: the ground a member had covered stayed theirs for ever, and whoever stood on it 3 s was them.
  it.each([0.5, 5, 60])("the member gone %d s, somebody else does burpees two strides along: they are never the member, and nothing of theirs counts", (gone) => {
    const others = (end: number): MovementFrame[] => [...nobody(end + 33, end + gone * 1000), ...aside(SEEN, 2.2, end + gone * 1000 + 33)];
    expect([after(BURPEE, others), after(stays, others)]).toEqual([[2, false], [2, false]]);
  });

  it("a stranger seen on that ground for one picture, then nobody for 20 s, then somebody there: never the member", () => {
    const strangers = (end: number): MovementFrame[] => [...nobody(end + 33, end + 4000), ...aside([standing], 2, end + 4000), ...nobody(end + 4033, end + 24000), ...pictures(end + 24000, end + 30000, (t) => aside([standing], 2, t)[0] ?? standing)];
    expect(after(BURPEE, strangers)).toEqual([2, false]);
  });

  it.each([0.8, -0.8, 1, -1, 1.4])("somebody walks past at %d m/s as the member goes out of sight: never the member", (speed) => {
    const home = (last.people[0]?.points[KP.left_hip]?.[0] ?? 0) - (standing.people[0]?.points[KP.left_hip]?.[0] ?? 0);
    const from = (home * last.aspect) / SIZE - Math.sign(speed) * 3;
    const walk = (end: number): MovementFrame[] => pictures(end + 33, end + 33 + (6000 / Math.abs(speed)), (t) => aside([standing], from + (speed * (t - end)) / 1000, t)[0] ?? standing);
    expect([after(BURPEE, walk), after(stays, walk)]).toEqual([[2, false], [2, false]]);
  });

  it("the ground is theirs for a picture or two after they were last seen, and only for a movement that travels", () => {
    const frames = video(4).video.frames;
    // The set counts as he lands on the far side, 2.9 s; he lies there at 5.2, and is back on the near side by 9.2, where he is lost. The
    // body found next lies where he lay at 5.2, over a stride from where he stood as it counted and from where he was last seen.
    const lying = frames.find((f) => f.t >= 5200);
    if (lying === undefined) throw new Error("no picture");
    const found = (trail: number, gap: number): string => {
      const lock = new OnePerson(PERSON_LIMITS, trail);
      for (const f of frames) {
        lock.next(f);
        if (f.t >= 2900 && !lock.confirmed) lock.confirm();
      }
      return lock.next({ ...lying, t: (frames.at(-1)?.t ?? 0) + gap }).status;
    };
    expect([found(10_000, 200), found(10_000, 400), found(1_000, 200), found(0, 200)]).toEqual(["person", "other", "other", "other"]);
  });
});

describe("the two measures the job added: the shoulders over the hands, and their place on the picture", () => {
  const at = (v: Proof, name: "shoulders over hands" | "shoulders up the picture" | "shoulders height", t: number): number | null => {
    const lead = withLeadIn(v.video);
    const { measured } = runOf(lead);
    const on = (lead.frames[0]?.t ?? 0) + 1000 - (v.video.frames[0]?.t ?? 0);
    const m = measured.find((x) => x.t - on >= t * 1000);
    return m?.readings.get(name)?.flat ?? null;
  };

  it("lying with the chest on the floor against straight arms, on each of the four", () => {
    const lying = [at(video(1), "shoulders over hands", 8.8), at(video(2), "shoulders over hands", 8.85), at(video(3), "shoulders over hands", 6.95), at(video(4), "shoulders over hands", 5.15)];
    const standing = [at(video(1), "shoulders over hands", 9.7), at(video(2), "shoulders over hands", 9.35), at(video(3), "shoulders over hands", 7.8), at(video(4), "shoulders over hands", 0.2)];
    expect(lying.every((x) => x !== null && x > 0 && x < 0.3)).toBe(true);
    expect(standing.every((x) => x !== null && x > 0.5 && x < 0.8)).toBe(true);
  });

  it("read with the feet out of the picture, where no height over the floor is: the man in the black T-shirt lying down at 8.8 s", () => {
    const v = video(1);
    expect([at(v, "shoulders height", 8.55), at(v, "shoulders over hands", 8.55) !== null, at(v, "shoulders up the picture", 8.55) !== null]).toEqual([null, true, true]);
  });

  it("neither sets the engine's own limits", () => {
    expect(BODY_MEASURES.filter((m) => m.name.startsWith("shoulders ") && m.name !== "shoulders height" && !m.name.includes("against"))).toEqual([]);
  });
});

describe("what a movement file may say of a hop, of a rule told however little was done, and of travelling", () => {
  const ok = (m: object): boolean => movementSchema.safeParse(m).success;
  const withRule = (name: string, change: object): object => ({ ...BURPEE, rules: BURPEE.rules.map((r) => (r.name === name ? { ...r, ...change } : r)) });

  it("a hop is asked for after the bottom, at least so high, and must be seen", () => {
    expect(ok(BURPEE)).toBe(true);
    expect(ok(withRule("jump", { at: "rep" }))).toBe(false);
    expect(ok(withRule("jump", { atLeast: undefined, atMost: 0.16 }))).toBe(false);
    expect(ok(withRule("jump", { seen: "when-seen", unseen: undefined }))).toBe(false);
  });

  it("a rule told however little was done is a count rule, never the drive's own", () => {
    expect(ok(withRule("depth", { shortAlways: true }))).toBe(false);
    expect(ok(withRule("legs back", { shortAlways: true }))).toBe(false);
  });

  it("how far a rep reached is a count rule's, on a body measure", () => {
    expect(ok(withRule("legs back", { at: "reached" }))).toBe(false);
    expect(ok(withRule("depth", { at: "reached" }))).toBe(false);
  });

  it("only a movement that ends in a hop waits longer than 1.5 s after a rep, and where a person has been is kept 1 to 15 s", () => {
    expect(ok({ ...BURPEE, rules: BURPEE.rules.filter((r) => r.name !== "jump") })).toBe(false);
    expect(ok({ ...BURPEE, travels: { ms: 500, from: "x" } })).toBe(false);
    expect(ok({ ...BURPEE, travels: { ms: 20_000, from: "x" } })).toBe(false);
  });

  it("a movement that ends in a hop, and only it, says what standing before it is", () => {
    expect(ok({ ...BURPEE, after: { ms: 8000, from: "x" } })).toBe(false);
    const squat = readMovement("squat");
    expect(ok({ ...squat, after: { ms: 1000, from: "x" } })).toBe(true);
    expect(ok({ ...squat, after: { ms: 1000, standing: BURPEE.after?.standing, from: "x" } })).toBe(false);
  });

  it("a rep's whole way is one of the movement's own count rules, never how far the drive went nor a rule it has not", () => {
    const met = (rule: string) => ok({ ...BURPEE, quality: { ...BURPEE.quality, range: { ...BURPEE.quality.range, met: rule } } });
    expect(["chest down", "depth", "legs back", "no such rule"].map(met)).toEqual([true, false, false, false]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge on, any
// change to it or its movement raises its version here.
describe("the camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it("bar_facing_burpee on the burpee: its file and its movement's are what version 1 was made from", () => {
    const made = createHash("sha256").update(text("exercises/bar_facing_burpee.json")).update(text("movements/burpee.json")).digest("hex");
    expect([FILE.version, made]).toEqual([1, "c571f308a20fdb91366d3aba07f93924f2698147368ab0d012755de948d12ae4"]);
  });
});
