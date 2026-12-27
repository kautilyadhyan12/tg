import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { filesUnder } from "../walk/walk.mjs";

// The iPhone walk presses the app's buttons by their words and ids (apps/mobile/walk/flows). A screen whose words a later
// job changes leaves the walk pressing a button that is no longer there, and nothing on the laptop said so: the walk found
// it an hour of a Mac later (41k-ii). Here every word and id the walk presses is looked for in what the app is built from.

const repo = join(__dirname, "..", "..", "..");
const read = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const flowFiles = filesUnder(join(repo, "apps", "mobile", "walk", "flows")).filter((file) => extname(file) === ".yaml");

/** What the app's own words are written in: the phone's code, the shared package, the walk's server tool (the walker's
 *  business and workout) and the walk's Apple Health helper. Never a test. */
const SOURCE = [
  ...[join("apps", "mobile", "src"), join("apps", "mobile", "modules"), join("packages", "shared", "src"), join("apps", "mobile", "walk", "health-seed")].flatMap((folder) =>
    filesUnder(join(repo, folder)),
  ),
  join(repo, "apps", "api", "tools", "iphone-walk.ts"),
]
  .filter((file) => [".ts", ".tsx", ".json", ".swift", ".plist"].includes(extname(file)) && !/\.test\.[a-z]+$/.test(file))
  .map(read)
  .join("\n");

/** Words of the iPhone's own, which no code of ours holds: its boxes, its keyboard, its question before a link. */
const APPLES_OWN = [
  "Enable Dictation",
  "Not Now",
  "return",
  "Dictate",
  "Would Like to Use Bluetooth",
  "Health Access",
  "Turn On All",
  "Select All ",
  " Topics",
  "Allow",
  "Don",
  "t Allow",
  "Open in ",
  "Open",
  "Continue",
  "How much data would you like to share",
  "Past 30 Days and Future Data",
];

/** Words no screen shows, on purpose: a wait for them is the walk's pause (flows/screens/63-try-camera.yaml). */
const NEVER_SHOWN = ["No screen shows these words"];

/** Words the app puts together from pieces: each piece as the code writes it, so a piece that leaves the code is missed
 *  here as a whole word is. */
