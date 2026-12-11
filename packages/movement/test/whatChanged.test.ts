// Which pull requests leave the movement's tests and proof out (.github/workflows/ci.yml, `changes`; Kd, 2026-12-11).
// The worst this could do: a pull request changes a file the count reads and the proof never runs on it. So the two
// lists in ci.yml are worked out again here from the code itself, the lines that decide are run as they stand, on
// the files of real pull requests, and the check master requires is run on what GitHub would hand it.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readingFiles } from "../scripts/keptReadings.js";
import { CLIPS_MODULE } from "../scripts/voiceClips.js";
import { CLIPS } from "../scripts/voiceLines.js";
import { PULL_REQUEST_FILES } from "./fixtures/pullRequestFiles.js";

const REPO = resolve(import.meta.dirname, "../../..");
const PACKAGE = resolve(import.meta.dirname, "..");
const CI = readFileSync(join(REPO, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
const inRepo = (file: string): string => relative(REPO, file).replace(/\\/g, "/");

function setting(name: string): string {
  const found = new RegExp(`^ +${name}: '(.+)'$`, "m").exec(CI)?.[1];
  if (found === undefined) throw new Error(`ci.yml has no ${name}`);
  return found;
}
function lines(marker: string): string {
  const found = new RegExp(`# ${marker}:start[^\\n]*\\n([\\s\\S]*?)\\n *# ${marker}:end`).exec(CI)?.[1];
  if (found === undefined) throw new Error(`ci.yml has no ${marker} lines`);
  return found;
}
const READS = setting("MOVEMENT_READS");
const NEVER_READS = setting("MOVEMENT_NEVER_READS");

// The laptop's bash is Git's; its PATH's own `bash` can be Windows' empty one.
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const BASH = process.platform === "win32" && existsSync(GIT_BASH) ? GIT_BASH : "bash";
const works = (command: string): boolean => spawnSync(BASH, ["-c", command], { encoding: "utf8" }).status === 0;
const HAS_BASH = works("grep -qE b <<<abc");
const HAS_JQ = HAS_BASH && works("jq -n 1");

/** What `changes` decides for these files, by ci.yml's own lines. */
function decide(files: string[], event = "pull_request"): { code: string; migrations: string; movement: string } {
  const script = `set +e\ncode=true\nmigrations=true\nmovement=true\n${lines("decide-from-files")}\nfiles=$(cat)\ndecide\necho "$code $migrations $movement"`;
  const run = spawnSync(BASH, ["-c", script], {
    encoding: "utf8",
    input: files.join("\n"),
    env: { ...process.env, EVENT: event, MOVEMENT_READS: READS, MOVEMENT_NEVER_READS: NEVER_READS },
  });
  const [code, migrations, movement] = run.stdout.trim().split(" ");
  if (run.status !== 0 || code === undefined || migrations === undefined || movement === undefined) {
    throw new Error(`the lines did not run: ${run.stderr}`);
  }
  return { code, migrations, movement };
}

/** Every file outside this package whose code a test of it runs, the proof's files and both settings files included:
 *  each test's imports followed the way the kept readings' key follows them (keptReadings.ts), so from @app/shared only
 *  the file that defines each name taken, and what that file imports in turn. */
function readOutside(): string[] {
  const tests = readdirSync(join(PACKAGE, "test"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".test.ts"));
  const every = join(PACKAGE, "test", "every-test.ts");
  const imports = [...tests.map((f) => `./${f.replace(/\\/g, "/").replace(/\.ts$/, ".js")}`), "../vitest.config.js", "../vitest.proof.config.js"];
  const text = imports.map((from) => `import ${JSON.stringify(from)};`).join("\n");
  const files = readingFiles(every, (f) => (f === every ? text : readFileSync(f, "utf8")));
  expect(tests.length).toBeGreaterThan(90);
  expect(files.length).toBeGreaterThan(tests.length);
  return files.map(inRepo).filter((f) => !f.startsWith("packages/movement/"));
}

describe("what the movement's tests and proof read", () => {
  it("every file outside the package that a test's code runs is in MOVEMENT_READS, and the list names nothing else", () => {
    const outside = readOutside();
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.filter((f) => !new RegExp(READS).test(f))).toEqual([]);
    expect(outside.filter((f) => !f.startsWith("packages/shared/src/"))).toEqual([]);
    // The shared index is listed too: every name the movement takes comes through it.
    const listed = /^\^packages\/shared\/src\/\(([^)]+)\)/.exec(READS)?.[1]?.split("|") ?? [];
    expect([...listed].sort()).toEqual(["index", ...outside.map((f) => f.replace(/^packages\/shared\/src\/|\.ts$/g, ""))].sort());
  }, 60_000);

  it("the phone's files a test opens are in MOVEMENT_READS", () => {
    expect(new RegExp(READS).test(`${inRepo(CLIPS)}/breathe_out_0.m4a`)).toBe(true);
    expect(new RegExp(READS).test(inRepo(CLIPS_MODULE))).toBe(true);
    expect(inRepo(CLIPS)).toBe("apps/mobile/assets/voice");
  });

  it("this package, the package list and the checks' own file are in neither list, so a change to one runs everything", () => {
    for (const file of [
      "packages/movement/src/index.ts",
      "packages/movement/exercises/barbell_curl.json",
      "packages/movement/test/fixtures/a.json",
      "packages/movement/vitest.config.ts",
      "packages/config/tsconfig.base.json",
      "packages/shared/package.json",
      "packages/shared/library/exercises/calf_raise.json",
      "pnpm-lock.yaml",
      "package.json",
      ".github/workflows/ci.yml",
    ]) {
      expect(new RegExp(NEVER_READS).test(file), file).toBe(false);
    }
  });
});

