// Which pull requests leave the movement's tests and proof out (.github/workflows/ci.yml, `changes`; Kd, 2026-12-11).
// The worst this could do: a pull request changes a file the count reads and the proof never runs on it. So ci.yml's
// own lines are run here as they stand, on the files of real pull requests and on lists gone wrong; every movement
// test's imports are followed, and none may lead into a folder ci.yml says they never read; the files that build a
// path into such a folder are named one by one; and the check master requires is run on what GitHub would hand it.
// What this cannot see: a path into those folders put together from pieces that name none of them.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { readingFiles, takenBy } from "../scripts/keptReadings.js";
import { CLIPS_MODULE, TRY_MODULE } from "../scripts/voiceClips.js";
import { CLIPS, EXERCISE_CLIPS } from "../scripts/voiceLines.js";
import { PULL_REQUEST_FILES } from "./fixtures/pullRequestFiles.js";

const REPO = resolve(import.meta.dirname, "../../..");
const PACKAGE = resolve(import.meta.dirname, "..");
const CI = readFileSync(join(REPO, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
const inRepo = (file: string): string => relative(REPO, file).replace(/\\/g, "/");
const inPackage = (file: string): string => relative(PACKAGE, file).replace(/\\/g, "/");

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
/** Whether ci.yml's two lists, as they stand, take a file for one the movement's tests never read. */
const neverRead = (file: string): boolean => new RegExp(NEVER_READS).test(file) && !new RegExp(READS).test(file);

// The laptop's bash is Git's; its PATH's own `bash` can be Windows' empty one.
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const BASH = process.platform === "win32" && existsSync(GIT_BASH) ? GIT_BASH : "bash";
const works = (command: string): boolean => spawnSync(BASH, ["-c", command], { encoding: "utf8" }).status === 0;
const HAS_BASH = works("grep -qE b <<<abc");
const HAS_JQ = HAS_BASH && works("jq -n 1");

it("on GitHub nothing here is skipped: its machines have bash and jq", () => {
  if ((process.env.CI ?? "") !== "") expect([HAS_BASH, HAS_JQ]).toEqual([true, true]);
});

interface Lists {
  readonly reads?: string;
  readonly neverReads?: string;
}
/** What `changes` decides for these files, by ci.yml's own lines. */
function decide(files: readonly string[], event = "pull_request", lists: Lists = {}): { code: string; migrations: string; movement: string } {
  const script = `set +e\ncode=true\nmigrations=true\nmovement=true\n${lines("decide-from-files")}\nfiles=$(cat)\ndecide\necho "$code $migrations $movement"`;
  const run = spawnSync(BASH, ["-c", script], {
    encoding: "utf8",
    input: files.join("\n"),
    env: { ...process.env, EVENT: event, MOVEMENT_READS: lists.reads ?? READS, MOVEMENT_NEVER_READS: lists.neverReads ?? NEVER_READS },
  });
  const [code, migrations, movement] = run.stdout.trim().split(" ");
  if (run.status !== 0 || code === undefined || migrations === undefined || movement === undefined) {
    throw new Error(`the lines did not run: ${run.stderr}`);
  }
  return { code, migrations, movement };
}

/** The package's own code files, by folder, node_modules left out. */
function codeFiles(): string[] {
  const inFolders = ["src", "test", "scripts"].flatMap((folder) =>
    readdirSync(join(PACKAGE, folder), { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts") && !f.includes("node_modules"))
      .map((f) => join(PACKAGE, folder, f)),
  );
  return [...inFolders, join(PACKAGE, "vitest.config.ts"), join(PACKAGE, "vitest.proof.config.ts")];
}

/** Every file of the repository that a test of this package runs code from, the proof's files and both settings files
 *  included: each test's imports followed by the kept readings' own reader (keptReadings.ts). An import written as a
 *  path is followed to its end. A package of this repository is followed whole, from its entry, as Node runs it:
 *  that reader alone goes only to the file that defines each name, so every package a file names is imported here
 *  again by its name alone, until no new one turns up. */
function filesTestsRun(): string[] {
  const tests = codeFiles().filter((f) => f.endsWith(".test.ts"));
  const every = join(PACKAGE, "test", "every-test.ts");
  const own = [...tests, join(PACKAGE, "vitest.config.ts"), join(PACKAGE, "vitest.proof.config.ts")].map((f) => `./${relative(join(PACKAGE, "test"), f).replace(/\\/g, "/").replace(/\.ts$/, ".js")}`);
  const followed = (imports: readonly string[]): string[] => {
    const text = imports.map((from) => `import ${JSON.stringify(from)};`).join("\n");
    return readingFiles(every, (f) => (f === every ? text : readFileSync(f, "utf8"))).filter((f) => f !== every);
  };
  let packages: string[] = [];
  let files = followed(own);
  for (;;) {
    const named = [...new Set(files.flatMap((f) => takenBy(readFileSync(f, "utf8")).map((taken) => taken.from)).filter((from) => from.startsWith("@app/")))].sort();
    if (named.length === packages.length) break;
    packages = named;
    files = followed([...own, ...packages]);
  }
  expect(tests.length).toBeGreaterThan(90);
  expect(files.length).toBeGreaterThan(tests.length);
  // The shared package by its small door alone: by the whole one, every shared file would run here.
  expect(packages).toContain("@app/shared/movement");
  expect(packages).not.toContain("@app/shared");
  return files.map(inRepo);
}

/** The folders ci.yml says the movement never reads, and a records file, as a piece of a path written in the code. The
 *  shared package is one of them; its name inside an import by a package's name ("@app/shared/movement") is no path. */
const INTO_THOSE_FOLDERS = /(^|[\\/])(apps|docs|infra|shared)([\\/]|$)|^shared$|iphone\.yml|\.md\b/;
/** The package's files whose code holds such a piece, in any string (a comment is not code). */
function filesNamingThoseFolders(): string[] {
  const own = [import.meta.filename, join(import.meta.dirname, "fixtures", "pullRequestFiles.ts")];
  const names = (node: ts.Node): boolean =>
    ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && !node.text.startsWith("@app/") && INTO_THOSE_FOLDERS.test(node.text)) ||
    (ts.forEachChild(node, names) ?? false);
  return codeFiles()
    .filter((file) => !own.includes(file))
    .filter((file) => names(ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.TS)))
    .map(inPackage)
    .sort();
}

/** The shared package's files a movement test runs: its door for the movement and what that leads to. */
const SHARED_FILES_RUN = [
  "packages/shared/src/events.ts",
  "packages/shared/src/library/exerciseFile.ts",
  "packages/shared/src/library/words.ts",
  "packages/shared/src/movement.ts",
  "packages/shared/src/movementDefinition.ts",
  "packages/shared/src/movementEntry.ts",
  "packages/shared/src/pose.ts",
  "packages/shared/src/voice.ts",
];

describe("what the movement's tests and proof read", () => {
  it("the shared package opens the movement's door beside its whole entry, and the door leads to no file of the whole entry's alone", () => {
    const doors: unknown = JSON.parse(readFileSync(join(REPO, "packages/shared/package.json"), "utf8"));
    expect(doors).toMatchObject({ exports: { ".": "./src/index.ts", "./movement": "./src/movementEntry.ts" } });
    const passedOn = [...readFileSync(join(REPO, "packages/shared/src/movementEntry.ts"), "utf8").matchAll(/^export \* from "\.\/(.+)\.js";$/gm)].map((m) => `packages/shared/src/${m[1] ?? ""}.ts`);
    expect(passedOn.length).toBeGreaterThan(4);
    expect(passedOn.filter((f) => !SHARED_FILES_RUN.includes(f))).toEqual([]);
  });

  it("no import of a movement test leads into a folder ci.yml says they never read", () => {
    const run = filesTestsRun();
    expect(run.filter(neverRead)).toEqual([]);
    // What they run outside their own package is other packages' code.
    const outside = run.filter((f) => !f.startsWith("packages/movement/"));
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.filter((f) => !f.startsWith("packages/"))).toEqual([]);
    // Of the shared package they run the door and the files it leads to, each named here and in MOVEMENT_READS, and
    // no other: a file one of these comes to import is red here until it is in both.
    expect(outside.filter((f) => f.startsWith("packages/shared/"))).toEqual(SHARED_FILES_RUN);
    // The rest of the shared package is left out; no other package is.
    expect(["packages/shared/src/index.ts", "packages/shared/src/memberBills.ts", "packages/shared/test/pose.test.ts", "packages/shared/eslint.config.js"].filter((f) => !neverRead(f))).toEqual([]);
    // The compiler settings beside the door's files are read when those are run (vitest takes each file's nearest).
    expect(neverRead("packages/shared/tsconfig.json")).toBe(false);
    expect(["packages/engine/src/index.ts", "packages/config/eslint-base.js", "packages/new/a.ts"].filter(neverRead)).toEqual([]);
  }, 60_000);

  // A file that builds a path into those folders is named here with what it does there. A new one is red until
  // somebody has looked: what a test opens goes into MOVEMENT_READS, the rest is named here.
  const BUILDS_A_PATH: Readonly<Record<string, string>> = {
    "scripts/voiceLines.ts": "the coach's clips, which voice.test.ts opens: in MOVEMENT_READS, below",
    "test/measurePoints.test.ts": "folders the measuring tool must refuse: named, never opened",
    "scripts/phone-live.ts": "a command for the phone on the cable: no test runs it",
    "scripts/phone-test.ts": "a command for the phone on the cable: no test runs it",
    "scripts/movementVideos.ts": "notes on the kept videos that name a ruling's file: words, never opened",
    "scripts/video-check.ts": "a command that writes table.md beside its own results: no test runs it",
    "test/movementForm.test.ts": "the Library's squat file, which it opens: library/ is in MOVEMENT_READS",
    "test/keptReadings.test.ts": "the shared pose file, which it loads: in MOVEMENT_READS",
  };
  it("the files that build a path into those folders, or name a records file, are the ones named here", () => {
    const naming = filesNamingThoseFolders();
    expect(naming).toEqual(Object.keys(BUILDS_A_PATH).sort());
    const run = filesTestsRun().map((f) => f.replace(/^packages\/movement\//, ""));
    // Those a test's code runs: each opens nothing there but what MOVEMENT_READS holds (BUILDS_A_PATH says what).
    expect(naming.filter((f) => run.includes(f))).toEqual(["scripts/movementVideos.ts", "scripts/voiceLines.ts", "test/keptReadings.test.ts", "test/measurePoints.test.ts", "test/movementForm.test.ts"]);
  }, 60_000);

  it("a real .js file beside the .ts one an import names is the file followed, as it is the file that runs", () => {
    const dir = mkdtempSync(join(tmpdir(), "followed-"));
    try {
      writeFileSync(join(dir, "start.ts"), 'import "./beside.js";\nimport "./alone.js";\n');
      for (const name of ["beside.ts", "beside.js", "alone.ts"]) writeFileSync(join(dir, name), "export {};\n");
      expect(readingFiles(join(dir, "start.ts")).map((f) => relative(dir, f)).sort()).toEqual(["alone.ts", "beside.js", "start.ts"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("an import by a package's name that is no door of a package here stops the follower, a data file of another package too", () => {
    const from = (spec: string): (() => string[]) => () => readingFiles(join(PACKAGE, "test", "one.ts"), (f) => (f.endsWith("one.ts") ? `import ${JSON.stringify(spec)};` : readFileSync(f, "utf8")));
    expect(from("@app/shared/data/x.json")).toThrow(/no door/);
    expect(from("@app/shared/src/memberBills.ts")).toThrow(/no door/);
    expect(from("@app/nothing")).toThrow(/no door/);
    expect(from("@app/movement/movements/squat.json")()).toHaveLength(1);
    expect(from("zod")()).toHaveLength(1);
  });

  it("the phone's files a test opens are in MOVEMENT_READS", () => {
    expect(inRepo(CLIPS)).toBe("apps/mobile/assets/voice");
    expect(inRepo(CLIPS_MODULE)).toBe("apps/mobile/src/camera/voiceClips.ts");
    expect(inRepo(TRY_MODULE)).toBe("apps/mobile/src/camera/voiceClipsTry.ts");
    // An exercise's own clips are the movement package's, which nothing leaves out (53k).
    expect(inRepo(EXERCISE_CLIPS)).toBe("packages/movement/voice/clips");
    expect([`${inRepo(CLIPS)}/breathe_out_0.m4a`, inRepo(CLIPS_MODULE), inRepo(TRY_MODULE), `${inRepo(EXERCISE_CLIPS)}/how_squat_1.m4a`].filter(neverRead)).toEqual([]);
    // Beside them, what a movement test opens by a path of its own lies in no folder of the list.
    expect(["packages/shared/library/exercises/squat.json", ".github/workflows/ci.yml", ".gitattributes", ".gitignore", "packages/shared/package.json"].filter(neverRead)).toEqual([]);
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
    ["the old password sign-in, the server and the website", 742, "false"],
    ["39b, share cards on the phone", 760, "false"],
    ["41a, an iPhone job with its own checks file", 776, "false"],
    ["41b-i, an iPhone job", 780, "false"],
    ["the top pictures, the phone and a drawing", 744, "false"],
    ["a store release of the phone app", 759, "false"],
    ["Q11, a website job with shared files of its own", 799, "false"],
    ["14f, the phone, the server and shared files of its own", 766, "false"],
    ["14e-i, 117 files, the shared index past GitHub's first hundred", 750, "false"],
    ["54m-i, the curls", 792, "true"],
    ["54w, the low phone's feet, the movement alone", 775, "true"],
    ["Q9-a, a website job that adds a line to the shared index", 787, "false"],
    ["65b, library exercises' own files", 749, "true"],
    ["39a, a new package for the phone", 755, "true"],
    ["the movement tests on three machines, this checks file alone", 797, "true"],
    ["41i, an iPhone job that changes what git ignores", 788, "true"],
    ["the front page's new look, with a root tool", 764, "true"],
    ["42, the server's move, with the checks file and shared files", 773, "true"],
  ])("%s (#%i)", (_name, number, movement) => {
    expect(decide(pull(number))).toMatchObject({ code: "true", movement });
  });

  // Names no list here has heard of, and the edges of the ones it has.
  const SERVER_AND_WEBSITE = pull(742);
  it.each<[string, string[], "true" | "false"]>([
    ["one movement file among a server job's", [...SERVER_AND_WEBSITE, "packages/movement/src/movement/summary.ts"], "true"],
    ["one exercise's file among a server job's", [...SERVER_AND_WEBSITE, "packages/movement/exercises/barbell_curl.json"], "true"],
    ["one shared file the movement names nothing from, among a server job's", [...SERVER_AND_WEBSITE, "packages/shared/src/memberBills.ts"], "false"],
    ["a shared test, and the shared entry that runs every file", ["packages/shared/test/publicSite.test.ts", "packages/shared/src/index.ts"], "false"],
    ["the pose's shared file", ["apps/api/src/routes/sync.ts", "packages/shared/src/pose.ts"], "true"],
    ["the movement's door into the shared package", [...SERVER_AND_WEBSITE, "packages/shared/src/movementEntry.ts"], "true"],
    ["the shared package's list of doors", ["packages/shared/package.json"], "true"],
    ["the words an exercise file is checked against", ["packages/shared/src/library/words.ts"], "true"],
    ["one of the Library's exercise files", ["packages/shared/library/exercises/squat.json"], "true"],
    ["shared files whose names only begin or end like the movement's", ["packages/shared/src/movementExtra.ts", "packages/shared/src/poseNotes.ts", "packages/shared/src/gym/voice.ts", "packages/shared/src/library/wordsList.ts", "packages/shared/src/pose/notes.ts"], "false"],
    ["a .js file beside the pose's shared file, which would run in its place", ["packages/shared/src/pose.js"], "true"],
    ["a data file beside the Library's words, under their name", ["packages/shared/src/library/words.json"], "true"],
    ["the shared package's compiler settings", ["packages/shared/tsconfig.json"], "true"],
    ["a shared file moved out from under the movement's door, under both its names", ["packages/shared/src/gymVoice.ts", "packages/shared/src/voice.ts"], "true"],
    ["a coach's clip recorded again", ["apps/mobile/assets/voice/breathe_out_0.m4a"], "true"],
    ["the app's list of clips", ["apps/mobile/src/camera/voiceClips.ts"], "true"],
    ["Try the camera's list of clips", ["apps/mobile/src/camera/voiceClipsTry.ts"], "true"],
    ["an exercise's own clip", ["packages/movement/voice/clips/how_squat_1.m4a"], "true"],
    ["the old engine", ["packages/engine/src/counter.ts"], "true"],
    ["the shared settings", ["packages/config/eslint-base.js"], "true"],
    ["this checks file among a server job's", [...SERVER_AND_WEBSITE, ".github/workflows/ci.yml"], "true"],
    ["a folder nobody has named", ["apps/watch/src/index.ts"], "true"],
    ["a new package nobody has named", ["packages/payments/src/index.ts"], "true"],
    ["a file moved out of the movement into the website, under both its names", ["apps/web/src/moved.ts", "packages/movement/src/moved.ts"], "true"],
    ["a name that only looks like the website's", ["xapps/web/a.ts"], "true"],
    ["a records-like name that is code", ["notes.md.ts"], "true"],
    ["the phone's other camera files", ["apps/mobile/src/camera/CameraScreen.tsx"], "false"],
    ["a file whose name only begins like the app's list of clips", ["apps/mobile/src/camera/voiceClips.tsx"], "false"],
    ["the iPhone's checks file alone", [".github/workflows/iphone.yml"], "false"],
  ])("%s", (_name, files, movement) => {
    expect(decide(files)).toMatchObject({ code: "true", movement });
  });

  it("each shared file a movement test runs, changed alone, runs them", () => {
    for (const file of SHARED_FILES_RUN) expect([file, decide([file]).movement]).toEqual([file, "true"]);
  });

  // A list gone wrong must run everything, on the very pull request that broke it and on every one after.
  it.each<[string, Lists]>([
    ["a bracket never closed in the never-read list", { neverReads: `${NEVER_READS}|^tools/(` }],
    ["a bracket never closed in the read list", { reads: `${READS}|(` }],
    ["an empty never-read list", { neverReads: "" }],
    ["an empty read list", { reads: "" }],
  ])("%s runs them for a server job", (_name, lists) => {
    expect(decide(SERVER_AND_WEBSITE, "pull_request", lists).movement).toBe("true");
    expect(decide(pull(775), "pull_request", lists).movement).toBe("true");
  });
  it("a never-read list that takes every file is caught on its own pull request, which holds this checks file", () => {
    const takesAll = { neverReads: `${NEVER_READS}|` };
    expect(decide(["packages/movement/src/index.ts"], "pull_request", takesAll).movement).toBe("false");
    expect(decide([".github/workflows/ci.yml", "packages/movement/src/index.ts"], "pull_request", takesAll).movement).toBe("true");
  });

  it("a push to master runs them whatever it holds", () => {
    expect(decide(SERVER_AND_WEBSITE, "push")).toMatchObject({ code: "true", movement: "true" });
    expect(decide(["apps/api/src/routes/auth.ts"], "push").movement).toBe("true");
  });

  it("records alone still run no code check, and a migration is still seen", () => {
    expect(decide(["ROADMAP.md", "handoff/2026-12-11-q11.md"])).toMatchObject({ code: "false", migrations: "false" });
    expect(decide([])).toMatchObject({ code: "false" });
    expect(decide(["apps/api/drizzle/0101_coaches.sql", "apps/api/src/db/schema.ts"])).toEqual({ code: "true", migrations: "true", movement: "false" });
    expect(decide(["apps/api/src/routes/auth.ts"]).migrations).toBe("false");
  });
});

// A pull request that took master in (Kd, 2026-12-13). The worst this could do is the file's own: a pull request
// changes a file the count reads and the proof never runs on it. So the lines are run as they stand, with GitHub's
// answer handed to them: the pull request's own files decide only the movement's parts, only towards leaving them out
// when the same two lists say so, and every doubt leaves them running.
describe.skipIf(!HAS_BASH)("a pull request that took master in is judged on its own files", () => {
  const HEAD_JUDGED = "3955181b282976bb271a9aeb8cd4e8d778443fa3";
  interface Asked {
    /** What the distance from the branch's green run left standing: "true" when master brought the movement's files, or past 300. */
    readonly standing?: "true" | "false";
    readonly event?: string;
    readonly pull?: string;
    readonly base?: string;
    /** The commit GitHub's list is of; the commit judged is HEAD_JUDGED. */
    readonly listed?: string;
    readonly github?: "answers" | "fails" | "fails at the files";
    readonly lists?: Lists;
  }
  function own(files: readonly string[], asked: Asked = {}): { movement: string; askedGitHub: boolean } {
    const script = `set +e\ncode=true\nmigrations=true\nmovement=$STANDING\n${lines("decide-from-files")}\ngh() { echo asked >&2; if [ "$GITHUB_SAYS" = fails ]; then return 1; fi; case "$*" in "api repos/$REPO/pulls/$PULL --jq .head.sha") printf '%s' "$LISTED" ;; "api --paginate repos/$REPO/pulls/$PULL/files?per_page=100 --jq $FILES_OF_PULL") if [ "$GITHUB_SAYS" = "fails at the files" ]; then return 1; fi; printf '%s' "$OWN_FILES" ;; *) return 1 ;; esac; }\njudge_own_files > /dev/null\necho "$code $migrations $movement"`;
    const run = spawnSync(BASH, ["-c", script], {
      encoding: "utf8",
      env: {
        ...process.env,
        STANDING: asked.standing ?? "true",
        EVENT: asked.event ?? "pull_request",
        PULL: asked.pull ?? "795",
        BASE: asked.base ?? "master",
        HEAD: HEAD_JUDGED,
        LISTED: asked.listed ?? HEAD_JUDGED,
        REPO: "owner/repo",
        FILES_OF_PULL: setting("FILES_OF_PULL"),
        GITHUB_SAYS: asked.github ?? "answers",
        OWN_FILES: files.join("\n"),
        MOVEMENT_READS: asked.lists?.reads ?? READS,
        MOVEMENT_NEVER_READS: asked.lists?.neverReads ?? NEVER_READS,
      },
    });
    const [code, migrations, movement] = run.stdout.trim().split(" ");
    if (run.status !== 0 || movement === undefined) throw new Error(`the lines did not run: ${run.stderr}`);
    // Nothing but the movement's parts is judged this way.
    expect([code, migrations]).toEqual(["true", "true"]);
    return { movement, askedGitHub: run.stderr.includes("asked") };
  }
  const pull = (number: number): string[] => [...(PULL_REQUEST_FILES[number] ?? [])];

  it("a pull request into another branch, and a list that is of another commit, run them", () => {
    expect(own(pull(795), { base: "41c" })).toEqual({ movement: "true", askedGitHub: false });
    expect(own(pull(795), { base: "" })).toEqual({ movement: "true", askedGitHub: false });
    expect(own(pull(795), { listed: "0000000000000000000000000000000000000000" }).movement).toBe("true");
    expect(own(pull(795), { listed: "" }).movement).toBe("true");
    expect(own(pull(795), { github: "fails at the files" }).movement).toBe("true");
  });

  // The morning of 2026-12-13: each of these took master in, changed nothing the movement reads and ran its 14 parts.
  it.each<[string, number]>([
    ["41d, an iPhone job, 300 files past its green run", 795],
    ["Q7, the server, the website and shared files of its own", 812],
    ["a server test's fix", 810],
  ])("%s (#%i) leaves the movement's parts out", (_name, number) => {
    expect(pull(number).length).toBeGreaterThan(0);
    expect(own(pull(number))).toEqual({ movement: "false", askedGitHub: true });
  });

  it.each<[string, string[]]>([
    ["54m-i, the curls, having taken master in", pull(792)],
    ["41i, an iPhone job that changes what git ignores", pull(788)],
    ["41d with one movement file", [...pull(795), "packages/movement/src/movement/summary.ts"]],
    ["41d with one exercise's file", [...pull(795), "packages/movement/exercises/barbell_curl.json"]],
    ["41d with the pose's shared file", [...pull(795), "packages/shared/src/pose.ts"]],
    ["41d with a coach's clip", [...pull(795), "apps/mobile/assets/voice/breathe_out_0.m4a"]],
    ["41d with this checks file", [...pull(795), ".github/workflows/ci.yml"]],
    ["41d with a folder nobody has named", [...pull(795), "apps/watch/src/index.ts"]],
    ["41d with the package list", [...pull(795), "pnpm-lock.yaml"]],
    ["a movement file moved into the phone app, under both its names", ["apps/mobile/src/moved.ts", "packages/movement/src/moved.ts"]],
  ])("%s runs them", (_name, files) => {
    expect(own(files).movement).toBe("true");
  });

  it("every doubt runs them: GitHub's error, no files, a full list, no pull request, a push", () => {
    expect(own(pull(795), { github: "fails" })).toEqual({ movement: "true", askedGitHub: true });
    expect(own([]).movement).toBe("true");
    const many = (count: number): string[] => Array.from({ length: count }, (_, i) => `apps/web/src/page${String(i)}.jsx`);
    expect(own(many(2999)).movement).toBe("false");
    expect(own(many(3000)).movement).toBe("true");
    expect(own(pull(795), { pull: "" })).toEqual({ movement: "true", askedGitHub: false });
    expect(own(pull(795), { event: "push" })).toEqual({ movement: "true", askedGitHub: false });
  });

  it.each<[string, Lists]>([
    ["a bracket never closed in the never-read list", { neverReads: `${NEVER_READS}|^tools/(` }],
    ["a bracket never closed in the read list", { reads: `${READS}|(` }],
    ["an empty never-read list", { neverReads: "" }],
    ["an empty read list", { reads: "" }],
  ])("%s runs them", (_name, lists) => {
    expect(own(pull(795), { lists }).movement).toBe("true");
  });

  it("what the green run's distance already left out stays out, and GitHub is not asked", () => {
    expect(own(pull(792), { standing: "false" })).toEqual({ movement: "false", askedGitHub: false });
  });

  it("is asked for after the distance from the green run, and before the answer is written", () => {
    expect(CI).toMatch(/echo "no earlier green run that this commit grew from"\n {10}judge_own_files\n {10}echo "code=\$code" >> "\$GITHUB_OUTPUT"/);
    expect(CI).toContain('gh api --paginate "repos/$REPO/pulls/$PULL/files?per_page=100" --jq "$FILES_OF_PULL"');
    expect(CI).toContain('listed=$(gh api "repos/$REPO/pulls/$PULL" --jq .head.sha) || return 0');
    expect(CI).toMatch(/^ {10}PULL: \$\{\{ github\.event\.pull_request\.number \}\}$/m);
  });
});

describe.skipIf(!HAS_JQ)("the files `changes` takes from GitHub's reply", () => {
  it("a pull request's moved file is listed under both its names", () => {
    const reply = JSON.stringify([{ filename: "apps/web/src/moved.ts", previous_filename: "packages/movement/src/moved.ts", status: "renamed" }, { filename: "ROADMAP.md", status: "modified" }]);
    const run = spawnSync(BASH, ["-c", 'jq -r "$FILES_OF_PULL"'], { encoding: "utf8", input: reply, env: { ...process.env, FILES_OF_PULL: setting("FILES_OF_PULL") } });
    expect([run.status, run.stdout.trim().split(/\r?\n/)]).toEqual([0, ["apps/web/src/moved.ts", "packages/movement/src/moved.ts", "ROADMAP.md"]]);
  });
  it("a moved file is listed under both its names", () => {
    // GitHub's own reply for a commit that moved a file (1933b6b), its other fields left out.
    const reply = join(import.meta.dirname, "fixtures", "compareWithMovedFile.json");
    const run = spawnSync(BASH, ["-c", 'jq -r "$FILES_CHANGED" "$REPLY_FILE"'], { encoding: "utf8", env: { ...process.env, FILES_CHANGED: setting("FILES_CHANGED"), REPLY_FILE: reply } });
    const [status, count, ...files] = run.stdout.trim().split(/\r?\n/);
    expect([run.status, status, count]).toEqual([0, "ahead", "6"]);
    expect(files).toHaveLength(7);
    expect(files).toContain("apps/mobile/walk/flows/sign-in-email.yaml");
    expect(files).toContain("apps/mobile/walk/flows/sign-in.yaml");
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