const TAB = `\`tab-\${route.name}\``;
const WHEEL = `\`wheel-\${label}\``;
const SCALE = `\`\${label} scale\``;
const SETUP = `\`setup-\${screen.id}\``;
const PAGE = `\`page-\${screen.kind}\``;
const CLOSE = `\`close-\${title}\``;
const FROM = `\`From \${`;
const SHELF = `\`\${label} at \${org.name}\``;
const HEALTH_SEED = "<string>Health Seed</string>";
const BUILT: Record<string, string[]> = {
  // look/TabBar.tsx names a tab by its route.
  "tab-Dashboard": [TAB, '{ name: "Dashboard", icon:'],
  "tab-Workout": [TAB, '{ name: "Workout", icon:'],
  "tab-Food": [TAB, '{ name: "Food", icon:'],
  "tab-Gym": [TAB, '{ name: "Gym", icon:'],
  "tab-Me": [TAB, '{ name: "Me", icon:'],
  // look/Wheel.tsx, look/CodeBoxes.tsx, look/Ruler.tsx: a wheel, a code's box and a scale by their own labels.
  "wheel-Day": [WHEEL, '"Day"'],
  "wheel-Month": [WHEEL, '"Month"'],
  "wheel-Year": [WHEEL, '"Year"'],
  "code-box-0": [`\`code-box-\${String(at)}\``],
  "Height scale": [SCALE, 'label="Height"'],
  "Weight scale": [SCALE, 'label="Weight"'],
  "Target weight scale": [SCALE, 'label="Target weight"'],
  // screens/setup/Setup.tsx: a setup screen by its id (packages/shared/src/setupScreens.ts).
  "setup-about": [SETUP, 'id: "about"'],
  "setup-week": [SETUP, 'id: "week"'],
  "setup-health": [SETUP, 'id: "health"'],
  "setup-gym": [SETUP, 'id: "gym"'],
  "setup-plan": [SETUP, 'id: "plan"'],
  "45 minutes": [`\`\${String(m)} minutes\``],
  "3 meals a day": [`\`\${String(n)} meals a day\``],
  // A shelf's button on the Gym tab (screens/GymTab.tsx), named with the business.
  "Updates at ": [SHELF, '"Updates"'],
  "Classes at ": [SHELF, '"Classes"'],
  "Events at ": [SHELF, '"Events"'],
  "Leaderboard at ": [SHELF, '"Leaderboard"'],
  "Challenges at ": [SHELF, '"Challenges"'],
  "Personal training at ": [SHELF, '"Personal training"'],
  // My membership's own pages (screens/gym/Membership.tsx) and their Close (look/CoverPage.tsx).
  "page-fees": [PAGE, 'kind: "fees"'],
  "page-purchases": [PAGE, 'kind: "purchases"'],
  "close-Fees": [CLOSE, '"Fees"'],
  "close-Purchases": [CLOSE, '"Purchases"'],
  // The walker's workout (apps/api/tools/iphone-walk.ts: Leg day, two sets of ten squats by the camera) and its Share page.
  "Share Leg day": [`\`Share \${`, 'name: "Leg day"'],
  "Share your workout": [`\`Share your \${noun}\``, '"workout"'],
  "How your 20 reps held": [`\`How your \${`, "reps held"],
  "How to do Squat": [`\`How to do \${own.name}\``, '"Squat"'],
  "Squat, 10 reps": [`\`\${e.name}, \${`, '"Squat"', '"reps"'],
  // Apple Health (watch/): its name by the phone, a run named by the hour it began, the helper's own name.
  "Add your runs, workouts, daily steps and weight to KWAZO from Apple Health": [`Add your runs, workouts, daily steps and weight to KWAZO from \${HC}`, '"Apple Health"'],
  "Connected. 1 run added.": [`\`Connected. \${addedWords(`, '"1 run added."'],
  " Run, ": ['"Morning Run"', '"Afternoon Run"', '"Evening Run"', '"Night Run"'],
  "Health Seed": [HEALTH_SEED],
  "From Health Seed": [FROM, HEALTH_SEED],
  ", From Health Seed, ": [FROM, HEALTH_SEED],
  "highest 199 ": [`highest \${String(highest)}`],
  "Steps. 4,321 steps today.": [`\`Steps. \${stepsWords(today)} today.\``, '"steps"'],
  "79 kg": [`} kg\``],
};

/** The literal pieces of one of the walk's words, which Maestro reads as a regular expression: what stands between its
 *  wildcards, choices and classes. An optional letter ("steps?") ends a piece before it. */
export function pieces(pattern: string): string[] {
  const found: string[] = [];
  let piece = "";
  const end = (): void => {
    if (piece.trim().length >= 3 && /[A-Za-z]/.test(piece)) found.push(piece);
    piece = "";
  };
  const chars = Array.from(pattern);
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] ?? "";
    const next = chars[i + 1] ?? "";
    if (c === "\\") {
      piece += next;
      i += 1;
    } else if (c === "[") {
      end();
      while (i < chars.length && chars[i] !== "]") i += 1;
    } else if (".|()*+?".includes(c)) {
      end();
    } else if (next === "?" || next === "*") {
      end();
    } else {
      piece += c;
    }
  }
  end();
  return found;
}

/** Every word and id a flow presses or waits for, as written: `tapOn: "…"`, `visible: "…"`, `id: …`, a page's OPEN and
 *  HIDES, a tab's TAB. Never a word handed in by another flow (`${OPEN}`). */
