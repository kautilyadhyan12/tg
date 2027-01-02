import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { configFor, copyFor } from "../app.config";
import { walksAfter } from "../walk/afterMerge.mjs";
import { expectedPictures, filesUnder, holdingTheCode, isWalkPicture, withoutTheCode } from "../walk/walk.mjs";

// The iPhone walk (ROADMAP Stage 5 41b-i): GitHub's Mac signs a made-up walker in on four pretend iPhones and pictures every
// screen. The repository is public, so the pictures and every line kept are published: a sign-in code must never be in one.

const repo = join(__dirname, "..", "..", "..");
const text = (...path: string[]): string => readFileSync(join(repo, ...path), "utf8").replace(/\r\n/g, "\n");
const workflow = text(".github", "workflows", "iphone.yml");
const walk = text("apps", "mobile", "walk", "walk.mjs");
/** Every picture the walk took on iOS 26 (41b-iii's last walk there, run 49552114404), by its flows' own names, one a line. */
const ON_IOS_26 = text("apps", "mobile", "test", "fixtures", "walk-pictures-ios26.txt").trim().split("\n");
const askForCode = text("apps", "mobile", "walk", "flows", "sign-in-email.yaml");
const typeCode = text("apps", "mobile", "walk", "flows", "sign-in-code.yaml");
const tool = text("apps", "api", "tools", "iphone-walk.ts");
const line = text("apps", "mobile", "walk", "line.sh");
const iphones = JSON.parse(text("apps", "mobile", "walk", "iphones.json")) as { key: string; shape: string; runner: string; devices: string; text: string; owed: string }[];
/** The pictures taken only when the app asks, as they were on iOS 26. */
const ASKED_ONLY_ON_IOS_26 = [
  "02-email-return-key-did-nothing", "15-setup-your-gym", "19-notifications-ask", "33-workout-asks-training", "33-workout-asks-training-answered",
  "34-workout-asks-equipment", "34-workout-asks-equipment-answered", "41-food-asks", "41-food-asks-answered", "63-try-camera-first", "64-link-asks",
];
const screens = ["20-dashboard", "21-share", "30-workout", "31-my-workout", "32-running", "33-apple-health", "34-form-report", "35-exercise-start", "40-food", "50-gym", "52-gym-pages", "60-me", "61-me-pages", "63-try-camera", "64-link"];
const code = (yaml: string): string =>
  yaml
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
/** The walk job of the workflow: from its own key to the end. */
const walkJob = code(workflow).slice(code(workflow).indexOf("\n  walk:\n"));

