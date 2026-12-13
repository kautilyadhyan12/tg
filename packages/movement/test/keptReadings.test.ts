// The body readings kept on the laptop's disk (ROADMAP 54v, scripts/keptReadings.ts). The worst it could do: a reading
// kept from other pictures or older code used in a proof, so a proof passes that should fail and a member's reps are
// counted wrong. So: a kept reading is used only for the very same pictures and the very same body-reading code; every
// file the body reading loads is in the key; and a kept reading is the very reading, number for number.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { KEYPOINT_COUNT, KP, type MovementFrame, type SeenPoint } from "@app/shared/movement";
import { MATCH_LIMITS, MovementMatcher, type RepResult } from "../src/index.js";
import { readBody, type Run } from "../scripts/bodyReading.js";
import { KEPT_DIR, KEPT_FORMAT, READING_FILE, codeFiles, codeKey, contentKey, framesKey, keep, keepingOn, keptOf, readingFiles, readingOf, takenBy, type Place } from "../scripts/keptReadings.js";
import { countedTimes, fit, fitAfresh, proofVideos, readMovement, seedOf, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, type Replay } from "../scripts/replays.js";

const VIDEOS = proofVideos();
const SQUAT = readMovement("squat");
const roots: string[] = [];
afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});
/** A place of its own for a test, under the computer's temporary folder, never the laptop's kept readings. */
const placeFor = (code: string = codeKey()): Place => {
  const root = mkdtempSync(join(tmpdir(), "kept-readings-"));
  roots.push(root);
  return { root, code };
};

const video = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const replay = (name: string): Replay => {
  const r = REPLAYS.find((x) => x.name === name);
  if (r === undefined) throw new Error(`no replay ${name}`);
  return r;
};
/** A reading with one number in it that no body gives: a kept copy, where it is read back, shows itself. */
const marked = (run: Run): Run => ({ checked: run.checked, steady: run.steady.map((s, i) => (i === 0 ? { ...s, size: 999 } : s)), measured: run.measured });
const isMarked = (run: Run): boolean => run.steady[0]?.size === 999;

