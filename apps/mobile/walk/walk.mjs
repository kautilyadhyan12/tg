// THE IPHONE WALK (ROADMAP Stage 5 41b-i). On GitHub's Mac, after the iPhone check has built the app, a made-up walker signs
// in on one pretend iPhone and every screen is pictured: Get started, Before you start, setup, the five tabs and the pages
// each opens. Maestro presses the buttons (flows/); between its parts the walk's own server makes what a member never makes
// by hand (apps/api/tools/iphone-walk.ts): a business the walker trains at, a workout of yesterday's. The screens after
// setup are small parts of their own (flows/screens), run by one start of Maestro: one that fails never stops the next.
//
// The repository is public, so the pictures and every line kept are published: the walker is made up, the server lives and
// dies on that Mac, and the sign-in code is masked in GitHub's log (iphone.yml), typed in a part of its own that takes no
// picture and whose record is never kept. Before the pictures are handed over, any kept text holding the
// code is taken out and the walk fails.
//
// From the repository's root, on the Mac: node apps/mobile/walk/walk.mjs
// Needs DEVICE, APP_ID, PICS, WALK_EMAIL and WALK_CODE, and the walk server's own DATABASE_URL, JWT_SECRET, WEB_ORIGIN, PORT.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");

/** A picture the walk took itself: two digits, a dash, then its name ("05-date-of-birth-wheels.png"). Maestro's own pictures
 *  of a failure are named otherwise. */
export const isWalkPicture = (file) => /^\d{2}-[a-z0-9-]+\.png$/.test(basename(file));

/** Pictures a walk takes only when the app asks: never missed when absent. */
const ASKED_ONLY = new Set([
  "02-email-return-key-did-nothing",
  "15-setup-your-gym",
  "19-notifications-ask",
  "33-apple-health-first-ask",
  "33-workout-asks-training",
  "33-workout-asks-training-answered",
  "34-workout-asks-equipment",
  "34-workout-asks-equipment-answered",
  "41-food-asks",
  "41-food-asks-answered",
  "63-try-camera-first",
  "64-link-asks",
]);

/** What each shared part pictures, from the NAME it is handed (flows/tab.yaml, page.yaml, long-page.yaml). */
const PART_PICTURES = {
  "tab.yaml": ["", "-lower", "-lowest"],
  "page.yaml": ["", "-lower"],
  "long-page.yaml": ["", "-2", "-3", "-4", "-5"],
};

/** Every picture the flows name, by their own words: each `takeScreenshot: 05-name` and each shared part's NAME. A page the
 *  walk could not open is pictured under no name, so it is missing from what was taken. */
export function expectedPictures(flows) {
  const names = new Set();
  for (const text of flows) {
    for (const m of text.matchAll(/takeScreenshot: (\d{2}-[a-z0-9-]+)\s*$/gm)) names.add(m[1]);
    for (const m of text.matchAll(/file: (?:\.\.\/)?([a-z-]+\.yaml),[^\n]*NAME: (\d{2}-[a-z0-9-]+)/g)) {
      for (const end of PART_PICTURES[m[1]] ?? [""]) names.add(`${m[2]}${end}`);
    }
  }
  return [...names].filter((name) => !ASKED_ONLY.has(name)).sort();
}

/** Kept files read as text, to be searched for the code before they are handed over. */
const TEXT = new Set([".json", ".txt", ".log", ".xml", ".yaml", ".yml", ".html", ".md", ".ips", ""]);

/** Every file under `folder`, deepest included. */
export function filesUnder(folder) {
  const found = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found;
}

/** The code as it would be written down: six digits standing alone, never six inside a longer number, a hex address or a time's
 *  part of a second ("07:15:42.964434"), which a log holds by the hundred thousand. */
const written = (code) => new RegExp(`(?<![0-9A-Za-z.:_])${code}(?![0-9A-Za-z])`);

/** The kept text files that hold the code. An empty code is a mistake of the caller, never "none". */
export function holdingTheCode(folder, code) {
  if (!/^\d{6}$/.test(code)) throw new Error("The walk's code is six digits.");
  const pattern = written(code);
  return filesUnder(folder).filter((file) => TEXT.has(extname(file).toLowerCase()) && pattern.test(readFileSync(file, "latin1")));
}

/** A failed part's own words with the code put out of sight, for the part whose record is never kept. */
export function withoutTheCode(text, code) {
  if (!/^\d{6}$/.test(code)) throw new Error("The walk's code is six digits.");
  return text.replace(new RegExp(written(code).source, "g"), "******");
}

function need(name) {
  const value = process.env[name];
  if (value === undefined || value === "") throw new Error(`walk.mjs needs ${name}.`);
  return value;
}