describe("the walk's sign-in code never reaches the public download (the worst thing)", () => {
  it("is made for each run and masked in GitHub's log before anything else is done with it", () => {
    const keys = /- name: the walk's own keys\n\s+run: \|\n([\s\S]*?)\n\n/.exec(walkJob)?.[1] ?? "";
    const lines = keys.split("\n").map((line) => line.trim());
    expect(lines.indexOf('echo "::add-mask::$code"')).toBeGreaterThan(lines.findIndex((line) => line.startsWith("code=$((")));
    expect(lines.indexOf('echo "::add-mask::$code"')).toBeLessThan(lines.indexOf('echo "WALK_CODE=$code" >> "$GITHUB_ENV"'));
    expect(lines.indexOf('echo "::add-mask::$secret"')).toBeLessThan(lines.indexOf('echo "JWT_SECRET=$secret" >> "$GITHUB_ENV"'));
    expect(keys).toContain("/dev/urandom");
  });

  it("is never printed, and reaches only the walk's own server and the walk", () => {
    expect(code(workflow)).not.toMatch(/\$\{?(WALK_CODE|JWT_SECRET|REVIEW_CODE)\}?"?\s*$|echo[^\n]*\$\{?(WALK_CODE|JWT_SECRET|REVIEW_CODE)/m);
    const echoed = walkJob.split("\n").filter((line) => /echo[^\n]*\$\{?(code|secret)\b/.test(line)).map((line) => line.trim());
    expect(echoed).toEqual([
      'echo "::add-mask::$secret"',
      'echo "::add-mask::$code"',
      'echo "JWT_SECRET=$secret" >> "$GITHUB_ENV"',
      'echo "WALK_CODE=$code" >> "$GITHUB_ENV"',
    ]);
    expect([...walkJob.matchAll(/\$WALK_CODE/g)]).toHaveLength(1);
    expect(walkJob).toContain('REVIEW_EMAIL="$WALK_EMAIL" REVIEW_CODE="$WALK_CODE" nohup node --import tsx tools/local-api.ts > "$RUNNER_TEMP/api.log"');
    // The server's log, which names the walker and its sign-in, stays on the Mac.
    expect(walkJob).not.toMatch(/api\.log"? "?\$PICS|cp [^\n]*api\.log/);
  });

  it("is typed in a part of its own that takes no picture, after the part that asked for it", () => {
    expect(code(typeCode)).toContain("- inputText: ${CODE}");
    expect(code(typeCode)).not.toContain("takeScreenshot");
    expect(code(askForCode)).not.toContain("CODE");
  });

  it("is in no kept record of the sign-in part, and the walk fails if any kept file holds it", () => {
    expect(walk).toContain('part("sign-in-email.yaml", true, { EMAIL: email }) || !part("sign-in-code.yaml", false, { CODE: code })');
    expect([...walk.matchAll(/CODE: code/g)]).toHaveLength(1);
    expect(walk).toContain("const leaked = holdingTheCode(pics, code);");
    expect(walkJob).toMatch(/name: iphone-walk-\$\{\{ matrix\.key \}\}\n\s+path: iphone-walk\//);
  });

  // Round one, L1: a line never runs the walk, and the crash reports are copied in after the walk has searched.
  it("is searched for in the kept folder in every run, a line's too, after the crash reports and just before it is published", () => {
    const steps = walkJob.split("\n      - ").map((step) => step.split("\n")[0] ?? "");
    const search = steps.indexOf("name: no kept file holds the walk's code");
    expect(search).toBeGreaterThan(steps.indexOf("name: the app's own crash reports"));
    expect(steps[search + 1]).toBe("name: keep the pictures");
    expect(walkJob).toContain("if: ${{ always() && env.WALK_CODE != '' }}\n        run: node apps/mobile/walk/walk.mjs kept");
    expect(walk).toContain('process.exit(process.argv[2] === "kept" ? kept() : walk());');
    const kept = mkdtempSync(join(tmpdir(), "walk-kept-"));
    writeFileSync(join(kept, "Feature2-2026-12-09.ips"), '{"note":"typed 482913 here"}');
    writeFileSync(join(kept, "20-dashboard.png"), "482913");
    expect(holdingTheCode(kept, "482913").map((file) => file.slice(kept.length + 1))).toEqual(["Feature2-2026-12-09.ips"]);
    rmSync(kept, { recursive: true, force: true });
  });

  const folder = mkdtempSync(join(tmpdir(), "walk-test-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it("finds the code in any kept text, however deep, and nowhere else", () => {
    mkdirSync(join(folder, "record", "tabs"), { recursive: true });
    writeFileSync(join(folder, "walk.txt"), "done  tabs.yaml\n");
    writeFileSync(join(folder, "record", "tabs", "commands-(tabs.yaml).json"), '{"inputText":"public 482913 typed"}');
    writeFileSync(join(folder, "record", "tabs", "maestro.log"), "Input text 482913\n");
    writeFileSync(join(folder, "record", "tabs", "20-dashboard.png"), "482913");
    const found = holdingTheCode(folder, "482913").map((file) => file.slice(folder.length + 1).replace(/\\/g, "/"));
    expect(found.sort()).toEqual(["record/tabs/commands-(tabs.yaml).json", "record/tabs/maestro.log"]);
    expect(holdingTheCode(folder, "777777")).toEqual([]);
  });

  it("refuses to search for a code that is not six digits, rather than find nothing", () => {
    expect(() => holdingTheCode(folder, "")).toThrow(/six digits/);
    expect(() => holdingTheCode(folder, "48291")).toThrow(/six digits/);
    expect(() => withoutTheCode("x", "")).toThrow(/six digits/);
  });

  // A simulator's log holds a time to the millionth of a second on every line: 262,602 different six-digit runs in one
  // part's log of the walk's third run, so a code matched anywhere inside a number was found by chance in two of four walks.
  it("finds the code as it is written down, never as the end of a longer number or a time's part of a second", () => {
    const written = mkdtempSync(join(tmpdir(), "walk-written-"));
    writeFileSync(join(written, "a.log"), "2026-12-09 07:15:42.482913+0000 SpringBoard[3734]: 1482913 at 0x482913\n");
    writeFileSync(join(written, "b.log"), 'text: "482913"\n');
    writeFileSync(join(written, "c.log"), "Input text 482913\n");
    writeFileSync(join(written, "d.log"), "code=482913&x\n");
    const found = holdingTheCode(written, "482913").map((file) => file.slice(written.length + 1));
    rmSync(written, { recursive: true, force: true });
    expect(found.sort()).toEqual(["b.log", "c.log", "d.log"]);
  });

  it("puts the code out of sight in a failed part's own words, and leaves every other number as it was", () => {
    expect(withoutTheCode('07:15:42.482913 Input text 482913, "482913" again; 1482913', "482913")).toBe(
      '07:15:42.482913 Input text ******, "******" again; 1482913',
    );
  });
});

describe("a screen the walk did not reach is named, never pictured under its name", () => {
  // The walk's third run pictured the Gym tab seven times under seven pages' names, green, its presses being optional.
  const flows = ["tab.yaml", "page.yaml", "long-page.yaml", "setup.yaml", ...screens.map((name) => `screens/${name}.yaml`)].map((name) =>
    text("apps", "mobile", "walk", "flows", name),
  );

  it("expects every page's pictures by the name its part is handed", () => {
    const expected = expectedPictures(flows);
    expect(expected).toEqual(expect.arrayContaining(["53-gym-classes", "53-gym-classes-lower", "20-dashboard-lowest", "65-me-settings-5"]));
    expect(expected).toEqual(expect.arrayContaining(["10-setup-about-answered", "12-setup-health-answered", "14-setup-all-set"]));
    // Asked only when the app asks: never missed when absent.
    expect(expected).not.toContain("19-notifications-ask");
    // The weight's keypad inside Log measurements' box, with Done over it, and once Done has put it away (41b-ii).
    expect(expected).toEqual(expect.arrayContaining(["62-me-body-keypad", "62-me-body-keypad-closed"]));
  });

  // Kd, 2026-12-10: the walk visits and pictures, and does none of the member's tasks; Log measurements is opened and left.
  it("opens Log measurements and pictures its weight's keypad, saving nothing, last of its part", () => {
    const steps = code(text("apps", "mobile", "walk", "flows", "screens", "61-me-pages.yaml"));
    const keypad = steps.slice(steps.indexOf('- tapOn: "Log measurements"'));
    expect(keypad).not.toMatch(/Save|inputText/);
    expect(keypad).toContain('- tapOn: "Close the keyboard"');
    expect(steps.indexOf('- tapOn: "Log measurements"')).toBeGreaterThan(steps.indexOf("65-me-settings"));
  });

  // Round one, H1: a tab still loading draws neither the page's button nor the word it is said to cover, so "a word is
  // gone" alone pictured the tab under a page's name. The opened page's own Back or Close must be on the screen as well.
  it("pictures a page only once it has opened: its own Back or Close shows and it covers the tab, after the tab has loaded", () => {
    for (const part of ["page.yaml", "long-page.yaml"]) {
      const steps = code(text("apps", "mobile", "walk", "flows", part));
      const open = steps.indexOf("text: ${OPEN}");
      const gate = steps.indexOf('    when:\n      visible: "Back|Close"\n      notVisible: ${HIDES}\n    commands:');
      expect(steps.indexOf("- runFlow: loaded.yaml")).toBeGreaterThan(steps.indexOf("id: ${'tab-' + TAB}"));
      expect(steps.indexOf("- runFlow: loaded.yaml")).toBeLessThan(open);
      expect(gate).toBeGreaterThan(open);
      // Every picture is inside the gate: none before it, and the gate's commands run to the part's last picture.
      expect(steps.indexOf("takeScreenshot")).toBeGreaterThan(gate);
      expect(steps.slice(0, gate)).toContain('- extendedWaitUntil:\n    visible: "Back|Close"');
      for (const line of steps.slice(gate).split("\n").filter((l) => l.includes("takeScreenshot"))) expect(line.startsWith("      - ")).toBe(true);
    }
    // No tab draws a Back or a Close of its own for the gate to mistake: a tab's page is left by neither.
    expect(code(text("apps", "mobile", "walk", "flows", "tab.yaml"))).not.toMatch(/Back|Close/);
    for (const screen of flows.slice(4)) expect(code(screen)).not.toMatch(/file: (\.\.\/)?(page|long-page)\.yaml(?![^\n]*HIDES)/);
  });

  it("answers setup by hand, never through the server before its screens", () => {
    expect(code(flows[3] ?? "")).toContain('- tapOn: "Lose weight"');
    // No box to tick since 43b: Start on You're all set finishes setup.
    expect(code(flows[3] ?? "")).not.toContain("I have read and understood this");
    expect(code(flows[3] ?? "")).toContain('- tapOn: "Start"');
    const order = [...walk.matchAll(/part\("([a-z-]+)\.yaml"|server\("([a-z]+)"\)/g)].map((m) => m[1] ?? m[2]);
    expect(order.indexOf("answers")).toBeGreaterThan(order.indexOf("setup"));
  });
});

describe("what the walk keeps and talks to", () => {
  // A part ends inside the walk, and the walk inside its job with the room to keep its pictures: a part cut off by its own
  // limit leaves its last picture half taken (the large iPhone, run 49283014565, 1,511 s against 25 minutes), and a walk the
  // job's limit cuts off leaves its pictures unkept. On iOS 27 (41j-i, run 49513548482) the Duo took 19 min 52 s to get ready,
  // its screens about 1,730 s, and keeping its pictures after the walk 2 min 44 s; sign-in and setup take about 15 minutes.
  it("ends a part inside the walk, and the walk inside its job with 20 minutes to get ready and 5 to keep the pictures", () => {
    const part = Number(/timeout: (\d+) \* 60_000/.exec(walk)?.[1]);
    const walkStep = Number(/- name: the walk\n {8}if: env\.LINE != 'true'\n {8}timeout-minutes: \$\{\{ matrix\.owed != '' && 25 \|\| (\d+) \}\}/.exec(walkJob)?.[1]);
    const job = Number(/timeout-minutes: \$\{\{ inputs\.what == 'line' && 200 \|\| (\d+) \}\}/.exec(walkJob)?.[1]);
    expect([part, walkStep, job].every(Number.isInteger)).toBe(true);
    expect(part * 60).toBeGreaterThanOrEqual(1_730 + 5 * 60);
    expect(walkStep).toBeGreaterThanOrEqual(part + 15);
    expect(job).toBeGreaterThanOrEqual(walkStep + 20 + 5);
  });

  it("keeps its own pictures by their two digits, never Maestro's pictures of a failure", () => {
    expect(isWalkPicture("/x/05-date-of-birth-wheels.png")).toBe(true);
    expect(isWalkPicture("12-setup-back-3.png")).toBe(true);
    expect(isWalkPicture("screenshot-❌-1796794580757-(tabs.yaml).png")).toBe(false);
    expect(isWalkPicture("05-date-of-birth-wheels.json")).toBe(false);
  });

  it("signs in a made-up walker on a server made on that Mac, never one off it", () => {
    expect(walkJob).toContain("WALK_EMAIL: walker@example.com");
    expect(walkJob).toContain("DATABASE_URL: postgres://aihg@localhost:5433/aihg_walk");
    expect(tool).toContain('if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {');
  });

  it("installs Maestro's helper once, and stops what Maestro leaves running after every part", () => {
    expect(walk).toContain('...(installed ? ["--no-reinstall-driver"] : [])');
    const part = walk.slice(walk.indexOf("const part = "), walk.indexOf("/** The walk's server"));
    expect(part.indexOf("stopLeftovers();")).toBeGreaterThan(part.indexOf("spawnSync(\"maestro\""));
    expect(walk).toContain('spawnSync("pkill", ["-KILL", "-f", "xcodebuild test-without-building"]);');
    expect(walk).toContain('spawnSync("pkill", ["-KILL", "-f", "simctl diagnose"]);');
  });

  it("spares the Mac Maestro's live copy of the iPhone's whole log, and hands every other request to Apple's xcrun", () => {
    const stand = text("apps", "mobile", "walk", "bin", "xcrun");
    expect(stand).toContain('if [ "${1:-}" = simctl ] && [ "${2:-}" = spawn ] && [ "${4:-}" = log ] && [ "${5:-}" = stream ]; then');
    expect(stand.trimEnd().endsWith('exec /usr/bin/xcrun "$@"')).toBe(true);
    expect(walk).toContain('PATH: `${join(here, "bin")}:${process.env["PATH"] ?? ""}`');
    expect([...walk.matchAll(/spawnSync\("maestro", args, options\)/g)]).toHaveLength(2);
  });

  // The line, 2026-12-09, the small iPhone: Maestro's Enter pressed nothing, the keyboard stayed over the tabs, a press
  // meant for a tab landed on its Dictate key, and the iPhone's "Enable Dictation?" then covered every screen.
  it("puts a keyboard away by its own return key and answers the iPhone's own question, before any tab or page is pressed", () => {
    const asks = code(text("apps", "mobile", "walk", "flows", "iphone-asks.yaml"));
    expect(asks).toContain('      visible: "Enable Dictation.*"\n    commands:\n      - tapOn: "Not Now"');
    // Pressed only where the keyboard has a return key: the sign-in code's number pad has none (run 48378751848).
    expect(asks).toContain('      visible: "return"\n    commands:\n      - tapOn: "return"');
    expect(code(text("apps", "mobile", "walk", "flows", "leave.yaml"))).toMatch(/---\n- runFlow: iphone-asks\.yaml\n- repeat:/);
    const search = code(text("apps", "mobile", "walk", "flows", "screens", "30-workout.yaml"));
    expect(search.indexOf("- runFlow: ../iphone-asks.yaml")).toBeGreaterThan(search.indexOf("takeScreenshot: 30-workout-search-keyboard"));
    // No part trusts Maestro's own Enter to put a keyboard away.
    for (const flow of ["sign-in-email.yaml", "sign-in-code.yaml", "before-you-start.yaml", "setup.yaml", ...screens.map((name) => `screens/${name}.yaml`)]) {
      const steps = code(text("apps", "mobile", "walk", "flows", flow));
      if (flow !== "sign-in-email.yaml") expect(steps).not.toContain("pressKey: Enter");
    }
  });

  it("waits for a tab as a person does, and presses its own Try again when a box could not load", () => {
    const loaded = code(text("apps", "mobile", "walk", "flows", "loaded.yaml"));
    expect(loaded).toContain('visible: ".*couldn.t load.*"');
    expect(loaded).toContain('- tapOn: "Try again"');
    const tab = code(text("apps", "mobile", "walk", "flows", "tab.yaml"));
    expect(tab.indexOf("- runFlow: loaded.yaml")).toBeLessThan(tab.indexOf("takeScreenshot"));
  });

  it("runs Maestro pinned to a version checked by its SHA-256 before it runs", () => {
    expect(walkJob).toContain('curl -sSfL -o "$zip" "https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.12.1/maestro.zip"');
    expect(walkJob).toContain('echo "54dbb0716425626604973cbb374c585ca30272375d9ce15177a1152765ddd9d7  $zip" | shasum -a 256 -c -');
  });

  // 41j-i: the app is built with Xcode 27 (iOS 27's tools, which alone fill the opened Duo), and every pretend iPhone walks it
  // on iOS 27, the Duo among them, none owed: 41b-iii's walk on iOS 26 for three of them is over.
  it("builds on GitHub's Mac with Xcode 27, and walks all four iPhones on iOS 27, none owed", () => {
    expect(code(workflow)).toContain("  iphone:\n    name: the iPhone app builds and opens\n    runs-on: xcode-27\n");
    expect(Object.fromEntries(iphones.map((iphone) => [iphone.key, iphone.runner]))).toEqual({
      small: "xcode-27",
      large: "xcode-27",
      "larger-text": "xcode-27",
      duo: "xcode-27",
    });
    expect(iphones.filter((iphone) => iphone.owed !== "").map((iphone) => iphone.key)).toEqual([]);
  });

  // The worst this job could do (41j-i): a walk made green on iOS 27 by leaving a screen out. Every picture the walk took on
  // iOS 26 (master at 41b-iii, 84) is still asked of every iPhone, and none was moved to the pictures taken only when asked.
  it("asks every iPhone for every one of the 84 pictures the walk took on iOS 26, and leaves none out on any iPhone", () => {
    const all = filesUnder(join(repo, "apps", "mobile", "walk", "flows"))
      .filter((file) => file.endsWith(".yaml"))
      .map((file) => readFileSync(file, "utf8"));
    expect(ON_IOS_26).toHaveLength(84);
    // Setup's six screens and its finished page became four in 43b (Kd, 2026-12-20): their pictures are the four's, and only those.
    const SETUP_BEFORE_43B = ON_IOS_26.filter((name) => /^1[0-7]-setup-/.test(name) && name !== "15-setup-your-gym");
    expect(SETUP_BEFORE_43B).toHaveLength(13);
    const SETUP_43B = ["10-setup-about", "10-setup-about-answered", "11-setup-week", "11-setup-week-answered", "12-setup-health", "12-setup-health-answered", "14-setup-all-set", "14-setup-all-set-lower"];
    expect(expectedPictures(all)).toEqual(expect.arrayContaining([...ON_IOS_26.filter((name) => !SETUP_BEFORE_43B.includes(name)), ...SETUP_43B]));
    // One more since 41k-ii, a new picture and never one of iOS 26's moved there: what is on the screen when Apple's box is
    // not read the first time KWAZO asks for it (screens/33-apple-health.yaml).
    const FIRST_ASK = "33-apple-health-first-ask";
    expect(ON_IOS_26).not.toContain(FIRST_ASK);
    expect(walk.slice(walk.indexOf("const ASKED_ONLY"), walk.indexOf("]);", walk.indexOf("const ASKED_ONLY"))).match(/"[0-9a-z-]+"/g)).toEqual(
      [...ASKED_ONLY_ON_IOS_26, FIRST_ASK].sort().map((name) => `"${name}"`),
    );
    // No part is skipped or shortened for one iPhone: a flow never asks which iPhone, which iOS or what size it runs on.
    for (const flow of all) expect(code(flow)).not.toMatch(/Duo|iOS ?2[67]|platform:|maestro\.platform|DEVICE|SHAPE|TEXT_SIZE/);
  });

  it("walks a small iPhone, a large one, larger text and the iPhone Duo, each on its own Mac", () => {
    expect(iphones.map((iphone) => iphone.shape)).toEqual(["a small iPhone", "a large iPhone", "larger text", "the iPhone Duo"]);
    // The top of the phone's own Text Size slider, a size people use: never the accessibility sizes above it, where the
    // walk spent its time on Apple's own boxes (Kd, 2026-12-27, rulings/2026-12-27-41k-ii.md).
    const larger = iphones.find((iphone) => iphone.key === "larger-text")?.text ?? "";
    expect(larger).toBe("extra-extra-extra-large");
    expect(iphones.find((iphone) => iphone.key === "duo")?.devices).toBe("iPhone Duo");
    expect(walkJob).toContain("include: ${{ fromJSON(needs.iphone.outputs.iphones) }}");
    // Three Macs at a time: the account has five, and every other folder's iPhone check needs one. Four at once lost the
    // fourth walk to "not acquired" (41k-ii, run 52071860394).
    expect(walkJob).toContain("      fail-fast: false\n      max-parallel: 3\n");
    // An iPhone marked owed is walked and pictured, named as owed, its red not the run's (none is since 41j-i).
    expect(workflow).toContain("continue-on-error: ${{ matrix.owed != '' }}");
    expect(workflow).toContain("${{ matrix.owed != '' && ' (owed)' || '' }}");
    expect(code(workflow)).toContain(
      `list=$(jq -c --arg only "$ONLY" '($only | split(",")) as $keys | map(select($only == "" or (.key as $k | any($keys[]; . == $k))))' "$all")`,
    );
    // The walk ends by its own limit, under the job's, so its pictures are always kept.
    expect(walkJob).toContain("- name: the walk\n        if: env.LINE != 'true'\n        timeout-minutes: ${{ matrix.owed != '' && 25 || 80 }}\n");
  });

  // Kd, 2026-12-15 (rulings/2026-12-15-iphone-walk-when-asked.md): the walk only when asked by hand. No merge to master
  // starts one, an iPhone job's or any other's; nor does a push or a pull request. The proof videos (41h) need the app alone.
  it.each([
    ["push", "", false],
    ["pull_request", "", false],
    ["push", "walk", false],
    ["schedule", "", false],
    ["", "", false],
    ["workflow_dispatch", "", true],
    ["workflow_dispatch", "walk", true],
    ["workflow_dispatch", "line", true],
    ["workflow_dispatch", "everything", true],
    ["workflow_dispatch", "videos", false],
  ])("started by %j, asked for %j: the walk comes after, %s", (event, what, walks) => {
    expect(walksAfter(event, what)).toBe(walks);
  });

  it("walks as afterMerge says, while the built app's checks run at every phone change", () => {
    expect(walkJob).toMatch(/^ {4}if: needs\.iphone\.outputs\.walk == 'true'$/m);
    expect(code(workflow)).toContain("walk: ${{ steps.after.outputs.go }}");
    expect(code(workflow).match(/^ {8}if: steps\.after\.outputs\.go == 'true' \|\| env\.VIDEOS == 'true'$/gm)).toHaveLength(2);
    expect(code(workflow)).toContain(
      "        id: after\n        env:\n          EVENT: ${{ github.event_name }}\n          WHAT: ${{ inputs.what }}\n        run: node apps/mobile/walk/afterMerge.mjs\n",
    );
    // A pushed message is somebody's words: nothing here reads one.
    expect(code(workflow)).not.toContain("head_commit");
    expect(code(workflow).split("\n").filter((line) => line.includes("head_commit") && /^\s*(run:|- run:)/.test(line))).toEqual([]);
    expect(code(workflow)).toContain("CHECKS: ${{ github.event_name != 'workflow_dispatch' || inputs.what == 'everything' }}");
    // Twelve: 41b-iii's link that opens the app, 41g's camera rules and camera trial (test/iphonePoseCamera.test.ts), 41f-i's
    // Apple Health numbers (test/iphoneAppleHealth.test.ts), 41e's heart strap check (test/iphoneHeartPieces.test.ts), and
    // 41c's motion and voice checks (test/iphoneRunPieces.test.ts), beside the five before them.
    expect(code(workflow).match(/^ {8}if: env\.CHECKS == 'true'$/gm)).toHaveLength(12);
  });

  // A newer start replaces an older one of its kind, and a walk asked for is never replaced by a merge's quick check.
  it("queues each branch's starts by what they were asked for, the newest replacing the older", () => {
    expect(code(workflow)).toContain(
      "concurrency:\n  group: iphone-${{ github.event.pull_request.number || github.ref }}-${{ inputs.what || 'check' }}\n  cancel-in-progress: true\n",
    );
  });

  it("runs the screens after setup as parts of their own, in order, each from the tabs, carrying on past one that fails", () => {
    const config = text("apps", "mobile", "walk", "flows", "screens", "config.yaml");
    expect(config).toContain("continueOnFailure: true");
    expect([...config.matchAll(/^ {4}- ([a-z0-9-]+)$/gm)].map((m) => m[1])).toEqual(screens);
    for (const name of screens.slice(1).filter((n) => n !== "64-link")) {
      const steps = code(text("apps", "mobile", "walk", "flows", "screens", `${name}.yaml`));
      expect(steps).toMatch(/---\n- runFlow: (\.\.\/start\.yaml|\{ file: \.\.\/(tab|page|long-page)\.yaml)/);
    }
    for (const part of ["tab.yaml", "page.yaml", "long-page.yaml"]) {
      expect(code(text("apps", "mobile", "walk", "flows", part))).toMatch(/---\n- runFlow: (leave|start)\.yaml/);
    }
    expect(walk).toContain('part("screens", true)');
  });

  // 41b-iii: a link that starts the app reaches it through its scene. iOS asks "Open in ...?" first, which only a press
  // answers, so this half is the walk's (the iPhone check takes the link with the app open).
  it("opens the app from closed by the copy's own link, pressing iOS's Open, and finds the walker still signed in", () => {
    const steps = code(text("apps", "mobile", "walk", "flows", "screens", "64-link.yaml"));
    expect(steps).toMatch(/---\n- stopApp\n- openLink: "([a-z0-9-]+):\/\/"\n/);
    expect(/openLink: "([a-z0-9-]+):\/\/"/.exec(steps)?.[1]).toBe(configFor(copyFor("feature2")).scheme);
    expect(steps).toContain('      - tapOn: "Open"');
    expect(steps).toMatch(/- extendedWaitUntil:\n\s+visible:\n\s+id: "tab-Dashboard"\n\s+timeout: 60000\n- takeScreenshot: 64-opened-by-link/);
    expect(code(text("apps", "mobile", "scripts", "iphone-build.sh"))).toMatch(/^echo feature2 > \.copy$/m);
  });
});

describe("the line to a pretend iPhone (the laptop drives it over SSH)", () => {
  // The re-check, Low: a line asked for with several iPhones opened one on each, two Macs for one key.
  it("opens to one pretend iPhone, the first named, however many are asked for", () => {
    const pick = /- name: which pretend iPhones walk\n[\s\S]*?\n {8}run: \|\n([\s\S]*?)\n\n/.exec(code(workflow))?.[1] ?? "";
    const lines = pick.split("\n").map((line) => line.trim());
    const first = lines.indexOf('if [ "$WHAT" = line ]; then ONLY="${ONLY%%,*}"; fi');
    expect(first).toBe(0);
    expect(lines.findIndex((line) => line.startsWith("list=$(jq"))).toBeGreaterThan(first);
    expect(code(workflow)).toContain("          WHAT: ${{ inputs.what }}\n");
  });

  it("opens only when asked for by hand, as a line, and never on a pull request", () => {
    expect(walkJob).toContain("LINE: ${{ inputs.what == 'line' }}");
    expect(walkJob.match(/bash apps\/mobile\/walk\/line\.sh (door|open|hold)/g)).toHaveLength(7);
    for (const step of walkJob.split("\n      - ").filter((s) => s.includes("line.sh") || s.includes("name: iphone-line"))) {
      expect(step).toMatch(/if: env\.LINE == 'true'/);
    }
  });

  it("lets in the one public key it is handed, never a password, on this Mac alone", () => {
    expect(walkJob).toContain("LINE_KEY: ${{ inputs.key }}");
    expect(line).toContain("=~ ^ssh-ed25519\\ [A-Za-z0-9+/]+=*(\\ [A-Za-z0-9@._-]+)?$ ]]");
    for (const rule of ["ListenAddress 127.0.0.1", "PasswordAuthentication no", "KbdInteractiveAuthentication no", "PermitRootLogin no", "AllowUsers $(whoami)"]) {
      expect(line).toContain(rule);
    }
    // The key reaches the script through the step's settings, never written into a command by GitHub.
    expect(code(workflow)).not.toMatch(/run:[^\n]*inputs\.key/);
  });

  it("publishes only the relay's address and this Mac's public key, and keeps the walk's settings for this user alone", () => {
    expect(walkJob).toMatch(/name: iphone-line\n\s+path: \$\{\{ runner\.temp \}\}\/line\/line\.txt/);
    expect(line).toContain(`echo "host $(cut -d' ' -f1-2 "$door/host_key.pub")"`);
    const settings = /umask 077\n([\s\S]*?)> "\$HOME\/walk\.env"/.exec(line)?.[1] ?? "";
    expect(settings).toContain("WALK_CODE");
    expect(line).not.toMatch(/PICS[^\n]*walk\.env|walk\.env[^\n]*PICS/);
  });
});

describe("Instagram's story on an iPhone", () => {
  it("has its rules checked on the Mac, from the very file the app is built with, before anything else", () => {
    expect(code(workflow)).toContain("swiftc -o \"$RUNNER_TEMP/story-check\" apps/mobile/modules/instagram-story/ios/StoryHandOff.swift");
    expect(code(workflow).indexOf("Instagram's story rules on iPhone")).toBeLessThan(code(workflow).indexOf("pnpm install --frozen-lockfile"));
  });

  it("is the same module on both phones, so the Share page offers it alike", () => {
    const config = JSON.parse(text("apps", "mobile", "modules", "instagram-story", "expo-module.config.json")) as {
      platforms: string[];
      apple?: { modules: string[] };
    };
    expect(config.platforms).toEqual(["android", "apple"]);
    expect(config.apple?.modules).toEqual(["InstagramStoryModule"]);
    const swift = text("apps", "mobile", "modules", "instagram-story", "ios", "InstagramStoryModule.swift");
    expect(swift).toContain('Name("InstagramStory")');
    expect(swift).toContain('Function("available")');
    expect(swift).toContain('AsyncFunction("open")');
  });

  it("puts on the clipboard what the checked rules say, for as long as they say, and takes it off if Instagram does not open or the person comes back, never something copied since (39e)", () => {
    const swift = text("apps", "mobile", "modules", "instagram-story", "ios", "InstagramStoryModule.swift");
    expect(swift).toContain("options: [.expirationDate: Date().addingTimeInterval(handOff.seconds), .localOnly: handOff.localOnly])");
    expect(swift).toContain("self.put = pasteboard.changeCount");
    expect(swift).toContain("if !opened { self.takeOff() }");
    expect(swift).toMatch(/OnAppEntersForeground \{\r?\n\s+self\.takeOff\(\)/);
    expect(swift).toContain("if stillOurs(put: put, now: pasteboard.changeCount) { pasteboard.items = [] }");
    expect(swift.match(/setItems\(/g)).toHaveLength(1);
    // Round one: the clipboard is written nowhere else, by any road (items, a string, an image, a URL, data, a value).
    const writes = swift.match(/pasteboard\.(items|strings?|images?|urls?|colors?)\s*=[^=][^\n]*|\.(addItems|setData|setValue|setObjects)\(/gi) ?? [];
    expect(writes).toEqual(["pasteboard.items = [] }"]);
    expect(swift.match(/UIPasteboard/g)).toHaveLength(2);
  });
});