describe("the worst thing: a kept reading is never used for other pictures or older code", () => {
  const v = video("squat_reference");
  const filmed = withLeadIn(v.video).frames;

  it("the kept copy is what is read back for the very same pictures (so the cases below prove something)", () => {
    const place = placeFor();
    keep(filmed, marked(readBody(filmed)), place);
    expect(isMarked(readingOf(filmed, place))).toBe(true);
    // The same numbers in other objects (another read of the proof list) are the same pictures.
    const again = withLeadIn(proofVideos().find((x) => x.video.label === v.video.label)?.video ?? v.video).frames;
    expect(again).not.toBe(filmed);
    expect(isMarked(readingOf(again, place))).toBe(true);
  });

  it("the pictures' key is what they hold: the same after they are read, copied or held otherwise by the engine; never the same for other values", () => {
    const fresh = withLeadIn(proofVideos().find((x) => x.video.label === v.video.label)?.video ?? v.video).frames;
    const before = framesKey(fresh);
    readBody(fresh);
    expect([framesKey(fresh), framesKey(structuredClone(fresh)), framesKey(filmed)]).toEqual([before, before, before]);
    const keys = [[0], [-0], [Number.NaN], ["0"], [[0]], [0, 0], [null], [undefined], [true], [false], [{ a: 0 }], [{ b: 0 }], [{ a: 0, b: 1 }], [{ b: 1, a: 0 }], [1e-9], [1.0000001]].map(contentKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(contentKey([0.5 * 2, Number.NaN])).toBe(contentKey([1, 0 / 0]));
    expect(() => contentKey([new Map()])).toThrow();
  });

  it("pictures with a field worked out by a getter, or hidden, are never named: read afresh, nothing kept", () => {
    const place = placeFor();
    const first = filmed[0];
    if (first === undefined) throw new Error("no picture");
    const worked = [Object.defineProperty({ ...first }, "aspect", { get: () => first.aspect, enumerable: true }), ...filmed.slice(1)];
    const hidden = [Object.defineProperty({ ...first }, "extra", { value: 1, enumerable: false }), ...filmed.slice(1)];
    for (const frames of [worked, hidden]) {
      expect(() => framesKey(frames)).toThrow();
      expect(readingOf(frames, place).measured).toStrictEqual(readBody(frames).measured);
    }
    expect(existsSync(join(place.root, place.code.slice(0, 24)))).toBe(false);
  });

  it("refused once one number of one picture is changed: the video measured again, or another video", () => {
    const place = placeFor();
    keep(filmed, marked(readBody(filmed)), place);
    const nudged = (q: SeenPoint, by: number): SeenPoint => [q[0], q[1] + by, q[2], q[3], q[4]];
    const moved = (k: number, j: number, by: number): MovementFrame[] =>
      filmed.map((f, i) => (i !== k ? f : { ...f, people: f.people.map((p, n) => (n !== 0 ? p : { ...p, points: p.points.map((q, m) => (m !== j ? q : nudged(q, by))) })) }));
    for (const changed of [moved(40, 25, 1e-9), moved(filmed.length - 1, 0, 1e-6), filmed.map((f, i) => (i === 3 ? { ...f, t: f.t + 1 } : f)), filmed.slice(1)]) {
      const read = readingOf(changed, place);
      expect(isMarked(read)).toBe(false);
      expect(read.measured).toStrictEqual(readBody(changed).measured);
    }
    expect(isMarked(readingOf(withLeadIn(video("squat_normal_2").video).frames, place))).toBe(false);
  });

  it("refused for another replay, the same replay with another seed, and a passer-by placed at other reps", () => {
    const place = placeFor();
    const nearer = replay("nearer");
    const asNearer = withLeadIn({ ...v.video, frames: nearer.edit(v.video.frames, seedOf(v.video.label, nearer.name), []) }).frames;
    keep(asNearer, marked(readBody(asNearer)), place);
    expect(isMarked(readingOf(asNearer, place))).toBe(true);
    const other = (r: Replay, seed: number, reps: readonly { start: number; end: number }[]): readonly MovementFrame[] =>
      withLeadIn({ ...v.video, frames: r.edit(v.video.frames, seed, reps) }).frames;
    expect(isMarked(readingOf(other(replay("farther"), seedOf(v.video.label, "farther"), []), place))).toBe(false);
    expect(isMarked(readingOf(other(replay("shaky"), seedOf(v.video.label, "shaky"), []), place))).toBe(false);

    const shaky = replay("shaky");
    const asShaky = other(shaky, seedOf(v.video.label, shaky.name), []);
    keep(asShaky, marked(readBody(asShaky)), place);
    expect(isMarked(readingOf(other(shaky, seedOf(v.video.label, shaky.name), []), place))).toBe(true);
    expect(isMarked(readingOf(other(shaky, seedOf(v.video.label, "another"), []), place))).toBe(false);

    const passer = replay("passer-by at the bottom");
    const reps = countedTimes(SQUAT, v.video);
    expect(reps.length).toBeGreaterThan(1);
    const atReps = other(passer, seedOf(v.video.label, passer.name), reps);
    keep(atReps, marked(readBody(atReps)), place);
    expect(isMarked(readingOf(other(passer, seedOf(v.video.label, passer.name), reps), place))).toBe(true);
    expect(isMarked(readingOf(other(passer, seedOf(v.video.label, passer.name), reps.slice(1)), place))).toBe(false);
  });

  it("refused once any file of the body-reading code changes by one character, and kept apart by the code's key", () => {
    const files = [...readingFiles(), resolve(import.meta.dirname, "../scripts/keptReadings.ts")];
    expect(codeFiles().map((f) => resolve(f))).toEqual(files.map((f) => resolve(f)));
    const plain = codeKey();
    expect(codeKey(files)).toBe(plain);
    for (const changed of files) {
      const read = (f: string): string => `${resolve(f) === resolve(changed) ? " " : ""}${readFileSync(f, "utf8")}`;
      expect([changed, codeKey(null, read)]).not.toEqual([changed, plain]);
    }
    // Another Node, or another format of the kept file, is other code too.
    expect(codeKey(null, undefined, `${process.version}.1`)).not.toBe(plain);
    expect(codeKey(null, undefined, process.version, KEPT_FORMAT + 1)).not.toBe(plain);
    // A reading kept under other code is never read under this code, even moved into this code's own folder.
    const old = placeFor(`${"0".repeat(63)}1`);
    keep(filmed, marked(readBody(filmed)), old);
    const now = { root: old.root, code: plain };
    expect(keptOf(filmed, now)).toBeNull();
    const kept = join(old.root, old.code.slice(0, 24), `${framesKey(filmed)}.bin`);
    const into = join(old.root, plain.slice(0, 24));
    keep(filmed.slice(0, 2), readBody(filmed.slice(0, 2)), now);
    writeFileSync(join(into, `${framesKey(filmed)}.bin`), readFileSync(kept));
    expect(keptOf(filmed, now)).toBeNull();
    expect(isMarked(readingOf(filmed, now))).toBe(false);
  });

  it("every way of writing an import is read the way TypeScript reads it: the key never leaves out a file the code loads", () => {
    const forms: [string, unknown][] = [
      ['import{a}from"./x.js"', [{ from: "./x.js", names: ["a"] }]],
      ['/* note */ import { a } from "./x.js";', [{ from: "./x.js", names: ["a"] }]],
      ['const z = 1; import { a } from "./x.js";', [{ from: "./x.js", names: ["a"] }]],
      ['import {\n  // the lock\n  a,\n  b as c,\n} from "./x.js";', [{ from: "./x.js", names: ["a", "b"] }]],
      ['export { KP as POINTS } from "@app/shared";', [{ from: "@app/shared", names: ["KP"] }]],
      ['import type { T } from "./t.js"; export type { U } from "./u.js";', []],
      ['import { type T, u } from "./t.js";', [{ from: "./t.js", names: ["u"] }]],
      ['import d from "./d.js"; import * as n from "./n.js"; import "./side.js";', [{ from: "./d.js", names: "all" }, { from: "./n.js", names: "all" }, { from: "./side.js", names: "all" }]],
      ['export * from "./all.js"; export * as ns from "./ns.js";', [{ from: "./all.js", names: "all" }, { from: "./ns.js", names: "all" }]],
      ['const m = await import("./dyn.js"); const r = require("./req.js");', [{ from: "./dyn.js", names: "all" }, { from: "./req.js", names: "all" }]],
      ['import x = require("./eq.js");', [{ from: "./eq.js", names: "all" }]],
    ];
    for (const [text, taken] of forms) expect([text, takenBy(text)]).toEqual([text, taken]);
    // The body reading importing the facing file in the tightest form there is: the facing file is in the key.
    const facing = resolve(import.meta.dirname, "../src/body/facing.ts");
    const read = (f: string): string => `${readFileSync(f, "utf8")}${resolve(f) === resolve(READING_FILE) ? '\nimport{facingOf}from"../src/body/facing.js"' : ""}`;
    expect(readingFiles().map((f) => resolve(f))).not.toContain(facing);
    expect(readingFiles(READING_FILE, read).map((f) => resolve(f))).toContain(facing);
  });

  it("every file of this repository the body reading loads when it runs is in the code's key, and each name it takes from @app/shared comes from the file the key holds", async () => {
    const hooks = join(placeFor().root, "hooks.mjs");
    writeFileSync(hooks, 'export async function resolve(s, c, n) { const r = await n(s, c); if (r.url.startsWith("file:")) process.stderr.write(`LOADED ${r.url}\\n`); return r; }\n');
    const movement = resolve(import.meta.dirname, "..");
    const repo = resolve(movement, "../..");
    /** The files of this repository (never a package from outside it) Node loads to run `file`. */
    const loadedBy = (file: string): string[] => {
      const entry = join(placeFor().root, "entry.mjs");
      writeFileSync(entry, `import { register } from "node:module";\nregister(${JSON.stringify(pathToFileURL(hooks).href)});\nawait import(${JSON.stringify(pathToFileURL(file).href)});\n`);
      const out = spawnSync(process.execPath, ["--import", "tsx", entry], { cwd: movement, encoding: "utf8" });
      expect(out.status).toBe(0);
      return [...out.stderr.matchAll(/LOADED (file:\S+)/g)]
        .map((m) => resolve(new URL(m[1] ?? "").pathname.replace(/^\/([A-Za-z]:)/, "$1")))
        .filter((f) => f.startsWith(repo) && !f.includes("node_modules") && f !== entry);
    };
    const key = readingFiles().map((f) => resolve(f));
    // The body reading's own package whole; from another package, everything the file the key holds there loads itself.
    const own = loadedBy(READING_FILE).filter((f) => f.startsWith(movement));
    expect(own.length).toBeGreaterThan(3);
    expect(own.filter((f) => !key.includes(f))).toEqual([]);
    const elsewhere = key.filter((f) => !f.startsWith(movement));
    expect(elsewhere.length).toBeGreaterThan(0);
    for (const f of elsewhere) expect([f, loadedBy(f).filter((x) => !key.includes(x))]).toEqual([f, []]);
    // From @app/shared the key holds only the files that define what the body reading takes: those must be the very
    // values the package gives.
    // eslint-disable-next-line no-restricted-syntax -- the shared pose file by its own path, to hold it against what the package gives; whatChanged.test.ts names this file for it
    const pose: unknown = await import(pathToFileURL(resolve(movement, "../shared/src/pose.ts")).href);
    expect(key.filter((f) => f.includes(join("packages", "shared")))).toEqual([resolve(movement, "../shared/src/pose.ts")]);
    const same = typeof pose === "object" && pose !== null && "KP" in pose && "KEYPOINT_COUNT" in pose ? [pose.KP === KP, pose.KEYPOINT_COUNT === KEYPOINT_COUNT] : [];
    expect(same).toEqual([true, true]);
  });

  it("nothing is kept on GitHub (CI set), nor with MOVEMENT_KEEP=off; on the laptop, under node_modules, which git ignores", () => {
    expect([keepingOn({}), keepingOn({ CI: "true" }), keepingOn({ MOVEMENT_KEEP: "off" }), keepingOn({ CI: "" })]).toEqual([true, false, false, true]);
    expect(KEPT_DIR.split(/[\\/]/).slice(-3)).toEqual(["node_modules", ".cache", "readings"]);
    const read = readingOf(filmed, null);
    expect(read.measured).toStrictEqual(readBody(filmed).measured);
  });
});

/** The reps a movement counts on a reading, as runMovement's own loop does. */
const repsOn = (run: Run): RepResult[] => {
  const matcher = new MovementMatcher(SQUAT, MATCH_LIMITS, null);
  const reps: RepResult[] = [];
  run.steady.forEach((s, i) => {
    const m = run.measured[i];
    if (m === undefined) return;
    const r = matcher.next(s, m).rep;
    if (r !== null) reps.push(r);
  });
  const last = matcher.finish();
  if (last !== null && last.rep !== null) reps.push(last.rep);
  return reps;
};

describe("a kept reading is the very reading", () => {
  // Every proof video as filmed (each person, view, cut and video with several people), and every replay on the floor
  // man's squat set: the reading written to the disk and read back is the fresh one, number for number, of the same kinds.
  const place = placeFor();
  const floor = VIDEOS.find((x) => x.entry.floor === true && x.entry.movement === "squat");
  const cases = [
    ...VIDEOS.map((v) => ({ label: `${v.video.label} as filmed`, frames: withLeadIn(v.video).frames })),
    ...(floor === undefined ? [] : REPLAYS.map((r) => ({ label: `${floor.video.label}, ${r.name}`, frames: withLeadIn({ ...floor.video, frames: r.edit(floor.video.frames, seedOf(floor.video.label, r.name), countedTimes(SQUAT, floor.video)) }).frames }))),
  ];

  // A minute of work in one go keeps Vitest's own messages from its worker waiting past their time ("Timeout calling
  // onTaskUpdate", an error that fails the run): the test lets them through between readings.
  const aTick = (): Promise<void> => new Promise((done) => setImmediate(done));
  it("every proof video as filmed and every replay of the floor man's squat set: the same steady points, measures, checked bodies and squats", async () => {
    expect(floor).toBeDefined();
    expect(cases.length).toBe(VIDEOS.length + REPLAYS.length);
    const differ: string[] = [];
    for (const c of cases) {
      await aTick();
      const fresh = readingOf(c.frames, place);
      const back = keptOf(c.frames, place);
      if (back === null) {
        differ.push(`${c.label}: not kept`);
        continue;
      }
      try {
        expect(back.steady).toStrictEqual(fresh.steady);
        expect(back.measured).toStrictEqual(fresh.measured);
        expect(repsOn(back)).toStrictEqual(repsOn(fresh));
      } catch {
        differ.push(c.label);
      }
    }
    expect(differ).toEqual([]);
    // The checked bodies, never kept, are worked out again where asked for, the same.
    const one = cases[0];
    if (one !== undefined) expect(keptOf(one.frames, place)?.checked).toStrictEqual(readBody(one.frames).checked);
  }, 600_000);
});

describe("the numbers are set once in a run, and only for the very same videos", () => {
  // The squat jack: the fewest videos that set numbers (2), so the numbers are quick to set afresh beside it.
  const JACK = readMovement("squat-jack");
  const setting = (list: readonly ProofVideo[]): ProofVideo[] => list.filter((v) => v.entry.movement === JACK.name && v.video.sets);

  it("the same movement and videos read again from their files: the numbers set the first time, the very numbers set afresh", () => {
    const first = fit(JACK, setting(VIDEOS));
    expect(first.length).toBe(JACK.rules.length);
    expect(first).toEqual(fitAfresh(JACK, setting(VIDEOS), null, null));
    const again = setting(proofVideos());
    expect(again[0]).not.toBe(setting(VIDEOS)[0]);
    const t = performance.now();
    expect(fit(JACK, again)).toEqual(first);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it("other pictures under the very same names and entries, or another movement: set afresh, never the remembered numbers", () => {
    const first = fit(JACK, setting(VIDEOS));
    const shorter = setting(VIDEOS).map((v) => ({ ...v, video: { ...v.video, frames: v.video.frames.slice(0, Math.floor(v.video.frames.length * 0.6)) } }));
    const cut = fit(JACK, shorter);
    expect(cut).toEqual(fitAfresh(JACK, shorter, null, null));
    expect(cut.map((f) => f.reps)).not.toEqual(first.map((f) => f.reps));
    const renamed = { ...JACK, rules: JACK.rules.map((r, i) => (i === 0 ? { ...r, name: `${r.name} ` } : r)) };
    expect(fit(renamed, setting(VIDEOS)).map((f) => f.rule)).toEqual(renamed.rules.map((r) => r.name));
    // One number of one rule, every name the same: the knees' form standard (its line is the standard plus the camera's room).
    const knees = JACK.rules.find((r) => r.name === "knees bent")?.standard;
    expect(knees?.at).toBe(110);
    const deeper = { ...JACK, rules: JACK.rules.map((r) => (r.name === "knees bent" && r.standard !== undefined ? { ...r, standard: { ...r.standard, at: 111 } } : r)) };
    const moved = fit(deeper, setting(VIDEOS));
    expect(moved).toEqual(fitAfresh(deeper, setting(VIDEOS), null, null));
    const bound = (list: readonly { rule: string; bound: number }[]): number | undefined => list.find((f) => f.rule === "knees bent")?.bound;
    expect([bound(first), bound(moved)]).toEqual([bound(first), (bound(first) ?? 0) + 1]);
  });
});