export function pressed(flow: string): { words: string[]; ids: string[] } {
  const lines = flow.split("\n").filter((line) => !line.trimStart().startsWith("#"));
  const words: string[] = [];
  const ids: string[] = [];
  for (const line of lines) {
    for (const m of line.matchAll(/\b(?:tapOn|visible|notVisible|text|element|assertVisible|assertNotVisible|OPEN|HIDES):\s*"((?:[^"\\]|\\.)*)"/g)) {
      words.push((m[1] ?? "").replace(/\\\\/g, "\\"));
    }
    for (const m of line.matchAll(/\bid:\s*"?([A-Za-z][A-Za-z0-9 -]*)"?/g)) ids.push((m[1] ?? "").trim());
    for (const m of line.matchAll(/\bTAB:\s*([A-Za-z]+)/g)) ids.push(`tab-${m[1] ?? ""}`);
  }
  return { words: words.filter((w) => !w.includes("${")), ids: ids.filter((id) => !id.includes("${")) };
}

/** Whether what the app is built from holds this piece: written out, or put together from pieces that are. */
const inTheApp = (piece: string, source: string): boolean => source.includes(piece) || (BUILT[piece]?.every((part) => source.includes(part)) ?? false);

/** The walk's words and ids that nothing in `source` holds, each with the flow that presses it. */
export function notInTheApp(flows: { name: string; text: string }[], source: string): string[] {
  const missing: string[] = [];
  for (const flow of flows) {
    const { words, ids } = pressed(flow.text);
    for (const id of ids) if (!inTheApp(id, source)) missing.push(`${flow.name}: id ${id}`);
    for (const word of words) {
      if (NEVER_SHOWN.includes(word) || inTheApp(word, source)) continue;
      for (const piece of pieces(word)) {
        if (!APPLES_OWN.includes(piece) && !inTheApp(piece, source)) missing.push(`${flow.name}: "${piece}" of "${word}"`);
      }
    }
  }
  return missing;
}

describe("every word and id the iPhone walk presses is in the app", () => {
  const flows = flowFiles.map((file) => ({ name: file.slice(file.indexOf("flows") + 6).replace(/\\/g, "/"), text: read(file) }));

  it("reads a word as Maestro does, piece by piece between its wildcards", () => {
    expect(pieces("Steps\\. .* steps? today\\.")).toEqual(["Steps. ", " step", " today."]);
    expect(pieces("(Morning|Afternoon|Evening|Night) Run, .*Health Seed.*")).toEqual(["Morning", "Afternoon", "Evening", "Night", " Run, ", "Health Seed"]);
    expect(pieces("1[2-5][0-9]")).toEqual([]);
    expect(pieces(".*couldn.t load.*")).toEqual(["couldn", "t load"]);
  });

  it("finds what a flow presses: its words, its ids and its tabs, never a word another flow hands it", () => {
    const flow = '- tapOn: "Show my pass"\n- tapOn:\n    id: fees-line\n# - tapOn: "A comment"\n- runFlow: { file: ../page.yaml, env: { TAB: Gym, OPEN: "Inbox.*", NAME: 52-gym-inbox, HIDES: "Show my pass" } }\n- tapOn:\n    text: ${OPEN}\n';
    expect(pressed(flow)).toEqual({ words: ["Show my pass", "Inbox.*", "Show my pass"], ids: ["fees-line", "tab-Gym"] });
  });

  it("names a word, an id and a tab that the app no longer holds", () => {
    const stale = [{ name: "stale.yaml", text: '- tapOn: "Zzyzx the wizard.*"\n- tapOn:\n    id: no-such-line\n- runFlow: { file: tab.yaml, env: { TAB: Wizard } }\n- tapOn: "Show my pass"\n' }];
    expect(notInTheApp(stale, SOURCE)).toEqual(['stale.yaml: id no-such-line', 'stale.yaml: id tab-Wizard', 'stale.yaml: "Zzyzx the wizard" of "Zzyzx the wizard.*"']);
  });

  it("presses and waits for many things, in every flow", () => {
    const all = flows.flatMap((flow) => [...pressed(flow.text).words, ...pressed(flow.text).ids]);
    expect(flows.length).toBeGreaterThanOrEqual(30);
    expect(all.length).toBeGreaterThanOrEqual(150);
  });

  it("holds every one of them today", () => {
    expect(notInTheApp(flows, SOURCE)).toEqual([]);
  });
});
