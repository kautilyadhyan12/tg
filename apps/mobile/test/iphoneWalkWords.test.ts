import { readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { filesUnder } from "../walk/walk.mjs";

// The iPhone walk presses the app's buttons by their words and ids (apps/mobile/walk/flows). A screen whose words a later
// job changes leaves the walk pressing a button that is no longer there, and nothing on the laptop said so: the walk found
// it an hour of a Mac later (41k-ii). Here a word or an id the walk presses is looked for in the code the app is built from,
// comments left out: a word on many screens in the file of the screen the walk presses it on (HOME), a word the app puts
// together by its pieces in their own files (BUILT), any other as a whole word in some file. What it cannot know: that a
// word still in its file is still on that screen, or still where a press lands; that is the walk's.

const repo = join(__dirname, "..", "..", "..");
const read = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const flowFiles = filesUnder(join(repo, "apps", "mobile", "walk", "flows")).filter((file) => extname(file) === ".yaml");

/** One file the app is built from: its path from the repository's root, and its code with the comments taken out. */
export type AppFile = { path: string; text: string };

/** A word a comment still holds is not a word the app shows ("My membership at " was held by two comments). */
export const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/gm, "$1");

/** What the app's own words are written in: the phone's code, the shared package, the walk's server tool (the walker's
 *  business and workout) and the walk's Apple Health helper. Never a test. */
const APP: AppFile[] = [
  ...[join("apps", "mobile", "src"), join("apps", "mobile", "modules"), join("packages", "shared", "src"), join("apps", "mobile", "walk", "health-seed")].flatMap((folder) =>
    filesUnder(join(repo, folder)),
  ),
  join(repo, "apps", "api", "tools", "iphone-walk.ts"),
  // The one exercise the walk opens by its name (41p).
  join(repo, "packages", "shared", "library", "exercises", "squat.json"),
]
  .filter((file) => [".ts", ".tsx", ".json", ".swift", ".plist"].includes(extname(file)) && !/\.test\.[a-z]+$/.test(file))
  .map((file) => ({ path: relative(repo, file).replace(/\\/g, "/"), text: withoutComments(read(file)) }));

const SRC = "apps/mobile/src";
const SHARED = "packages/shared/src";

/** Words of the iPhone's own, which no code of ours holds, each only in the flow that answers the iPhone: its boxes, its
 *  keyboard, its question before a link. "Continue" is Apple's in its Health box alone; on a KWAZO screen it is KWAZO's. */
const APPLES_OWN: Record<string, readonly string[]> = {
  "iphone-asks.yaml": ["Enable Dictation", "Not Now", "return"],
  "apple-box.yaml": ["Turn On All", "Select All ", " Topics", "Allow", "Continue", "Don", "t Allow", "How much data would you like to share", "Past 30 Days and Future Data"],
  "health-seed.yaml": ["Health Access"],
  "screens/30-workout.yaml": ["Dictate"],
  "screens/32-running.yaml": ["Would Like to Use Bluetooth", "Allow"],
  "screens/33-apple-health.yaml": ["Health Access"],
  "screens/63-try-camera.yaml": ["Allow"],
  "screens/64-link.yaml": ["Open in ", "Open"],
};

/** Words no screen shows, on purpose: a wait for them is the walk's pause (flows/screens/63-try-camera.yaml). */
const NEVER_SHOWN = ["No screen shows these words"];

/** A word many screens have, looked for whole in the file of the screen the flow presses it on: "Continue" is on eight. */
const HOME: Record<string, Record<string, string>> = {
  "sign-in-email.yaml": { Continue: `${SRC}/screens/SignIn.tsx` },
  "sign-in-code.yaml": { Continue: `${SRC}/screens/SignIn.tsx` },
  "setup.yaml": {
    Continue: `${SRC}/screens/setup/Setup.tsx`,
    Start: `${SRC}/screens/setup/Setup.tsx`,
    No: `${SRC}/screens/setup/SetupScreens.tsx`,
    "Your name": `${SRC}/screens/setup/SetupScreens.tsx`,
  },
  "training-asked.yaml": { Next: `${SRC}/screens/workout/TrainingAnswers.tsx` },
  "screens/20-dashboard.yaml": { "Not now": `${SRC}/notifications/Notifications.tsx` },
  "screens/33-apple-health.yaml": { "Set up": `${SRC}/watch/HealthConnectSetUp.tsx`, "Not now": `${SRC}/watch/HealthConnectSetUp.tsx` },
  "screens/61-me-pages.yaml": { "Edit profile": `${SRC}/screens/MyProfile.tsx`, Save: `${SRC}/screens/gym/EditProfile.tsx` },
};