function walk() {
  const device = need("DEVICE");
  const appId = need("APP_ID");
  const pics = need("PICS");
  const email = need("WALK_EMAIL");
  const code = need("WALK_CODE");
  const record = join(pics, "record");
  mkdirSync(record, { recursive: true });
  const unkept = mkdtempSync(join(tmpdir(), "walk-"));
  const said = [];
  const say = (line) => {
    said.push(line);
    console.log(line);
  };

  let installed = false;
  /** What Maestro leaves running after a part: Xcode's runner of its helper, which, once the next part cuts the helper
   *  off, gathers a whole diagnostic report of the pretend iPhone for up to ten minutes. Several at once held GitHub's
   *  3-core Mac so busy that the walk's server took over 15 s to answer and the app gave up (the line, 2026-12-09). */
  const stopLeftovers = () => {
    spawnSync("pkill", ["-KILL", "-f", "xcodebuild test-without-building"]);
    spawnSync("pkill", ["-KILL", "-f", "simctl diagnose"]);
  };

  /** One part of the walk (a flow, or a folder of flows run in its config's order), Maestro pressing the buttons; its
   *  pictures go to PICS, its own record to PICS/record unless `keep` is false (the part that types the code, whose record
   *  could hold it). True when every step it must do was done. */
  const part = (flow, keep, env = {}) => {
    const out = join(keep ? record : unkept, flow.replace(/\.yaml$/, ""));
    mkdirSync(out, { recursive: true });
    const vars = { APP_ID: appId, ...env };
    // Maestro's helper inside the pretend iPhone is installed by the first part and kept: installing it again took 30 to 50
    // s a part on GitHub's Mac (measured on the line, 2026-12-09).
    const args = ["--device", device, "test", ...(installed ? ["--no-reinstall-driver"] : []), "--test-output-dir", out, "--debug-output", out];
    for (const [key, value] of Object.entries(vars)) args.push("--env", `${key}=${value}`);
    args.push(join(here, "flows", flow));
    const started = Date.now();
    // bin/xcrun first: Maestro's live copy of the pretend iPhone's whole log, deleted unread below, is never made.
    // 50 minutes a part: the screen parts took 1,511 s on the large iPhone once Try the camera was among them (run
    // 49283014565), past the 25 minutes before; on iOS 27 the Duo's took about 1,730 s to reach its last two (run 49513548482,
    // 41j-i). With sign-in and setup (about 15 minutes) still inside the walk's 80.
    const options = { cwd: out, stdio: "inherit", timeout: 50 * 60_000, env: { ...process.env, PATH: `${join(here, "bin")}:${process.env["PATH"] ?? ""}` } };
    let run = spawnSync("maestro", args, options);
    // Maestro's helper inside the pretend iPhone did not start (no step was run, so it has no log of steps): once more,
    // as the busy Mac of the walk's eighth run needed. A part that ran any step is never run twice.
    if (run.status !== 0 && !filesUnder(out).some((f) => basename(f) === "maestro.log")) {
      say(`Maestro's helper did not start for ${flow}: once more.`);
      run = spawnSync("maestro", args, options);
    }
    if (run.status === 0 || filesUnder(out).some((f) => basename(f) === "maestro.log")) installed = true;
    stopLeftovers();
    // The whole pretend iPhone's log, every process's: never the walk's, and tens of megabytes a part.
    for (const file of filesUnder(out).filter((f) => basename(f) === "device-simulator.log")) rmSync(file, { force: true });
    for (const file of filesUnder(out).filter(isWalkPicture)) {
      copyFileSync(file, join(pics, basename(file)));
      // Maestro's own copy, once the walk has it: the download holds each picture once.
      if (basename(dirname(file)) === "takeScreenshot") rmSync(file, { force: true });
    }
    const ok = run.status === 0;
    if (!ok && !keep) {
      // What Maestro said it did, the code put out of sight; never its pictures or its reading of the screen.
      const said = join(record, `${flow.replace(/\.yaml$/, "")}-failed`);
      mkdirSync(said, { recursive: true });
      for (const file of filesUnder(out).filter((f) => ["maestro.log", "commands.json"].includes(basename(f)))) {
        writeFileSync(join(said, basename(file)), withoutTheCode(readFileSync(file, "utf8"), vars.CODE ?? ""));
      }
    }
    say(`${ok ? "done" : "NOT DONE"}  ${flow}  (${String(Math.round((Date.now() - started) / 1000))} s)`);
    return ok;
  };

  /** The walk's server, told one thing as the walker (apps/api/tools/iphone-walk.ts). */
  const server = (step) => {
    const run = spawnSync("pnpm", ["--filter", "api", "exec", "node", "--import", "tsx", "tools/iphone-walk.ts", step, email], {
      cwd: repo,
      encoding: "utf8",
    });
    if (run.status !== 0) {
      say(`NOT DONE  the server's ${step}: ${(run.stderr.match(/Error: .*/) ?? ["no error line"])[0]}`);
      return null;
    }
    return run.stdout;
  };
  const state = () => {
    const line = (server("state") ?? "").split("\n").find((l) => l.startsWith("{"));
    return line === undefined ? { started: false, setUp: false } : JSON.parse(line);
  };

  let failed = false;
  // The code is typed in a part of its own, whose record is never kept.
  if (!part("sign-in-email.yaml", true, { EMAIL: email }) || !part("sign-in-code.yaml", false, { CODE: code })) {
    failed = true;
    say("The walker could not sign in: nothing after it was walked.");
  } else {
    if (!part("before-you-start.yaml", true) || !state().started) {
      failed = true;
      if (server("start") !== null) say("Before you start was finished through the server.");
    }
    if (!part("setup.yaml", true) || !state().setUp) {
      failed = true;
      // The walk is red already; the server answers in the person's place only so that the tabs can still be pictured.
      if (server("answers") !== null && server("finish") !== null) say("Setup was finished through the server.");
    }
    if (server("gym") === null) failed = true;
    // Apple Health (41f-i): the walk's own helper saves a watch's workouts into this pretend iPhone's Apple Health, for
    // the screens' part 33 to bring in. Never KWAZO; built here, on the Mac, for the pretend iPhone alone.
    if (!healthSeed(device, unkept, say) || !part("health-seed.yaml", true)) failed = true;
    if (!cameraClip(device, appId, say)) failed = true;
    if (!part("screens", true)) failed = true;
  }
  rmSync(unkept, { recursive: true, force: true });

  // The app's own lines from the walk, searched for the code below with everything else kept.
  const executable = process.env["EXECUTABLE"];
  if (executable !== undefined && executable !== "") {
    const log = spawnSync("xcrun", ["simctl", "spawn", device, "log", "show", "--last", "60m", "--style", "compact", "--predicate", `process == "${executable}"`], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    });
    writeFileSync(join(record, "app.log"), log.stdout ?? "");
  }

  const pictures = readdirSync(pics).filter(isWalkPicture).sort();
  say(`${String(pictures.length)} pictures: ${pictures.join(", ")}`);
  const flows = filesUnder(join(here, "flows"))
    .filter((file) => extname(file) === ".yaml")
    .map((file) => readFileSync(file, "utf8"));
  const missed = expectedPictures(flows).filter((name) => !pictures.includes(`${name}.png`));
  if (missed.length > 0) {
    failed = true;
    say(`${String(missed.length)} pictures missed, each a screen the walk did not reach: ${missed.join(", ")}`);
  }
  const leaked = holdingTheCode(pics, code);
  for (const file of leaked) rmSync(file, { force: true });
  if (leaked.length > 0) {
    failed = true;
    say(`${String(leaked.length)} kept files held the sign-in code and were taken out of the download.`);
  }
  writeFileSync(join(pics, "walk.txt"), `${said.join("\n")}\n`);
  return failed ? 1 : 0;
}

