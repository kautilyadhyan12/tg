import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { expectedPictures, holdingTheCode, isWalkPicture, withoutTheCode } from "../walk/walk.mjs";

// The iPhone walk (ROADMAP Stage 5 41b-i): GitHub's Mac signs a made-up walker in on four pretend iPhones and pictures every
// screen. The repository is public, so the pictures and every line kept are published: a sign-in code must never be in one.

const repo = join(__dirname, "..", "..", "..");
const text = (...path: string[]): string => readFileSync(join(repo, ...path), "utf8").replace(/\r\n/g, "\n");
const workflow = text(".github", "workflows", "iphone.yml");
const walk = text("apps", "mobile", "walk", "walk.mjs");
const askForCode = text("apps", "mobile", "walk", "flows", "sign-in-email.yaml");
const typeCode = text("apps", "mobile", "walk", "flows", "sign-in-code.yaml");
const tool = text("apps", "api", "tools", "iphone-walk.ts");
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
  const flows = ["tab.yaml", "page.yaml", "long-page.yaml", "tabs.yaml", "setup.yaml"].map((name) =>
    text("apps", "mobile", "walk", "flows", name),
  );

  it("expects every page's pictures by the name its part is handed", () => {
    const expected = expectedPictures(flows);
    expect(expected).toEqual(expect.arrayContaining(["53-gym-classes", "53-gym-classes-lower", "20-dashboard-lowest", "65-me-settings-5"]));
    expect(expected).toEqual(expect.arrayContaining(["10-setup-goal-answered", "14-setup-health-answered", "17-setup-finished"]));
    // Asked only when the app asks: never missed when absent.
    expect(expected).not.toContain("19-notifications-ask");
  });

  it("pictures a page only once it has opened, by what it covers", () => {
    for (const part of ["page.yaml", "long-page.yaml"]) {
      const steps = code(text("apps", "mobile", "walk", "flows", part));
      expect(steps.indexOf("notVisible: ${HIDES}")).toBeGreaterThan(-1);
      expect(steps.indexOf("notVisible: ${HIDES}")).toBeLessThan(steps.indexOf("takeScreenshot"));
    }
    expect(code(flows[3] ?? "")).not.toMatch(/file: (page|long-page)\.yaml(?![^\n]*HIDES)/);
  });

  it("answers setup by hand, never through the server before its screens", () => {
    expect(code(flows[4] ?? "")).toContain('- tapOn: "Lose weight"');
    expect(code(flows[4] ?? "")).toContain('- tapOn: "I have read and understood this"');
    const order = [...walk.matchAll(/part\("([a-z-]+)\.yaml"|server\("([a-z]+)"\)/g)].map((m) => m[1] ?? m[2]);
    expect(order.indexOf("answers")).toBeGreaterThan(order.indexOf("setup"));
  });
});

describe("what the walk keeps and talks to", () => {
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

  it("runs Maestro pinned to a version checked by its SHA-256 before it runs", () => {
    expect(walkJob).toContain('curl -sSfL -o "$zip" "https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.12.1/maestro.zip"');
    expect(walkJob).toContain('echo "54dbb0716425626604973cbb374c585ca30272375d9ce15177a1152765ddd9d7  $zip" | shasum -a 256 -c -');
  });

  it("walks a small iPhone, a large one, the largest text and the iPhone Duo, each on its own Mac", () => {
    expect([...walkJob.matchAll(/^ {10}- shape: (.+)$/gm)].map((m) => m[1])).toEqual([
      "a small iPhone",
      "a large iPhone",
      "the largest text",
      "the iPhone Duo",
    ]);
    expect(walkJob).toContain("text: accessibility-extra-extra-extra-large");
    expect(walkJob).toMatch(/devices: "iPhone Duo"/);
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

  it("puts on the clipboard what the checked rules say, for as long as they say, and takes it off if Instagram does not open", () => {
    const swift = text("apps", "mobile", "modules", "instagram-story", "ios", "InstagramStoryModule.swift");
    expect(swift).toContain("options: [.expirationDate: Date().addingTimeInterval(handOff.seconds), .localOnly: handOff.localOnly])");
    expect(swift).toContain("if !opened { pasteboard.items = [] }");
    expect(swift.match(/setItems\(/g)).toHaveLength(1);
  });
});