/** Words the app puts together from pieces: each piece as the code writes it, in the file that writes it, so a piece that
 *  leaves that file is missed here as a whole word is. */
const TAB = [`${SRC}/look/TabBar.tsx`, `\`tab-\${route.name}\``] as const;
const WHEEL = [`${SRC}/look/Wheel.tsx`, `\`wheel-\${label}\``] as const;
const SCALE = [`${SRC}/look/Ruler.tsx`, `\`\${label} scale\``] as const;
const SETUP = [`${SRC}/screens/setup/Setup.tsx`, `\`setup-\${screen.id}\``] as const;
const PAGE = [`${SRC}/screens/gym/Membership.tsx`, `\`page-\${screen.kind}\``] as const;
const CLOSE = [`${SRC}/look/CoverPage.tsx`, `\`close-\${title}\``] as const;
const SHELF = [`${SRC}/screens/GymTab.tsx`, `\`\${label} at \${org.name}\``] as const;
const HEALTH_SEED = ["apps/mobile/walk/health-seed/Info.plist", "<string>Health Seed</string>"] as const;
const WALKER = "apps/api/tools/iphone-walk.ts";
const tab = (name: string) => [TAB, [`${SRC}/App.tsx`, `{ name: "${name}", icon:`]] as const;
const setup = (id: string) => [SETUP, [`${SHARED}/setupScreens.ts`, `id: "${id}"`]] as const;
const shelf = (picture: string, label: string) => [SHELF, [`${SRC}/screens/GymTab.tsx`, `"${picture}", "${label}"`]] as const;
const BUILT: Record<string, readonly (readonly [string, string])[]> = {
  // look/TabBar.tsx names a tab by its route.
  "tab-Dashboard": tab("Dashboard"),
  "tab-Workout": tab("Workout"),
  "tab-Food": tab("Food"),
  "tab-Gym": tab("Gym"),
  "tab-Me": tab("Me"),
  // A wheel, a code's box and a scale by their own labels.
  "wheel-Day": [WHEEL, [`${SHARED}/appAge.ts`, '"Day"']],
  "wheel-Month": [WHEEL, [`${SHARED}/appAge.ts`, '"Month"']],
  "wheel-Year": [WHEEL, [`${SHARED}/appAge.ts`, '"Year"']],
  "code-box-0": [[`${SRC}/look/CodeBoxes.tsx`, `\`code-box-\${String(at)}\``]],
  "Height scale": [SCALE, [`${SRC}/screens/setup/SetupScreens.tsx`, 'label="Height"']],
  "Weight scale": [SCALE, [`${SRC}/screens/setup/SetupScreens.tsx`, 'label="Weight"']],
  "Target weight scale": [SCALE, [`${SRC}/screens/setup/SetupScreens.tsx`, 'label="Target weight"']],
  // A setup screen by its id, and what a screen reader says of a pill.
  "setup-about": setup("about"),
  "setup-week": setup("week"),
  "setup-health": setup("health"),
  "setup-gym": setup("gym"),
  "setup-plan": setup("plan"),
  "3 days a week": [[`${SRC}/screens/setup/SetupScreens.tsx`, `\`\${String(n)} \${n === 1 ? "day" : "days"} a week\``]],
  "45 minutes": [[`${SRC}/screens/setup/SetupScreens.tsx`, `\`\${String(m)} minutes\``]],
  "3 meals a day": [[`${SRC}/screens/food/FoodAnswers.tsx`, `\`\${String(n)} meals a day\``]],
  // An exercise by its own name in the Library's file: its card, and Start on its page (41p).
  "Squat, ": [["packages/shared/library/exercises/squat.json", '"name": "Squat"']],
  "Start Squat now": [[`${SRC}/screens/library/ExercisePage.tsx`, "`Start ${entry.text.en.name} now`"], ["packages/shared/library/exercises/squat.json", '"name": "Squat"']],
  // A shelf's button on the Gym tab, named with the business.
  "Inbox at ": [[`${SRC}/screens/gym/inboxView.ts`, "`Inbox at ${gymName}`"]],
  "Updates at ": shelf("gymupdates", "Updates"),
  "Classes at ": shelf("gymclasses", "Classes"),
  "Events at ": shelf("gymevents", "Events"),
  "Leaderboard at ": shelf("gymleaderboard", "Leaderboard"),
  "Challenges at ": shelf("gymchallenges", "Challenges"),
  "Personal training at ": shelf("gympt", "Personal training"),
  "My membership at ": shelf("gymmembership", "My membership"),
  // My membership's own pages and their Close.
  "page-fees": [PAGE, [`${SRC}/screens/gym/MembershipParts.tsx`, 'kind: "fees"']],
  "page-purchases": [PAGE, [`${SRC}/screens/gym/MembershipParts.tsx`, 'kind: "purchases"']],
  "close-Fees": [CLOSE, [`${SRC}/screens/gym/Membership.tsx`, '"Fees"']],
  "close-Purchases": [CLOSE, [`${SRC}/screens/gym/Membership.tsx`, '"Purchases"']],
  // The walker's workout (Leg day, two sets of ten squats by the camera), its Share page and its form report.
  "Leg day": [[WALKER, 'name: "Leg day"']],
  "Share Leg day": [[`${SRC}/screens/workout/PastWorkout.tsx`, "`Share ${"], [WALKER, 'name: "Leg day"']],
  "Share your workout": [[`${SRC}/screens/share/SharePage.tsx`, `\`Share your \${noun}\``]],
  "How your 20 reps held": [[`${SRC}/screens/workout/ReportPage.tsx`, "`How your ${"], [`${SRC}/screens/workout/ReportPage.tsx`, "reps held"]],
  "How to do Squat": [[`${SRC}/screens/workout/ReportPage.tsx`, `\`How to do \${own.name}\``], [`${SRC}/camera/cameraExercises.ts`, '"Squat"']],
  "Squat, 10 reps": [[`${SRC}/screens/camera/TryCamera.tsx`, "`${e.name}, ${"], [`${SRC}/camera/cameraExercises.ts`, '"Squat"']],
  // Apple Health: its name by the phone, a run named by the hour it began, the helper's own name.
  "Add your runs, workouts, daily steps and weight to KWAZO from Apple Health": [
    [`${SRC}/watch/HealthConnectSetUp.tsx`, "Add your runs, workouts, daily steps and weight to KWAZO from ${HC}"],
    [`${SRC}/watch/healthName.ts`, '"Apple Health"'],
  ],
  "Connected. 1 run added.": [[`${SRC}/watch/WatchRuns.tsx`, "`Connected. ${addedWords("], [`${SRC}/watch/WatchRuns.tsx`, '"1 run added."']],
  " Run, ": [[`${SHARED}/appRuns.ts`, '"Morning Run"'], [`${SHARED}/appRuns.ts`, '"Night Run"']],
  "Health Seed": [HEALTH_SEED],
  "From Health Seed": [[`${SRC}/screens/dashboard/words.ts`, "`From ${"], HEALTH_SEED],
  ", From Health Seed, ": [[`${SRC}/screens/progress/bodyRules.ts`, "`From ${"], HEALTH_SEED],
  "Strength training, ": [[`${SHARED}/appWorkouts.ts`, '"Strength training"']],
  "highest 199 ": [[`${SRC}/heart/HeartZones.tsx`, "highest ${String(highest)}"]],
  "Steps. 4,321 steps today.": [[`${SRC}/watch/StepsBox.tsx`, `\`Steps. \${stepsWords(today)} today.\``]],
};

