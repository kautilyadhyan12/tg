// An exercise's form report on the screen (ROADMAP Stage 5 65i-c; Kd's drawing docs/design/phone/pages/form-report.webp). The task in
// the person's words: "I open yesterday's workout, press my squats, and read how my reps held and what to do next time." What it says
// is formReport.test.ts's; the screen after the workout, from a real set, is in workoutCamera.test.tsx.
//
// THE WORST THING: a good rep called poor, or a number the camera never measured. First, a set whose every rep matched, and one with a
// rep nobody saw.
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import { Dimensions } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { HistorySet, HistoryWorkout } from "@app/shared";
import { colours } from "../../src/look/colours";
import { forgetHeldCopy } from "../../src/library/store";
import { formSetOfHistory } from "../../src/screens/workout/formWords";
import { PastWorkout } from "../../src/screens/workout/PastWorkout";
import { ReportPage } from "../../src/screens/workout/ReportPage";
import { SessionProvider, useSession } from "../../src/session/SessionProvider";
import { fakeServer, kept, memoryStore, RAVI, tokens, type Reply } from "../kit";

const FOLDER = `${__dirname}/../../../../packages/shared/library/exercises/`;
const LEGS = "00000000-0000-4000-8000-0000000000a1";
const EARLIER = "00000000-0000-4000-8000-0000000000a0";
const LATER = "00000000-0000-4000-8000-0000000000a2";
const FORM = "/v1/training/exercises/barbell_back_squat/form";
type Numbers = NonNullable<HistorySet["quality"]>;

const all = <T,>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
const numbers = (n: number, over: Partial<Numbers> = {}): Numbers => ({
  range: all(n, 100), tempo: all(n, 100), stability: all(n, 100), technique: all(n, 100), depth: all(n, 100), back: all<number | null>(n - 1, 100).concat(null),
  at: all(n, 0).map((_, i) => i * 2500), outMs: all(n, 1000), backMs: all(n, 1000), steadyRule: null, short: {}, ...over,
});
const set = (position: number, quality: Numbers | null, formScore: number, mistakes: Record<string, number> = {}, exercise = "barbell_back_squat", exerciseName = "Barbell Back Squat"): HistorySet => ({
  position, exercise, exerciseName, measuredIn: "reps", target: 12, done: 12, weightGrams: 60_000, restSeconds: 60, durationMs: 40_000, counted: "camera",
  formScore, formCheck: { repsJudged: quality?.range.length ?? 12, mistakes }, quality,
});
const byHand = (position: number): HistorySet => ({ ...set(position, null, 0), exercise: "plank", exerciseName: "Plank", measuredIn: "time", counted: "timer", formScore: null, formCheck: null });
const workout = (sets: HistorySet[], formScore: number | null): HistoryWorkout => ({
  workoutId: LEGS, name: "Leg day", startedAt: "2026-12-20T10:00:00.000Z", endedAt: "2026-12-20T10:30:00.000Z", timeZone: "UTC", startedFrom: "none", effort: null, heartAvg: null, heartMax: null,
  durationMs: 1_800_000, kcalPoint: 120, kcalCalcVersion: 1, kcalWeightKg: 70, platform: "android", formScore, sets, newRecords: [],
});
const past = (scores: [string, string, number][], limitedToDays: number | null = null) => ({ status: 200, body: { exercise: "barbell_back_squat", limitedToDays, workouts: scores.map(([workoutId, day, score]) => ({ workoutId, startedAt: `${day}T10:00:00.000Z`, day, score })) } });

const noGoogle = () => Promise.resolve({ kind: "failed" as const });

/** The page as the app opens it: only for somebody signed in. */
function SignedIn() {
  const { state } = useSession();
  return state.kind === "in" ? <PastWorkout workoutId={LEGS} units="metric" onClose={() => undefined} /> : null;
}

function open(w: HistoryWorkout, form: () => Reply = () => past([[EARLIER, "2026-12-15", 84], [LEGS, "2026-12-20", 89], [LATER, "2026-12-22", 91]]), clock = 40) {
  const s = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), [`/v1/training/workouts/${LEGS}`]: () => ({ status: 200, body: w }), [FORM]: form });
  return { s, drawn: render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 432, height: 960 }, insets: { top: clock, bottom: 20, left: 0, right: 0 } }}>
      <SessionProvider server={{ apiUrl: "http://localhost:3000", ask: s.ask }} store={memoryStore(kept(1))} google={noGoogle}>
        <SignedIn />
      </SessionProvider>
    </SafeAreaProvider>,
  ) };
}
const openReport = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: /^Barbell Back Squat, .*Open its form report$/ }));
  expect(await screen.findByText("Form report")).toBeTruthy();
};
const stood = () => screen.queryAllByTestId(/^report-stood-/).map((r) => String(r.props["accessibilityLabel"]));