describe.skipIf(!HAS_BASH)("which pull requests leave the movement's tests and proof out", () => {
  function pull(number: number): string[] {
    const files = PULL_REQUEST_FILES[number];
    if (files === undefined || files.length === 0) throw new Error(`no files kept for pull request ${String(number)}`);
    return [...files];
  }
  // Real merged pull requests, by GitHub's own lists of their files (fixtures/pullRequestFiles.ts). What each should
  // do is said here from what the job WAS, never worked out from the lists.
  it.each<[string, number, "true" | "false"]>([
    ["Q11, a website job with shared files of its own", 799, "false"],
    ["the old password sign-in, server and website", 742, "false"],
    ["39b, share cards on the phone", 760, "false"],
    ["41a, an iPhone job with its own checks file", 776, "false"],
    ["the top pictures, the phone and a drawing", 744, "false"],
    ["14f, the phone, the server and shared files of its own", 766, "false"],
    ["a store release of the phone app", 759, "false"],
    ["54m-i, the curls", 792, "true"],
    ["54w, the low phone's feet, the movement alone", 775, "true"],
    ["Q9-a, a website job that adds a line to the shared index", 787, "true"],
    ["65b, library exercises' own files", 749, "true"],
    ["39a, a new package for the phone", 755, "true"],
    ["the movement tests on three machines, this checks file alone", 797, "true"],
    ["41i, an iPhone job that changes what git ignores", 788, "true"],
    ["the front page's new look, with a root tool", 764, "true"],
    ["42, the server's move, with the checks file and the shared voice file", 773, "true"],
  ])("%s (#%i)", (_name, number, movement) => {
    expect(decide(pull(number))).toMatchObject({ code: "true", movement });
  });

  // Names no list here has heard of, and the edges of the ones it has.
  const WEBSITE = pull(799);
  it.each<[string, string[], "true" | "false"]>([
    ["one movement file among a website job's", [...WEBSITE, "packages/movement/src/movement/summary.ts"], "true"],
    ["one exercise's file among a website job's", [...WEBSITE, "packages/movement/exercises/barbell_curl.json"], "true"],
    ["a server job that changes the pose's shared file", ["apps/api/src/routes/sync.ts", "packages/shared/src/pose.ts"], "true"],
    ["the exercise file's own shape", ["packages/shared/src/library/exerciseFile.ts"], "true"],
    ["a coach's clip recorded again", ["apps/mobile/assets/voice/breathe_out_0.m4a"], "true"],
    ["the app's list of clips", ["apps/mobile/src/camera/voiceClips.ts"], "true"],
    ["the old engine", ["packages/engine/src/counter.ts"], "true"],
    ["the shared settings", ["packages/config/eslint-base.js"], "true"],
    ["the shared package's own list", ["packages/shared/package.json"], "true"],
    ["a folder nobody has named", ["apps/watch/src/index.ts"], "true"],
    ["a new package nobody has named", ["packages/payments/src/index.ts"], "true"],
    ["a file moved out of the movement into the website, under both its names", ["apps/web/src/moved.ts", "packages/movement/src/moved.ts"], "true"],
    ["a name that only looks like the website's", ["xapps/web/a.ts"], "true"],
    ["a records-like name that is code", ["notes.md.ts"], "true"],
    ["a shared file whose name only begins like one the movement reads", ["packages/shared/src/poseNotes.ts"], "false"],
    ["a shared file in a folder, named like one the movement reads", ["packages/shared/src/library/pose.ts"], "false"],
    ["a shared test", ["packages/shared/test/publicSite.test.ts"], "false"],
    ["the phone's other camera files", ["apps/mobile/src/camera/CameraScreen.tsx"], "false"],
  ])("%s", (_name, files, movement) => {
    expect(decide(files)).toMatchObject({ code: "true", movement });
  });

  it("a push to master runs them whatever it holds", () => {
    expect(decide(WEBSITE, "push")).toMatchObject({ code: "true", movement: "true" });
    expect(decide(["apps/api/src/routes/auth.ts"], "push").movement).toBe("true");
  });

  it("records alone still run no code check, and a migration is still seen", () => {
    expect(decide(["ROADMAP.md", "handoff/2026-12-11-q11.md"])).toMatchObject({ code: "false", migrations: "false" });
    expect(decide([])).toMatchObject({ code: "false" });
    expect(decide(["apps/api/drizzle/0101_coaches.sql", "apps/api/src/db/schema.ts"])).toEqual({ code: "true", migrations: "true", movement: "false" });
    expect(decide(["apps/api/src/routes/auth.ts"]).migrations).toBe("false");
  });
});