/** A number with its unit ("174.2 lb", "79 kg"): the walker's own, never a word of the app's. */
const NUMBER = /^[\d.,]+ (lb|kg)$/;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A whole word as the code writes one, between quotes or as the words of a tag: "Start" is never found in "Start setup
 *  again", nor "No" in "Not now". */
const whole = (word: string): RegExp => new RegExp(`(["'\`]|>\\s*)${escaped(word)}(["'\`]|\\s*<)`);

/** The literal pieces of one of the walk's words, which Maestro reads as a regular expression: what stands between its
 *  wildcards, choices and classes. An optional letter ("steps?") ends a piece before it. */
export function pieces(pattern: string): string[] {
  const found: string[] = [];
  let piece = "";
  const end = (): void => {
    if (piece.trim().length >= 2 && /[A-Za-z]/.test(piece)) found.push(piece);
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

type Rules = { home: typeof HOME; built: typeof BUILT; apples: typeof APPLES_OWN };
const RULES: Rules = { home: HOME, built: BUILT, apples: APPLES_OWN };

/** Whether the app still holds one piece of a word a flow presses; `all`: the piece is the whole word, no wildcard in it. */
function held(piece: string, all: boolean, flow: string, app: AppFile[], rules: Rules): boolean {
  const inFile = (path: string, find: (text: string) => boolean): boolean => app.some((file) => file.path === path && find(file.text));
  if (rules.apples[flow]?.includes(piece) === true) return true;
  const home = rules.home[flow]?.[piece];
  if (home !== undefined) return inFile(home, (text) => whole(piece).test(text));
  const built = rules.built[piece];
  if (built !== undefined) return built.every(([path, part]) => inFile(path, (text) => text.includes(part)));
  if (NUMBER.test(piece)) return true;
  return app.some((file) => (all ? whole(piece).test(file.text) : file.text.includes(piece)));
}

/** The walk's words and ids that the app no longer holds, each with the flow that presses it, once. */
export function notInTheApp(flows: { name: string; text: string }[], app: AppFile[], rules: Rules = RULES): string[] {
  const missing = new Set<string>();
  for (const flow of flows) {
    const { words, ids } = pressed(flow.text);
    for (const id of ids) if (!held(id, true, flow.name, app, rules)) missing.add(`${flow.name}: id ${id}`);
    for (const word of words) {
      if (NEVER_SHOWN.includes(word)) continue;
      const parts = pieces(word);
      for (const piece of parts) {
        if (!held(piece, parts.length === 1 && piece === word, flow.name, app, rules)) missing.add(`${flow.name}: "${piece}" of "${word}"`);
      }
    }
  }
  return [...missing];
}

describe("every word and id the iPhone walk presses is in the app", () => {
  const flows = flowFiles.map((file) => ({ name: file.slice(file.indexOf("flows") + 6).replace(/\\/g, "/"), text: read(file) }));
  const none: Rules = { home: {}, built: {}, apples: {} };
  const app = (files: Record<string, string>): AppFile[] => Object.entries(files).map(([path, text]) => ({ path, text: withoutComments(text) }));

  it("reads a word as Maestro does, piece by piece between its wildcards", () => {
    expect(pieces("Steps\\. .* steps? today\\.")).toEqual(["Steps. ", " step", " today."]);
    expect(pieces("(Morning|Afternoon|Evening|Night) Run, .*Health Seed.*")).toEqual(["Morning", "Afternoon", "Evening", "Night", " Run, ", "Health Seed"]);
    expect(pieces("1[2-5][0-9]")).toEqual([]);
    expect(pieces(".*couldn.t load.*")).toEqual(["couldn", "t load"]);
    expect(pieces("No")).toEqual(["No"]);
  });

  it("finds what a flow presses: its words, its ids and its tabs, never a word another flow hands it", () => {
    const flow = '- tapOn: "Show my pass"\n- tapOn:\n    id: fees-line\n# - tapOn: "A comment"\n- runFlow: { file: ../page.yaml, env: { TAB: Gym, OPEN: "Inbox.*", NAME: 52-gym-inbox, HIDES: "Show my pass" } }\n- tapOn:\n    text: ${OPEN}\n';
    expect(pressed(flow)).toEqual({ words: ["Show my pass", "Inbox.*", "Show my pass"], ids: ["fees-line", "tab-Gym"] });
  });

  it("names a word, an id and a tab that the app no longer holds", () => {
    const stale = [{ name: "stale.yaml", text: '- tapOn: "Zzyzx the wizard.*"\n- tapOn:\n    id: no-such-line\n- runFlow: { file: tab.yaml, env: { TAB: Wizard } }\n- tapOn: "Show my pass"\n' }];
    expect(notInTheApp(stale, APP)).toEqual(['stale.yaml: id no-such-line', 'stale.yaml: id tab-Wizard', 'stale.yaml: "Zzyzx the wizard" of "Zzyzx the wizard.*"']);
  });

  // Each of these left the first version of this test green (its review, T1), with the walk red an hour of a Mac later.
  it("is not answered by a comment, by a longer word, by another screen's file, or by Apple's word on a KWAZO screen", () => {
    const press = (word: string) => [{ name: "setup.yaml", text: `- tapOn: "${word}"\n` }];
    // A comment still holds the word, the code no longer does.
    expect(notInTheApp(press("My membership"), app({ "a.tsx": '// "My membership" was here\nconst label = "Membership";\n/* "My membership" */' }), none)).toHaveLength(1);
    expect(notInTheApp(press("My membership"), app({ "a.tsx": 'const label = "My membership";' }), none)).toEqual([]);
    // A short word inside a longer one: "No" in "Not now", "Start" in "Start setup again".
    expect(notInTheApp(press("No"), app({ "a.tsx": '<Button label="Not now" />' }), none)).toHaveLength(1);
    expect(notInTheApp(press("Start"), app({ "a.tsx": '<Button label="Start setup again" />' }), none)).toHaveLength(1);
    expect(notInTheApp(press("Start"), app({ "a.tsx": "<Txt>\n  Start\n</Txt>" }), none)).toEqual([]);
    // A word many screens have, gone from the screen the walk presses it on.
    const home: Rules = { ...none, home: { "setup.yaml": { Continue: "setup/Setup.tsx" } } };
    expect(notInTheApp(press("Continue"), app({ "setup/Setup.tsx": 'label="Next"', "SignIn.tsx": 'label="Continue"' }), home)).toHaveLength(1);
    expect(notInTheApp(press("Continue"), app({ "setup/Setup.tsx": 'label="Continue"' }), home)).toEqual([]);
    // Apple's own word is let through in the flow that answers Apple, nowhere else.
    const apples: Rules = { ...none, apples: { "apple-box.yaml": ["Continue"] } };
    expect(notInTheApp(press("Continue"), app({ "a.tsx": 'label="Next"' }), apples)).toHaveLength(1);
    expect(notInTheApp([{ name: "apple-box.yaml", text: '- tapOn: "Continue"\n' }], app({ "a.tsx": 'label="Next"' }), apples)).toEqual([]);
    // A built word whose piece left the file that writes it, though another file still has the same letters.
    const built: Rules = { ...none, built: { "Updates at ": [["GymTab.tsx", '"gymupdates", "Updates"']] } };
    const open = [{ name: "gym.yaml", text: '- tapOn: "Updates at .*"\n' }];
    expect(notInTheApp(open, app({ "GymTab.tsx": 'thing("gymupdates", "News")', "Updates.tsx": 'title="Updates"' }), built)).toHaveLength(1);
    expect(notInTheApp(open, app({ "GymTab.tsx": 'thing("gymupdates", "Updates")' }), built)).toEqual([]);
  });

  it("names each of the app's own files it looks in by a path that is there", () => {
    const paths = new Set(APP.map((file) => file.path));
    const named = [...Object.values(HOME).flatMap((words) => Object.values(words)), ...Object.values(BUILT).flatMap((parts) => parts.map(([path]) => path))];
    expect(named.filter((path) => !paths.has(path))).toEqual([]);
  });

  it("presses and waits for many things, in every flow", () => {
    const all = flows.flatMap((flow) => [...pressed(flow.text).words, ...pressed(flow.text).ids]);
    expect(flows.length).toBeGreaterThanOrEqual(30);
    expect(all.length).toBeGreaterThanOrEqual(150);
  });

  it("holds every one of them today", () => {
    expect(notInTheApp(flows, APP)).toEqual([]);
  });
});
