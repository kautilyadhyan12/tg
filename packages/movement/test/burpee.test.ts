// The burpee (ROADMAP 54u; spec Part 2 §12.5 "As built, the bar-facing burpee"): Kd's Bar-Facing Burpee folder, a movement of its own:
// the chest to the floor, back up on the feet, and a jump over the bar with both, with no still moment between two. The worst thing: a
// proper burpee not counted, or its member told to do what they did; or anything else counted as one, somebody who steps over the bar
// among them. The real videos first; then what no video shows, drawn onto them; then the readings the job added.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, movementSchema, type MovementFrame } from "@app/shared/movement";
import { BODY_MEASURES, CAMERA_SETTINGS, CameraSet, OnePerson, PERSON_LIMITS, lookAt } from "../src/index.js";
import { MOVEMENTS, proofVideos, readExercise, readMovement, runMovement, seedOf, withLeadIn } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { JUMPS, plankOnly, steppedOver } from "./helpers/burpees.js";
import { turnedBy } from "./helpers/shakenAndTurned.js";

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
  it("Kd's four people, 12 burpees by eye, are tried", () => {
    expect(VIDEOS.map((v) => [nameOf(v), v.entry.reps])).toEqual([
      ["burpee_bar_facing_1", 3],
      ["burpee_bar_facing_2", 5],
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
  ])("video %i, stopped in the plank in %i of its burpees: that one is not counted, and told to lower the chest", (n, planks) => {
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
  /** The picture at `at` seconds held for `ms` more. */
  const rest = (frames: readonly MovementFrame[], at: number, ms: number): MovementFrame[] => {
    const i = frames.findIndex((f) => f.t >= at * 1000);
    const still = frames[i];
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

  it("two seconds of rest, stood up, before the jump: it counts", () => {
    const v = video(4);
    expect([run(v, rest(v.video.frames, 2.4, 2000)).count, told(run(v, rest(v.video.frames, 2.4, 2000)).reps)]).toEqual([2, []]);
  });

  it("six seconds of standing there: told to jump, once", () => {
    const v = video(4);
    const { count, reps } = run(v, rest(v.video.frames, 2.4, 6000));
    expect([count, told(reps)]).toEqual([1, [JUMP]]);
  });
});

describe("a person who travels is found again where they have been (`travels`)", () => {
  const stays = movementSchema.parse({ ...BURPEE, travels: undefined });

  // Kd's man in grey: in a fast blurred turn his legs are misread and his size with them, and he is found again on the far side of the bar,
  // over a stride from any one place: somebody else, and nothing he did after it counted.
  it("the man in grey, under every replay that must hold: without it he is somebody else for the rest of his set under two of them, and with it under none", () => {
    const v = video(2);
    const counts = (movement: typeof BURPEE): string[] =>
      REPLAYS.filter((r) => r.hold).flatMap((r) => {
        const { count } = runMovement(movement, { ...v.video, frames: r.edit(v.video.frames, seedOf(v.video.label, r.name), []) });
        return count === 5 ? [] : [`${r.name}: ${String(count)}`];
      });
    expect([counts(BURPEE), counts(stays)]).toEqual([["8 a second: 3"], ["8 a second: 3", "faster: 1", "twice as slow: 3"]]);
  });

  it("the places are theirs for 3 s after they were last seen, and only for a movement that travels", () => {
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
    expect([found(10_000, 500), found(10_000, 3100), found(0, 500)]).toEqual(["person", "other", "other"]);
  });

  // The phone 30 degrees further round, his misread turn throws his size past the room: he is held as another, and in a burpee nobody
  // stands 3 s in one place to be themselves again.
  it("held as another after a misread turn, he is himself again once he has kept 3 s to the ground he was covering; without it, only once the video is over and he stands still", () => {
    const v = video(2);
    const frames = turnedBy(v.video.frames, 30);
    const back = (movement: typeof BURPEE): number | null => {
      const lead = withLeadIn({ ...v.video, frames });
      const on = (lead.frames[0]?.t ?? 0) + 1000 - (v.video.frames[0]?.t ?? 0);
      const set = new CameraSet({ movement, exercise: null }, CAMERA_SETTINGS);
      const seen = lead.frames.map((f) => ({ t: (f.t - on) / 1000, status: set.next(f).person.status }));
      const lost = seen.find((x) => x.t > 6 && x.status === "other")?.t;
      if (lost === undefined) throw new Error("he was never held");
      const again = seen.find((x) => x.t > lost && x.status === "person")?.t;
      return again === undefined ? null : Math.round((again - lost) * 10) / 10;
    };
    // His video ends 5.2 s after he is lost, and its last picture is held a second more.
    expect([back(BURPEE), back(stays)]).toEqual([3.1, 6.2]);
  });

  it("a stranger a stride and a half outside everywhere he has been is never him", () => {
    const v = video(4);
    const lock = new OnePerson(PERSON_LIMITS, 10_000);
    const seen = v.video.frames.filter((f) => f.t <= 5300);
    for (const f of seen) {
      lock.next(f);
      if (f.t < 40) lock.confirm();
    }
    const last = seen.at(-1);
    const person = last?.people[0];
    if (last === undefined || person === undefined) throw new Error("no picture");
    const looks = seen.flatMap((f) => { const p = f.people[0]; const l = p === undefined ? null : lookAt(p, f.aspect, f.t); return l === null ? [] : [l]; });
    const [left, size] = [Math.min(...looks.map((l) => l.middle[0])), Math.max(...looks.map((l) => l.size))];
    const middle = looks.at(-1)?.middle[0] ?? 0;
    const shift = (left - 1.5 * size - middle) / last.aspect;
    const stranger = { ...last, t: last.t + 400, people: [{ ...person, points: person.points.map(([x, y, z, vis, pr]): (typeof person.points)[number] => [x + shift, y, z, vis, pr]) }] };
    expect(lock.next(stranger).status).toBe("other");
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
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge on, any
// change to it or its movement raises its version here.
describe("the camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it("bar_facing_burpee on the burpee: its file and its movement's are what version 1 was made from", () => {
    const made = createHash("sha256").update(text("exercises/bar_facing_burpee.json")).update(text("movements/burpee.json")).digest("hex");
    expect([FILE.version, made]).toEqual([1, "61757e16eee3b05c43f8ff06c66580ae21afa9996a5887b8adbac3aff6aae648"]);
  });
});