describe.skipIf(!HAS_JQ)("the check master requires", () => {
  const PARTS = ["static", "web-tests", "phone-tests", "small-tests", "movement-tests", "movement-proof"];
  type Result = "success" | "skipped" | "failure" | "cancelled";
  function verdict(changes: { result: Result; code?: string; movement?: string }, results: Partial<Record<string, Result>>, all: Result): number | null {
    const needs: Record<string, unknown> = {
      changes: { result: changes.result, outputs: { ...(changes.code === undefined ? {} : { code: changes.code }), ...(changes.movement === undefined ? {} : { movement: changes.movement }) } },
    };
    for (const part of PARTS) needs[part] = { result: results[part] ?? all, outputs: {} };
    return spawnSync(BASH, ["-c", lines("gate-verdict")], { encoding: "utf8", env: { ...process.env, NEEDS: JSON.stringify(needs) } }).status;
  }
  const LEFT_OUT: Partial<Record<string, Result>> = { "movement-tests": "skipped", "movement-proof": "skipped" };

  it.each<[string, Parameters<typeof verdict>, "green" | "red"]>([
    ["every part ran and passed", [{ result: "success", code: "true", movement: "true" }, {}, "success"], "green"],
    ["the movement's two left out because nothing they read changed", [{ result: "success", code: "true", movement: "false" }, LEFT_OUT, "success"], "green"],
    ["the movement's two did not run though something they read changed", [{ result: "success", code: "true", movement: "true" }, LEFT_OUT, "success"], "red"],
    ["the movement's two did not run and `changes` never said why", [{ result: "success", code: "true" }, LEFT_OUT, "success"], "red"],
    ["the movement's two did not run and `changes` itself failed", [{ result: "failure", movement: "false" }, LEFT_OUT, "success"], "red"],
    ["only the proof left out", [{ result: "success", code: "true", movement: "true" }, { "movement-proof": "skipped" }, "success"], "red"],
    ["another part did not run on a pull request that leaves the movement's out", [{ result: "success", code: "true", movement: "false" }, { ...LEFT_OUT, "web-tests": "skipped" }, "success"], "red"],
    ["the proof failed on a pull request said to leave it out", [{ result: "success", code: "true", movement: "false" }, { "movement-tests": "skipped", "movement-proof": "failure" }, "success"], "red"],
    ["the proof ran and passed on a pull request said to leave it out", [{ result: "success", code: "true", movement: "false" }, { "movement-tests": "skipped", "movement-proof": "success" }, "success"], "red"],
    ["a part was cancelled", [{ result: "success", code: "true", movement: "false" }, { ...LEFT_OUT, static: "cancelled" }, "success"], "red"],
    ["a part failed", [{ result: "success", code: "true", movement: "true" }, { "phone-tests": "failure" }, "success"], "red"],
    ["records alone: nothing ran", [{ result: "success", code: "false", movement: "false" }, {}, "skipped"], "green"],
    ["records alone on master: nothing ran", [{ result: "success", code: "false", movement: "true" }, {}, "skipped"], "green"],
    ["nothing ran though the push holds code", [{ result: "success", code: "true", movement: "true" }, {}, "skipped"], "red"],
  ])("%s", (_name, args, colour) => {
    expect(verdict(...args) === 0 ? "green" : "red").toBe(colour);
  });
});