/** The walk's Apple Health helper (walk/health-seed), its two copies built and put on the pretend iPhone; false, said,
 *  where they were not. */
function healthSeed(device, folder, say) {
  const apps = join(folder, "health-seed");
  const built = spawnSync("bash", [join(here, "health-seed", "build.sh"), apps], { encoding: "utf8" });
  const installed =
    built.status === 0 &&
    ["HealthSeed.app", "HealthOther.app"].every((app) => spawnSync("xcrun", ["simctl", "install", device, join(apps, app)], { encoding: "utf8" }).status === 0);
  if (!installed) say(`NOT DONE  the Apple Health helper: ${(built.stderr ?? "").split("\n").filter((l) => l.includes("error")).slice(0, 3).join(" | ") || "not installed"}`);
  return installed;
}

/** The clip that stands in for the selfie camera in this build (41g: Apple's simulator has no camera;
 *  modules/pose-camera/ios/Trial), for part 63's Try the camera: put in the app's own Documents after sign-in, which starts
 *  the app with its files cleared (flows/sign-in-email.yaml). False, said, where it could not be. */
function cameraClip(device, appId, say) {
  const found = spawnSync("xcrun", ["simctl", "get_app_container", device, appId, "data"], { encoding: "utf8" });
  const folder = found.status === 0 ? found.stdout.trim() : "";
  if (folder === "") {
    say("NOT DONE  the camera's clip: the app's own folder was not found");
    return false;
  }
  mkdirSync(join(folder, "Documents"), { recursive: true });
  copyFileSync(join(repo, "apps", "mobile", "test", "fixtures", "pose-trial", "clip.mp4"), join(folder, "Documents", "camera-clip.mp4"));
  return true;
}

/** The last look before the kept folder is published, in every run, a line's and a failed walk's too, and after the
 *  crash reports are copied in: any kept text holding the code is taken out, and the step fails.
 *  node apps/mobile/walk/walk.mjs kept */
function kept() {
  const pics = need("PICS");
  if (!existsSync(pics)) return 0;
  const leaked = holdingTheCode(pics, need("WALK_CODE"));
  for (const file of leaked) rmSync(file, { force: true });
  if (leaked.length === 0) {
    console.log("No kept file holds the sign-in code.");
    return 0;
  }
  console.log(`${String(leaked.length)} kept files held the sign-in code and were taken out of the download.`);
  return 1;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(process.argv[2] === "kept" ? kept() : walk());
}