/** The Library this phone keeps, and an exercise's own picture as the camera sees it: the back squat's, or the one named. */
function keepLibrary(id = "barbell_back_squat") {
  const entry = JSON.parse(readFileSync(`${FOLDER}${id}.json`, "utf8")) as { tracked: { file: string } };
  const file = new File(Paths.document, `library-${RAVI.id}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify({ fingerprint: "c".repeat(64), version: 1, list: { exercises: [{ ...entry, status: "live", met: 5 }], camera: [] } }));
  const folder = new Directory(Paths.document, "library-media");
  folder.create({ intermediates: true, idempotent: true });
  new File(folder, entry.tracked.file).write("its picture");
}

const WINDOW = Dimensions.get("window");
afterEach(() => { Dimensions.set({ window: WINDOW }); });
beforeEach(() => {
  for (const one of Paths.document.list()) if (one.name.startsWith("library-")) one.delete();
  forgetHeldCopy();
});

describe("the worst thing first", () => {
  it("every rep matched: said so, every count whole and green, nothing to do next time", async () => {
    await open(workout([set(0, numbers(12), 100)], 100)).drawn;
    await openReport();
    expect(stood()).toEqual(["Every rep matched your best one."]);
    expect(screen.queryByText("Next time")).toBeNull();
    for (const part of ["Range", "Tempo", "Stability", "Technique"]) expect(screen.getByLabelText(`${part}, held in 12 of 12 reps`)).toBeTruthy();
  });

  it("a rep the camera did not see in full: a mark and no wave, said under the waves, and never counted", async () => {
    const gone = (v: readonly (number | null)[]) => v.map((x, i) => (i === 2 ? null : x));
    const q = numbers(6);
    await open(workout([set(0, { ...q, depth: gone(q.depth), back: gone(q.back ?? []), outMs: gone(q.outMs), backMs: gone(q.backMs) }, 100)], 100)).drawn;
    await openReport();
    const strip = screen.getByTestId("report-set-1");
    const wide = strip.children[1];
    if (wide === undefined || typeof wide === "string") throw new Error("no strip");
    await act(async () => { await fireEvent(wide, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 46 } } }); });
    const paths = within(strip).queryAllByTestId("wave");
    expect(paths).toHaveLength(5);
    expect(within(strip).queryAllByTestId("wave-unseen")).toHaveLength(1);
    expect(screen.getByText(/A grey mark is a rep the camera did not see in full\.$/)).toBeTruthy();
    expect(screen.getByLabelText("Range, held in 5 of 5 reps")).toBeTruthy();
    expect(stood()).toEqual(["Every rep the camera saw in full matched your best one."]);
  });
});

describe("from History", () => {
  const tired = () => {
    const q = numbers(12);
    const change = (list: readonly number[], v: Record<number, number>) => list.map((x, i) => v[i + 1] ?? x);
    return { ...q, depth: change(q.depth as number[], { 8: 86, 9: 84, 10: 82, 11: 78, 12: 74 }), range: change(q.range, { 8: 90, 9: 85, 10: 80, 11: 70, 12: 60 }), technique: change(q.technique as number[], { 11: 50, 12: 50 }) };
  };

  it("the box has a row for each exercise the camera judged; its report says what the drawing says, and Done closes it", async () => {
    await open(workout([set(0, numbers(12), 98), set(1, tired(), 80, { knees_cave_in: 2 }), byHand(2), set(3, numbers(10), 97, {}, "barbell_curl", "Barbell Curl")], 92)).drawn;
    const box = within(await screen.findByTestId("form-box"));
    expect(box.getByLabelText("Form score 92, Grade A+ · Excellent, 2 exercises · 3 sets with the camera")).toBeTruthy();
    expect(box.getByRole("button", { name: "Barbell Curl, 1 set · 10 reps, form score 97. Open its form report" })).toBeTruthy();
    expect(box.queryByText(/Plank/)).toBeNull();
    // Each row says what a press does, in words, whether or not the phone lets it glow (Kd at the click-through); none here, with no motion.
    expect(box.getAllByText("See report")).toHaveLength(2);
    expect(box.getByTestId("form-row-light-barbell_curl")).toHaveStyle({ opacity: 0 });
    await openReport();
    expect(await screen.findByLabelText("Form score 89, Grade A · Great, 2 sets · 24 reps with the camera, 5 more than last time")).toBeTruthy();
    expect(screen.getByLabelText("Set 2, 12 reps, form score 80")).toBeTruthy();
    expect(screen.getByText("How your 24 reps held")).toBeTruthy();
    expect(screen.getByLabelText("Range, held in 19 of 24 reps")).toBeTruthy();
    expect(stood()).toEqual(["Knees caving inward, 2 reps", "19% less deep, Set 2, reps 8 to 12"]);
    expect(screen.getByText("Keep your knees in line with your toes.")).toBeTruthy();
    // This workout's own place on the line, a later one after it.
    expect(within(screen.getByTestId("report-past")).getByLabelText("15 Dec, 84. 20 Dec, 89. 22 Dec, 91")).toBeTruthy();
    expect(within(screen.getByTestId("report-past")).getByText("Barbell Back Squat · 3 workouts")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("Next time")).toBeNull();
    expect(screen.getByTestId("form-box")).toBeTruthy();
  });

  it("the last scores that cannot load say so, Try again reads them, and the rest of the report is there all the while", async () => {
    let answer: Reply = { status: 500, body: { error: "internal", message: "x" } };
    await open(workout([set(0, numbers(12), 100)], 100), () => answer).drawn;
    await openReport();
    expect(await screen.findByText("Your last scores couldn’t load.")).toBeTruthy();
    expect(screen.queryByText(/than last time/)).toBeNull();
    expect(stood()).toEqual(["Every rep matched your best one."]);
    answer = past([[LEGS, "2026-12-20", 100]]);
    await fireEvent.press(screen.getByRole("button", { name: "Load your last scores again" }));
    expect(await screen.findByText("Barbell Back Squat · 1 workout")).toBeTruthy();
    // One score is no line: it says where the next ones come. The first the server has: no guess at one before it.
    expect(screen.getByText("Your next scores for this exercise show here.")).toBeTruthy();
    expect(screen.queryByText(/last time/)).toBeNull();
  });

  it("the free plan: which days its line shows; and a workout older than them is not compared with the newer ones", async () => {
    await open(workout([set(0, numbers(12), 100)], 100), () => past([[LATER, "2026-12-22", 91]], 7)).drawn;
    await openReport();
    expect(await screen.findByText("Barbell Back Squat · 1 workout · Last 7 days")).toBeTruthy();
    expect(screen.queryByText(/last time/)).toBeNull();
  });

  it("a workout kept without its reps' numbers has the box it had, with nothing to open", async () => {
    const { s, drawn } = open(workout([set(0, null, 88, { lean_forward: 2 })], 88));
    await drawn;
    const box = within(await screen.findByTestId("form-box"));
    expect(box.getByLabelText("Form score 88, Grade A · Great, Barbell Back Squat · 1 set with the camera")).toBeTruthy();
    expect(box.getByLabelText("Leaning too far forward, 2 reps. Keep your chest up.")).toBeTruthy();
    expect(box.queryByRole("button")).toBeNull();
    expect(s.paths()).not.toContain(FORM);
  });
});

describe("after a workout the server does not have yet", () => {
  // The screen after a workout with no internet: the phone holds the reps, the server the last scores.
  const onIts = async (onServer: "waiting" | "refused") => {
    const s = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), [FORM]: () => past([[EARLIER, "2026-12-15", 84]]) });
    const sets = [set(0, numbers(12), 100)].map(formSetOfHistory);
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 432, height: 960 }, insets: { top: 40, bottom: 20, left: 0, right: 0 } }}>
        <SessionProvider server={{ apiUrl: "http://localhost:3000", ask: s.ask }} store={memoryStore(kept(1))} google={noGoogle}>
          <ReportPage exercise="barbell_back_squat" sets={sets} named={() => ({ name: "Barbell Back Squat", kind: "strength", picture: null, clip: null })} units="metric" workoutId={LEGS} onServer={onServer} onClose={() => undefined} />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    expect(await screen.findByText("Every rep matched your best one.")).toBeTruthy();
    return s;
  };

  it("on its way: the report is whole, and the last workouts say when they show, with nothing asked and no earlier score taken for the last time", async () => {
    const s = await onIts("waiting");
    expect(screen.getByText("Shows here once this workout reaches your account.")).toBeTruthy();
    expect(screen.queryByText(/than last time/)).toBeNull();
    expect(s.paths()).not.toContain(FORM);
  });

  it("refused by the server: the report is whole, with no last workouts it will never join", async () => {
    const s = await onIts("refused");
    expect(screen.queryByText("Your last workouts")).toBeNull();
    expect(s.paths()).not.toContain(FORM);
  });
});

describe("its picture and How to do it", () => {
  const light = (key: string) => {
    const dot = screen.getByTestId(`report-tag-${key}`).children[0];
    if (dot === undefined || typeof dot === "string") throw new Error("no dot");
    return ([] as { backgroundColor?: string }[]).concat(dot.props["style"] as { backgroundColor?: string }[]).at(-1)?.backgroundColor;
  };

  it("the exercise's own picture with the body's lines and a tag at each part the camera looked at, each in its light", async () => {
    keepLibrary();
    const q = numbers(12);
    await open(workout([set(0, { ...q, depth: q.depth.map((v, i) => (i === 11 ? 80 : v)), range: q.range.map((v, i) => (i === 11 ? 75 : v)) }, 98)], 98)).drawn;
    await openReport();
    const top = within(await screen.findByTestId("report-top"));
    expect(top.getByTestId("camera-ask-body")).toBeTruthy();
    expect(top.queryByTestId("camera-ask-corners")).toBeNull();
    // Its own wall and floor run to the phone's edges, never the page's black beside a tall picture.
    expect(top.getByTestId("picture-room")).toBeTruthy();
    expect(top.queryByTestId("camera-ask-side")).toBeNull();
    expect(light("range")).toBe(colours.ledAmber);
    expect(light("stability")).toBe(colours.ledGreen);
    // It checks one mistake from the front and one from the side, and the camera saw one of them: none made, so neither is lit.
    expect(screen.queryByTestId("report-tag-mistake")).toBeNull();
  });

  it("one hand a set (54t-iii): the Dumbbell Squat Snatch's Range points at the hand with the dumbbell, not the empty one held out in front", async () => {
    keepLibrary("dumbbell_squat_snatch");
    // A small phone with large text, as reportShapes.test.ts draws one: at some sizes the tag finds the right hand by itself.
    Dimensions.set({ window: { ...WINDOW, width: 360, height: 760, fontScale: 1.3 } });
    await open(workout([set(0, numbers(6, { technique: null, stability: null }), 100, {}, "dumbbell_squat_snatch", "Dumbbell Squat Snatch")], 100), undefined, 24).drawn;
    await fireEvent.press(await screen.findByRole("button", { name: /^Dumbbell Squat Snatch, .*Open its form report$/ }));
    const at = await screen.findByTestId("report-at-range");
    // The dumbbell is overhead; the empty hand is as low as the hips.
    expect(at.props["cy"]).toBeLessThan(90);
  });

  it("a mistake the camera saw made: its own part, in amber", async () => {
    keepLibrary();
    const q = numbers(12);
    await open(workout([set(0, { ...q, technique: all(12, 100).map((v, i) => (i > 9 ? 50 : v)) }, 92, { knees_cave_in: 2 })], 92)).drawn;
    await openReport();
    await screen.findByTestId("report-top");
    expect(within(screen.getByTestId("report-tag-mistake")).getByText("Knees")).toBeTruthy();
    expect(light("mistake")).toBe(colours.ledAmber);
    expect(light("range")).toBe(colours.ledGreen);
  });

  it("How to do it opens the exercise's page on its instructions, with nothing to start; closed, the report is still there", async () => {
    keepLibrary();
    await open(workout([set(0, numbers(12), 100)], 100)).drawn;
    await openReport();
    await fireEvent.press(await screen.findByRole("button", { name: "How to do Barbell Back Squat" }));
    expect(await screen.findByText(/^Set the bar in a rack at about mid-chest height/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Start|Add to workout|Added to workout)/ })).toBeNull();
    // The exercise's page lies inside the report's, so its Close is drawn before the report's own.
    const [close] = screen.getAllByTestId("close-Barbell Back Squat");
    if (close === undefined) throw new Error("no close");
    await fireEvent.press(close);
    expect(screen.queryByText(/^Set the bar in a rack at about mid-chest height/)).toBeNull();
    expect(stood()).toEqual(["Every rep matched your best one."]);
  });

  it("an exercise the phone's Library does not hold: the app's picture of its kind, its name, and no How to do it", async () => {
    await open(workout([set(0, numbers(12), 100)], 100)).drawn;
    await openReport();
    expect(screen.queryByTestId("report-top")).toBeNull();
    expect(screen.queryByRole("button", { name: /^How to do/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });
});
