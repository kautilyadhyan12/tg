// Workout → Exercises: the Exercise Library on the phone (ROADMAP Stage 5 63a). The worst thing it could do to
// a person is open an exercise without saying it has cautions, so that is tested first, on every tab of the page (since
// 65b they drop down from one Safety row, Kd's drawing, which shows the warning sign and how many on every tab). The
// exercises are the real files, sent as the server publishes them.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { heartSums, type OnboardingAnswers } from "@app/shared";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, AppState, Platform, ScrollView, StyleSheet, TextInput, type AppStateStatus, type StyleProp, type ViewStyle } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { App } from "../../src/App";
import { DONE_SAYS } from "../../src/look/DoneBar";
import { Gesture, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { pictures } from "../../src/look/pictures";
import { FIGURES, type FigureName } from "../../src/library/figures";
import { DOUBLE_TAP_ZOOM, toStage, WHOLE, zoomAbout, type View as Zoom } from "../../src/library/stage";
import { forgetStores } from "../../src/library/myWorkout";
import { keepTiming } from "../../src/library/keeper";
import { cleanMedia, fetchMedia, forgetAskedMedia, keptMedia, shownTiming } from "../../src/library/media";
import * as libraryFiles from "../../src/library/files";
import { entryOf } from "../../src/library/savedWorkouts";
import type { PhotoSignIn } from "../../src/screens/gym/photoFiles";
import { heartNative } from "../../src/heart/heartNative";
import { loadMonitor, resetHeart, saveMonitor } from "../../src/heart/monitor";
import { startRun } from "../../src/library/workoutRun";
import { forgetHeldCopy, keptText, LIBRARY_PATH } from "../../src/library/store";
import { keptFrom } from "../../src/look/Page";
import type { Ask } from "../../src/session/calls";
import { dayKey, fakeServer, kept, lost, memoryStore, never, RAVI, refusal, setupAnswers, tokens, type Reply, type Route } from "../kit";

const extra = { copyName: "Exercise 2", apiUrl: "http://localhost:3000" };
const FOLDER = `${__dirname}/../../../../packages/shared/library/exercises/`;
const METS: Record<string, number> = { squat: 3, plank: 2.8, barbell_curl: 3.5 };
const PLANK_CAUTION = "If you feel pain in your lower back, stop at once and see a qualified professional.";

/** The three exercises these tests were written about, read from their real files. The Library grows file by file
 *  (job 65), so a test that counts it names what it counts; 62a's tests read every file in the folder. */
const TESTED = ["barbell_curl.json", "plank.json", "squat.json"];

function download(more: Record<string, unknown>[] = [], fingerprint = "a".repeat(64), files: readonly string[] = TESTED) {
  const exercises = files.map((name) => {
    const file = JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as Record<string, unknown>;
    return { ...file, status: "live", met: METS[String(file.id)] ?? 3 };
  });
  return { fingerprint, version: 1, list: { exercises: [...exercises, ...more], camera: [] } };
}

/** A person who has answered setup and the training questions (14f asks those where Workout needs them; these tests are
 *  not about them). */
const ANSWERS: OnboardingAnswers = {
  displayName: "Ravi", weightGoal: null, fitnessGoals: [], age: null, under18: false, gender: null, heightCm: null, weightKg: null, targetWeightKg: null,
  pace: null, dayActivity: null, fitnessLevel: "beginner", pushUpsMax: null, plankHoldSeconds: null, trainingDays: null, sessionMinutes: null,
  availableEquipment: ["dumbbells"], trainingPlaces: ["gym"], diet: null, mealsPerDay: null, onboardingCompleted: true, updatedAt: null,
};

/** The server: the Library answered as the api does (304 to the copy's own fingerprint), setup's answers with
 *  `gender`. `library` may change between calls (no internet, then back). */
function libraryServer(
  opts: { library?: () => Reply; gender?: OnboardingAnswers["gender"]; weightKg?: number | null; onboarding?: Route; records?: Record<string, () => Reply> } = {},
) {
  let library = opts.library ?? ((): Reply => ({ status: 200, body: download() }));
  const records = Object.fromEntries(
    ["barbell_curl", "plank", "squat"].map((id) => [`/v1/training/exercises/${id}/records`, opts.records?.[id] ?? (() => ({ status: 200, body: noRecords(id) }))]),
  );
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me/onboarding":
      opts.onboarding ?? (() => ({ status: 200, body: { answers: { ...ANSWERS, gender: opts.gender ?? null, weightKg: opts.weightKg ?? null }, plan: null, missing: ["goal"] } })),
    ...records,
  });
  const libraryAsks: (string | undefined)[] = [];
  const ask: Ask = async (url, init) => {
    if (new URL(url).pathname !== LIBRARY_PATH) return server.ask(url, init);
    const tag = init.headers?.["if-none-match"];
    libraryAsks.push(tag);
    const reply = library();
    if (reply.status === 200 && tag === `"${(reply.body as { fingerprint: string }).fingerprint}"`) {
      return { ok: false, status: 304, json: () => Promise.reject(new Error("a 304 has no body")) };
    }
    return { ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) };
  };
  return { ask, libraryAsks, asked: server.asked, set: (next: () => Reply) => { library = next; } };
}

/** An exercise's records as the server answers them for somebody who never did it (63c). */
function noRecords(exercise: string) {
  return { exercise, reps: { heaviest: null, mostReps: null, bestEstimated1rm: null, mostLifted: null }, time: { longestHold: null, heaviest: null }, recent: [], days: {}, limitedToDays: null };
}

const W = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ON = (day: number) => new Date(2026, 10, day, 18, 0).toISOString();
const done = (workout: number, reps: number, grams: number | null) => ({ workoutId: W(workout), startedAt: ON(workout), position: 0, done: reps, weightGrams: grams });
const best = (workout: number, heaviestGrams: number, mostReps: number) => ({ workoutId: W(workout), startedAt: ON(workout), reps: { heaviestGrams, mostReps }, time: { longestHold: null, heaviestGrams: null } });

/** Barbell Curl as the drawing has it: 35 kg x 8 on 14 Nov, 15 reps at 20 kg on 2 Nov, an estimate of 44.3 kg,
 *  880 kg in one workout, and the last three times. */
const CURL_RECORDS = {
  exercise: "barbell_curl",
  reps: { heaviest: done(14, 8, 35_000), mostReps: done(2, 15, 20_000), bestEstimated1rm: { ...done(14, 8, 35_000), estimateGrams: 44_333 }, mostLifted: { workoutId: W(14), startedAt: ON(14), grams: 880_000 } },
  time: { longestHold: null, heaviest: null },
  recent: [best(2, 25_000, 15), best(6, 30_000, 10), best(14, 35_000, 8)],
  // The server's own day of each workout (in the zone it was done in), never the phone's.
  days: { [W(2)]: "2026-11-02", [W(6)]: "2026-11-06", [W(14)]: "2026-11-14" },
  limitedToDays: null,
};

/** A point inside a shape: the middle of the widest run across it, on the row through its middle. */
function insideOf(d: string): [number, number] {
  const p = (d.match(/-?\d+/g) ?? []).map(Number);
  const ys = p.filter((_, i) => i % 2 === 1);
  const y = (Math.min(...ys) + Math.max(...ys)) / 2 + 0.5;
  const xs: number[] = [];
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi, xj, yj] = [p[i * 2] ?? 0, p[i * 2 + 1] ?? 0, p[j * 2] ?? 0, p[j * 2 + 1] ?? 0];
    if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  xs.sort((a, b) => a - b);
  let best: [number, number, number] = [0, y, -1];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const a = xs[i] ?? 0;
    const b = xs[i + 1] ?? 0;
    if (b - a > best[2]) best = [(a + b) / 2, y, b - a];
  }
  return [best[0], best[1]];
}

const noInternet = (): Reply => {
  throw new Error("Network request failed");
};

/** Lets the app's own waits finish inside act, so what they set is drawn. */
const settle = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

async function openLibrary(ask: Ask) {
  await render(<App extra={extra} store={memoryStore(kept(1))} ask={ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
}
/** The Library open with this many cards. Its whole number is said on the screen only from 200 exercises on (53k). */
const cardsListed = (count: number) =>
  waitFor(() => {
    expect(screen.getAllByRole("button", { name: /^(Add .+ to|Remove .+ from) My Workout$/ })).toHaveLength(count);
  });
const openExercise = async (name: RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};

beforeEach(() => {
  // The phone's files outlive a test in the stand-in: each test starts on a phone that never opened the Library.
  for (const one of Paths.document.list()) if (one.name.startsWith("library-") || one.name.startsWith("figure-") || one.name.startsWith("my-workout-") || one.name.startsWith("workout") || one.name.startsWith("saved-") || one.name.startsWith("own-sets-") || one.name.startsWith("exercises-done-")) one.delete();
  forgetStores();
  // A named My Workout saves itself a short pause after each change (64c): short here, so a test waits for it.
  keepTiming.pauseMs = 20;
  // A phone without the camera's module, as 64a's workouts were built: every set by hand. The camera in a workout is
  // workoutCamera.test.tsx's (64b-ii).
  jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = true;
});

describe("62a: each exercise's own picture", () => {
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const GOBLET = "the goblet squat's own picture";
  const RDL = "the Romanian deadlift's own picture";
  const gobletFile = `${sha(GOBLET)}.webp`;
  const rdlFile = `${sha(RDL)}.webp`;
  /** Two real files of the folder, each given a picture whose name is the sha256 of its test bytes. */
  const withOwn = (name: string, file: string, ground: string) => {
    const real = JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as Record<string, unknown>;
    return { ...real, status: "live", met: 5, picture: { file, width: 720, height: 1280, bytes: 30, ground }, clip: null };
  };
  const both = () => download([withOwn("kettlebell_goblet_squat.json", gobletFile, "#D5D5D5"), withOwn("dumbbell_romanian_deadlift.json", rdlFile, "#D1D1D1")]);
  /** What the server's media address answers, by name; a name it does not hold is refused as a 404. */
  const served = new Map<string, string>();
  const asked: { url: string; auth: string | undefined }[] = [];
  const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();
  /** The address a picture is drawn from. */
  const uriOf = (element: { props: { source?: unknown } }): string => {
    const source = element.props.source;
    return typeof source === "object" && source !== null && "uri" in source && typeof source.uri === "string" ? source.uri : "";
  };

  beforeEach(() => {
    served.clear();
    asked.length = 0;
    forgetAskedMedia();
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to, options) => {
      asked.push({ url, auth: options?.headers?.authorization });
      const name = url.slice(url.lastIndexOf("/") + 1);
      const body = served.get(name);
      if (body === undefined) return Promise.reject(new Error("UnableToDownload: 404"));
      (to as File).write(body);
      return Promise.resolve(to as File);
    });
  });
  afterEach(() => {
    if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
  });

  it("the worst thing: each exercise shows its own picture, never another's, asked for signed in by its own name", async () => {
    served.set(gobletFile, GOBLET);
    served.set(rdlFile, RDL);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    const goblet = await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    const rdl = await screen.findByTestId("own-picture-dumbbell_romanian_deadlift");
    expect(uriOf(goblet).endsWith(`/library-media/${gobletFile}`)).toBe(true);
    expect(uriOf(rdl).endsWith(`/library-media/${rdlFile}`)).toBe(true);
    // An exercise with no picture of its own keeps the app's picture of its kind; one whose picture has not come stands on its
    // own wall and floor, never under a photo of another exercise (21o).
    expect(screen.getByTestId("kind-picture-plank")).toBeTruthy();
    expect(screen.queryByTestId("kind-picture-squat")).toBeNull();
    expect(screen.queryByTestId("own-picture-squat")).toBeNull();
    expect(screen.getByTestId("card-ground-squat")).toBeTruthy();
    // Only what the list's own files name is asked for: the squat's real picture (65a) and the Barbell Curl's (65f) among them, never a
    // guess; since 53m-i the small one made for the lists.
    const smallOf = (id: string): string => (JSON.parse(readFileSync(`${FOLDER}${id}.json`, "utf8")) as { picture: { small: { file: string } } }).picture.small.file;
    expect(asked.map((a) => a.url).sort()).toEqual([rdlFile, gobletFile, smallOf("squat"), smallOf("barbell_curl")].map((f) => `${extra.apiUrl}/v1/library/media/${f}`).sort());
    expect(asked.every((a) => a.auth?.startsWith("Bearer ") === true)).toBe(true);
  });

  it("what comes under a name that is not that file (swapped) is thrown away: its own plain wall stays, and no other photo", async () => {
    served.set(gobletFile, RDL);
    served.set(rdlFile, RDL);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    expect(await screen.findByTestId("own-picture-dumbbell_romanian_deadlift")).toBeTruthy();
    await settle(50);
    expect(screen.queryByTestId("own-picture-kettlebell_goblet_squat")).toBeNull();
    expect(screen.queryByTestId("kind-picture-kettlebell_goblet_squat")).toBeNull();
    expect(screen.getByTestId("card-ground-kettlebell_goblet_squat")).toBeTruthy();
    expect(keptMedia(gobletFile)).toBeNull();
    expect(new File(Paths.document, `library-media/${gobletFile}.part`).exists).toBe(false);
  });

  it("a sign-in the server no longer takes is renewed once, and the picture is asked for again with the new one", async () => {
    served.set(gobletFile, GOBLET);
    const plain = jest.mocked(File.downloadFileAsync).getMockImplementation();
    let refused = false;
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to, options) => {
      if (!refused && url.endsWith(gobletFile)) {
        refused = true;
        asked.push({ url, auth: options?.headers?.authorization });
        // Expo's own words on Android for a 401.
        return Promise.reject(new Error("Unable to download file: response has status: 401"));
      }
      if (plain === undefined) return Promise.reject(new Error("no download"));
      return plain(url, to, options);
    });
    // Each renewal gives a new sign-in, as the server does.
    const base = libraryServer({ library: () => ({ status: 200, body: both() }) });
    let renewals = 2;
    const ask: Ask = (url, init) =>
      new URL(url).pathname === "/v1/auth/refresh" ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ tokens: tokens(++renewals) }) }) : base.ask(url, init);
    await openLibrary(ask);
    expect(await screen.findByTestId("own-picture-kettlebell_goblet_squat")).toBeTruthy();
    const goblet = asked.filter((a) => a.url.endsWith(gobletFile));
    expect(goblet).toHaveLength(2);
    expect(goblet[1]?.auth?.startsWith("Bearer ")).toBe(true);
    expect(goblet[1]?.auth).not.toBe(goblet[0]?.auth);
  });

  // 21o (Kd, 2026-12-29: "first time user when they open the exercise libary and cliks a exercise no matter what exercise they
  // clik they are shown this picture a women trying to help a men lift a barbell").
  it("WORST THING: a new phone, no picture come yet: an exercise opened shows no other exercise's photo, on its page or on any card", async () => {
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    await settle(50);
    expect(screen.queryAllByTestId(/^kind-picture-/).map((one) => one.props.testID as string)).toEqual(["kind-picture-plank"]);
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(await screen.findByTestId("page-picture-kettlebell_goblet_squat-ground")).toBeTruthy();
    expect(screen.queryByTestId("page-picture-kettlebell_goblet_squat")).toBeNull();
    // The app's own photo of a strength exercise, the bench press with its helper, is drawn nowhere.
    expect(screen.container.queryAll((node) => node.props["source"] === pictures.benchpress)).toEqual([]);
    expect(screen.getAllByText("Kettlebell Goblet Squat").length).toBeGreaterThan(0);
  });

  it("the page shows the list's small picture until the whole one has come", async () => {
    const SMALL = "the goblet squat's small picture";
    const smallFile = `${sha(SMALL)}.webp`;
    served.set(smallFile, SMALL);
    const goblet = withOwn("kettlebell_goblet_squat.json", gobletFile, "#D5D5D5");
    const small = { ...goblet, picture: { ...(goblet.picture as Record<string, unknown>), small: { file: smallFile, width: 244, height: 432, bytes: 30 } } };
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([small]) }) }).ask);
    await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(uriOf(await screen.findByTestId("page-picture-kettlebell_goblet_squat")).endsWith(smallFile)).toBe(true);
  });

  it("a phone without the picture yet shows its plain wall; once it has come it is kept and never asked for again", async () => {
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    await settle(50);
    expect(screen.queryByTestId("own-picture-kettlebell_goblet_squat")).toBeNull();
    expect(screen.getByTestId("card-ground-kettlebell_goblet_squat")).toBeTruthy();
    await screen.unmount();
    served.set(gobletFile, GOBLET);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    expect(await screen.findByTestId("own-picture-kettlebell_goblet_squat")).toBeTruthy();
    await screen.unmount();
    served.clear();
    asked.length = 0;
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    expect(await screen.findByTestId("own-picture-kettlebell_goblet_squat")).toBeTruthy();
    expect(asked.map((a) => a.url)).not.toContain(`${extra.apiUrl}/v1/library/media/${gobletFile}`);
  });

  it("the page shows the picture whole with the name under it, and My Workout's row shows it small", async () => {
    served.set(gobletFile, GOBLET);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: both() }) }).ask);
    await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    await openExercise(/^Kettlebell Goblet Squat,/);
    const page = await screen.findByTestId("page-picture-kettlebell_goblet_squat");
    expect(uriOf(page).endsWith(gobletFile)).toBe(true);
    expect(page.props.resizeMode).toBe("contain");
    expect(screen.getAllByText("Kettlebell Goblet Squat").length).toBeGreaterThan(0);
    expect(screen.getByText("Goblet squat · Kettlebell squat")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add to workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open My Workout" }));
    expect((await screen.findAllByTestId("own-picture-kettlebell_goblet_squat")).length).toBeGreaterThan(0);
  });

  it("53m-i: the lists show the small picture made for them, never asking for the full one; the exercise's page shows the full one", async () => {
    const SMALL = "the goblet squat's small picture";
    const smallFile = `${sha(SMALL)}.webp`;
    served.set(gobletFile, GOBLET);
    served.set(smallFile, SMALL);
    served.set(rdlFile, RDL);
    const goblet = withOwn("kettlebell_goblet_squat.json", gobletFile, "#D5D5D5");
    const small = { ...goblet, picture: { ...(goblet.picture as Record<string, unknown>), small: { file: smallFile, width: 244, height: 432, bytes: 30 } } };
    // The deadlift's was published before: its list shows its full picture, as before.
    const body = download([small, withOwn("dumbbell_romanian_deadlift.json", rdlFile, "#D1D1D1")]);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body }) }).ask);
    const card = await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    expect(uriOf(card).endsWith(smallFile)).toBe(true);
    expect(uriOf(await screen.findByTestId("own-picture-dumbbell_romanian_deadlift")).endsWith(rdlFile)).toBe(true);
    await settle(50);
    const urls = () => asked.map((a) => a.url.slice(a.url.lastIndexOf("/") + 1));
    expect(urls()).toContain(smallFile);
    expect(urls()).not.toContain(gobletFile);
    // Its own page: the picture itself, whole.
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(uriOf(await screen.findByTestId("page-picture-kettlebell_goblet_squat")).endsWith(gobletFile)).toBe(true);
    // My Workout's row is a list: the small one again.
    await fireEvent.press(screen.getByRole("button", { name: "Add to workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open My Workout" }));
    const rows = await screen.findAllByTestId("own-picture-kettlebell_goblet_squat");
    expect(rows.map(uriOf).every((uri) => uri.endsWith(smallFile))).toBe(true);
  });

  // 65a: Kd's later pictures stand the person on a floor before a wall. One colour round them, the wall's, stopped the floor
  // at the picture's sides, a grey block under her feet on every card; the floor's colour now runs round them from its line.
  it("a picture's wall and floor run on to the edges of its card and its page, each side's wall down its own half, the floor from its line; one with neither keeps one colour", async () => {
    served.set(gobletFile, GOBLET);
    served.set(rdlFile, RDL);
    const wall = { left: ["#C4C2C4", "#C8C6C8", "#CCCACC"], right: ["#C4C2C4", "#BEBCBE", "#B8B6B8"] };
    const floored = { ...withOwn("kettlebell_goblet_squat.json", gobletFile, "#C4C2C4"), picture: { file: gobletFile, width: 720, height: 1280, bytes: 30, ground: "#C4C2C4", wall, floor: { at: 906, colour: "#8B8784" } } };
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([floored, withOwn("dumbbell_romanian_deadlift.json", rdlFile, "#D1D1D1")]) }) }).ask);
    await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    await screen.findByTestId("own-picture-dumbbell_romanian_deadlift");
    const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
    const laidOut = async (id: string, width: number, height: number) => {
      await fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    };
    // The card's top, 124 tall, and the small picture in it: the wall's shading from its top to its floor line, 906 of 1280
    // rows down, then the floor to the foot.
    const line = (124 * 906) / 1280;
    for (const id of ["card-ground-kettlebell_goblet_squat", "own-ground-kettlebell_goblet_squat"]) {
      expect(styleOf(id).backgroundColor).toBe("#C4C2C4");
      await laidOut(id, 182, 124);
      expect(styleOf(`${id}-wall-left`)).toMatchObject({ left: 0, width: "50%", top: 0, height: line, experimental_backgroundImage: "linear-gradient(to bottom, #C4C2C4, #C8C6C8, #CCCACC)" });
      expect(styleOf(`${id}-wall-right`)).toMatchObject({ right: 0, width: "50%", top: 0, height: line, experimental_backgroundImage: "linear-gradient(to bottom, #C4C2C4, #BEBCBE, #B8B6B8)" });
      expect(styleOf(`${id}-floor`)).toMatchObject({ backgroundColor: "#8B8784", top: line, bottom: -0 });
    }
    // The deadlift's picture has neither: its one colour all round, as before.
    await laidOut("card-ground-dumbbell_romanian_deadlift", 182, 124);
    expect(styleOf("card-ground-dumbbell_romanian_deadlift").backgroundColor).toBe("#D1D1D1");
    expect(screen.queryByTestId("card-ground-dumbbell_romanian_deadlift-wall-left")).toBeNull();
    expect(screen.queryByTestId("card-ground-dumbbell_romanian_deadlift-wall-right")).toBeNull();
    expect(screen.queryByTestId("card-ground-dumbbell_romanian_deadlift-floor")).toBeNull();
    // The page: the picture whole in a box narrower than its shape, centred; the floor runs on under it, over the band's foot.
    await openExercise(/^Kettlebell Goblet Squat,/);
    await screen.findByTestId("page-picture-kettlebell_goblet_squat");
    await laidOut("page-picture-kettlebell_goblet_squat-ground", 360, 800);
    expect(styleOf("page-picture-kettlebell_goblet_squat-ground-wall-left")).toMatchObject({ top: 80, height: (640 * 906) / 1280 });
    expect(styleOf("page-picture-kettlebell_goblet_squat-ground-wall-right")).toMatchObject({ top: 80, height: (640 * 906) / 1280 });
    expect(styleOf("page-picture-kettlebell_goblet_squat-ground-floor")).toMatchObject({ backgroundColor: "#8B8784", top: 80 + (640 * 906) / 1280, bottom: -16 });
  });

  it("a wide picture's floor meets its card's floor in one line, the picture stopping short of the small muscle box (65c); a tall one's is where it was", async () => {
    served.set(gobletFile, GOBLET);
    served.set(rdlFile, RDL);
    const wall = { left: ["#D4D4D4", "#D4D3D3"], right: ["#D4D4D4", "#D4D4D4"] };
    const wide = { ...withOwn("kettlebell_goblet_squat.json", gobletFile, "#D4D4D4"), picture: { file: gobletFile, width: 1280, height: 720, bytes: 30, ground: "#D4D4D4", wall, floor: { at: 494, colour: "#A7A6A7" } } };
    const tall = { ...withOwn("dumbbell_romanian_deadlift.json", rdlFile, "#D4D4D4"), picture: { file: rdlFile, width: 720, height: 1280, bytes: 30, ground: "#D4D4D4", wall, floor: { at: 906, colour: "#A7A6A7" } } };
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([wide, tall]) }) }).ask);
    await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    await screen.findByTestId("own-picture-dumbbell_romanian_deadlift");
    const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
    // The picture's own box: the card's 182 less what its style leaves the muscle box on the right.
    const right = (StyleSheet.flatten(screen.getByTestId("own-picture-kettlebell_goblet_squat").parent?.props.style as StyleProp<ViewStyle>)).right;
    expect(right).toBe(58);
    const scale = (182 - 58) / 1280;
    for (const [id, line] of [["kettlebell_goblet_squat", (124 - 720 * scale) / 2 + 494 * scale], ["dumbbell_romanian_deadlift", (124 * 906) / 1280]] as const) {
      await fireEvent(screen.getByTestId(`card-ground-${id}`), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 182, height: 124 } } });
      expect(styleOf(`card-ground-${id}-floor`).top).toBeCloseTo(line, 6);
    }
  });

  it("with no small muscle box (the setup answer not known), a wide picture has the card's whole width, and its floor line with it", async () => {
    // The setup's answer held back until the test has looked, then let go, so no request outlives the test.
    let release: (reply: Reply) => void = () => undefined;
    const held = () => new Promise<Reply>((resolve) => { release = resolve; });
    served.set(gobletFile, GOBLET);
    const wall = { left: ["#D4D4D4", "#D4D3D3"], right: ["#D4D4D4", "#D4D4D4"] };
    const wide = { ...withOwn("kettlebell_goblet_squat.json", gobletFile, "#D4D4D4"), picture: { file: gobletFile, width: 1280, height: 720, bytes: 30, ground: "#D4D4D4", wall, floor: { at: 494, colour: "#A7A6A7" } } };
    await openLibrary(libraryServer({ gender: "female", onboarding: held, library: () => ({ status: 200, body: download([wide]) }) }).ask);
    await screen.findByTestId("own-picture-kettlebell_goblet_squat");
    await fireEvent(screen.getByTestId("card-ground-kettlebell_goblet_squat"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 182, height: 124 } } });
    const scale = 182 / 1280;
    const floor = StyleSheet.flatten(screen.getByTestId("card-ground-kettlebell_goblet_squat-floor").props.style as StyleProp<ViewStyle>);
    expect(floor.top).toBeCloseTo((124 - 720 * scale) / 2 + 494 * scale, 6);
    release(refusal(500, "server_error", "Not now."));
    await settle(50);
  });

  it("every exercise in the real folder is offered, each on its own plain wall until its picture has come; the app's picture only for one with none", async () => {
    const all = readdirSync(FOLDER);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([], "b".repeat(64), all) }) }).ask);
    await cardsListed(all.length);
    await settle(50);
    const none = all.map((name) => JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as { id: string; picture?: unknown }).filter((e) => (e.picture ?? null) === null).map((e) => e.id);
    expect(screen.queryAllByTestId(/^kind-picture-/).map((one) => one.props.testID as string)).toEqual(none.map((id) => `kind-picture-${id}`));
    expect(screen.getAllByTestId(/^card-ground-(?!.*-(wall-left|wall-right|floor|above)$)/)).toHaveLength(all.length - none.length);
  });
});

describe("62b: each exercise's clip plays", () => {
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const BYTES = {
    gobletPicture: "the goblet squat's own picture",
    gobletClip: "the goblet squat's own clip",
    rdlPicture: "the Romanian deadlift's own picture",
    rdlClip: "the Romanian deadlift's own clip",
  };
  type Key = keyof typeof BYTES;
  const KEYS = Object.keys(BYTES) as Key[];
  const name = (key: Key) => `${sha(BYTES[key])}.${key.endsWith("Clip") ? "mp4" : "webp"}`;
  /** A real file of the folder with its own picture and clip, each named by the sha256 of its test bytes. */
  const withMedia = (file: string, picture: string, clip: string, ground: string) => {
    const real = JSON.parse(readFileSync(`${FOLDER}${file}`, "utf8")) as Record<string, unknown>;
    return { ...real, status: "live", met: 5, picture: { file: picture, width: 720, height: 1280, bytes: 30, ground }, clip: { file: clip, width: 720, height: 1280, bytes: 30, seconds: 4 } };
  };
  const library = () =>
    download([
      withMedia("kettlebell_goblet_squat.json", name("gobletPicture"), name("gobletClip"), "#D5D5D5"),
      withMedia("dumbbell_romanian_deadlift.json", name("rdlPicture"), name("rdlClip"), "#D1D1D1"),
    ]);
  const open = () => openLibrary(libraryServer({ library: () => ({ status: 200, body: library() }) }).ask);
  const served = new Map<string, string>();
  const asked: string[] = [];
  const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();
  const serveAll = () => {
    for (const key of KEYS) served.set(name(key), BYTES[key]);
  };
  const fileOf = (uri: unknown) => String(uri).slice(String(uri).lastIndexOf("/") + 1);
  /** The clip players on the screen: each with the clip it plays and whether it is playing. */
  const players = () => screen.queryAllByTestId("clip-player").map((p) => ({ file: fileOf(p.props.uri), playing: p.props.playing as boolean }));
  type ClipMock = { missing: boolean; firstFrame: "now" | "held"; release: (uri: string) => void; reset: () => void };
  const clipMock = () => jest.requireMock<{ clipPlayer: ClipMock }>("../../src/library/clipNative").clipPlayer;
  /** Whether a clip's box shows: it stays unseen (opacity 0) until its own first frame is drawn. */
  const clipShows = (id: string) => StyleSheet.flatten(screen.getByTestId(`clip-${id}`).props.style as StyleProp<ViewStyle>).opacity !== 0;
  /** Goblet squat (one set, then a rest), the Romanian deadlift (one set), then Squat, which has no clip. */
  const keptWorkout = () => {
    const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
    if (file.exists) file.delete();
    file.create();
    const plan = (restSeconds: number | null) => ({ measuredIn: "reps", sets: [{ target: 2, weightGrams: null, restSeconds }] });
    file.write(
      JSON.stringify({ v: 2, name: "Legs", items: [{ id: "kettlebell_goblet_squat", plan: plan(30) }, { id: "dumbbell_romanian_deadlift", plan: plan(null) }, { id: "squat", plan: plan(null) }] }),
    );
  };
  const startWorkout = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
  };

  beforeEach(() => {
    served.clear();
    asked.length = 0;
    forgetAskedMedia();
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to) => {
      asked.push(fileOf(url));
      const body = served.get(fileOf(url));
      if (body === undefined) return Promise.reject(new Error("UnableToDownload: 404"));
      (to as File).write(body);
      return Promise.resolve(to as File);
    });
    for (const one of Paths.document.list()) if (one.name === "library-media") one.delete();
  });
  afterEach(() => {
    if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
    clipMock().reset();
  });

  it("the worst thing: a workout shows the clip of the exercise being done, the next one's in a rest, and never the last one's", async () => {
    serveAll();
    keptWorkout();
    await open();
    await startWorkout();
    expect(await screen.findByText("Exercise 1 of 3 · Set 1 of 1")).toBeTruthy();
    await waitFor(() => {
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
    });
    expect(screen.getByTestId("clip-kettlebell_goblet_squat")).toBeTruthy();
    // The set done, a rest: the exercise coming up next, its clip and none other.
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Coming up next")).toBeTruthy();
    expect(screen.getAllByText("Dumbbell Romanian Deadlift").length).toBeGreaterThan(0);
    expect(players()).toEqual([{ file: name("rdlClip"), playing: true }]);
    expect(screen.queryByTestId("clip-kettlebell_goblet_squat")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    expect(await screen.findByText("Exercise 2 of 3 · Set 1 of 1")).toBeTruthy();
    expect(players()).toEqual([{ file: name("rdlClip"), playing: true }]);
    // Squat has no clip and no picture of its own: no clip at all, its kind's picture as before.
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Exercise 3 of 3 · Set 1 of 1")).toBeTruthy();
    expect(players()).toEqual([]);
    expect(screen.queryByTestId("workout-picture-dumbbell_romanian_deadlift")).toBeNull();
  });

  it("the worst thing, slow internet: while the next exercise's clip is still coming, no clip shows, never the last one's", async () => {
    serveAll();
    keptWorkout();
    // The Romanian deadlift's clip never finishes coming.
    const plain = jest.mocked(File.downloadFileAsync).getMockImplementation();
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to, options) => {
      if (fileOf(url) === name("rdlClip")) return new Promise<File>(() => undefined);
      if (plain === undefined) return Promise.reject(new Error("no download"));
      return plain(url, to, options);
    });
    await open();
    await startWorkout();
    await waitFor(() => {
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
    });
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Coming up next")).toBeTruthy();
    await settle(50);
    // Its own picture shows, and no clip at all.
    expect(await screen.findByTestId("workout-picture-dumbbell_romanian_deadlift")).toBeTruthy();
    expect(players()).toEqual([]);
  });

  it("the worst thing, a clip still loading: the next exercise's own picture shows until its own clip's first frame, never the last clip", async () => {
    clipMock().firstFrame = "held";
    serveAll();
    keptWorkout();
    await open();
    await startWorkout();
    await waitFor(() => {
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
    });
    const gobletUri = String(screen.getByTestId("clip-player").props.uri);
    // Until its first frame is drawn the clip is unseen, and the picture under it is what shows.
    expect(clipShows("kettlebell_goblet_squat")).toBe(false);
    expect(screen.getByTestId("workout-picture-kettlebell_goblet_squat")).toBeTruthy();
    await act(() => {
      clipMock().release(gobletUri);
    });
    expect(clipShows("kettlebell_goblet_squat")).toBe(true);
    // The rest: a player of the deadlift's own, unseen while it loads, over the deadlift's picture; the goblet squat's is gone.
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Coming up next")).toBeTruthy();
    expect(players()).toEqual([{ file: name("rdlClip"), playing: true }]);
    expect(clipShows("dumbbell_romanian_deadlift")).toBe(false);
    expect(screen.getByTestId("workout-picture-dumbbell_romanian_deadlift")).toBeTruthy();
    expect(screen.queryByTestId("clip-kettlebell_goblet_squat")).toBeNull();
    // Releasing the old clip's frame again changes nothing; the new one's own frame shows it.
    await act(() => {
      clipMock().release(gobletUri);
    });
    expect(clipShows("dumbbell_romanian_deadlift")).toBe(false);
    await act(() => {
      clipMock().release(String(screen.getByTestId("clip-player").props.uri));
    });
    expect(clipShows("dumbbell_romanian_deadlift")).toBe(true);
  });

  it("every exercise's picture and clip is asked for as the workout opens, so none is missing later with no internet", async () => {
    serveAll();
    keptWorkout();
    await open();
    await startWorkout();
    expect(await screen.findByText("Exercise 1 of 3 · Set 1 of 1")).toBeTruthy();
    await waitFor(() => {
      expect(KEYS.map((key) => keptMedia(name(key)) !== null)).toEqual([true, true, true, true]);
    });
    // With no internet now, the next exercise's clip still plays from the phone, asked for once in all.
    served.clear();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Coming up next")).toBeTruthy();
    expect(players()).toEqual([{ file: name("rdlClip"), playing: true }]);
    expect(asked.filter((f) => f === name("rdlClip"))).toHaveLength(1);
  });

  it("the clip stops on its frame while the workout is paused, and plays again on Resume", async () => {
    serveAll();
    keptWorkout();
    await open();
    await startWorkout();
    await waitFor(() => {
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
    });
    await fireEvent.press(screen.getByRole("button", { name: "Pause workout" }));
    expect(players()).toEqual([{ file: name("gobletClip"), playing: false }]);
    await fireEvent.press(screen.getByRole("button", { name: "Resume workout" }));
    expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
  });

  it("an exercise's page plays its clip over its picture, and the button at its corner stops and starts it", async () => {
    serveAll();
    await open();
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(await screen.findByTestId("page-picture-kettlebell_goblet_squat")).toBeTruthy();
    await waitFor(() => {
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
    });
    await fireEvent.press(screen.getByRole("button", { name: "Pause the clip" }));
    expect(players()).toEqual([{ file: name("gobletClip"), playing: false }]);
    await fireEvent.press(screen.getByRole("button", { name: "Play the clip" }));
    expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
  });

  // The review of 65a: a clip's own wall and floor (its floor is not where its picture's is) run round it on the page and in
  // a workout, the floor on under the band's foot, and a clip made since 65a is not melted again; one made before keeps it.
  describe("a clip's own room", () => {
    const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
    const laidOut = async (id: string, width: number, height: number) => {
      await fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    };
    const goblet = withMedia("kettlebell_goblet_squat.json", name("gobletPicture"), name("gobletClip"), "#D5D5D5");
    const roomed = {
      ...goblet,
      picture: { ...goblet.picture, wall: { left: ["#D5D5D5", "#DADADA"], right: ["#D5D5D5", "#CACACA"] }, floor: { at: 880, colour: "#7E7979" } },
      clip: { ...goblet.clip, wall: { left: ["#D5D5D5", "#E0E0E0"], right: ["#D5D5D5", "#C0C0C0"] }, floor: { at: 900, colour: "#706B6B" } },
    };
    const openRoomed = () =>
      openLibrary(libraryServer({ library: () => ({ status: 200, body: download([roomed, withMedia("dumbbell_romanian_deadlift.json", name("rdlPicture"), name("rdlClip"), "#D1D1D1")]) }) }).ask);

    it("on the page, the clip's own sides and floor, not its picture's, and no melt over it", async () => {
      serveAll();
      await openRoomed();
      await openExercise(/^Kettlebell Goblet Squat,/);
      await waitFor(() => {
        expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      });
      await laidOut("clip-kettlebell_goblet_squat", 360, 800);
      await laidOut("clip-ground-kettlebell_goblet_squat", 360, 800);
      // The clip whole in a box narrower than its shape: 640 tall, 80 down; its floor from row 900 of 1280.
      expect(styleOf("clip-ground-kettlebell_goblet_squat-wall-left")).toMatchObject({ left: 0, width: "50%", top: 80, experimental_backgroundImage: "linear-gradient(to bottom, #D5D5D5, #E0E0E0)" });
      expect(styleOf("clip-ground-kettlebell_goblet_squat-wall-right")).toMatchObject({ right: 0, width: "50%", top: 80, experimental_backgroundImage: "linear-gradient(to bottom, #D5D5D5, #C0C0C0)" });
      expect(styleOf("clip-ground-kettlebell_goblet_squat-floor")).toMatchObject({ backgroundColor: "#706B6B", top: 80 + (640 * 900) / 1280, bottom: -16 });
      expect(screen.queryByTestId("clip-melt-kettlebell_goblet_squat")).toBeNull();
    });

    it("in a workout, the clip's own floor on under its box, the picture's own under the picture, and no melt over the clip", async () => {
      serveAll();
      keptWorkout();
      await openRoomed();
      await startWorkout();
      await waitFor(() => {
        expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      });
      await laidOut("clip-kettlebell_goblet_squat", 360, 400);
      await laidOut("clip-ground-kettlebell_goblet_squat", 360, 400);
      expect(styleOf("clip-ground-kettlebell_goblet_squat-floor")).toMatchObject({ backgroundColor: "#706B6B", bottom: -8 });
      await laidOut("workout-ground-kettlebell_goblet_squat", 360, 400);
      expect(styleOf("workout-ground-kettlebell_goblet_squat-floor")).toMatchObject({ backgroundColor: "#7E7979", bottom: -8 });
      expect(styleOf("workout-ground-kettlebell_goblet_squat-wall-right")).toMatchObject({ experimental_backgroundImage: "linear-gradient(to bottom, #D5D5D5, #CACACA)" });
      expect(screen.queryByTestId("clip-melt-kettlebell_goblet_squat")).toBeNull();
    });

    it("a clip standing in another room than its picture (Kd's front squat, 65c) has its own top's colour above it, never its picture's", async () => {
      serveAll();
      const dark = { ...roomed, clip: { ...roomed.clip, wall: { left: ["#8B8D8C", "#9A9C9B"], right: ["#8B8D8C", "#999B9A"] }, floor: { at: 940, colour: "#878988" } } };
      await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([dark, withMedia("dumbbell_romanian_deadlift.json", name("rdlPicture"), name("rdlClip"), "#D1D1D1")]) }) }).ask);
      await openExercise(/^Kettlebell Goblet Squat,/);
      await waitFor(() => {
        expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      });
      await laidOut("clip-kettlebell_goblet_squat", 360, 800);
      await laidOut("clip-ground-kettlebell_goblet_squat", 360, 800);
      expect(styleOf("clip-ground-kettlebell_goblet_squat")).toMatchObject({ backgroundColor: "#8B8D8C" });
      expect(styleOf("own-ground-kettlebell_goblet_squat")).toMatchObject({ backgroundColor: "#D5D5D5" });
      // Up behind the close button too, to the top of the phone: found on the phone as a light strip over the dark room.
      const up = styleOf("clip-ground-kettlebell_goblet_squat-above");
      expect(up).toMatchObject({ backgroundColor: "#8B8D8C", left: 0, right: 0 });
      expect(up.height).toBeGreaterThan(44);
      expect(up.top).toBe(-Number(up.height));
      // The band is cut to its own edges, so the room run on under the clip never shows a line past the fade.
      const box = screen.getByTestId("page-picture-kettlebell_goblet_squat-ground").parent;
      expect((StyleSheet.flatten(box?.parent?.props.style as StyleProp<ViewStyle>)).overflow).toBe("hidden");
    });

    it("in a workout, that clip's own room runs up behind the top's buttons as well (65c)", async () => {
      serveAll();
      keptWorkout();
      const dark = { ...roomed, clip: { ...roomed.clip, wall: { left: ["#8B8D8C", "#9A9C9B"], right: ["#8B8D8C", "#999B9A"] }, floor: { at: 940, colour: "#878988" } } };
      await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([dark, withMedia("dumbbell_romanian_deadlift.json", name("rdlPicture"), name("rdlClip"), "#D1D1D1")]) }) }).ask);
      await startWorkout();
      await waitFor(() => {
        expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      });
      const up = styleOf("clip-ground-kettlebell_goblet_squat-above");
      expect(up).toMatchObject({ backgroundColor: "#8B8D8C" });
      expect(up.height).toBeGreaterThan(44);
      // Its band is cut to its own edges too, as the page's is.
      const box = screen.getByTestId("workout-ground-kettlebell_goblet_squat").parent;
      expect((StyleSheet.flatten(box?.parent?.props.style as StyleProp<ViewStyle>)).overflow).toBe("hidden");
    });

    it("a clip made before 65a, with no wall or floor of its own, keeps the phone's melt of its edges into its picture's grey", async () => {
      serveAll();
      await open();
      await openExercise(/^Kettlebell Goblet Squat,/);
      await waitFor(() => {
        expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      });
      await laidOut("clip-kettlebell_goblet_squat", 360, 800);
      expect(screen.getByTestId("clip-melt-kettlebell_goblet_squat")).toBeTruthy();
      expect(screen.queryByTestId("clip-ground-kettlebell_goblet_squat-wall-left")).toBeNull();
      expect(screen.queryByTestId("clip-ground-kettlebell_goblet_squat-floor")).toBeNull();
    });
  });

  it("with the phone's Remove animations on, the page waits for Play, and a workout shows the picture alone", async () => {
    // The test setup's own stand-in, its answer put back after: a restore would leave it with none for the tests after this.
    const reduce = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled");
    const setup = reduce.getMockImplementation();
    reduce.mockResolvedValue(true);
    try {
      serveAll();
      keptWorkout();
      await open();
      await openExercise(/^Kettlebell Goblet Squat,/);
      expect(await screen.findByRole("button", { name: "Play the clip" })).toBeTruthy();
      expect(players()).toEqual([{ file: name("gobletClip"), playing: false }]);
      await fireEvent.press(screen.getByRole("button", { name: "Play the clip" }));
      expect(players()).toEqual([{ file: name("gobletClip"), playing: true }]);
      await fireEvent.press(screen.getByRole("button", { name: "Close" }));
      await startWorkout();
      expect(await screen.findByTestId("workout-picture-kettlebell_goblet_squat")).toBeTruthy();
      expect(players()).toEqual([]);
    } finally {
      reduce.mockImplementation(setup ?? (() => Promise.resolve(false)));
    }
  });

  it("a clip not come yet, or refused by its name, is never played: the picture shows, and no pause button", async () => {
    served.set(name("gobletPicture"), BYTES.gobletPicture);
    // What comes under the clip's name is another file: thrown away.
    served.set(name("gobletClip"), BYTES.rdlClip);
    await open();
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(await screen.findByTestId("page-picture-kettlebell_goblet_squat")).toBeTruthy();
    await settle(50);
    expect(asked).toContain(name("gobletClip"));
    expect(players()).toEqual([]);
    expect(keptMedia(name("gobletClip"))).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause the clip" })).toBeNull();
  });

  it("a copy of the app built before the player shows the picture, on the page and in a workout, and never fails", async () => {
    clipMock().missing = true;
    serveAll();
    keptWorkout();
    await open();
    await openExercise(/^Kettlebell Goblet Squat,/);
    expect(await screen.findByTestId("page-picture-kettlebell_goblet_squat")).toBeTruthy();
    await settle(50);
    expect(players()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Pause the clip" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await startWorkout();
    expect(await screen.findByTestId("workout-picture-kettlebell_goblet_squat")).toBeTruthy();
    expect(players()).toEqual([]);
  });
});

// The camera hunt of 2026-12-01 (D1): the phone kept every picture and clip for ever, and a workout asked for them all at
// once. Pictures and clips the newest Library no longer names are deleted, only once the server has answered; and two
// download at a time.
describe("53h: kept pictures and clips cleaned up, and fetched two at a time", () => {
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const A = `${sha("A's picture")}.webp`;
  const B = `${sha("B's clip")}.mp4`;
  const C = `${sha("an old picture, no longer named")}.webp`;
  const D = `${sha("a download cut short")}.mp4`;
  const E = `${sha("a clip being downloaded now")}.mp4`;
  const media = () => new Directory(Paths.document, "library-media");
  const has = (name: string) => new File(media(), name).exists;
  const put = (...names: string[]) => {
    media().create();
    for (const name of names) new File(media(), name).write("bytes");
  };
  const signIn: PhotoSignIn = { accessToken: () => "token", refresh: () => Promise.resolve(), refreshIfDue: () => Promise.resolve() };
  const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();
  /** Downloads held open until a test lets them land: each with its file's name. */
  const held: { name: string; land: () => void }[] = [];
  let downloading = 0;
  let most = 0;

  beforeEach(() => {
    forgetAskedMedia();
    held.length = 0;
    downloading = 0;
    most = 0;
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to) => {
      const name = url.slice(url.lastIndexOf("/") + 1);
      downloading += 1;
      most = Math.max(most, downloading);
      return new Promise((resolve) => {
        held.push({
          name,
          land: () => {
            downloading -= 1;
            // The bytes whose sha256 is the name, as the media tests above name each file.
            (to as File).write(BYTES.get(name) ?? "");
            resolve(to as File);
          },
        });
      });
    });
  });
  afterEach(() => {
    if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
    forgetAskedMedia();
  });
  const BYTES = new Map<string, string>();
  const named = (text: string, ending: "webp" | "mp4" | "m4a") => {
    const name = `${sha(text)}.${ending}`;
    BYTES.set(name, text);
    return name;
  };

  it("the worst thing first: every file the Library names stays; an old one and a download cut short go; a file being downloaded now is never touched", async () => {
    put(A, B, C, `${D}.part`, `${E}.part`);
    const coming = fetchMedia(extra.apiUrl, E, signIn);
    await act(async () => {
      await Promise.resolve();
    });
    expect(await cleanMedia(new Set([A, B]))).toBe(2);
    expect([A, B, C, `${D}.part`, `${E}.part`].map(has)).toEqual([true, true, false, false, true]);
    void coming.catch(() => undefined);
  });

  it("a folder not made yet: nothing, and no failure", async () => {
    expect(media().exists).toBe(false);
    expect(await cleanMedia(new Set([A]))).toBe(0);
  });

  it("a file that cannot be deleted does not stop the rest", async () => {
    put(A, C, `${D}.part`);
    // The first file it deletes (C, listed before the cut download) refuses.
    const spy = jest.spyOn(File.prototype, "delete").mockImplementationOnce(() => {
      throw new Error("in use");
    });
    expect(await cleanMedia(new Set([A]))).toBe(1);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
    expect([A, C, `${D}.part`].map(has)).toEqual([true, true, false]);
  });

  it("six files asked at once: never more than two downloading, in the order asked; all six kept; the same file asked twice downloaded once", async () => {
    const six = [named("one", "webp"), named("two", "mp4"), named("three", "webp"), named("four", "mp4"), named("five", "webp"), named("six", "mp4")];
    const from = jest.mocked(File.downloadFileAsync).mock.calls.length;
    const got = [...six, six[0] ?? ""].map((name) => fetchMedia(extra.apiUrl, name, signIn));
    await settle(10);
    expect(held.map((h) => h.name)).toEqual(six.slice(0, 2));
    while (held.some((h) => h.name !== "")) {
      const next = held.find((h) => h.name !== "");
      if (next === undefined) break;
      await act(async () => {
        next.land();
        next.name = "";
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(downloading).toBeLessThanOrEqual(2);
    }
    const kept = await Promise.all(got);
    expect(most).toBe(2);
    expect(jest.mocked(File.downloadFileAsync).mock.calls.slice(from).map((call) => call[0].slice(call[0].lastIndexOf("/") + 1))).toEqual(six);
    expect(kept.map((uri) => uri.slice(uri.lastIndexOf("/") + 1))).toEqual([...six, six[0]]);
    expect(six.map((name) => keptMedia(name) !== null)).toEqual([true, true, true, true, true, true]);
  });

  // 21o: the Library asks for every exercise's small picture as it first opens, and the exercise opened then waited behind them all.
  it("what the screen shows large never waits behind the lists' pictures or a workout's files; one of those already waiting goes over to it", async () => {
    const small = Array.from({ length: 9 }, (_, i) => named(`small ${String(i)}`, "webp"));
    const workout = Array.from({ length: 5 }, (_, i) => named(`workout ${String(i)}`, "mp4"));
    const page = named("the page's picture", "webp");
    const clip = named("the page's clip", "mp4");
    const got = [
      ...small.map((name) => fetchMedia(extra.apiUrl, name, signIn, "list")),
      ...workout.map((name) => fetchMedia(extra.apiUrl, name, signIn)),
    ];
    await settle(10);
    // Four small ones and two of the workout's are on their way.
    expect(held.map((h) => h.name)).toEqual([...small.slice(0, 4), ...workout.slice(0, 2)]);
    got.push(fetchMedia(extra.apiUrl, page, signIn, "shown"), fetchMedia(extra.apiUrl, clip, signIn, "shown"));
    await settle(10);
    expect(held.slice(6).map((h) => h.name)).toEqual([page, clip]);
    // The workout's last clip, still waiting, is now on the screen: it goes over at once, and is asked for once.
    const again = fetchMedia(extra.apiUrl, workout[4] ?? "", signIn, "shown");
    await settle(10);
    expect(held.slice(8).map((h) => h.name)).toEqual([workout[4]]);
    const landed = new Set<string>();
    while (landed.size < small.length + workout.length + 2) {
      const next = held.find((h) => !landed.has(h.name));
      if (next === undefined) throw new Error("a file was never asked for");
      landed.add(next.name);
      await act(async () => {
        next.land();
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    }
    await Promise.all([...got, again]);
    expect(held.map((h) => h.name).sort()).toEqual([...small, ...workout, page, clip].sort());
  });

  // 21o's review, L5: pages opened and left quickly on a slow signal put the one being looked at behind the others' clips.
  it("five exercises opened quickly: no picture waits behind a clip, and the last one opened goes before those left", async () => {
    const pages = Array.from({ length: 5 }, (_, i) => ({ picture: named(`page ${String(i)}`, "webp"), clip: named(`page ${String(i)}'s`, "mp4") }));
    const got = pages.flatMap((p) => [fetchMedia(extra.apiUrl, p.picture, signIn, "shown"), fetchMedia(extra.apiUrl, p.clip, signIn, "shown")]);
    await settle(10);
    // The first two pages' files are on their way; three pictures and three clips wait.
    expect(held.map((h) => h.name)).toEqual([pages[0]?.picture, pages[0]?.clip, pages[1]?.picture, pages[1]?.clip]);
    await act(async () => {
      held[0]?.land();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(held.at(-1)?.name).toBe(pages[4]?.picture);
    // Back to the third: it goes before the fourth, which was opened after it.
    const back = fetchMedia(extra.apiUrl, pages[2]?.picture ?? "", signIn, "shown");
    await act(async () => {
      held[2]?.land();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(held.at(-1)?.name).toBe(pages[2]?.picture);
    const landed = new Set<string>([pages[0]?.picture ?? "", pages[1]?.picture ?? ""]);
    while (landed.size < 10) {
      const next = held.find((h) => !landed.has(h.name));
      if (next === undefined) throw new Error("a file was never asked for");
      landed.add(next.name);
      await act(async () => {
        next.land();
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    }
    await Promise.all([...got, back]);
    expect(held).toHaveLength(10);
  });

  it("a voice clip never waits behind pictures and clips: it has a line of its own, two at a time (53k)", async () => {
    const pictures = [named("p1", "mp4"), named("p2", "mp4"), named("p3", "webp")];
    const voice = [named("v1", "m4a"), named("v2", "m4a"), named("v3", "m4a")];
    const got = [...pictures, ...voice].map((name) => fetchMedia(extra.apiUrl, name, signIn));
    await settle(10);
    expect(held.map((h) => h.name)).toEqual([...pictures.slice(0, 2), ...voice.slice(0, 2)]);
    await act(async () => {
      held[2]?.land();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    // The voice's place is the voice's: the third picture still waits.
    expect(held.map((h) => h.name)).toEqual([...pictures.slice(0, 2), ...voice]);
    await act(async () => {
      for (const at of [0, 1, 3, 4]) held[at]?.land();
      await new Promise((resolve) => setTimeout(resolve, 10));
      held[5]?.land();
      await Promise.all(got);
    });
    expect([...pictures, ...voice].map(has)).toEqual(Array.from({ length: 6 }, () => true));
    // Kept while the Library names them; a recording made again leaves its old one unnamed.
    expect(await cleanMedia(new Set([...pictures, voice[0] ?? "", voice[1] ?? ""]))).toBe(1);
    expect(voice.map(has)).toEqual([true, true, false]);
  });

  it("cleaned only once the server has answered: opened with no internet, an old file stays; opened online, it goes and the named ones stay", async () => {
    const picture = named("the goblet squat's own picture", "webp");
    const clip = named("the goblet squat's own clip", "mp4");
    const retired = named("a retired exercise's own picture", "webp");
    const real = JSON.parse(readFileSync(`${FOLDER}kettlebell_goblet_squat.json`, "utf8")) as Record<string, unknown>;
    const goblet = { ...real, status: "live", met: 5, picture: { file: picture, width: 720, height: 1280, bytes: 30, ground: "#D5D5D5" }, clip: { file: clip, width: 720, height: 1280, bytes: 30, seconds: 4 } };
    // An exercise taken off the list stays in the download for history, and a workout may still hold it: its files stay.
    const rdl = JSON.parse(readFileSync(`${FOLDER}dumbbell_romanian_deadlift.json`, "utf8")) as Record<string, unknown>;
    const old = { ...rdl, status: "retired", met: 5, picture: { file: retired, width: 720, height: 1280, bytes: 30, ground: "#D1D1D1" }, clip: null };
    const server = libraryServer({ library: () => ({ status: 200, body: download([goblet, old]) }) });
    // Pictures land at once here: this test is about what is deleted, not the order.
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to) => {
      const name = url.slice(url.lastIndexOf("/") + 1);
      (to as File).write(BYTES.get(name) ?? "");
      return Promise.resolve(to as File);
    });
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(100);
    await screen.unmount();
    // An old picture the Library no longer names, beside its own three (the clip is asked for only where it plays).
    put(C, picture, clip, retired);
    server.set(noInternet);
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(500);
    expect(has(C)).toBe(true);
    await screen.unmount();
    server.set(() => ({ status: 200, body: download([goblet, old]) }));
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(500);
    expect([C, picture, clip, retired].map(has)).toEqual([false, true, true, true]);
  });

  /** The goblet squat with this picture of its own, and no clip. */
  const gobletWith = (picture: string) => {
    const real = JSON.parse(readFileSync(`${FOLDER}kettlebell_goblet_squat.json`, "utf8")) as Record<string, unknown>;
    return { ...real, status: "live", met: 5, picture: { file: picture, width: 720, height: 1280, bytes: 30, ground: "#D5D5D5" }, clip: null };
  };
  const landAtOnce = () => {
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to) => {
      (to as File).write(BYTES.get(url.slice(url.lastIndexOf("/") + 1)) ?? "");
      return Promise.resolve(to as File);
    });
  };

  it("a newest Library the phone could not keep (its disk full) deletes nothing the copy it still keeps names (round one, L1)", async () => {
    const before = named("the goblet squat's picture before", "webp");
    const after = named("the goblet squat's picture after", "webp");
    landAtOnce();
    const server = libraryServer({ library: () => ({ status: 200, body: download([gobletWith(before)]) }) });
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(100);
    await screen.unmount();
    put(before, C);
    server.set(() => ({ status: 200, body: download([gobletWith(after)], "b".repeat(64)) }));
    // Every file moved into place fails while it opens, as on a full disk: the newest copy is never kept (each page that
    // reads the Library asks for it), and no picture lands either.
    const spy = jest.spyOn(File.prototype, "move").mockImplementation(() => Promise.reject(new Error("no space left")));
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(500);
    spy.mockRestore();
    expect(await new File(Paths.document, `library-${RAVI.id}.json`).text()).toContain(before);
    expect([before, C].map(has)).toEqual([true, false]);
  });

  it("another person's Library kept on this phone (a beta tester's own copy) keeps its files (round one, L2)", async () => {
    const theirs = named("a picture only the beta copy names", "webp");
    const ours = named("the goblet squat's own picture, live", "webp");
    landAtOnce();
    const other = new File(Paths.document, "library-another-person.json");
    other.create();
    other.write(JSON.stringify(download([gobletWith(theirs)], "c".repeat(64))));
    put(theirs, C);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([gobletWith(ours)]) }) }).ask);
    await cardsListed(4);
    await settle(500);
    expect([theirs, C].map(has)).toEqual([true, false]);
  });

  it("53m-iii, the worst thing first: another person's copy that changed after it was read once is read again, and the files it names now stay", async () => {
    const before = named("a picture the beta copy named before", "webp");
    const now = named("a picture the beta copy names now", "webp");
    const ours = named("the goblet squat's own picture, live, 53m-iii", "webp");
    landAtOnce();
    const other = new File(Paths.document, "library-another-person.json");
    other.create();
    const theirs = async (picture: string, fingerprint: string) => await keptText(download([gobletWith(picture)], fingerprint.repeat(64)));
    other.write(await theirs(before, "c"));
    put(before);
    const server = libraryServer({ library: () => ({ status: 200, body: download([gobletWith(ours)]) }) });
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(500);
    expect(has(before)).toBe(true);
    await screen.unmount();
    // Their copy is written again behind the app's back, the same size (a picture's name is always 64 letters): only its time
    // says it changed. Its new picture has come; its old one is named by nobody now.
    const again = await theirs(now, "d");
    expect(again.length).toBe((await other.text()).length);
    other.write(again);
    put(now);
    await openLibrary(server.ask);
    await cardsListed(4);
    await settle(500);
    expect([now, before].map(has)).toEqual([true, false]);
  });

  it("53m-iii: the copy kept on the phone is read once while it stays as it is, however often the Library and My Workout open", async () => {
    landAtOnce();
    // A copy kept by an earlier open of the app, which has just opened again.
    await libraryFiles.libraryFile(RAVI.id).write(await keptText(download()));
    forgetHeldCopy();
    const read = Reflect.get(File.prototype, "text");
    let reads = 0;
    const spy = jest.spyOn(File.prototype, "text").mockImplementation(function counted(this: File) {
      if (this.name.startsWith("library-")) reads += 1;
      return read.call(this);
    });
    try {
      const server = libraryServer();
      await openLibrary(server.ask);
      await cardsListed(3);
      await settle(300);
      await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
      await settle(300);
      await screen.unmount();
      await openLibrary(server.ask);
      await cardsListed(3);
      await settle(300);
      // Asked of the server each time, "not changed" each time: the copy was never written again.
      expect(server.libraryAsks).toEqual([`"${"a".repeat(64)}"`, `"${"a".repeat(64)}"`, `"${"a".repeat(64)}"`]);
      expect(reads).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("53m-ii: the downloads kept within 40 MB, never an exercise somebody on this phone uses", () => {
  const sizes = jest.requireMock<{ File: { sizes: Map<string, number> } }>("expo-file-system").File.sizes;
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const MB = 1_000_000;
  const media = () => new Directory(Paths.document, "library-media");
  const has = (name: string) => new File(media(), name).exists;
  const today = () => Math.floor(Date.now() / 86_400_000);
  /** Files in the downloads' folder, each this many MB and last shown this many days ago, as the folder's own note says. */
  const fill = (files: readonly (readonly [string, number, number])[]) => {
    media().create();
    const shown: Record<string, number> = {};
    for (const [name, mb, ago] of files) {
      const one = new File(media(), name);
      one.write("bytes");
      sizes.set(one.uri, mb * MB);
      shown[name] = today() - ago;
    }
    new File(media(), "shown.json").write(JSON.stringify(shown));
  };
  const folderBytes = () => media().list().reduce((sum, one) => sum + (one instanceof File ? one.size : 0), 0);
  const real = (id: string) => ({ ...(JSON.parse(readFileSync(`${FOLDER}${id}.json`, "utf8")) as Record<string, unknown>), status: "live", met: 5 });
  const clipOf = (e: Record<string, unknown>) => (e.clip as { file: string }).file;
  const smallOf = (e: Record<string, unknown>) => (e.picture as { small: { file: string } }).small.file;
  const goblet = { ...real("kettlebell_goblet_squat"), voice: { name: `${sha("Kettlebell goblet squat.")}.m4a`, howTo: `${sha("Hold the bell at your chest.")}.m4a` } };
  const sumo = real("sumo_squat");
  const prisoner = real("prisoner_squat");
  const server = () => libraryServer({ library: () => ({ status: 200, body: download([goblet, sumo, prisoner]) }) });
  const write = (name: string, text: string) => {
    const one = new File(Paths.document, name);
    one.create();
    one.write(text);
  };
  const savedLegs = () => {
    write(
      `saved-workouts-${RAVI.id}.json`,
      JSON.stringify({
        v: 1,
        most: 10,
        exercisesMost: 50,
        entries: [entryOf("33333333-3333-4333-8333-333333333333", "Legs", "2026-12-01T10:00:00.000Z", [{ exercise: "kettlebell_goblet_squat", measuredIn: "reps", sets: [{ target: 10, weightGrams: null, restSeconds: 60 }] }])],
      }),
    );
  };

  beforeEach(() => {
    forgetAskedMedia();
    shownTiming.writeMs = 20;
    for (const one of Paths.document.list()) if (one.name.startsWith("my-workout-")) one.delete();
  });
  afterEach(() => {
    forgetAskedMedia();
    shownTiming.writeMs = 5_000;
  });

  it("the worst thing first: a saved workout on the phone keeps its clip and voice past 40 MB, though shown longest ago; older files of no use go until it fits; with no signal they are still there", async () => {
    savedLegs();
    const [gobletClip, gobletName] = [clipOf(goblet), goblet.voice.name];
    fill([
      [gobletClip, 20, 300],
      [gobletName, 1, 300],
      [clipOf(sumo), 15, 40],
      [clipOf(prisoner), 15, 20],
    ]);
    const library = server();
    await openLibrary(library.ask);
    await cardsListed(6);
    await waitFor(() => {
      expect(has(clipOf(sumo))).toBe(false);
    });
    expect([gobletClip, gobletName, clipOf(prisoner)].map(has)).toEqual([true, true, true]);
    expect(folderBytes()).toBeLessThanOrEqual(40 * MB);
    await screen.unmount();
    library.set(noInternet);
    await openLibrary(library.ask);
    await cardsListed(6);
    expect(keptMedia(gobletClip)).not.toBeNull();
    expect(keptMedia(gobletName)).not.toBeNull();
  });

  it("with nothing keeping it, the goblet squat's clip shown longest ago is the first to go", async () => {
    fill([
      [clipOf(goblet), 20, 300],
      [clipOf(sumo), 15, 40],
      [clipOf(prisoner), 15, 20],
    ]);
    await openLibrary(server().ask);
    await cardsListed(6);
    await waitFor(() => {
      expect(has(clipOf(goblet))).toBe(false);
    });
    expect([clipOf(sumo), clipOf(prisoner)].map(has)).toEqual([true, true]);
  });

  it("under 40 MB nothing goes and nobody's files are read, however old the downloads", async () => {
    const read = jest.spyOn(libraryFiles, "keptPersonTexts");
    fill([
      [clipOf(goblet), 13, 900],
      [clipOf(sumo), 13, 800],
      [clipOf(prisoner), 13, 700],
    ]);
    await openLibrary(server().ask);
    await cardsListed(6);
    await settle(300);
    expect([clipOf(goblet), clipOf(sumo), clipOf(prisoner)].map(has)).toEqual([true, true, true]);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it("another person's My Workout on this phone keeps their exercise's files", async () => {
    write("my-workout-another-person.json", JSON.stringify({ v: 2, name: "", items: [{ id: "sumo_squat", plan: null }], from: null, base: null }));
    fill([
      [clipOf(sumo), 25, 900],
      [clipOf(prisoner), 10, 30],
      [clipOf(goblet), 10, 20],
    ]);
    await openLibrary(server().ask);
    await cardsListed(6);
    await waitFor(() => {
      expect(has(clipOf(prisoner))).toBe(false);
    });
    expect([clipOf(sumo), clipOf(goblet)].map(has)).toEqual([true, true]);
  });

  it("a picture on the screen is never removed, though the note says it was shown longest ago; the note then says it was shown today", async () => {
    fill([
      [smallOf(sumo), 25, 900],
      [clipOf(prisoner), 10, 30],
      [clipOf(goblet), 10, 20],
    ]);
    await openLibrary(server().ask);
    await cardsListed(6);
    await waitFor(() => {
      expect(has(clipOf(prisoner))).toBe(false);
    });
    expect([smallOf(sumo), clipOf(goblet)].map(has)).toEqual([true, true]);
    await waitFor(async () => {
      const note = JSON.parse(await new File(media(), "shown.json").text()) as Record<string, number>;
      expect(note[smallOf(sumo)]).toBe(today());
      // What was removed is no longer in the note.
      expect(note[clipOf(prisoner)]).toBeUndefined();
    });
  });

  it("as the app opens, a date 90 days old leaves the person's note of exercises done, as the privacy policy says; a recent one stays", async () => {
    const day = 86_400_000;
    write(`exercises-done-${RAVI.id}.json`, JSON.stringify({ squat: Date.now() - 91 * day, plank: Date.now() - 10 * day }));
    await openLibrary(server().ask);
    await cardsListed(6);
    await waitFor(async () => {
      expect(Object.keys(JSON.parse(await new File(Paths.document, `exercises-done-${RAVI.id}.json`).text()) as object)).toEqual(["plank"]);
    });
  });

  it("a note that cannot be read: each file counts from the day it came, the oldest going first", async () => {
    fill([
      [clipOf(goblet), 15, 0],
      [clipOf(sumo), 15, 0],
      [clipOf(prisoner), 15, 0],
    ]);
    new File(media(), "shown.json").write("{ broken");
    const times = jest.requireMock<{ File: { times: Map<string, number> } }>("expo-file-system").File.times;
    times.set(new File(media(), clipOf(prisoner)).uri, Date.now() - 200 * 86_400_000);
    times.set(new File(media(), clipOf(goblet)).uri, Date.now() - 100 * 86_400_000);
    times.set(new File(media(), clipOf(sumo)).uri, Date.now() - 10 * 86_400_000);
    await openLibrary(server().ask);
    await cardsListed(6);
    await waitFor(() => {
      expect(has(clipOf(prisoner))).toBe(false);
    });
    expect([clipOf(goblet), clipOf(sumo)].map(has)).toEqual([true, true]);
  });
});

describe("an exercise's page never hides that it has cautions (since 65b they drop down from one Safety row)", () => {
  it("the plank's Safety row shows how many cautions it has above the tabs on Muscles, Instructions and Mistakes alike, and opens to its caution whole", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Plank,/);
    for (const tab of ["Muscles", "Instructions", "Mistakes"]) {
      await fireEvent.press(screen.getByRole("button", { name: tab }));
      expect(screen.getByRole("button", { name: "Safety, 1 caution" }).props.accessibilityState).toMatchObject({ expanded: false });
    }
    expect(screen.queryByLabelText(`Caution: ${PLANK_CAUTION}`)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Safety, 1 caution" }));
    const line = await screen.findByLabelText(`Caution: ${PLANK_CAUTION}`);
    expect(within(line).getByText(PLANK_CAUTION)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Safety, 1 caution" }).props.accessibilityState).toMatchObject({ expanded: true });
    await fireEvent.press(screen.getByRole("button", { name: "Safety, 1 caution" }));
    expect(screen.queryByLabelText(`Caution: ${PLANK_CAUTION}`)).toBeNull();
  });

  it("an exercise with four cautions has one Safety row saying four, which opens to all four, whole and in their order (Kd, 65b: one warning sign, never one for each)", async () => {
    const cautions = (JSON.parse(readFileSync(`${FOLDER}squat_jump.json`, "utf8")) as { text: { en: { cautions: string[] } } }).text.en.cautions;
    expect(cautions).toHaveLength(4);
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([], "a".repeat(64), [...TESTED, "squat_jump.json"]) }) }).ask);
    await openExercise(/^Squat Jump,/);
    expect(screen.getAllByRole("button", { name: /^Safety,/ })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Safety, 4 cautions" }));
    const lines = await screen.findAllByLabelText(/^Caution: /);
    expect(lines.map((l) => String(l.props.accessibilityLabel))).toEqual(cautions.map((c) => `Caution: ${c}`));
  });

  it("an exercise with no caution shows no Safety row", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Squat,/);
    expect(await screen.findByLabelText("To start, 3 sets of 12 reps")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Safety,/ })).toBeNull();
  });
});

describe("the Library", () => {
  it("lists the most common exercise first (63h), each card saying its level, muscles, target and effort", async () => {
    const server = libraryServer();
    await openLibrary(server.ask);
    await cardsListed(3);
    const cards = screen.getAllByRole("button", { name: /^(Barbell Curl|Plank|Squat),/ }).map((c) => String(c.props.accessibilityLabel));
    expect(cards).toEqual([
      "Barbell Curl, Intermediate, Biceps, 3 × 10 reps, Moderate intensity",
      "Squat, Beginner, Quadriceps · Glutes, 3 × 12 reps, Moderate intensity",
      "Plank, Intermediate, Abs · Transverse abdominis, 3 × 30 s, Light intensity",
    ]);
    expect(server.libraryAsks).toEqual([undefined]);
  });

  it("search reads names, other names and muscles; nothing found clears back to all of them", async () => {
    await openLibrary(libraryServer().ask);
    const box = await screen.findByPlaceholderText("Search exercises");
    await fireEvent.changeText(box, "front plank");
    expect(await screen.findByText("1 exercise")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Plank,/ })).toBeTruthy();
    await fireEvent.changeText(box, "biceps");
    expect(await screen.findByRole("button", { name: /^Barbell Curl,/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Squat,/ })).toBeNull();
    await fireEvent.changeText(box, "burpee");
    expect(await screen.findByText("No exercises match “burpee”")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Clear search and filters" }));
    await cardsListed(3);
  });

  // Kd, 2026-12-17: "since there are only 15 exrcises can we hide that line not delete we will bring it back once we have 200".
  describe("its whole number", () => {
    const plank = JSON.parse(readFileSync(`${FOLDER}plank.json`, "utf8")) as { text: { en: object } } & Record<string, unknown>;
    const some = (count: number) => Array.from({ length: count }, (_, i) => ({ ...plank, id: `made_${String(i)}`, status: "live", met: 2.8, text: { en: { ...plank.text.en, name: `Made ${String(i)}`, otherNames: [] } } }));
    const counts = () => screen.queryAllByText(/^\d+ exercises?( · Most common first)?$/i).map((t) => t.props.children as unknown);

    it("is not said while it is small: not over the picture, not over the cards, not on Filters' Show; what is found always is", async () => {
      await openLibrary(libraryServer({ gender: "male" }).ask);
      await cardsListed(3);
      expect(counts()).toEqual([]);
      await fireEvent.press(screen.getByRole("button", { name: "Filters" }));
      expect(await screen.findByRole("button", { name: "Show exercises" })).toBeTruthy();
      await fireEvent.press(screen.getByRole("checkbox", { name: /^Beginner, / }));
      await fireEvent.press(await screen.findByRole("button", { name: "Show 1 exercise" }));
      expect(await screen.findByText("1 exercise")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Clear all" }));
      await cardsListed(3);
      expect(counts()).toEqual([]);
      await fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "plank");
      expect(await screen.findByText("1 exercise")).toBeTruthy();
    });

    it.each([[199, false], [200, true]])("of %i exercises: said, %s", async (count, said) => {
      await openLibrary(libraryServer({ library: () => ({ status: 200, body: download(some(count - TESTED.length)) }) }).ask);
      expect(await screen.findByRole("button", { name: /^Barbell Curl,/ })).toBeTruthy();
      expect(counts()).toEqual(said ? ["200 Exercises", "200 exercises · Most common first"] : []);
    }, 60_000);
  });

  it("the kinds offered are only those the Library holds, and a picked one narrows the list", async () => {
    const plank = JSON.parse(readFileSync(`${FOLDER}plank.json`, "utf8")) as { text: { en: Record<string, unknown> } } & Record<string, unknown>;
    const catCow = { ...plank, id: "cat_cow", status: "live", kind: "mobility", met: 2.3, text: { en: { ...plank.text.en, name: "Cat-Cow", otherNames: [] } } };
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([catCow]) }) }).ask);
    await cardsListed(4);
    expect(screen.getAllByRole("radio").map((c) => String(c.props.accessibilityLabel))).toEqual(["All", "Strength", "Mobility"]);
    await fireEvent.press(screen.getByRole("radio", { name: "Mobility" }));
    expect(await screen.findByText("1 exercise")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Cat-Cow,/ })).toBeTruthy();
  });

  it("with no Library published yet it says so, never that the connection failed", async () => {
    await openLibrary(libraryServer({ library: () => refusal(404, "no_library", "No Library yet.") }).ask);
    expect(await screen.findByText("Exercises aren’t available yet")).toBeTruthy();
    expect(screen.queryByText("Check your connection.")).toBeNull();
  });

  it("with no internet on the very first open it says so, and Try again loads it", async () => {
    const server = libraryServer({ library: noInternet });
    await openLibrary(server.ask);
    expect(await screen.findByText("Couldn’t load the exercises")).toBeTruthy();
    server.set(() => ({ status: 200, body: download() }));
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await cardsListed(3);
  });

  it("once opened, it is kept: the next open asks only whether it changed, and works with no internet", async () => {
    const server = libraryServer();
    await openLibrary(server.ask);
    await cardsListed(3);
    await screen.unmount();
    await openLibrary(server.ask);
    await settle(500);
    await cardsListed(3);
    expect(server.libraryAsks).toEqual([undefined, `"${"a".repeat(64)}"`]);
    await screen.unmount();
    server.set(noInternet);
    await openLibrary(server.ask);
    await settle(500);
    await cardsListed(3);
    expect(screen.queryByText("Couldn’t load the exercises")).toBeNull();
  });

  it("a retired exercise stays out of the list; a word the app does not know is shown plainly", async () => {
    const plank = JSON.parse(readFileSync(`${FOLDER}plank.json`, "utf8")) as Record<string, unknown>;
    await openLibrary(libraryServer({ library: () => ({ status: 200, body: download([
      { ...plank, id: "old_crunch", status: "retired", text: { en: { ...(plank.text as { en: object }).en, name: "Old Crunch", otherNames: [] } } },
      { ...plank, id: "copenhagen", status: "live", kind: "calisthenics", level: "elite", text: { en: { ...(plank.text as { en: object }).en, name: "Copenhagen Plank", otherNames: [] } } },
    ]) }) }).ask);
    await cardsListed(4);
    expect(screen.queryByRole("button", { name: /^Old Crunch,/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Copenhagen Plank, Elite,/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Calisthenics" })).toBeTruthy();
  });
});

describe("Filters and Find by muscle (63b)", () => {
  const listed = () => screen.queryAllByRole("button", { name: /^(Barbell Curl|Plank|Squat),/ }).map((c) => String(c.props.accessibilityLabel).split(",")[0]);
  const openFilters = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^Filters/ }));
    return screen.findByText("Filters");
  };
  const STAGE = { width: 360, height: 560 };
  /** Gives the body a size, as the phone does when it lays the screen out. */
  const layOut = async () => {
    await fireEvent(await screen.findByTestId("muscle-stage"), "layout", { nativeEvent: { layout: { x: 0, y: 0, ...STAGE } } });
  };
  const fromCard = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: "Find by muscle. Tap a muscle on the body." }));
    await layOut();
  };
  /** Where a muscle's shape shows on the stage, with the body as `view` zooms it. */
  const onStage = (figure: FigureName, muscle: string, view: Zoom = WHOLE) => {
    const part = FIGURES[figure].find((p) => p.m === muscle);
    if (part === undefined) throw new Error(`${figure} has no ${muscle}`);
    const [dx, dy] = insideOf(part.d);
    return toStage(view, dx, dy, STAGE.width, STAGE.height);
  };
  /** A finger's tap on the stage, inside a muscle's shape on the person's figure. */
  const tapMuscle = (figure: FigureName, muscle: string, id = "muscle-tap", view: Zoom = WHOLE) => {
    const at = onStage(figure, muscle, view);
    return act(() => {
      fireGestureHandler<ReturnType<typeof Gesture.Tap>>(getByGestureTestId(id), [
        { state: State.BEGAN, x: at.x, y: at.y },
        { state: State.ACTIVE, x: at.x, y: at.y },
        { state: State.END, x: at.x, y: at.y },
      ]);
    });
  };

  it("each choice says how many it shows, and Show opens exactly that many: the worst thing is a false count", async () => {
    // A phone with the camera: the squat's form is checked by it.
    jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = false;
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await openFilters();
    expect(screen.getByRole("checkbox", { name: "Beginner, 1 exercise" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Intermediate, 2 exercises" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "No equipment, 2 exercises" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Barbell, 1 exercise" })).toBeTruthy();
    // Since 54m-i-b the barbell curl's form is checked too (its elbows drifting forward), so no exercise of these is counted
    // by the camera alone, and that choice is not offered.
    expect(screen.getByRole("checkbox", { name: "Auto rep count & form check, 2 exercises" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /^Auto rep count,/ })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Manual tracking, 1 exercise" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Strength, 3 exercises" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show exercises" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("checkbox", { name: "Intermediate, 2 exercises" }));
    // The other groups count within it: of the two intermediate exercises, one needs a barbell, one nothing.
    expect(await screen.findByRole("checkbox", { name: "Barbell, 1 exercise" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "No equipment, 1 exercise" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox", { name: "No equipment, 1 exercise" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Show 1 exercise" }));
    await waitFor(() => { expect(listed()).toEqual(["Plank"]); });
    expect(screen.getByText("1 exercise")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filters, 2 on" })).toBeTruthy();
    // Each choice is a tag on the Library; letting one go widens the list again.
    await fireEvent.press(screen.getByRole("button", { name: "Remove No equipment" }));
    await waitFor(() => { expect(listed()).toEqual(["Barbell Curl", "Plank"]); });
    await fireEvent.press(screen.getByRole("button", { name: "Clear all" }));
    await waitFor(() => { expect(listed()).toEqual(["Barbell Curl", "Squat", "Plank"]); });
  });

  it("a tap picks the exact muscle and the same tap lets it go; its exercises show at once, and Show in Library keeps it", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await fromCard();
    // No panel until a muscle is picked: a line over the body says what to do (Kd at the click-through).
    expect(screen.getByText("Pinch to zoom · tap a muscle")).toBeTruthy();
    expect(screen.queryByTestId("muscle-panel")).toBeNull();
    await tapMuscle("male-front", "biceps");
    expect(screen.getByTestId("muscle-panel")).toBeTruthy();
    expect(screen.queryByText("Pinch to zoom · tap a muscle")).toBeNull();
    expect(await screen.findByRole("button", { name: "Barbell Curl, Primary · Intermediate · 3 × 10 reps" })).toBeTruthy();
    expect(screen.getByText("1 exercise")).toBeTruthy();
    await tapMuscle("male-front", "biceps");
    expect(await screen.findByText("Tap a muscle to see its exercises")).toBeTruthy();
    expect(screen.queryByTestId("muscle-panel")).toBeNull();
    // Not the whole thigh: the vastus lateralis alone, under its group's name.
    await tapMuscle("male-front", "vastus_lateralis");
    expect(await screen.findByText("Vastus lateralis")).toBeTruthy();
    expect(screen.getByText("Quadriceps")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Squat, Primary · Beginner · 3 × 12 reps" })).toBeTruthy();
    // A muscle no exercise works yet can still be tapped, and says so.
    await tapMuscle("male-front", "upper_chest");
    expect(await screen.findByText("No exercises for this muscle yet.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show in Library" })).toBeNull();
    await tapMuscle("male-front", "vastus_lateralis");
    await fireEvent.press(await screen.findByRole("button", { name: "Show in Library" }));
    await waitFor(() => { expect(listed()).toEqual(["Squat"]); });
    expect(screen.getByRole("button", { name: "Remove Vastus lateralis" })).toBeTruthy();
  });

  it("the person's own figure only; the back has its own muscles; an exercise opens over the body", async () => {
    await openLibrary(libraryServer({ gender: "female" }).ask);
    await fromCard();
    expect(screen.getAllByTestId("figure-female-front").length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId("figure-male-front")).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    await layOut();
    await tapMuscle("female-back", "biceps_femoris");
    expect(await screen.findByText("Biceps femoris")).toBeTruthy();
    expect(screen.getByText("Hamstrings")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Squat, Secondary · Beginner · 3 × 12 reps" }));
    expect(await screen.findByLabelText("To start, 3 sets of 12 reps")).toBeTruthy();
  });

  it("a double tap zooms without picking, and Fit body puts it back", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await fromCard();
    // A window of its own on Android: without its own gesture root the screen fails there (found on the phone).
    expect(within(screen.getByTestId("muscle-gesture-root")).getByTestId("muscle-stage")).toBeTruthy();
    // A single tap waits until a double tap has failed, and neither is a tap once the finger moves (round one's T1, T2).
    const tap = getByGestureTestId("muscle-tap");
    const doubleTap = getByGestureTestId("muscle-double-tap");
    expect(tap.config.requireToFail ?? []).toContain(doubleTap.handlerTag);
    expect(tap.config).toMatchObject({ maxDist: 10 });
    expect(doubleTap.config).toMatchObject({ maxDist: 10 });
    await tapMuscle("male-front", "abs", "muscle-double-tap");
    expect(await screen.findByRole("button", { name: "Fit body" })).toBeTruthy();
    expect(screen.getByText("Tap a muscle to see its exercises")).toBeTruthy();
    expect(screen.queryByTestId("muscle-panel")).toBeNull();
    // Zoomed, a tap is read where the muscle now shows (round one's T3).
    const at = onStage("male-front", "abs");
    const zoomed = zoomAbout(WHOLE, DOUBLE_TAP_ZOOM, at.x, at.y, STAGE.width, STAGE.height);
    await tapMuscle("male-front", "obliques", "muscle-tap", zoomed);
    expect(await screen.findByText("Obliques")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plank, Secondary · Intermediate · 3 × 30 s" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Fit body" }));
    await waitFor(() => { expect(screen.queryByRole("button", { name: "Fit body" })).toBeNull(); });
  });

  it("Filters' Muscle opens the body; the muscle picked there is counted with the rest", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await openFilters();
    await fireEvent.press(screen.getByRole("button", { name: "Muscle, any. Choose on the body." }));
    await layOut();
    await tapMuscle("male-front", "biceps");
    // Choosing for Filters: the exercises are listed, not opened.
    expect(await screen.findByLabelText("Barbell Curl, Primary · Intermediate · 3 × 10 reps")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use this muscle" }));
    expect(await screen.findByRole("button", { name: "Muscle, Biceps. Change on the body." })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Barbell, 1 exercise" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "No equipment, 0 exercises" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show 1 exercise" }));
    // Filters leaves once the body's page has (an iPhone, 41p): the Library's own Remove is the one left.
    await waitFor(() => { expect(screen.getByRole("button", { name: "Remove Biceps" })).toBeTruthy(); }, { timeout: 3000 });
    expect(listed()).toEqual(["Barbell Curl"]);
  });

  it("the ✕ leaves the Library as it was; Clear all empties the choices", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await openFilters();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Beginner, 1 exercise" }));
    expect(await screen.findByRole("button", { name: "Show 1 exercise" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Clear all" }));
    expect(await screen.findByRole("button", { name: "Show exercises" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Beginner, 1 exercise" }));
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => { expect(listed()).toEqual(["Barbell Curl", "Squat", "Plank"]); });
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
  });

  it("a choice a search has hidden still shows, lit, to be let go; the Library says the filters hide the match, not the word", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await openFilters();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Barbell, 1 exercise" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Show 1 exercise" }));
    await fireEvent.changeText(await screen.findByPlaceholderText("Search exercises"), "plank");
    // The Plank matches "plank": it is Barbell that hides it.
    expect(await screen.findByText("No exercises match these filters")).toBeTruthy();
    expect(screen.queryByText("No exercises match “plank”")).toBeNull();
    await openFilters();
    const barbell = screen.getByRole("checkbox", { name: "Barbell, 0 exercises" });
    expect(barbell.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
    await fireEvent.press(barbell);
    expect(await screen.findByRole("button", { name: "Show 1 exercise" })).toBeTruthy();
  });

  it("a lit kind chip on the Library lets its kind go", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await fireEvent.press(await screen.findByRole("radio", { name: "Strength" }));
    expect(screen.getByRole("radio", { name: "Strength" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("radio", { name: "Strength" }));
    expect(screen.getByRole("radio", { name: "All" }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it("its numbers count within the search, and the kind chips and its Kind are one choice", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await fireEvent.changeText(await screen.findByPlaceholderText("Search exercises"), "plank");
    await openFilters();
    expect(screen.getByRole("button", { name: "Show 1 exercise" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Intermediate, 1 exercise" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /^Beginner/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "");
    await fireEvent.press(await screen.findByRole("radio", { name: "Strength" }));
    await openFilters();
    expect(screen.getByRole("checkbox", { name: "Strength, 3 exercises" }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it("the Find by muscle card is not shown while searching; the small body button beside Filters is (63f)", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    expect(await screen.findByRole("button", { name: "Find by muscle. Tap a muscle on the body." })).toBeTruthy();
    // Its card is on screen: no second way in beside Filters.
    expect(screen.queryByRole("button", { name: "Find by muscle" })).toBeNull();
    await fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "squat");
    await waitFor(() => { expect(screen.queryByRole("button", { name: "Find by muscle. Tap a muscle on the body." })).toBeNull(); });
    expect(screen.getByRole("button", { name: "Find by muscle" })).toBeTruthy();
  });
});

describe("an exercise's page", () => {
  it("on a phone without the camera, the Squat is counted by hand on its page and in the filter, as its workout will be (64b-ii round one)", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Squat,/);
    expect(await screen.findByText("Manual tracking")).toBeTruthy();
    expect(screen.queryByText("Auto rep count & form check")).toBeNull();
  });

  it("65d: the page tells the muscle's tag where its box ends: a name wider than the space beside the back figure moves left", async () => {
    await openLibrary(libraryServer({ gender: "male", library: () => ({ status: 200, body: download([], "c".repeat(64), ["hip_extension_45_degree.json"]) }) }).ask);
    await openExercise(/^45-Degree Hip Extension,/);
    const tag = await screen.findByTestId("muscle-tag");
    const left = () => (StyleSheet.flatten(screen.getByTestId("muscle-tag").props.style as StyleProp<ViewStyle>).left as number);
    const before = left();
    // Wider than any space there: it ends where the box does, so it starts that much further left.
    await fireEvent(tag, "layout", { nativeEvent: { layout: { width: 600, height: 26, x: 0, y: 0 } } });
    const wider = left();
    await fireEvent(screen.getByTestId("muscle-tag"), "layout", { nativeEvent: { layout: { width: 640, height: 26, x: 0, y: 0 } } });
    expect(wider).toBeLessThan(before);
    expect(wider - left()).toBe(40);
  });

  it("Muscles names its three rows from its file; Instructions swipe; Mistakes pairs each fault with its fix; Sources open from ⓘ", async () => {
    jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = false;
    await openLibrary(libraryServer().ask);
    await openExercise(/^Squat,/);
    expect(await screen.findByText("Quadriceps (rectus femoris, vastus lateralis, vastus medialis) · Glutes (gluteus maximus)")).toBeTruthy();
    expect(screen.getByText("Hamstrings (biceps femoris, semitendinosus and semimembranosus) · Adductors · Adductor magnus")).toBeTruthy();
    expect(screen.getByText("Glutes (gluteus medius) · Abs (rectus abdominis) · Transverse abdominis · Obliques · Lower back (erector spinae)")).toBeTruthy();
    for (const row of ["Primary", "Secondary", "Stabilisers"]) expect(screen.getByText(row)).toBeTruthy();
    // The workout's own word for what the camera does for it (64b-ii).
    expect(screen.getByText("Auto rep count & form check")).toBeTruthy();
    expect(screen.getByLabelText("To start, 3 sets of 12 reps")).toBeTruthy();
    expect(screen.getByLabelText("No equipment")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Instructions" }));
    expect(await screen.findByLabelText(/^Step 1 of 6\. Stand with your feet/)).toBeTruthy();
    expect(screen.getByLabelText(/^Step 2 of 6\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Mistakes" }));
    expect(await screen.findByText("Heels lift off the floor.")).toBeTruthy();
    expect(screen.getByText("Keep your whole foot down and lower only as far as your heels stay flat.")).toBeTruthy();

    expect(screen.queryByText(/National Academy of Sports Medicine/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Sources" }));
    expect(await screen.findByText("National Academy of Sports Medicine (NASM), Exercise Library: Prisoner Squat (muscles worked)")).toBeTruthy();
  });

  it.each([
    ["female", "female"],
    ["male", "male"],
    ["other", "male"],
    ["prefer_not_to_say", "male"],
    [null, "male"],
  ] as const)("setup's answer %s shows the %s figures only, with no switch", async (gender, figure) => {
    await openLibrary(libraryServer({ gender }).ask);
    await openExercise(/^Plank,/);
    await waitFor(() => { expect(screen.getAllByTestId(`figure-${figure}-front`).length).toBeGreaterThan(0); });
    const other = figure === "female" ? "male" : "female";
    expect(screen.queryAllByTestId(`figure-${other}-front`)).toHaveLength(0);
    expect(screen.queryAllByTestId(`figure-${other}-back`)).toHaveLength(0);
    expect(screen.queryByRole("radio", { name: "Male" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Female" })).toBeNull();
  });

  it("until the setup answer is known no figure is drawn, on the cards or the page: never the other one first", async () => {
    // Setup's answer held back until the test has looked, then let go, so no request outlives the test.
    let release: (reply: Reply) => void = () => undefined;
    const held = () => new Promise<Reply>((resolve) => { release = resolve; });
    await openLibrary(libraryServer({ gender: "female", onboarding: held }).ask);
    await cardsListed(3);
    const anyFigure = () => ["male", "female"].flatMap((x) => ["front", "back"].flatMap((y) => screen.queryAllByTestId(`figure-${x}-${y}`)));
    expect(anyFigure()).toHaveLength(0);
    await openExercise(/^Plank,/);
    await settle(300);
    expect(anyFigure()).toHaveLength(0);
    // The muscles are still named in words.
    expect(screen.getByText("Abs (rectus abdominis) · Transverse abdominis")).toBeTruthy();
    release(refusal(500, "server_error", "Not now."));
    await settle(50);
  });

  it("once known, the person's own figure is kept: with no answer from the server it is still hers", async () => {
    const server = libraryServer({ gender: "female" });
    await openLibrary(server.ask);
    await waitFor(() => { expect(screen.getAllByTestId("figure-female-front").length).toBeGreaterThan(0); });
    await screen.unmount();
    await openLibrary(libraryServer({ onboarding: lost }).ask);
    await waitFor(() => { expect(screen.getAllByTestId("figure-female-front").length).toBeGreaterThan(0); });
    expect(screen.queryAllByTestId("figure-male-front")).toHaveLength(0);
  });
});

describe("your records, calories and My Workout on an exercise's page (63c)", () => {
  it("the worst thing: on one phone, each person sees only their own My Workout", async () => {
    const SITA = { ...RAVI, id: "3d1f9b2a-8c4e-4f6a-9b7d-2e5c8a1f0d3b", email: "sita@example.com", displayName: "Sita" };
    await openLibrary(libraryServer().ask);
    await openExercise(/^Squat,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to workout" }));
    expect(await screen.findByText("1 in My Workout")).toBeTruthy();
    await screen.unmount();
    // The app closed; Sita signs in on the same phone.
    forgetStores();
    await render(<App extra={extra} store={memoryStore(kept(1, SITA))} ask={libraryServer().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "My Workout" }));
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    expect(screen.queryByText("Squat")).toBeNull();
    await screen.unmount();
    // Ravi again: his own list, read from his own file.
    forgetStores();
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "My Workout, 1" }));
    expect(await screen.findByText("Squat")).toBeTruthy();
  });

  it("records as the loaded bar, the LED timer and the last times; the plates add up to the weight", async () => {
    await openLibrary(libraryServer({ records: { barbell_curl: () => ({ status: 200, body: CURL_RECORDS }) } }).ask);
    await openExercise(/^Barbell Curl,/);
    expect(await screen.findByLabelText("Heaviest, 35 kg for 8 reps, 14 Nov")).toBeTruthy();
    expect(screen.getByLabelText("One-rep max, an estimate, about 44.3 kg")).toBeTruthy();
    // A 20 kg bar with a 5 and a 2.5 a side is 35 kg; the estimate's 2.5 and 2 a side lie beyond them.
    expect(screen.getByLabelText("A bar loaded with 5, 2.5 kilogram plates a side")).toBeTruthy();
    expect(screen.getAllByTestId("plate-lifted")).toHaveLength(4);
    expect(screen.getAllByTestId("plate-estimate")).toHaveLength(4);
    expect(screen.getByLabelText("Most reps, 15, at 20 kg · 2 Nov")).toBeTruthy();
    expect(screen.getByLabelText("Best volume, 880 kg, all sets · 14 Nov")).toBeTruthy();
    expect(screen.getByText("HEAVIEST SET · YOUR LAST 3 TIMES")).toBeTruthy();
    expect(screen.getByLabelText("14 Nov, 35, your record")).toBeTruthy();
    // "PR" is said in words once, for somebody new to gyms (Kd asked what it meant).
    expect(screen.getByText("PR · your personal record")).toBeTruthy();
    expect(screen.getByLabelText("6 Nov, 30")).toBeTruthy();
  });

  it("no records yet: one line, no box; records that cannot load say so, and Try again asks again", async () => {
    let fail = true;
    const server = libraryServer({ records: { squat: () => (fail ? refusal(500, "server_error", "Not now.") : { status: 200, body: noRecords("squat") }) } });
    await openLibrary(server.ask);
    await openExercise(/^Plank,/);
    expect(await screen.findByText("Your best hold shows here after your first workout.")).toBeTruthy();
    expect(screen.queryByTestId("records")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openExercise(/^Squat,/);
    expect(await screen.findByText("Your records couldn’t load.")).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Load your records again" }));
    expect(await screen.findByText("Your best set shows here after your first workout.")).toBeTruthy();
  });

  it("calories a minute for the person's weight; with none, at 70 kg with the button to add it", async () => {
    await openLibrary(libraryServer({ weightKg: 82 }).ask);
    await openExercise(/^Barbell Curl,/);
    // MET 3.5 at 82 kg is 4.8 a minute.
    expect(await screen.findByText("About 5 kcal a minute for you, at 82 kg")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add your weight" })).toBeNull();
    await screen.unmount();
    forgetStores();
    await openLibrary(libraryServer({ weightKg: null }).ask);
    await openExercise(/^Barbell Curl,/);
    expect(await screen.findByText("About 4 kcal a minute at 70 kg")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add your weight" }));
    expect(await screen.findByRole("button", { name: "Log measurements" })).toBeTruthy();
  });

  it("after Add your weight, coming back from Progress, the page says the weight now known (review H2)", async () => {
    // The weight is known from the moment it is logged in Progress: every read after that says it (the training
    // questions' own read of the same answers, 14f, is one more read before it).
    let weighed = false;
    const answers = () => ({ status: 200, body: { answers: { ...ANSWERS, weightKg: weighed ? 82 : null }, plan: null, missing: ["goal"] } });
    await openLibrary(libraryServer({ onboarding: answers }).ask);
    await openExercise(/^Barbell Curl,/);
    expect(await screen.findByText("About 4 kcal a minute at 70 kg")).toBeTruthy();
    const pageCloses = screen.getAllByRole("button", { name: "Close" });
    await fireEvent.press(screen.getByRole("button", { name: "Add your weight" }));
    expect(await screen.findByRole("button", { name: "Log measurements" })).toBeTruthy();
    weighed = true;
    // Progress's own ✕: the one that was not there before it opened over the exercise's page.
    const progressClose = screen.getAllByRole("button", { name: "Close" }).find((c) => !pageCloses.includes(c));
    if (progressClose === undefined) throw new Error("Progress has no Close");
    await fireEvent.press(progressClose);
    await waitFor(() => { expect(screen.queryByRole("button", { name: "Log measurements" })).toBeNull(); });
    expect(await screen.findByText("About 5 kcal a minute for you, at 82 kg")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add your weight" })).toBeNull();
  });

  it("no calories line until the weight is heard: never 'at 70 kg' of somebody whose weight is on its way", async () => {
    let release: (reply: Reply) => void = () => undefined;
    const held = () => new Promise<Reply>((resolve) => { release = resolve; });
    await openLibrary(libraryServer({ onboarding: held }).ask);
    await openExercise(/^Barbell Curl,/);
    await settle(300);
    expect(screen.queryByText(/kcal a minute/)).toBeNull();
    release({ status: 200, body: { answers: { ...ANSWERS, weightKg: 82 }, plan: null, missing: ["goal"] } });
    expect(await screen.findByText("About 5 kcal a minute for you, at 82 kg")).toBeTruthy();
  });

  it("Add to workout once, no repeats; Open shows My Workout with its count; ✕ removes; Add exercises goes back", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to workout" }));
    expect(await screen.findByText("1 in My Workout")).toBeTruthy();
    // Pressed again it comes out, and in again.
    await fireEvent.press(screen.getByRole("button", { name: "Added to workout. Press to take it out" }));
    expect(screen.queryByText("1 in My Workout")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add to workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open My Workout" }));
    expect(await screen.findByRole("button", { name: "My Workout, 1" })).toBeTruthy();
    // Curl 3 × (30 s + 60 s) less the last rest: 210 s, about 4 min. No weight given: the calories say at what weight.
    expect(screen.getByText(/^1 exercise · about 4 min · about \d+ kcal at 70 kg$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add your weight" })).toBeTruthy();
    expect(screen.getByText("3 × 10 reps · rest 1:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start workout" }).props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByRole("button", { name: "Remove Barbell Curl" }));
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add exercises" }));
    await cardsListed(3);
  });

  it("an exercise opens its page from My Workout's set-up, already added", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Plank,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open My Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Plank, .*Set up its sets$/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "About Plank" }));
    expect(await screen.findByRole("button", { name: "Added to workout. Press to take it out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Safety, 1 caution" })).toBeTruthy();
  });
});

describe("setting up My Workout's sets (64a-i)", () => {
  const openMine = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  };
  const add = async (name: RegExp) => {
    await openExercise(name);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Close" }));
  };
  const row = (name: string) => screen.findByRole("button", { name: new RegExp(`^${name}, .*Set up its sets$`) });
  const names = () => screen.getAllByRole("button", { name: /Set up its sets$/ }).map((b) => String(b.props.accessibilityLabel).split(",")[0]);
  const keptFile = (ids: string[]) => {
    const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify({ v: 1, ids }));
  };

  it("the worst thing: the list the earlier version kept comes through the update whole, and what is set up is kept", async () => {
    keptFile(["barbell_curl", "squat", "plank"]);
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "My Workout, 3" }));
    expect(await screen.findByText("3 × 10 reps · rest 1:00")).toBeTruthy();
    expect(screen.getByText("3 × 12 reps · rest 1:00")).toBeTruthy();
    expect(screen.getByText("3 × 30 s · rest 1:00")).toBeTruthy();
    await fireEvent.press(await row("Squat"));
    await fireEvent.press(screen.getByRole("button", { name: "More reps" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("3 × 13 reps · rest 1:00")).toBeTruthy();
    await settle(50);
    await screen.unmount();
    // The app closed and opened again: every exercise there, in its order, Squat as it was set up.
    forgetStores();
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "My Workout, 3" }));
    expect(await screen.findByText("3 × 13 reps · rest 1:00")).toBeTruthy();
    expect(names()).toEqual(["Barbell Curl", "Squat", "Plank"]);
  });

  it("the weight plate; every set changes together, or one set alone", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Barbell Curl,/);
    await openMine();
    await fireEvent.press(await row("Barbell Curl"));
    // The weight is a weight plate with its number, the same for every exercise (Kd's click-through).
    expect(screen.getByLabelText("Weight, none")).toBeTruthy();
    expect(screen.getByTestId("weight-plate")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Less weight" }).props.accessibilityState).toMatchObject({ disabled: true });
    // + from none is the empty 20 kg bar for a barbell exercise, then 2.5 kg a press.
    await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    expect(screen.getByLabelText("Weight, 20 kg")).toBeTruthy();
    for (let i = 0; i < 6; i++) await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    expect(screen.getByLabelText("Weight, 35 kg")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "More weight" })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "More sets" }));
    expect(screen.getByLabelText("Sets, 4")).toBeTruthy();
    // The sets are always listed under the controls, Every set picked; the last set heavier and shorter.
    expect(screen.getByRole("button", { name: "Every set" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "Set 4: 10 reps, 35 kg, rest 1:00" }));
    expect(screen.getByText("Set 4 only")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByRole("button", { name: "Fewer reps" }));
    expect(screen.getByRole("button", { name: "Set 4: 6 reps, 40 kg, rest 1:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 1: 10 reps, 35 kg, rest 1:00" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("4 sets · 10, 10, 10, 6 reps · 35 to 40 kg · rest 1:00")).toBeTruthy();
    // Opened again: real numbers and the bar, never "--" (Kd's click-through). Every set shows the first set's.
    await fireEvent.press(await row("Barbell Curl"));
    expect(screen.getByLabelText("Reps, 10 reps")).toBeTruthy();
    expect(screen.getByLabelText("Weight, 35 kg")).toBeTruthy();
    expect(screen.getByTestId("weight-plate")).toBeTruthy();
    expect(screen.queryByText(/varies/)).toBeNull();
    // A press on Every set makes every set that number, and each line says so.
    await fireEvent.press(screen.getByRole("button", { name: "More reps" }));
    expect(screen.getByLabelText("Reps, 11 reps")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 4: 11 reps, 40 kg, rest 1:00" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("4 × 11 reps · 35 to 40 kg · rest 1:00")).toBeTruthy();
  });

  // On an iPhone the weight's keypad has no key of its own: Done over it sets the weight, as Set weight and Android's own
  // key do (41b-ii, round one's weak test 2). Jest's phone is an iPhone.
  it("on an iPhone, Done over the weight's keypad sets the weight, as Set weight does", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Plank,/);
    await openMine();
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "12.5");
    await fireEvent.press(screen.getByRole("button", { name: DONE_SAYS }));
    expect(screen.getByLabelText("Weight, 12.5 kg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 3: 30 s, 12.5 kg, rest 1:00" })).toBeTruthy();
    expect(screen.queryByLabelText("Weight in kg")).toBeNull();
  });

  it("a weight can be typed: on every set, or on the set picked; a weight that cannot be read is said", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Plank,/);
    await openMine();
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "fifty");
    await fireEvent.press(screen.getByRole("button", { name: "Set weight" }));
    expect(screen.getByText("Enter a weight such as 47.5.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "5000");
    await fireEvent.press(screen.getByRole("button", { name: "Set weight" }));
    expect(screen.getByText("Enter a weight up to 1,000 kg.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "12,5");
    await fireEvent(screen.getByLabelText("Weight in kg"), "submitEditing");
    expect(screen.getByLabelText("Weight, 12.5 kg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 3: 30 s, 12.5 kg, rest 1:00" })).toBeTruthy();
    // On one set: tap the plate itself to type.
    await fireEvent.press(screen.getByRole("button", { name: "Set 2: 30 s, 12.5 kg, rest 1:00" }));
    await fireEvent.press(screen.getByRole("button", { name: "Weight, 12.5 kg" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "20");
    await fireEvent(screen.getByLabelText("Weight in kg"), "submitEditing");
    expect(screen.getByRole("button", { name: "Set 2: 30 s, 20 kg, rest 1:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 1: 30 s, 12.5 kg, rest 1:00" })).toBeTruthy();
    // Emptied, it is no weight.
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "");
    await fireEvent(screen.getByLabelText("Weight in kg"), "submitEditing");
    expect(screen.getByRole("button", { name: "Set 2: 30 s, rest 1:00" })).toBeTruthy();
  });

  it("a typed weight is kept when the person presses Done or ✕ with the keyboard still up (review H1)", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Plank,/);
    await openMine();
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "50");
    // Neither the keyboard's own key nor Set weight: the box's Done.
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("3 × 30 s · 50 kg · rest 1:00")).toBeTruthy();
    // And by the ✕.
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "40");
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("3 × 30 s · 40 kg · rest 1:00")).toBeTruthy();
    // Done with words that cannot be read keeps the box and says so; nothing is lost in silence.
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "fifty");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Enter a weight such as 47.5.")).toBeTruthy();
    expect(screen.getByLabelText("Weight in kg")).toBeTruthy();
  });

  it("typing, then picking another set or pressing + or −, keeps the typed weight on the set it was typed for (review L2)", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Plank,/);
    await openMine();
    await fireEvent.press(await row("Plank"));
    await fireEvent.press(screen.getByRole("button", { name: "Set 1: 30 s, rest 1:00" }));
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "10");
    // Another set picked while the keyboard is up: the 10 kg stays on set 1.
    await fireEvent.press(screen.getByRole("button", { name: "Set 2: 30 s, rest 1:00" }));
    expect(screen.getByRole("button", { name: "Set 1: 30 s, 10 kg, rest 1:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 2: 30 s, rest 1:00" })).toBeTruthy();
    // On set 2, typing then + : the typed weight is kept and the press goes on from it.
    await fireEvent.press(screen.getByRole("button", { name: "Type a weight" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in kg"), "20");
    await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    expect(screen.getByRole("button", { name: "Set 2: 30 s, 22.5 kg, rest 1:00" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set 1: 30 s, 10 kg, rest 1:00" })).toBeTruthy();
  });

  it("a timed exercise is set in time; its weight starts at none and can be added (a weighted plank); the rest too", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Plank,/);
    await openMine();
    await fireEvent.press(await row("Plank"));
    expect(screen.getByLabelText("Time, 00:30")).toBeTruthy();
    expect(screen.queryByLabelText(/^Reps/)).toBeNull();
    expect(screen.getByLabelText("Weight, none")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "More weight" }));
    expect(screen.getByLabelText("Weight, 2.5 kg")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Less weight" }));
    expect(screen.getByLabelText("Weight, none")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "More time" }));
    await fireEvent.press(screen.getByRole("button", { name: "Less rest" }));
    expect(screen.getByLabelText("Time, 00:35")).toBeTruthy();
    expect(screen.getByLabelText("Rest, 00:45")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("3 × 35 s · rest 0:45")).toBeTruthy();
  });

  it("the workout's name, about how long and how many calories, Reorder, and Clear asking first", async () => {
    await openLibrary(libraryServer({ weightKg: 82 }).ask);
    await add(/^Barbell Curl,/);
    await add(/^Plank,/);
    await openMine();
    // Curl 3 × (30 s + 60 s) and Plank 3 × (30 s + 60 s), less the last rest: 480 s, 8 minutes, at the person's 82 kg.
    const kcal = Math.round((3.5 * 82 * 90 + 1.8 * 82 * 180 + 2.8 * 82 * 90 + 1.8 * 82 * 120) / 3600);
    expect(await screen.findByText(`2 exercises · about 8 min · about ${String(kcal)} kcal`)).toBeTruthy();
    // Their own weight: no "at 70 kg", no Add your weight.
    expect(screen.queryByRole("button", { name: "Add your weight" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Arms and core");
    expect(screen.getByLabelText("Workout name").props.value).toBe("Arms and core");
    await fireEvent.press(screen.getByRole("button", { name: "Reorder exercises" }));
    expect(screen.queryByRole("button", { name: "Remove Plank" })).toBeNull();
    expect(screen.getByRole("button", { name: "Move Barbell Curl up" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole("button", { name: "Move Plank up" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done reordering" }));
    expect(names()).toEqual(["Plank", "Barbell Curl"]);
    // Clear asks first: Keep it keeps everything. Named, it was kept on the phone by itself (64c), so it says it stays.
    await fireEvent.press(screen.getByRole("button", { name: "Clear this workout" }));
    expect(await screen.findByText("All 2 exercises will be removed from My Workout. Arms and core stays in your saved workouts.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(names()).toEqual(["Plank", "Barbell Curl"]);
    await fireEvent.press(screen.getByRole("button", { name: "Clear this workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Clear workout" }));
    // 64c: Clear empties My Workout, its name too, so the next exercise never saves into the workout it held.
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    expect(screen.getByLabelText("Workout name").props.value).toBe("");
    expect(screen.getByRole("button", { name: "My Workout" })).toBeTruthy();
  });

  it("Add your weight on My Workout, and back: the calories are at the person's own weight (re-check L8)", async () => {
    // The weight is given in Progress: until then the server has none.
    let weighed = false;
    const answers = () => ({ status: 200, body: { answers: { ...ANSWERS, weightKg: weighed ? 82 : null }, plan: null, missing: ["goal"] } });
    await openLibrary(libraryServer({ onboarding: answers }).ask);
    await add(/^Barbell Curl,/);
    await openMine();
    expect(await screen.findByText(/^1 exercise · about 4 min · about \d+ kcal at 70 kg$/)).toBeTruthy();
    const closes = screen.queryAllByRole("button", { name: "Close" });
    await fireEvent.press(screen.getByRole("button", { name: "Add your weight" }));
    expect(await screen.findByRole("button", { name: "Log measurements" })).toBeTruthy();
    weighed = true;
    const progressClose = screen.getAllByRole("button", { name: "Close" }).find((c) => !closes.includes(c));
    if (progressClose === undefined) throw new Error("Progress has no Close");
    await fireEvent.press(progressClose);
    // Curl 3 × 10 at 82 kg: 90 s of work and 120 s of rest.
    const kcal = Math.round((3.5 * 82 * 90 + 1.8 * 82 * 120) / 3600);
    expect(await screen.findByText(`1 exercise · about 4 min · about ${String(kcal)} kcal`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add your weight" })).toBeNull();
  });

  it("Add exercises goes back to the Library", async () => {
    await openLibrary(libraryServer().ask);
    await add(/^Squat,/);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Add exercises" }));
    await cardsListed(3);
  });
});

describe("doing a workout (64a-ii)", () => {
  /** My Workout as the phone keeps it. */
  const keptWorkout = (items: unknown[]) => {
    const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify({ v: 2, name: "Legs", items }));
  };
  /** Squat, one set of 2 reps with no rest after it; Plank, one set of 5 s. */
  const SQUAT = { id: "squat", plan: { measuredIn: "reps", sets: [{ target: 2, weightGrams: null, restSeconds: null }] } };
  const PLANK = { id: "plank", plan: { measuredIn: "time", sets: [{ target: 5, weightGrams: null, restSeconds: null }] } };
  type Save = { key: string | undefined; body: { workoutId: string; sets: { exercise: string; done: number }[] } };
  /** The server with the save route, each workout kept once by its id, as 61a's route does. */
  function withSaves(answer: (workoutId: string) => Reply = (workoutId) => ({ status: 201, body: { workoutId, status: "created" } }), library = libraryServer()) {
    const saves: Save[] = [];
    const ask: Ask = async (url, init) => {
      if (new URL(url).pathname !== "/v1/workouts" || init.method !== "POST") return library.ask(url, init);
      const body = JSON.parse(init.body ?? "{}") as Save["body"];
      const reply = answer(body.workoutId);
      if (reply.status < 300) saves.push({ key: init.headers?.["idempotency-key"], body });
      return { ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) };
    };
    return { ask, saves };
  }
  const openMine = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  };

  it("the worst thing: a workout done is saved to the account once, under its own id, and opening the app again sends nothing more", async () => {
    keptWorkout([SQUAT]);
    const server = withSaves();
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 1")).toBeTruthy();
    expect(screen.getByText("The last set of this workout")).toBeTruthy();
    // + counts; at its target the set ends by itself, and with it the workout.
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(screen.getByRole("button", { name: "Set done · 1 rep" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    expect(server.saves).toHaveLength(1);
    const save = server.saves[0];
    expect(save?.key).toBe(save?.body.workoutId);
    expect(save?.body.sets.map((s) => [s.exercise, s.done])).toEqual([["squat", 2]]);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Start workout" })).toBeTruthy();
    await settle(50);
    await screen.unmount();
    forgetStores();
    await openLibrary(server.ask);
    await openMine();
    await settle(100);
    expect(server.saves).toHaveLength(1);
  });

  // 39b: Share after a workout, only once it is in the person's account, and from what the account holds.
  it("Share is offered after a workout once it is saved to the account, never while it is saving, and shares the workout as saved", async () => {
    keptWorkout([SQUAT]);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const saved = withSaves();
    const read: string[] = [];
    const ask: Ask = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/v1/workouts" && init.method === "POST") await held;
      const id = /^\/v1\/training\/workouts\/([^/]+)$/.exec(path)?.[1];
      if (id === undefined) return saved.ask(url, init);
      read.push(id);
      const body = {
        workoutId: id, name: "Legs", startedAt: new Date().toISOString(), endedAt: null, timeZone: null, startedFrom: "saved", effort: null, heartAvg: null, heartMax: null,
        durationMs: 61_000, kcalPoint: 4, kcalCalcVersion: 4, kcalWeightKg: null, platform: "android", formScore: null,
        sets: [{ position: 0, exercise: "squat", exerciseName: "Squat", measuredIn: "reps", target: 2, done: 2, weightGrams: null, restSeconds: null, durationMs: 9_000, counted: "hand", formScore: null, formCheck: null }],
        newRecords: [],
      };
      return { ok: true, status: 200, json: () => Promise.resolve(body) };
    };
    await openLibrary(ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share Legs" })).toBeNull();
    await act(async () => {
      release();
      await settle(50);
    });
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Share Legs" }));
    expect(await screen.findByText("Share your workout")).toBeTruthy();
    expect(read).toEqual([saved.saves[0]?.body.workoutId]);
  });

  // 53g, the camera hunt's A3: Sets and Rest while a set is being done, as the camera's box shows them.
  it("Sets and Rest on the workout's own screen in a set: one more set, the rest after it longer, and one fewer faint on the last set", async () => {
    keptWorkout([{ id: "squat", plan: { measuredIn: "reps", sets: [{ target: 2, weightGrams: null, restSeconds: 60 }] } }]);
    await openLibrary(withSaves().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 1")).toBeTruthy();
    expect(screen.getByLabelText("1 set")).toBeTruthy();
    expect(screen.getByLabelText("Rest 01:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "One set fewer" })).toBeDisabled();
    // The workout's last set: no rest comes after it, so Rest's buttons can do nothing (round one, L2).
    expect(screen.getByRole("button", { name: "15 seconds more rest" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "One more set" }));
    expect(screen.getByText("Exercise 1 of 1 · Set 1 of 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "One set fewer" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "15 seconds more rest" })).toBeEnabled();
    await fireEvent.press(screen.getByRole("button", { name: "15 seconds more rest" }));
    expect(screen.getByLabelText("Rest 01:15")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Coming up next")).toBeTruthy();
    expect(screen.getByText(/^Set 2 of 2/)).toBeTruthy();
    // In the rest, the rows wait for the next set: the rest that runs is moved by its own ±15.
    expect(screen.queryByRole("button", { name: "One more set" })).toBeNull();
    expect(screen.getByRole("button", { name: "15 seconds more rest" })).toBeTruthy();
  });

  // 53g, the camera hunt's C3: refused after My Workout was cleared, the line is still said.
  it("a workout the server refused is said on My Workout with no exercises in it, until OK", async () => {
    const waiting = new File(Paths.document, `workouts-${RAVI.id}.json`);
    if (waiting.exists) waiting.delete();
    waiting.create();
    waiting.write(JSON.stringify({ version: 1, waiting: [], refused: [{ workoutId: "44444444-4444-4444-8444-444444444444", name: "Legs", endedAt: "2026-12-01T10:00:00.000Z", message: "This workout couldn't be saved." }] }));
    await openLibrary(withSaves().ask);
    await openMine();
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    expect(await screen.findByText("A workout couldn't be saved.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("A workout couldn't be saved.")).toBeNull();
  });

  it("with no answer the workout is kept on the phone, and its screen says so", async () => {
    keptWorkout([SQUAT]);
    const server = withSaves(noInternet);
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Saved on this phone")).toBeTruthy();
    expect(screen.getByText("It goes to your account as soon as it can.")).toBeTruthy();
    const waiting = new File(Paths.document, `workouts-${RAVI.id}.json`);
    expect((JSON.parse(await waiting.text()) as { waiting: unknown[] }).waiting).toHaveLength(1);
  });

  // 64a-v round one H1: today's day box lies over the calendar's own waiting line, so it says the workout kept on the phone
  // itself, never "No workout this day"; once the server takes it, the calendar and the open day read again and show it.
  it("a workout kept on the phone is said in today's day box, and shows there once the server takes it", async () => {
    const heard: ((state: AppStateStatus) => void)[] = [];
    // The test setup's own stand-in, put back after: a restore would leave it with no answer for the tests after this one.
    const spy = jest.spyOn(AppState, "addEventListener");
    const setup = spy.getMockImplementation();
    spy.mockImplementation((_type, handler) => {
      heard.push(handler);
      return { remove: () => undefined };
    });
    try {
      keptWorkout([SQUAT]);
      let online = false;
      let taken: string | null = null;
      const saving = withSaves((workoutId) => {
        if (!online) return noInternet();
        taken = workoutId;
        return { status: 201, body: { workoutId, status: "created" } };
      });
      const today = dayKey(0);
      const reads: string[] = [];
      const ask: Ask = async (url, init) => {
        const path = new URL(url).pathname;
        const answer = (body: unknown) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });
        if (path === "/v1/training/days") {
          reads.push(`year ${String(taken !== null)}`);
          return answer({ from: dayKey(364), to: today, days: taken === null ? [] : [{ day: today, workouts: 1 }], limitedToDays: null });
        }
        if (path === `/v1/training/days/${today}`) {
          reads.push(`day ${String(taken !== null)}`);
          const workouts = taken === null ? [] : [{ workoutId: taken, name: "Legs", startedAt: new Date().toISOString(), endedAt: null, durationMs: 60_000, setsCount: 1, kcalPoint: 1, exercises: ["squat"], exerciseNames: ["Squat"] }];
          return answer({ day: today, workouts, total: workouts.length, limitedToDays: null });
        }
        // The save answers a moment later, after the reads the app makes on coming to the front: only a read made because
        // the server took the workout can see it.
        if (path === "/v1/workouts" && init.method === "POST" && online) await new Promise((resolve) => setTimeout(resolve, 30));
        return saving.ask(url, init);
      };
      await openLibrary(ask);
      await openMine();
      await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
      await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
      await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
      expect(await screen.findByText("Saved on this phone")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Done" }));
      await fireEvent.press(await screen.findByRole("button", { name: "History, your past workouts, day by day" }));
      const words = "1 workout is saved on this phone. It shows here once it reaches your account.";
      expect(await screen.findByText(words)).toBeTruthy();
      await fireEvent.press(await screen.findByRole("button", { name: /, today, no workout$/ }));
      await waitFor(() => {
        expect(screen.getAllByText(words)).toHaveLength(2);
      });
      expect(screen.queryByText("No workout this day")).toBeNull();
      // The signal comes back with the app to the front: the workout is sent, and both reads come again.
      online = true;
      const before = reads.length;
      await act(async () => {
        for (const h of heard) h("active");
        await Promise.resolve();
      });
      expect(await screen.findByRole("button", { name: /^Legs, / })).toBeTruthy();
      expect(screen.queryByText(words)).toBeNull();
      expect(reads.slice(before)).toEqual(expect.arrayContaining(["year false", "day false", "year true", "day true"]));
      expect(saving.saves).toHaveLength(1);
      // Closed while the app's own mock of the front is still in place, its pages and stores let go.
      await settle(50);
      await screen.unmount();
      forgetStores();
    } finally {
      if (setup === undefined) spy.mockRestore();
      else spy.mockImplementation(setup);
    }
  });

  it("put away mid-workout: a bar over the tabs and Open workout on My Workout open it again where it was", async () => {
    keptWorkout([SQUAT, PLANK]);
    await openLibrary(withSaves().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    expect(screen.getByText("Plank · 1 × 5 s")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Put workout away" }));
    expect(await screen.findByText(/^In progress · \d\d:\d\d$/)).toBeTruthy();
    expect(screen.getByText("Workout in progress")).toBeTruthy();
    // The bar on another tab too.
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    expect(await screen.findByText("Workout in progress")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open workout" }));
    expect(await screen.findByRole("button", { name: "Set done · 1 rep" })).toBeTruthy();
  });

  it("a timed set after no rest gets ready first; End asks first and keeps the sets done", async () => {
    keptWorkout([SQUAT, PLANK]);
    const server = withSaves();
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("GET READY")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start now" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "End workout" }));
    expect(await screen.findByText("1 of 2 sets done. Those sets will be saved.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep going" }));
    expect(screen.getByRole("button", { name: "Start now" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "End workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "End and save" }));
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    expect(server.saves.map((s) => s.body.sets.length)).toEqual([1]);
    // 53m-ii: the squat, with a set done, is noted as done for 90 days of keeping its downloads; the plank, never begun, is not.
    await waitFor(async () => {
      expect(Object.keys(JSON.parse(await new File(Paths.document, `exercises-done-${RAVI.id}.json`).text()) as object)).toEqual(["squat"]);
    });
  });

  it("End with nothing done keeps nothing; Pause stops every clock", async () => {
    keptWorkout([SQUAT]);
    const server = withSaves();
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pause workout" }));
    expect(await screen.findByLabelText("Paused")).toBeTruthy();
    // Every clock stops (round one): the time shown stays where it was while seconds pass.
    const shown = screen.getByText(/^\d\d:\d\d$/).props.children as string;
    await settle(2200);
    expect(screen.getByText(/^\d\d:\d\d$/).props.children).toBe(shown);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    expect(screen.queryByLabelText("Paused")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "End workout" }));
    expect(await screen.findByText("No sets done yet. Nothing will be saved.")).toBeTruthy();
    const ends = screen.getAllByRole("button", { name: "End workout" });
    const last = ends[ends.length - 1];
    if (last === undefined) throw new Error("no End workout in the box");
    await fireEvent.press(last);
    expect(await screen.findByRole("button", { name: "Start workout" })).toBeTruthy();
    await settle(50);
    expect(server.saves).toHaveLength(0);
  });

  // ── after it (64a-iii): the workout's last screen.
  const ALLERGY = "Have a food allergy? Always check the label.";
  const LABELS = "Check labels too: some breads and cheeses contain animal ingredients.";
  const yogurt = { canonical: "greek_yogurt_plain_nonfat", name: "Greek yogurt (plain, nonfat)", grams: 175, servings: 175, unit: "g", kcal: 103, proteinG: 17.9, carbsG: 6.4, fatG: 0.7 };
  /** The server's summary of a workout, as 64a-iii's route answers it: 80 XP, a 5-week streak, the squat's most reps. */
  const afterOf = (workoutId: string, over: Record<string, unknown> = {}) => ({
    workoutId,
    kcalPoint: 118,
    weightKg: 82,
    effort: null,
    xp: { earned: 80, forWorkout: 50, forForm: 0, forWeek: 30, forPerfectWeek: 0, forChallenges: 0, challenges: 0, forBadges: 0, unpaid: null, view: { total: 532, level: 3, xpInLevel: 184, xpForNext: 374, progressPct: 49.2, nextLevelAt: 722 } },
    badges: [],
    stages: [],
    streak: { weeks: 5, thisWeek: true },
    safeMode: false,
    records: [{ exercise: "squat", exerciseName: "Squat", measuredIn: "reps", kind: "most_reps", position: 0, value: 2 }],
    food: { ideas: [{ when: "soon", idea: { kind: "light", items: [yogurt], totals: { kcal: 162, proteinG: 19.2, carbsG: 20.6, fatG: 1.1 } } }], caution: ALLERGY, labelCaution: LABELS },
    ...over,
  });
  type Effort = { path: string; body: { effort: number } };
  /** The server with the save, the summary and the stars' routes. */
  function withAfter(
    summary: (workoutId: string) => Reply = (workoutId) => ({ status: 200, body: afterOf(workoutId) }),
    save: (workoutId: string) => Reply = (workoutId) => ({ status: 201, body: { workoutId, status: "created" } }),
    extra: { hold?: Promise<void>; weightKg?: number } = {},
  ) {
    const efforts: Effort[] = [];
    const saves = withSaves(save, libraryServer(extra.weightKg === undefined ? {} : { weightKg: extra.weightKg }));
    const ask: Ask = async (url, init) => {
      const path = new URL(url).pathname;
      const summaryOf = /^\/v1\/training\/workouts\/([^/]+)\/summary$/.exec(path);
      if (summaryOf?.[1] !== undefined && init.method === "GET") {
        const reply = summary(summaryOf[1]);
        return { ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) };
      }
      const effortOf = /^\/v1\/training\/workouts\/([^/]+)\/effort$/.exec(path);
      if (effortOf?.[1] !== undefined && init.method === "PUT") {
        const body = JSON.parse(init.body ?? "{}") as Effort["body"];
        if (extra.hold !== undefined) await extra.hold;
        efforts.push({ path, body });
        return { ok: true, status: 200, json: () => Promise.resolve({ workoutId: effortOf[1], effort: body.effort }) };
      }
      return saves.ask(url, init);
    };
    return { ask, saves: saves.saves, efforts };
  }
  const finishSquat = async (ask: Ask) => {
    keptWorkout([SQUAT]);
    await openLibrary(ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
  };

  it("after it, the worst thing: every meal idea shows the allergy warning (and a vegetarian's the label warning)", async () => {
    await finishSquat(withAfter().ask);
    await fireEvent.press(screen.getByRole("button", { name: "Recover" }));
    expect(await screen.findByText("Within 30 minutes")).toBeTruthy();
    expect(screen.getByText(/^Greek yogurt \(plain, nonfat\) +175 g$/)).toBeTruthy();
    expect(screen.getByText("162 kcal · 19 g protein")).toBeTruthy();
    expect(screen.getByText(ALLERGY)).toBeTruthy();
    expect(screen.getByText(LABELS)).toBeTruthy();
  });

  it("after it, the worst thing: no meal idea is drawn without a warning beside it", async () => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { food: { ideas: afterOf(id).food.ideas, caution: "", labelCaution: null } }) })).ask);
    await fireEvent.press(screen.getByRole("button", { name: "Recover" }));
    // A summary whose warning is empty is never read: the ideas wait as if the server had not answered.
    expect(await screen.findByText("Couldn't load meal ideas.")).toBeTruthy();
    expect(screen.queryByText(/^Greek yogurt/)).toBeNull();
  });

  it("after it: the time, calories and sets; XP, the level and the streak; a new record; every set done", async () => {
    await finishSquat(withAfter().ask);
    expect(await screen.findByText("+80 XP")).toBeTruthy();
    expect(screen.getByText("50 for the workout · 30 for the week")).toBeTruthy();
    expect(screen.getByText("184/374 XP → Level 4")).toBeTruthy();
    expect(screen.getByText("5-week streak")).toBeTruthy();
    expect(screen.getByText("About 118 kcal for you, at 82 kg")).toBeTruthy();
    expect(screen.getByLabelText("Kcal, about 118 calories")).toBeTruthy();
    expect(screen.getByText("New records · 1")).toBeTruthy();
    // What its gold PR stands for, beside it (Kd at 65i-c's click-through).
    expect(screen.getByText("PR · your personal record")).toBeTruthy();
    expect(screen.getByLabelText("New record, Most reps, Squat · set 1, 2 reps")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Sets" }));
    // The summary's own line, and Legs's saved row on My Workout under it, which saved itself (64c).
    expect(await screen.findAllByText("1 exercise · 1 set")).toHaveLength(2);
    expect(screen.getByLabelText(/^Set 1, 2 reps .*a new record$/)).toBeTruthy();
    // On the Sets tab the PR stands alone, so it is said there too.
    expect(screen.getByText("PR · your personal record")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Recover" }));
    expect(await screen.findByText("Hip flexor stretch")).toBeTruthy();
    expect(screen.getByText("30 seconds each side")).toBeTruthy();
    expect(screen.getByText("Drink about 500 ml of water in the next 30 minutes.")).toBeTruthy();
  });

  it("after it: the stars are saved to the workout, the last one pressed kept", async () => {
    const server = withAfter();
    await finishSquat(server.ask);
    expect(await screen.findByText("Tap a star")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "4 of 5: Challenging" }));
    await fireEvent.press(screen.getByRole("button", { name: "3 of 5: Just right" }));
    expect(await screen.findByText("Just right · Saved")).toBeTruthy();
    const id = server.saves[0]?.body.workoutId ?? "";
    expect(server.efforts.map((e) => [e.path, e.body.effort])).toEqual([
      [`/v1/training/workouts/${id}/effort`, 4],
      [`/v1/training/workouts/${id}/effort`, 3],
    ]);
  });

  it("after it with no internet: what the phone holds shows, the stars wait on the phone, the rest says when it comes", async () => {
    const server = withAfter(undefined, noInternet);
    await finishSquat(server.ask);
    expect(await screen.findByText("Saved on this phone")).toBeTruthy();
    expect(screen.getByText("Your XP and records show here once this workout reaches your account.")).toBeTruthy();
    expect(screen.getByLabelText("Kcal, not yet known")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "3 of 5: Just right" }));
    expect(await screen.findByText("Just right · Saved on this phone")).toBeTruthy();
    await settle(50);
    const stars = new File(Paths.document, `workout-effort-${RAVI.id}.json`);
    expect((JSON.parse(await stars.text()) as { waiting: { effort: number }[] }).waiting.map((e) => e.effort)).toEqual([3]);
    expect(server.efforts).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Sets" }));
    // The summary's own line, and Legs's saved row on My Workout under it, which saved itself (64c).
    expect(await screen.findAllByText("1 exercise · 1 set")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Recover" }));
    expect(await screen.findByText("Meal ideas show here once this workout reaches your account.")).toBeTruthy();
    expect(screen.getByText("Hip flexor stretch")).toBeTruthy();
  });

  it("after it: a summary that cannot be read says so, and Try again reads it", async () => {
    let fails = true;
    await finishSquat(withAfter((id) => (fails ? { status: 500, body: { error: "internal" } } : { status: 200, body: afterOf(id) })).ask);
    expect(await screen.findByText("Couldn't load your XP and records.")).toBeTruthy();
    fails = false;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("+80 XP")).toBeTruthy();
  });

  // 45b, as drawn: the level in its wreath, and each badge that moved up on a line of its own with its medal.
  it("after it: a badge that moved up and one had for the first time, each once; the level in its wreath", async () => {
    const over = { badges: ["ten_workouts", "fifty_workouts", "early_bird", "moon_landing"], stages: [{ code: "ten_workouts", target: 10 }, { code: "fifty_workouts", target: 50 }, { code: "early_bird", target: 5 }] };
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { ...over, xp: { ...afterOf(id).xp, earned: 430, forBadges: 350 } }) })).ask);
    expect(await screen.findByText("Workouts is now Gold")).toBeTruthy();
    expect(screen.getByText("You finished 50 workouts.")).toBeTruthy();
    expect(screen.getByText("New badge: Early Bird")).toBeTruthy();
    expect(screen.getAllByTestId(/^badge-row-/)).toHaveLength(2);
    expect(screen.queryByText(/moon/i)).toBeNull();
    expect(screen.getByText("50 for the workout · 30 for the week · 350 for 3 badges")).toBeTruthy();
    expect(screen.getByLabelText("Level 3")).toBeTruthy();
  });

  it.each([
    [true, "This week counts."],
    [false, null],
  ])("after it, in Safe mode (this week counts: %s): the streak, and nothing that asks for more training", async (thisWeek, line) => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { safeMode: true, streak: { weeks: 5, thisWeek } }) })).ask);
    expect(await screen.findByText("5-week streak")).toBeTruthy();
    if (line !== null) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText(/Train (this|next) week/)).toBeNull();
  });

  it("after it, a first workout: no records box and no streak line", async () => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { records: [], streak: { weeks: 0, thisWeek: false }, xp: { ...afterOf(id).xp, earned: 50, forWeek: 0 } }) })).ask);
    expect(await screen.findByText("+50 XP")).toBeTruthy();
    expect(screen.getByText("50 for the workout")).toBeTruthy();
    expect(screen.queryByText(/^New records/)).toBeNull();
    expect(screen.queryByText(/-week streak$/)).toBeNull();
    expect(screen.queryAllByTestId(/^badge-row-/)).toHaveLength(0);
  });

  it.each([
    ["two_today", "You’ve earned XP for two workouts that day. This one still counts for your badges and records."],
    ["short", "Workouts earn XP from 5 minutes. This one is saved in your History."],
  ])("after it, a workout that earned nothing (%s) says why", async (unpaid, words) => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { xp: { ...afterOf(id).xp, earned: 0, forWorkout: 0, forWeek: 0, unpaid } }) })).ask);
    expect(await screen.findByText("+0 XP")).toBeTruthy();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText(/for the workout/)).toBeNull();
  });

  it("after it: New workout opens the Library", async () => {
    await finishSquat(withAfter().ask);
    await fireEvent.press(screen.getByRole("button", { name: "New workout" }));
    await cardsListed(3);
  });

  it("after it, round one L2: the stars say Saved only once the server has them", async () => {
    const gate: { open: () => void } = { open: () => undefined };
    const hold = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    const server = withAfter(undefined, undefined, { hold });
    await finishSquat(server.ask);
    expect(await screen.findByText("Tap a star")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "3 of 5: Just right" }));
    expect(await screen.findByText("Just right")).toBeTruthy();
    await settle(100);
    expect(screen.queryByText("Just right · Saved")).toBeNull();
    expect(server.efforts).toHaveLength(0);
    gate.open();
    expect(await screen.findByText("Just right · Saved")).toBeTruthy();
    expect(server.efforts).toHaveLength(1);
  });

  it("after it, round one L1: a person who has given their weight is told their next workouts use it, never asked again", async () => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { weightKg: null }) })).ask);
    expect(await screen.findByText("About 118 kcal, at 70 kg")).toBeTruthy();
    expect(screen.queryByText("Your weight is saved. Your next workouts use it.")).toBeNull();
    await screen.unmount();
    forgetStores();
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { weightKg: null }) }), undefined, { weightKg: 82 }).ask);
    expect(await screen.findByText("About 118 kcal, at 70 kg")).toBeTruthy();
    expect(await screen.findByText("Your weight is saved. Your next workouts use it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add your weight" })).toBeNull();
  });

  it("after it, Add your weight opens Progress over the workout's screen, which lies in no tab, and it reads the person's entries (65i-c)", async () => {
    await finishSquat(withAfter((id) => ({ status: 200, body: afterOf(id, { weightKg: null }) })).ask);
    expect(await screen.findByText("About 118 kcal, at 70 kg")).toBeTruthy();
    // My Workout, under it, has a button of the same words.
    const own = screen.getAllByRole("button", { name: "Add your weight" }).at(-1);
    if (own === undefined) throw new Error("no button");
    await fireEvent.press(own);
    expect(await screen.findByRole("button", { name: "Log measurements" })).toBeTruthy();
  });

  it("after it, round one L5: a workout the server refused says on Results why it earns nothing", async () => {
    await finishSquat(withAfter(undefined, () => ({ status: 400, body: { error: "validation_error", message: "x" } })).ask);
    expect(await screen.findByText("This workout couldn't be saved.")).toBeTruthy();
    expect(screen.getByText("This workout wasn't saved, so it earns no XP or records.")).toBeTruthy();
    expect(screen.queryByText("How hard was it?")).toBeNull();
  });
});

describe("saved workouts (64a-iv)", () => {
  const SQUAT_SETS = [{ target: 2, weightGrams: null, restSeconds: null }];
  const PUSH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  /** My Workout as the phone keeps it. */
  const keptWorkout = (name: string, items: unknown[], from: string | null = null, base: unknown = null) => {
    const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify({ v: 2, name, items, from, base }));
  };
  type Held = { name: string; editedAt: string; exercises: { exercise: string; measuredIn: string; sets: unknown[] }[] };
  /** The server's saved workouts, as 61c's routes keep them; `state.online` false is no internet. Workouts done are kept too. */
  function withSaved(start: Record<string, Held> = {}, library = libraryServer()) {
    const account = new Map<string, Held>(Object.entries(start));
    const changes: { method: string; id: string; body: unknown }[] = [];
    const workouts: { startedFrom: string }[] = [];
    const state = { online: true };
    const ask: Ask = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/v1/workouts" && init.method === "POST") {
        const body = JSON.parse(init.body ?? "{}") as { workoutId: string; startedFrom: string };
        workouts.push(body);
        return { ok: true, status: 201, json: () => Promise.resolve({ workoutId: body.workoutId, status: "created" }) };
      }
      if (!path.startsWith("/v1/training/saved")) return library.ask(url, init);
      if (!state.online) throw new Error("Network request failed");
      const id = path.split("/")[4];
      const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: () => (status === 204 ? Promise.reject(new Error("no body")) : Promise.resolve(body)) });
      if (id === undefined) {
        const list = [...account.entries()]
          .sort((x, y) => y[1].editedAt.localeCompare(x[1].editedAt))
          .map(([key, w]) => ({ id: key, name: w.name, editedAt: w.editedAt, exercises: [...new Set(w.exercises.map((e) => e.exercise))], setsCount: w.exercises.reduce((n, e) => n + e.sets.length, 0) }));
        return answer(200, { savedWorkouts: list, most: 50 });
      }
      if (init.method === "PUT") {
        const body = JSON.parse(init.body ?? "{}") as Held;
        changes.push({ method: "PUT", id, body });
        const had = account.has(id);
        if (!had && account.size >= 50) return answer(409, { error: "saved_workouts_full", message: "You can keep up to 50 saved workouts." });
        account.set(id, body);
        return answer(had ? 200 : 201, { id, status: had ? "updated" : "created", editedAt: body.editedAt });
      }
      if (init.method === "DELETE") {
        changes.push({ method: "DELETE", id, body: null });
        account.delete(id);
        return answer(204, null);
      }
      const held = account.get(id);
      return held === undefined ? answer(404, { error: "not_found", message: "saved workout not found" }) : answer(200, { id, ...held });
    };
    return { ask, account, changes, workouts, state };
  }
  const push: Held = { name: "Push day", editedAt: "2026-11-20T10:00:00.000Z", exercises: [{ exercise: "barbell_curl", measuredIn: "reps", sets: [{ target: 8, weightGrams: 25_000, restSeconds: 60 }] }] };
  const openMine = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  };

  it("the worst thing: with no signal a named workout is kept on the phone by itself, and reaches the account once the app opens with signal", async () => {
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    // The person opened My Workout before, so the phone keeps a copy of their list (with none yet in it).
    const copy = new File(Paths.document, `saved-workouts-${RAVI.id}.json`);
    copy.create();
    copy.write(JSON.stringify({ v: 1, most: 50, entries: [] }));
    const server = withSaved();
    server.state.online = false;
    await openLibrary(server.ask);
    await openMine();
    // 64c: no Save workout to press; it saves itself.
    expect(await screen.findByText("Saved on this phone.")).toBeTruthy();
    expect(screen.getByText("It goes to your account as soon as it can.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Load Legs/ })).toBeTruthy();
    expect(server.account.size).toBe(0);
    await settle(50);
    await screen.unmount();
    forgetStores();

    server.state.online = true;
    await openLibrary(server.ask);
    await openMine();
    await waitFor(() => {
      expect(server.account.size).toBe(1);
    });
    const [held] = [...server.account.values()];
    expect(held?.name).toBe("Legs");
    expect(held?.exercises).toEqual([{ exercise: "squat", measuredIn: "reps", sets: SQUAT_SETS }]);
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.queryByText("Saved on this phone.")).toBeNull();
  });

  it("64c: a change to the saved workout saves over the same one by itself; Make a copy keeps both, and My Workout holds the copy", async () => {
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    await openLibrary(server.ask);
    await openMine();
    await waitFor(() => {
      expect(server.account.size).toBe(1);
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.getByText("In My Workout")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Legs B");
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name)).toEqual(["Legs B"]);
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
    // Make a copy: it asks the name, then both are kept and My Workout holds the copy.
    await fireEvent.press(screen.getByRole("button", { name: "Make a copy" }));
    expect(((await screen.findByLabelText("Name")).props as { value: string }).value).toBe("Copy of Legs B");
    // In the box, and on the saved workout's row under it.
    expect(screen.getAllByText("1 exercise · 1 set")).toHaveLength(2);
    const copyButtons = screen.getAllByRole("button", { name: "Make a copy" });
    const boxButton = copyButtons[copyButtons.length - 1];
    if (boxButton === undefined) throw new Error("no Make a copy in the box");
    await fireEvent.press(boxButton);
    expect(await screen.findByText("Copy of Legs B is in My Workout.")).toBeTruthy();
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name).sort()).toEqual(["Copy of Legs B", "Legs B"]);
    });
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Copy of Legs B");
    // A change now goes to the copy alone.
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Legs C");
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name).sort()).toEqual(["Legs B", "Legs C"]);
    });
  });

  it("loading over a workout with no name asks to save it first: Cancel keeps it; Don't save loads; a workout done from it says so", async () => {
    keptWorkout("", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved({ [PUSH]: { ...push, exercises: [{ exercise: "squat", measuredIn: "reps", sets: [{ target: 1, weightGrams: null, restSeconds: null }] }] } });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByRole("button", { name: "Name this workout to save it" })).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Save this workout?")).toBeTruthy();
    expect(screen.getByText("This workout isn't saved. Push day then takes its place in My Workout.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("");
    expect(screen.getByRole("button", { name: /^Squat/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Load Push day/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Don't save" }));
    expect(await screen.findByText("Push day is in My Workout.")).toBeTruthy();
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Push day");
    expect(screen.getByText("Saved")).toBeTruthy();
    await settle(100);
    expect(server.changes).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    await waitFor(() => {
      expect(server.workouts.map((w) => w.startedFrom)).toEqual(["saved"]);
    });
  });

  it("Kd's ask (64c): Push day changed, then Pull day pressed: no question; Push day keeps the change, Pull day is untouched", async () => {
    const pull: Held = { name: "Pull day", editedAt: "2026-11-21T10:00:00.000Z", exercises: [{ exercise: "squat", measuredIn: "reps", sets: SQUAT_SETS }] };
    const PULL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const server = withSaved({ [PUSH]: push, [PULL]: pull });
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Push day is in My Workout.")).toBeTruthy();
    expect(await screen.findByText("Saved")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add exercises" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Plank/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /Add to workout/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Close" }));
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: /^Load Pull day/ }));
    expect(await screen.findByText("Pull day is in My Workout.")).toBeTruthy();
    expect(screen.queryByText(/aren't saved/)).toBeNull();
    await waitFor(() => {
      expect(server.account.get(PUSH)?.exercises.map((e) => e.exercise)).toEqual(["barbell_curl", "plank"]);
    });
    expect(server.account.get(PULL)).toEqual(pull);
    expect(server.changes.filter((c) => c.id === PULL)).toEqual([]);
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Pull day");
  });

  it("Create workout: asks the name, and gives an empty My Workout under it; a named workout is already saved, so it asks nothing first", async () => {
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    await openLibrary(server.ask);
    await openMine();
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name)).toEqual(["Legs"]);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Create workout" }));
    expect(await screen.findByRole("button", { name: "Create" })).toBeTruthy();
    expect(screen.queryByText("Save Legs?")).toBeNull();
    expect(screen.getByRole("button", { name: "Create" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText("Name"), "Pull");
    await fireEvent.press(screen.getByRole("button", { name: "Create" }));
    // The empty workout's own box says what to do next (63f); no line far below it says it again.
    expect(await screen.findByRole("button", { name: "Add exercises" })).toBeTruthy();
    expect(screen.queryByText(/is ready/)).toBeNull();
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Pull");
    expect(screen.getByText("Add exercises to Pull")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Load Legs/ })).toBeTruthy();
    // Round one L1: on the empty page too, so Push, Pull and Legs can be made one after another.
    expect(screen.getByRole("button", { name: "Create workout" })).toBeTruthy();
    // An empty workout is not saved: a saved workout holds at least one exercise.
    await settle(100);
    expect([...server.account.values()].map((w) => w.name)).toEqual(["Legs"]);
  });

  it("the pen beside the name opens the name for typing, as a tap on the name does", async () => {
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    await openLibrary(withSaved().ask);
    await openMine();
    await screen.findByLabelText("Workout name");
    // React Native's test copy of a TextInput: its focus() is the one the pen must call.
    const focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus");
    await fireEvent.press(screen.getByRole("button", { name: "Rename workout" }));
    expect(focus).toHaveBeenCalled();
    focus.mockRestore();
  });

  it("round one H1: Push day changed on another device reads so, never as this phone's unsaved changes, and loading over it asks nothing", async () => {
    const PULL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const loadedAt = push.editedAt;
    const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify({ v: 2, name: "Push day", items: [{ id: "barbell_curl", plan: { measuredIn: "reps", sets: push.exercises[0]?.sets } }], from: PUSH, base: { editedAt: loadedAt, name: "Push day", exercises: push.exercises } }));
    // Since this phone loaded it, Push day was changed on another phone.
    const server = withSaved({
      [PUSH]: { ...push, editedAt: "2026-11-22T09:00:00.000Z", exercises: [{ exercise: "squat", measuredIn: "reps", sets: SQUAT_SETS }] },
      [PULL]: { ...push, name: "Pull day", editedAt: "2026-11-21T09:00:00.000Z" },
    });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Push day was changed on another device.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Load Pull day/ }));
    expect(await screen.findByText("Pull day is in My Workout.")).toBeTruthy();
    expect(screen.queryByText(/aren't saved/)).toBeNull();
    expect(server.changes).toEqual([]);
    // The newer Push day loads from its own button.
    await fireEvent.press(screen.getByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Push day is in My Workout.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Squat/ })).toBeTruthy();
  });

  it("with nothing to lose it loads with no question; one this phone never held needs the internet, and says so", async () => {
    const server = withSaved({ [PUSH]: push });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    expect(await screen.findByText("Saved workouts")).toBeTruthy();
    server.state.online = false;
    await fireEvent.press(await screen.findByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Couldn't load Push day. Check your internet connection and try again.")).toBeTruthy();
    server.state.online = true;
    await fireEvent.press(screen.getByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Push day is in My Workout.")).toBeTruthy();
    expect(screen.queryByText("Load Push day?")).toBeNull();
    expect(screen.getByRole("button", { name: /^Barbell Curl/ })).toBeTruthy();
  });

  it("the bin asks first; Keep it keeps it; Delete deletes it, and My Workout keeps the exercises of the one it held", async () => {
    keptWorkout("Push day", [{ id: "barbell_curl", plan: { measuredIn: "reps", sets: push.exercises[0]?.sets } }], PUSH, { editedAt: push.editedAt, name: push.name, exercises: push.exercises });
    const server = withSaved({ [PUSH]: push });
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Delete Push day" }));
    expect(await screen.findByText("Delete Push day?")).toBeTruthy();
    expect(screen.getByText("It's removed from your saved workouts. My Workout keeps its exercises.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(server.changes).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Delete Push day" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Push day was deleted.")).toBeTruthy();
    await waitFor(() => {
      expect(server.changes).toEqual([{ method: "DELETE", id: PUSH, body: null }]);
    });
    expect(screen.queryByRole("button", { name: /^Load Push day/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Barbell Curl/ })).toBeTruthy();
    // 64c: without its name, so it never saves itself back.
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("");
    expect(screen.getByRole("button", { name: "Name this workout to save it" })).toBeTruthy();
    await settle(100);
    expect(server.changes).toEqual([{ method: "DELETE", id: PUSH, body: null }]);
  });

  const pushBase = { editedAt: push.editedAt, name: push.name, exercises: push.exercises };
  const pushItems = [{ id: "barbell_curl", plan: { measuredIn: "reps", sets: push.exercises[0]?.sets } }];
  /** The phone's own copy of the list, as kept after it was last heard. */
  const keptCopy = (entries: unknown[]) => {
    const copy = new File(Paths.document, `saved-workouts-${RAVI.id}.json`);
    if (copy.exists) copy.delete();
    copy.create();
    copy.write(JSON.stringify({ v: 1, most: 50, entries }));
  };
  const pushKept = { id: PUSH, name: push.name, editedAt: push.editedAt, exercises: ["barbell_curl"], setsCount: 1, whole: push.exercises };

  it("64c round one H1: a phone that never kept a copy of the list, with no signal: the named workout is kept on the phone, and Create workout never throws it away", async () => {
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    server.state.online = false;
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Saved on this phone.")).toBeTruthy();
    expect(screen.queryByText("Saving…")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Create workout" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Arms");
    await fireEvent.press(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Add exercises to Arms")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Load Legs/ })).toBeTruthy();
    await settle(50);
    await screen.unmount();
    forgetStores();

    server.state.online = true;
    await openLibrary(server.ask);
    await openMine();
    await waitFor(() => {
      expect([...server.account.values()].map((w) => [w.name, w.exercises.map((e) => e.exercise)])).toEqual([["Legs", ["squat"]]]);
    });
  });

  it("64c round one H1: the workout My Workout holds is missing from the phone's copy, with no signal: it says it is not saved yet, and Create workout asks first", async () => {
    keptWorkout("Push day", [...pushItems, { id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }], PUSH, pushBase);
    keptCopy([]);
    const server = withSaved({ [PUSH]: push });
    server.state.online = false;
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Not saved yet. Connect to the internet.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create workout" }));
    expect(await screen.findByText("Save Push day?")).toBeTruthy();
    expect(screen.getByText("Push day isn't saved. A new workout then takes its place in My Workout.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save and create workout" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Push day");
    expect(screen.getByRole("button", { name: /^Squat/ })).toBeTruthy();
    await settle(50);
    expect(server.changes).toEqual([]);
  });

  it("64c round one: the bin with no signal, before the server's list is heard: My Workout lets go of the deleted one at once", async () => {
    keptWorkout("Push day", pushItems, PUSH, pushBase);
    keptCopy([pushKept]);
    const server = withSaved({ [PUSH]: push });
    server.state.online = false;
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Delete Push day" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Push day was deleted.")).toBeTruthy();
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("");
    expect(screen.getByRole("button", { name: "Name this workout to save it" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Barbell Curl/ })).toBeTruthy();
  });

  it("64c, the worst thing: Pull day pressed while Push day's change still waits for its pause: Push day keeps it, Pull day is untouched", async () => {
    keepTiming.pauseMs = 60_000;
    keptWorkout("Push day", pushItems, PUSH, pushBase);
    const PULL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const pull: Held = { name: "Pull day", editedAt: "2026-11-21T10:00:00.000Z", exercises: [{ exercise: "squat", measuredIn: "reps", sets: SQUAT_SETS }] };
    const server = withSaved({ [PUSH]: push, [PULL]: pull });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Saved")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Push day B");
    expect(await screen.findByText("Saving…")).toBeTruthy();
    expect(server.changes).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: /^Load Pull day/ }));
    expect(await screen.findByText("Pull day is in My Workout.")).toBeTruthy();
    expect(screen.queryByText(/aren't saved/)).toBeNull();
    await waitFor(() => {
      expect(server.account.get(PUSH)?.name).toBe("Push day B");
    });
    expect(server.account.get(PUSH)?.exercises).toEqual(push.exercises);
    expect(server.account.get(PULL)).toEqual(pull);
    expect(server.changes.filter((c) => c.id === PULL)).toEqual([]);
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Pull day");
    expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("64c: a change made on Exercises, with the plus on a card, saves the workout by itself without My Workout opened again", async () => {
    keptWorkout("Push day", pushItems, PUSH, pushBase);
    const server = withSaved({ [PUSH]: push });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Saved")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Exercises/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Plank to My Workout" }));
    await waitFor(() => {
      expect(server.account.get(PUSH)?.exercises.map((e) => e.exercise)).toEqual(["barbell_curl", "plank"]);
    });
    expect(server.changes.map((c) => [c.method, c.id])).toEqual([["PUT", PUSH]]);
  });

  it("64c: with no name it says so, and its button opens the name; once named it saves itself", async () => {
    keptWorkout("", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    await openLibrary(server.ask);
    await openMine();
    const focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus");
    await fireEvent.press(await screen.findByRole("button", { name: "Name this workout to save it" }));
    expect(focus).toHaveBeenCalled();
    focus.mockRestore();
    await settle(100);
    expect(server.changes).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Arms");
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name)).toEqual(["Arms"]);
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Name this workout to save it" })).toBeNull();
  });

  it("64c: Create workout over one with no name asks first; the name typed in the box saves it, then the new one's name is asked", async () => {
    keptWorkout("", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Create workout" }));
    expect(await screen.findByText("Save this workout?")).toBeTruthy();
    expect(screen.getByText("This workout isn't saved. A new workout then takes its place in My Workout.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save and create workout" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText("Name"), "Arms");
    // Typed in the box, it is not the workout's name until Save is pressed.
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("");
    await fireEvent.press(screen.getByRole("button", { name: "Save and create workout" }));
    expect(await screen.findByRole("button", { name: "Create" })).toBeTruthy();
    await waitFor(() => {
      expect([...server.account.values()].map((w) => w.name)).toEqual(["Arms"]);
    });
  });

  it("64c: Don't save over one with no name leaves nothing saved, though a name was typed in the box", async () => {
    keptWorkout("", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved();
    await openLibrary(server.ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Create workout" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Arms");
    await fireEvent.press(screen.getByRole("button", { name: "Don't save" }));
    expect(await screen.findByRole("button", { name: "Create" })).toBeTruthy();
    await settle(100);
    expect(server.changes).toEqual([]);
  });

  it("64c: Clear empties My Workout and its name; Push day stays in the saved workouts, and the next exercise makes no second copy", async () => {
    keptWorkout("Push day", pushItems, PUSH, pushBase);
    const server = withSaved({ [PUSH]: push });
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("Saved")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Load Push day/ }));
    expect(await screen.findByText("Push day is in My Workout.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Clear this workout" }));
    expect(await screen.findByText("The exercise will be removed from My Workout. Push day stays in your saved workouts.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Clear workout" }));
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    // Seen on the phone: the line saying what My Workout holds goes with it.
    expect(screen.queryByText("Push day is in My Workout.")).toBeNull();
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("");
    expect(screen.getByRole("button", { name: /^Load Push day/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add exercises" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Plank to My Workout" }));
    await openMine();
    expect(await screen.findByRole("button", { name: "Name this workout to save it" })).toBeTruthy();
    await settle(100);
    expect(server.changes).toEqual([]);
    expect(server.account.get(PUSH)).toEqual(push);
  });

  it("64c: the app going to the background keeps at once what waits for its pause", async () => {
    keepTiming.pauseMs = 60_000;
    const heard: ((state: AppStateStatus) => void)[] = [];
    const spy = jest.spyOn(AppState, "addEventListener");
    const setup = spy.getMockImplementation();
    spy.mockImplementation((_type, handler) => {
      heard.push(handler);
      return { remove: () => undefined };
    });
    try {
      keptWorkout("Push day", pushItems, PUSH, pushBase);
      const server = withSaved({ [PUSH]: push });
      await openLibrary(server.ask);
      await openMine();
      expect(await screen.findByText("Saved")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Workout name"), "Push day B");
      expect(await screen.findByText("Saving…")).toBeTruthy();
      await act(async () => {
        for (const h of heard) h("background");
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(server.account.get(PUSH)?.name).toBe("Push day B");
      });
      await settle(50);
      await screen.unmount();
      forgetStores();
    } finally {
      if (setup === undefined) spy.mockRestore();
      else spy.mockImplementation(setup);
    }
  });

  it("64c: at 50 saved workouts a new one says once that it cannot be saved, with See saved workouts; the account still holds 50", async () => {
    const fifty = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`, { ...push, name: `Day ${String(i)}` }]));
    keptWorkout("Legs", [{ id: "squat", plan: { measuredIn: "reps", sets: SQUAT_SETS } }]);
    const server = withSaved(fifty);
    // The Library opens first, before the list is read: leaving it for My Workout keeps Legs at once, which the server
    // refuses as it would; the phone then reads the list and says it is full.
    await openLibrary(server.ask);
    await openMine();
    expect(await screen.findByText("You have 50 saved workouts, the most you can keep. Delete one to save this one.")).toBeTruthy();
    // Said once: no second row saying Legs couldn't be saved.
    await settle(100);
    expect(screen.queryByText(/^Legs couldn't be saved/)).toBeNull();
    expect((screen.getByLabelText("Workout name").props as { value: string }).value).toBe("Legs");
    await fireEvent.press(screen.getByRole("button", { name: "See saved workouts" }));
    expect(await screen.findByText("50 saved workouts of 50")).toBeTruthy();
    expect(server.account.size).toBe(50);
    expect(server.changes.filter((c) => c.method === "PUT").length).toBeLessThanOrEqual(1);
  });

  it("the newest three are on the page; See all opens every one", async () => {
    const at = (day: number) => `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`;
    const server = withSaved({
      [PUSH]: { ...push, editedAt: at(10) },
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc": { ...push, name: "Core", editedAt: at(11) },
      "dddddddd-dddd-4ddd-8ddd-dddddddddddd": { ...push, name: "Arms", editedAt: at(12) },
      "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee": { ...push, name: "Legs", editedAt: at(13) },
    });
    await openLibrary(server.ask);
    await openMine();
    const loads = () => screen.getAllByRole("button", { name: /^Load / }).map((b) => (b.props as { accessibilityLabel: string }).accessibilityLabel.split(",")[0]);
    await waitFor(() => {
      expect(loads()).toEqual(["Load Legs", "Load Arms", "Load Core"]);
    });
    await fireEvent.press(screen.getByRole("button", { name: "See all 4" }));
    expect(await screen.findByText("4 saved workouts of 50")).toBeTruthy();
    expect(loads()).toEqual(["Load Legs", "Load Arms", "Load Core", "Load Legs", "Load Arms", "Load Core", "Load Push day"]);
  });
});

// 64a-v. A person on My Workout finds their past workouts there: History opens Progress on its calendar, the one place
// they are kept, and its ✕ comes back to My Workout.
describe("History on My Workout (64a-v)", () => {
  it("opens Progress on the calendar, and its ✕ comes back to My Workout", async () => {
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
    const closes = screen.queryAllByRole("button", { name: "Close" });
    await fireEvent.press(await screen.findByRole("button", { name: "History, your past workouts, day by day" }));
    expect((await screen.findByRole("tab", { name: "Calendar" })).props.accessibilityState).toEqual({ selected: true });
    const progressClose = screen.getAllByRole("button", { name: "Close" }).find((c) => !closes.includes(c));
    if (progressClose === undefined) throw new Error("Progress has no Close");
    await fireEvent.press(progressClose);
    await waitFor(() => {
      expect(screen.queryByRole("tab", { name: "Calendar" })).toBeNull();
    });
    expect(screen.getByRole("button", { name: "History, your past workouts, day by day" })).toBeTruthy();
  });
});

describe("heart rate and sounds in a workout (64a-vi)", () => {
  const MINE = "F8:A6:6F:94:AA:27";
  const STRANGER = "C0:FF:EE:12:34:56";
  const polar = (bpm: number): number[] => [16, bpm, 25, 3, 15, 3, 0];
  const strap = jest.requireMock<{ strap: { send: (id: string, bytes: number[], at?: number) => void; reset: () => void; radio: string } }>("../../src/heart/heartNative").strap;
  const sounds = jest.requireMock<{ sounds: { played: string[] } }>("../../src/sound/soundNative").sounds;
  const SQUAT = { id: "squat", plan: { measuredIn: "reps", sets: [{ target: 2, weightGrams: null, restSeconds: null }] } };
  const write = (name: string, text: string) => {
    const file = new File(Paths.document, name);
    if (file.exists) file.delete();
    file.create();
    file.write(text);
  };
  const remove = (name: string) => {
    const file = new File(Paths.document, name);
    if (file.exists) file.delete();
  };
  type Save = { heart: [number, number][] };
  function saving() {
    const saves: Save[] = [];
    const library = libraryServer();
    const ask: Ask = async (url, init) => {
      if (new URL(url).pathname !== "/v1/workouts" || init.method !== "POST") return library.ask(url, init);
      const body = JSON.parse(init.body ?? "{}") as Save & { workoutId: string };
      saves.push(body);
      return { ok: true, status: 201, json: () => Promise.resolve({ workoutId: body.workoutId, status: "created" }) };
    };
    return { ask, saves };
  }
  const openMine = async () => {
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  };

  beforeEach(async () => {
    strap.reset();
    resetHeart(heartNative);
    sounds.played.length = 0;
    for (const name of [`heart-monitor-${RAVI.id}.json`, `workout-sounds-${RAVI.id}.json`, `workout-now-${RAVI.id}.json`, `workouts-${RAVI.id}.json`]) remove(name);
    write(`my-workout-${RAVI.id}.json`, JSON.stringify({ v: 2, name: "Legs", items: [SQUAT] }));
    await Promise.resolve();
  });

  it("the worst thing: the heart rate shown and saved is the person's own monitor's, from the workout's own time", async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
    const server = saving();
    await openLibrary(server.ask);
    await openMine();
    // Before Start: not the workout's.
    strap.send(MINE, polar(99), Date.now() - 50);
    await settle(1100);
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    strap.send(STRANGER, polar(175));
    strap.send(MINE, polar(132));
    expect(await screen.findByText("132 bpm", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText(/175/)).toBeNull();
    await settle(300);
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    expect(server.saves).toHaveLength(1);
    const bpms = server.saves[0]?.heart.map(([, bpm]) => bpm) ?? [];
    expect(bpms.length).toBeGreaterThan(0);
    expect(bpms.every((b) => b === 132)).toBe(true);
    // Under a minute of heart rate: no line on the summary, as the server keeps none.
    expect(screen.queryByText(/^Heart rate \d+ average/)).toBeNull();
  });

  it("Bluetooth off during a workout: the pill says so and opens the monitor box, where Turn on Bluetooth is (37n)", async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
    await openLibrary(saving().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    strap.radio = "off";
    await fireEvent.press(await screen.findByRole("button", { name: "Heart rate: bluetooth off. Open heart rate monitor" }, { timeout: 3000 }));
    expect(await screen.findByText("Bluetooth is off.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on Bluetooth" })).toBeTruthy();
  });

  it("with no monitor there is no heart rate on the workout, and the sound switch is there", async () => {
    await openLibrary(saving().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    expect(await screen.findByRole("switch", { name: "Sound" })).toBeTruthy();
    expect(screen.queryByTestId("heart-pill")).toBeNull();
  });

  it("+ ticks, the set's end beeps twice, and Sound off silences them, kept for the next workout", async () => {
    await openLibrary(saving().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    expect(sounds.played).toEqual(["rep"]);
    const sound = screen.getByRole("switch", { name: "Sound" });
    expect(sound.props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(sound);
    expect(screen.getByText("Sound off")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(sounds.played).toEqual(["rep"]);
    await settle(50);
    expect(JSON.parse(await new File(Paths.document, `workout-sounds-${RAVI.id}.json`).text())).toEqual({ on: false });
    await screen.unmount();
    forgetStores();
    await openLibrary(saving().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    expect((await screen.findByRole("switch", { name: "Sound" })).props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(sounds.played).toEqual(["rep"]);
  });

  // The camera's integrity pass, H1: the camera kept a Sound choice of its own, and the workout went on with the old one
  // until the app was opened again.
  it("Sound off in Try the camera is the workout's Sound off too, in the same session, and the other way round", async () => {
    const camera = jest.requireMock<{ camera: { permission: unknown; afterAsk: unknown } }>("expo-camera").camera;
    const granted = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
    camera.permission = granted;
    camera.afterAsk = granted;
    // A phone with the camera's module: Try the camera is there.
    jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = false;
    remove(`camera-told-${RAVI.id}.json`);
    await openLibrary(saving().ask);
    // The camera: Sound off.
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Squat"));
    await fireEvent.press(await screen.findByRole("button", { name: "Turn on the camera" }));
    await fireEvent.press(await screen.findByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Sound on" }));
    expect(screen.getByRole("button", { name: "Sound off" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    // The workout, the app never closed: off, and silent.
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    const sound = await screen.findByRole("switch", { name: "Sound" });
    expect(sound.props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(sounds.played).toEqual([]);
    // Turned on in the workout: the camera shows it on.
    await fireEvent.press(sound);
    expect(screen.getByRole("switch", { name: "Sound" }).props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(screen.getByRole("button", { name: "Put workout away" }));
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Squat"));
    await fireEvent.press(await screen.findByTestId("camera-tap"));
    expect(screen.getByRole("button", { name: "Sound on" })).toBeTruthy();
  });

  // Round one, T4: the set's end reaches the player, not only the rule's table.
  it("with Sound on, the set's end plays its two beeps", async () => {
    await openLibrary(saving().ask);
    await openMine();
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(sounds.played).toEqual(["rep", "setEnd"]);
  });

  it("after the workout, its average and highest heart rate, worked out as the server does", async () => {
    const now = Date.now();
    const run = startRun({
      workoutId: "44444444-4444-4444-8444-444444444444",
      name: "Legs",
      now: now - 95_000,
      timeZone: "UTC",
      exercises: [{ exercise: "squat", name: "Squat", kind: "strength", measuredIn: "reps", barbell: false, sets: [{ target: 2, weightGrams: null, restSeconds: null }] }],
    });
    if (run === null) throw new Error("no run");
    const heart = Array.from({ length: 90 }, (_, i): [number, number] => [(i + 1) * 1000, i === 60 ? 166 : 140]);
    write(`workout-now-${RAVI.id}.json`, JSON.stringify({ ...run, totalMs: 95_000, activeMs: 95_000, seenAt: now, heart }));
    const server = saving();
    await openLibrary(server.ask);
    // Kept from before the app opened: it waits behind its bar until opened.
    await fireEvent.press(await screen.findByRole("button", { name: "Open workout" }, { timeout: 3000 }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 2 reps" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    const sums = heartSums(heart, [], 95_000);
    expect(sums).not.toBeNull();
    expect(screen.getByText(`Heart rate ${String(sums?.avg)} average · 166 highest`)).toBeTruthy();
    expect(server.saves[0]?.heart).toEqual(heart);
  });

  // Found on the 64a-vi walk: every page reading the workout layer (the Dashboard, My Workout, the calendar) was drawn again
  // four times a second while a workout ran, and on the phone the app fell seconds behind the presses.
  it("while a workout runs, My Workout is not drawn again on each tick, and its In progress time still moves", async () => {
    const setupRules = jest.requireActual<typeof import("../../src/library/workoutSetup")>("../../src/library/workoutSetup");
    // The workout's own clock moves only while the app is on screen.
    const was = Object.getOwnPropertyDescriptor(AppState, "currentState");
    Object.defineProperty(AppState, "currentState", { value: "active", configurable: true, writable: true });
    try {
      await openLibrary(saving().ask);
      await openMine();
      await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
      await fireEvent.press(await screen.findByRole("button", { name: "Put workout away" }));
      const first = await screen.findByText(/^In progress · 00:0\d$/);
      const shown = String(first.props.children);
      const drawn = jest.spyOn(setupRules, "estimate");
      await settle(2100);
      expect(screen.getByText(/^In progress · 00:0\d$/).props.children).not.toBe(shown);
      // Eight ticks went by; the page itself was drawn at most once or twice (a press, a write), never for each.
      expect(drawn.mock.calls.length).toBeLessThan(4);
      drawn.mockRestore();
    } finally {
      if (was !== undefined) Object.defineProperty(AppState, "currentState", was);
    }
  });

  it("My Workout's Heart rate monitor line opens the monitor box", async () => {
    await openLibrary(saving().ask);
    await openMine();
    const line = await screen.findByRole("button", { name: "Heart rate monitor. Connect a chest strap or watch" });
    expect(screen.getAllByText("Heart rate monitor")).toHaveLength(1);
    await fireEvent.press(line);
    // The box's own title over the line's.
    await waitFor(() => {
      expect(screen.getAllByText("Heart rate monitor")).toHaveLength(2);
    });
  });
});

describe("the plus on a card and Start on an exercise's page (63e)", () => {
  const mineFile = () => new File(Paths.document, `my-workout-${RAVI.id}.json`);
  /** My Workout as the phone keeps it. */
  const keptWorkout = (items: unknown[]) => {
    const file = mineFile();
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify({ v: 2, name: "Legs", items }));
  };
  const keptIds = async () => (JSON.parse(await mineFile().text()) as { items: { id: string }[] }).items.map((i) => i.id);
  /** The workout going on, as the phone keeps it. */
  const runNow = async () => JSON.parse(await new File(Paths.document, `workout-now-${RAVI.id}.json`).text()) as { workoutId: string; name: string; exercises: { exercise: string; sets: { target: number }[] }[] };
  /** Squat, two sets of 5 at 40 kg; Plank, one of 45 s: the person's own numbers, never the Library's. */
  const SQUAT = { id: "squat", plan: { measuredIn: "reps", sets: [{ target: 5, weightGrams: 40_000, restSeconds: 90 }, { target: 5, weightGrams: 40_000, restSeconds: 90 }] } };
  const PLANK = { id: "plank", plan: { measuredIn: "time", sets: [{ target: 45, weightGrams: null, restSeconds: null }] } };
  type Save = { body: { workoutId: string; name: string; sets: { exercise: string; done: number }[] } };
  function withSaves() {
    const library = libraryServer();
    const saves: Save[] = [];
    const ask: Ask = async (url, init) => {
      if (new URL(url).pathname !== "/v1/workouts" || init.method !== "POST") return library.ask(url, init);
      const body = JSON.parse(init.body ?? "{}") as Save["body"];
      saves.push({ body });
      return { ok: true, status: 201, json: () => Promise.resolve({ workoutId: body.workoutId, status: "created" }) };
    };
    return { ask, saves };
  }

  /** These tests' phone is an iPhone unless said: Android opens the workout over the exercise's page, which stays under it. */
  const wasPhone = Platform.OS;
  const onAndroid = () => Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: wasPhone, configurable: true });
  });

  it("the worst thing: Start never changes My Workout, and never starts a second workout over the one going on", async () => {
    onAndroid();
    keptWorkout([SQUAT, PLANK]);
    /** What My Workout holds; it also saves itself as one of the person's saved workouts (64c), which is not a change. */
    const held = async () => {
      const kept = JSON.parse(await mineFile().text()) as { name: string; items: unknown[] };
      return { name: kept.name, items: kept.items };
    };
    const before = await held();
    await openLibrary(libraryServer().ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3")).toBeTruthy();
    const started = await runNow();
    expect(started.name).toBe("Barbell Curl");
    expect(started.exercises.map((e) => [e.exercise, e.sets.map((s) => s.target)])).toEqual([["barbell_curl", [10, 10, 10]]]);
    // My Workout as it was: its name, its exercises and their own sets, on the phone and on the tab.
    expect(await held()).toEqual(before);
    expect(screen.getByRole("button", { name: "My Workout, 2" })).toBeTruthy();
    // Put away: the page opens the workout going on, and has no Start.
    await fireEvent.press(screen.getByRole("button", { name: "Put workout away" }));
    expect(await screen.findByRole("button", { name: "Open the workout in progress" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start Barbell Curl now" })).toBeNull();
    // The bar names a workout of one exercise once (review L2).
    expect(screen.getByText(/^Barbell Curl · \d\d:\d\d · Set 1 of 3$/)).toBeTruthy();
    // Another exercise's page says the same.
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openExercise(/^Plank,/);
    expect(await screen.findByRole("button", { name: "Open the workout in progress" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start Plank now" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Open the workout in progress" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3")).toBeTruthy();
    expect((await runNow()).workoutId).toBe(started.workoutId);
    expect(await held()).toEqual(before);
  });

  it("Start does the exercise alone, saved as any workout under its name; Done goes back to its page", async () => {
    onAndroid();
    const server = withSaves();
    await openLibrary(server.ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    for (const set of [1, 2, 3]) {
      expect(await screen.findByText(`Exercise 1 of 1 · Set ${String(set)} of 3`)).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Set done · 10 reps" }));
      if (set < 3) await fireEvent.press(await screen.findByRole("button", { name: "Skip rest" }));
    }
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    expect(server.saves).toHaveLength(1);
    expect(server.saves[0]?.body.name).toBe("Barbell Curl");
    expect(server.saves[0]?.body.sets.map((s) => [s.exercise, s.done])).toEqual([["barbell_curl", 10], ["barbell_curl", 10], ["barbell_curl", 10]]);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    // Back where it was started, My Workout still empty.
    expect(await screen.findByRole("button", { name: "Start Barbell Curl now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to workout" })).toBeTruthy();
    expect(mineFile().exists ? await keptIds() : []).toEqual([]);
  });

  it("on an iPhone, which opens no window over the page's own, the page leaves first: Start and Open workout show the workout alone (41p)", async () => {
    expect(Platform.OS).toBe("ios");
    await openLibrary(withSaves().ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    // The page is asked to leave before the workout's screen is asked for, never both at once.
    expect(screen.queryByText("Exercise 1 of 1 · Set 1 of 3")).toBeNull();
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add to workout", hidden: true })).toBeNull();
    // Put away, another exercise's page opens the workout going on the same way.
    await fireEvent.press(screen.getByRole("button", { name: "Put workout away" }));
    await openExercise(/^Plank,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Open the workout in progress" }));
    expect(screen.queryByText("Exercise 1 of 1 · Set 1 of 3")).toBeNull();
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open the workout in progress" })).toBeNull();
  });

  it("New workout after a workout started from a page lands on the Library's list, never on that page (review L1)", async () => {
    await openLibrary(withSaves().ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 10 reps" }));
    await fireEvent.press(screen.getByRole("button", { name: "End workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "End and save" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "New workout" }));
    await cardsListed(3);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Start Barbell Curl now" })).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Add Barbell Curl to My Workout" })).toBeTruthy();
  });

  it("the plus adds the exercise in one press and shows a tick; the tick takes it out; the card and its page agree", async () => {
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Squat to My Workout" }));
    expect(await screen.findByRole("button", { name: "Remove Squat from My Workout" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "My Workout, 1" })).toBeTruthy();
    // The plus opens no page.
    expect(screen.queryByRole("button", { name: "Added to workout. Press to take it out" })).toBeNull();
    await waitFor(async () => {
      expect(await keptIds()).toEqual(["squat"]);
    });
    // The card itself still opens the page, which says the same, and taking it out there shows the plus again.
    await openExercise(/^Squat,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Added to workout. Press to take it out" }));
    expect(screen.getByRole("button", { name: "Add Squat to My Workout" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add to workout" }));
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    // The tick takes it out, and the count goes with it.
    await fireEvent.press(await screen.findByRole("button", { name: "Remove Squat from My Workout" }));
    expect(await screen.findByRole("button", { name: "Add Squat to My Workout" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^My Workout, / })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add Plank to My Workout" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add Barbell Curl to My Workout" }));
    expect(screen.getByRole("button", { name: "My Workout, 2" })).toBeTruthy();
    await waitFor(async () => {
      expect(await keptIds()).toEqual(["plank", "barbell_curl"]);
    });
  });

  it("a full My Workout: the plus and Add to workout say so, add nothing, and open My Workout", async () => {
    const fifty = Array.from({ length: 50 }, (_, i) => ({ id: `exercise_${String(i)}`, plan: null }));
    keptWorkout(fifty);
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Squat to My Workout" }));
    expect(await screen.findByText("My Workout is full")).toBeTruthy();
    expect(screen.getByText("It holds 50 exercises. Remove one to add another.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Squat to My Workout" })).toBeTruthy();
    expect(await keptIds()).toEqual(fifty.map((i) => i.id));
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("My Workout is full")).toBeNull();
    // The page's Add to workout says the same, and its button opens My Workout.
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to workout" }));
    expect(await screen.findByText("My Workout is full")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open My Workout" }));
    expect(await screen.findByRole("button", { name: "Start workout" })).toBeTruthy();
    expect(screen.queryByText("My Workout is full")).toBeNull();
    expect(await keptIds()).toEqual(fifty.map((i) => i.id));
  });
});

describe("the Library's bar stays, and an empty workout says what to do (63f)", () => {
  /** The page with a bar: its scroller, the bar in it, and the same bar fixed over it. */
  const scroller = () => screen.getByTestId("page-with-bar");
  const kept = () => screen.getByTestId("page-bar-kept", { includeHiddenElements: true });
  const flow = () => screen.getByTestId("page-bar", { includeHiddenElements: true });
  const scrollTo = async (y: number) => {
    await fireEvent.scroll(scroller(), { nativeEvent: { contentOffset: { x: 0, y } } });
  };
  /** The phone's layout, as a phone reports it: the bar 220 tall at 300, under the picture; Find by muscle's card in the
   *  boxes under it from 4 to 120. The phone's top bar is 0 tall in these tests (24 in the one that says so), so the fixed
   *  bar takes over at 300. */
  const laidOut = async () => {
    await fireEvent(flow(), "layout", { nativeEvent: { layout: { x: 0, y: 300, width: 432, height: 220 } } });
    await fireEvent(screen.getByTestId("muscle-card"), "layout", { nativeEvent: { layout: { x: 16, y: 4, width: 400, height: 116 } } });
  };
  type Node = ReturnType<typeof screen.getByTestId>;
  const inside = (node: Node, outer: Node) => {
    for (let n: Node | null = node; n !== null; n = n.parent) if (n === outer) return true;
    return false;
  };
  const style = (node: Node) => StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
  const shown = (node: Node) => (node.props as { "aria-hidden"?: boolean })["aria-hidden"] !== true && style(node).opacity !== 0;
  const touchable = (node: Node) => (node.props as { pointerEvents?: string }).pointerEvents;

  it("the fixed bar takes over within a point of the line where the two bars lie on each other, sooner under the phone's own top bar", () => {
    // The bar in the page at 300, under a picture (the page's top 14, the fixed bar's 14 with no phone top bar).
    expect(keptFrom(300, 14, 14)).toBe(299);
    expect(keptFrom(300, 14 + 24, 14)).toBe(275);
  });

  it("the worst thing: the bar that stays is never moved by the scroller, so a finger pressing it is never judged against an old place", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    const bar = await screen.findByTestId("page-bar");
    // React Native's sticky header only moved its header on the screen: a finger that moved a little while pressing was
    // judged against the header's old place, and every press in the bar was lost (Kd's click-through). The fixed bar is
    // outside the scroller, and the scroller keeps no header of its own.
    expect((scroller().props as { stickyHeaderIndices?: number[] }).stickyHeaderIndices).toBeUndefined();
    expect(inside(kept(), scroller())).toBe(false);
    expect(inside(bar, scroller())).toBe(true);
    // Both hold the tabs, the search, Filters and the chips; never a card, Find by muscle's card or a count.
    for (const one of [bar, kept()]) {
      const inBar = within(one);
      for (const name of ["Exercises", "My Workout", "Running", "Filters"]) expect(inBar.getByRole("button", { name, includeHiddenElements: true })).toBeTruthy();
      for (const name of ["All", "Strength"]) expect(inBar.getByRole("radio", { name, includeHiddenElements: true })).toBeTruthy();
      expect(inBar.getByPlaceholderText("Search exercises", { includeHiddenElements: true })).toBeTruthy();
      expect(inBar.queryByRole("button", { name: /^Barbell Curl,/, includeHiddenElements: true })).toBeNull();
      expect(inBar.queryByRole("button", { name: "Find by muscle. Tap a muscle on the body.", includeHiddenElements: true })).toBeNull();
      expect(inBar.queryByText(/exercises? · Most common first$/, { includeHiddenElements: true })).toBeNull();
    }
    const boxes = within(screen.getAllByTestId("page-boxes").find((b) => within(b).queryByRole("button", { name: /^Barbell Curl,/ }) !== null) ?? bar);
    expect(boxes.getByRole("button", { name: "Find by muscle. Tap a muscle on the body." })).toBeTruthy();
    // A filter picked shows in the bar, its tag in the sliding line and Clear all beside it, never inside it (review L3).
    await fireEvent.press(within(bar).getByRole("button", { name: "Filters" }));
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^No equipment, / }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Show [0-9]+ exercises?$/ }));
    const barNow = within(await screen.findByTestId("page-bar"));
    expect(await barNow.findByRole("button", { name: "Remove No equipment" })).toBeTruthy();
    expect(barNow.getByRole("button", { name: "Clear all" })).toBeTruthy();
    expect(within(barNow.getByTestId("tags-line")).getByRole("button", { name: "Remove No equipment" })).toBeTruthy();
    expect(within(barNow.getByTestId("tags-line")).queryByRole("button", { name: "Clear all" })).toBeNull();
    expect(barNow.getByRole("button", { name: "Filters, 1 on" })).toBeTruthy();
  });

  it("the fixed bar takes over only where the bar reaches the top, and its buttons work; back at the top, the bar in the page", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await screen.findByTestId("muscle-card");
    await laidOut();
    expect(shown(flow())).toBe(true);
    expect(shown(kept())).toBe(false);
    expect(touchable(kept())).toBe("none");
    expect(touchable(flow())).toBe("auto");
    await scrollTo(298);
    expect(shown(kept())).toBe(false);
    await scrollTo(300);
    expect(shown(kept())).toBe(true);
    expect(touchable(kept())).toBe("auto");
    // The bar in the page, under the fixed one, takes no touch and says nothing to a screen reader.
    expect((flow().props as { "aria-hidden"?: boolean })["aria-hidden"]).toBe(true);
    expect(touchable(flow())).toBe("none");
    // Its own colour, so nothing scrolls into view behind it.
    expect(style(kept()).backgroundColor).toBe("#0A0908");
    // Only one of each button for a screen reader: the fixed bar's.
    expect(screen.getAllByRole("button", { name: "Running" })).toHaveLength(1);
    await fireEvent.press(within(kept()).getByRole("radio", { name: "Strength" }));
    expect(within(kept()).getByRole("button", { name: "Filters, 1 on" })).toBeTruthy();
    await fireEvent.press(within(kept()).getByRole("button", { name: "Filters, 1 on" }));
    expect(await screen.findByRole("button", { name: /^Show [0-9]+ exercises?$/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await scrollTo(0);
    expect(shown(kept())).toBe(false);
    expect(shown(flow())).toBe(true);
  });

  it("under the phone's own top bar the fixed bar takes over that much sooner, clear of the clock", async () => {
    const insets = jest.mocked(useSafeAreaInsets);
    const before = insets.getMockImplementation();
    insets.mockImplementation(() => ({ top: 24, bottom: 0, left: 0, right: 0 }));
    try {
      await openLibrary(libraryServer({ gender: "male" }).ask);
      await screen.findByTestId("muscle-card");
      await laidOut();
      // The bar in the page starts 14 under the picture; the fixed one 24 + 14 from the top: they meet at 300 - 24.
      expect(style(kept()).paddingTop).toBe(38);
      expect(style(flow()).paddingTop).toBe(14);
      await scrollTo(274);
      expect(shown(kept())).toBe(false);
      await scrollTo(276);
      expect(shown(kept())).toBe(true);
      // Find by muscle's card's foot (120) is under the fixed bar from 276 + 120.
      await scrollTo(395);
      expect(screen.queryByRole("button", { name: "Find by muscle" })).toBeNull();
      await scrollTo(396);
      expect(screen.getByRole("button", { name: "Find by muscle" })).toBeTruthy();
    } finally {
      insets.mockImplementation(before);
    }
  });

  it("a search typed in the fixed bar stays there while the list shrinks: room is kept to scroll the bar past the line", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await screen.findByTestId("muscle-card");
    await laidOut();
    await fireEvent(scroller(), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 432, height: 800 } } });
    // The boxes hold room for the window under the bar, one point more: the furthest the page can scroll is 301.
    const boxes = screen.getAllByTestId("page-boxes").find((b) => inside(b, scroller()));
    if (boxes === undefined) throw new Error("no boxes in the page");
    expect(style(boxes).minHeight).toBe(800 - 220 + 1);
    await scrollTo(301);
    await fireEvent.changeText(within(kept()).getByPlaceholderText("Search exercises"), "squat");
    // A short list: Android pulls the page back to its furthest point, or a fraction short of it as it rounds.
    for (const y of [301, 300, 299.4]) {
      await scrollTo(y);
      expect(shown(kept())).toBe(true);
      expect(within(kept()).getByPlaceholderText("Search exercises").props.value).toBe("squat");
    }
    // A drag closes the keyboard, so a search is never left typing in the copy going out of sight.
    expect((scroller().props as { keyboardDismissMode?: string }).keyboardDismissMode).toBe("on-drag");
  });

  it("pressed into, the search moves the bar to the top, short of the fixed bar, so what it finds shows over the keyboard (21e-iv-b, Kd's click-through)", async () => {
    const scrolls = jest.mocked((ScrollView.prototype as unknown as { scrollTo: (to: { x?: number; y?: number; animated: boolean }) => void }).scrollTo);
    const downTo = () => scrolls.mock.calls.flatMap(([to]) => (to.y === undefined ? [] : [to]));
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await screen.findByTestId("muscle-card");
    await laidOut();
    scrolls.mockClear();
    await fireEvent(within(flow()).getByPlaceholderText("Search exercises"), "focus");
    // The bar at 300 takes over a point past 299: the page stops three short of it, at 296, so Android's rounding of where it
    // ends never takes it past (the walk on Kd's phone: past it, the box being typed in hid and lost the word).
    expect(downTo()).toEqual([{ y: 296, animated: true }]);
    await scrollTo(296.6);
    expect(shown(flow())).toBe(true);
    expect(shown(kept())).toBe(false);
    await fireEvent.changeText(within(flow()).getByPlaceholderText("Search exercises"), "squat");
    expect(within(flow()).getByPlaceholderText("Search exercises").props.value).toBe("squat");
    // Already at the top in the fixed bar: the page stays where it is.
    await scrollTo(450);
    scrolls.mockClear();
    await fireEvent(within(kept()).getByPlaceholderText("Search exercises"), "focus");
    expect(downTo()).toEqual([]);
  });

  it("the chips' line is where it was slid to when the other bar takes over, so the bar does not jump (review L2)", async () => {
    const scrollToX = jest.mocked((ScrollView.prototype as unknown as { scrollTo: (to: { x: number; animated: boolean }) => void }).scrollTo);
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await screen.findByTestId("muscle-card");
    await laidOut();
    await fireEvent.scroll(within(flow()).getByTestId("kinds-line"), { nativeEvent: { contentOffset: { x: 120, y: 0 } } });
    scrollToX.mockClear();
    await scrollTo(300);
    expect(scrollToX).toHaveBeenCalledWith({ x: 120, animated: false });
    // Slid on in the fixed bar, then back at the top: the bar in the page goes there too.
    await fireEvent.scroll(within(kept()).getByTestId("kinds-line"), { nativeEvent: { contentOffset: { x: 40, y: 0 } } });
    // The copy out of sight never moves the place, even when it is slid itself.
    await fireEvent.scroll(within(flow()).getByTestId("kinds-line", { includeHiddenElements: true }), { nativeEvent: { contentOffset: { x: 999, y: 0 } } });
    scrollToX.mockClear();
    await scrollTo(0);
    expect(scrollToX).toHaveBeenCalledWith({ x: 40, animated: false });
  });

  it("Find by muscle stays: a body button beside Filters once its card is out of sight, opening the same page", async () => {
    await openLibrary(libraryServer({ gender: "male" }).ask);
    await screen.findByTestId("muscle-card");
    await laidOut();
    const small = () => screen.queryByRole("button", { name: "Find by muscle" });
    expect(small()).toBeNull();
    // The fixed bar takes over at 300: at 350 it covers 50 of the boxes, and the card's foot is at 120.
    await scrollTo(350);
    expect(small()).toBeNull();
    await scrollTo(419);
    expect(small()).toBeNull();
    await scrollTo(420);
    expect(small()).toBeTruthy();
    expect(within(kept()).getByRole("button", { name: "Find by muscle" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Find by muscle" }));
    expect(await screen.findByText("Pinch to zoom · tap a muscle")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await scrollTo(0);
    expect(small()).toBeNull();
  });

  it("an empty workout says to add exercises to it, by its name; its one button opens the Library", async () => {
    await openLibrary(libraryServer().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "My Workout" }));
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    expect(screen.getByText("It has no exercises yet.")).toBeTruthy();
    expect(screen.queryByText("No exercises yet")).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Create workout" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Monday Strength");
    await fireEvent.press(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Add exercises to Monday Strength")).toBeTruthy();
    // Said once, in the box under the name; never again far below it.
    expect(screen.queryByText(/is ready/)).toBeNull();
    // A name cleared: the box follows at once.
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "");
    expect(await screen.findByText("Add exercises to your workout")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Workout name"), "Monday Strength");
    await fireEvent.press(screen.getByRole("button", { name: "Add exercises" }));
    await cardsListed(3);
  });
});

describe("your own sets and reps on an exercise's page (63g)", () => {
  type OwnPlan = { measuredIn: "reps" | "time"; sets: { target: number; weightGrams: number | null; restSeconds: number | null }[] } | null;
  type Own = { exercise: string; editedAt: string; plan: OwnPlan };
  const OWN = "/v1/training/own-sets";
  const SITA = { ...RAVI, id: "3d1f9b2a-8c4e-4f6a-9b7d-2e5c8a1f0d3b", email: "sita@example.com", displayName: "Sita" };
  const sets = (n: number, target: number, restSeconds: number | null = 60, weightGrams: number | null = null) => Array.from({ length: n }, () => ({ target, weightGrams, restSeconds }));
  const EARLIER = "2026-12-01T09:00:00.000Z";
  /** The server with the person's own numbers, as 63g's routes keep them: the newest change of each exercise wins. */
  function withOwn(start: Own[] = [], offline: () => boolean = () => false) {
    const held = new Map(start.map((e) => [e.exercise, e]));
    const puts: { exercise: string; body: { editedAt: string; plan: OwnPlan } }[] = [];
    const library = libraryServer();
    const ask: Ask = async (url, init) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(OWN)) return library.ask(url, init);
      if (offline()) throw new Error("Network request failed");
      if (path === OWN) return { ok: true, status: 200, json: () => Promise.resolve({ ownSets: [...held.values()] }) };
      const exercise = decodeURIComponent(path.slice(OWN.length + 1));
      const body = JSON.parse(init.body ?? "{}") as { editedAt: string; plan: OwnPlan };
      puts.push({ exercise, body });
      const old = held.get(exercise);
      if (old !== undefined && Date.parse(old.editedAt) >= Date.parse(body.editedAt)) {
        return { ok: true, status: 200, json: () => Promise.resolve({ exercise, status: "unchanged", editedAt: old.editedAt }) };
      }
      held.set(exercise, { exercise, ...body });
      return { ok: true, status: old === undefined ? 201 : 200, json: () => Promise.resolve({ exercise, status: old === undefined ? "created" : "updated", editedAt: body.editedAt }) };
    };
    return { ask, puts, held };
  }
  /** The workout going on, as the phone keeps it: each exercise's targets. */
  const runOf = async (user = RAVI) =>
    (JSON.parse(await new File(Paths.document, `workout-now-${user.id}.json`).text()) as { exercises: { exercise: string; sets: { target: number }[] }[] }).exercises.map((e) => [e.exercise, e.sets.map((s) => s.target)]);
  const line = (words: string) => screen.findByRole("button", { name: `${words}. Change` });
  /** Squat set to 4 × 8 on its page: one more set, four fewer reps, Done. `from`: the line it starts on. */
  const fourByEight = async (from = "Suggested: 3 × 12 reps · rest 1:00") => {
    await fireEvent.press(await line(from));
    await fireEvent.press(screen.getByRole("button", { name: "More sets" }));
    for (let i = 0; i < 4; i += 1) await fireEvent.press(screen.getByRole("button", { name: "Fewer reps" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await line("Your sets: 4 × 8 reps · rest 1:00")).toBeTruthy();
  };

  it("the worst thing: a set starts only on this person's numbers for this exercise, never somebody else's or another exercise's", async () => {
    const ravi = withOwn();
    await openLibrary(ravi.ask);
    await openExercise(/^Squat,/);
    await fourByEight();
    // The top of the page says the same, and the account is told this exercise's numbers, under its own name.
    expect(screen.getByLabelText("To start, 4 sets of 8 reps")).toBeTruthy();
    await waitFor(() => {
      expect(ravi.puts.map((p) => [p.exercise, p.body.plan])).toEqual([["squat", { measuredIn: "reps", sets: sets(4, 8) }]]);
    });
    // Another exercise keeps the Library's numbers.
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openExercise(/^Barbell Curl,/);
    expect(await line("Suggested: 3 × 10 reps · rest 1:00")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    // Start does the Squat on his numbers.
    await openExercise(/^Squat,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Squat now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 4")).toBeTruthy();
    expect(await runOf()).toEqual([["squat", [8, 8, 8, 8]]]);
    await settle(50);
    await screen.unmount();
    // Sita on the same phone, whose account holds 2 × 5 for the Squat: hers, never Ravi's.
    forgetStores();
    const sita = withOwn([{ exercise: "squat", editedAt: EARLIER, plan: { measuredIn: "reps", sets: sets(2, 5) } }]);
    await render(<App extra={extra} store={memoryStore(kept(1, SITA))} ask={sita.ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await openExercise(/^Squat,/);
    expect(await line("Your sets: 2 × 5 reps · rest 1:00")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start Squat now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 2")).toBeTruthy();
    expect(await runOf(SITA)).toEqual([["squat", [5, 5]]]);
    expect(sita.puts).toEqual([]);
    await settle(50);
    await screen.unmount();
    // Sita with nothing on her account: the Library's numbers, never what Ravi set on this phone.
    forgetStores();
    await render(<App extra={extra} store={memoryStore(kept(1, SITA))} ask={withOwn().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await openExercise(/^Squat,/);
    await settle(50);
    expect(await line("Suggested: 3 × 12 reps · rest 1:00")).toBeTruthy();
  });

  it("remembered on the account: a phone with nothing kept starts on the account's numbers, and the card says them", async () => {
    const server = withOwn([{ exercise: "squat", editedAt: EARLIER, plan: { measuredIn: "reps", sets: sets(4, 8, 90, 16_000) } }]);
    await openLibrary(server.ask);
    expect(await screen.findByRole("button", { name: /^Squat, .*4 × 8 reps/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Barbell Curl, .*3 × 10 reps/ })).toBeTruthy();
    await openExercise(/^Squat,/);
    expect(await line("Your sets: 4 × 8 reps · 16 kg · rest 1:30")).toBeTruthy();
    // Wrapped at the largest text, it breaks only between its parts: each number stays with its word.
    expect(screen.getByText("4\u00A0×\u00A08\u00A0reps · 16\u00A0kg · rest\u00A01:30")).toBeTruthy();
    expect(screen.getByLabelText("To start, 4 sets of 8 reps")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start Squat now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 4")).toBeTruthy();
    expect(await runOf()).toEqual([["squat", [8, 8, 8, 8]]]);
  });

  it("with no signal a change is kept on the phone, shown at once, and reaches the account once the app opens with signal", async () => {
    let offline = true;
    const server = withOwn([], () => offline);
    await openLibrary(server.ask);
    await openExercise(/^Squat,/);
    // A new phone that has never heard the account's numbers says the ones it starts on, never that they are suggested.
    expect(await line("To start: 3 × 12 reps · rest 1:00")).toBeTruthy();
    await settle(50);
    expect(screen.queryByRole("button", { name: /^Suggested:/ })).toBeNull();
    await fourByEight("To start: 3 × 12 reps · rest 1:00");
    await settle(50);
    expect(server.puts).toEqual([]);
    await screen.unmount();
    // Opened again, still with no signal: the phone's own copy.
    forgetStores();
    await openLibrary(server.ask);
    await openExercise(/^Squat,/);
    expect(await line("Your sets: 4 × 8 reps · rest 1:00")).toBeTruthy();
    await settle(50);
    await screen.unmount();
    // With signal: sent once, and the page says the same.
    offline = false;
    forgetStores();
    await openLibrary(server.ask);
    await waitFor(() => {
      expect(server.puts.map((p) => p.exercise)).toEqual(["squat"]);
    });
    expect(server.held.get("squat")?.plan).toEqual({ measuredIn: "reps", sets: sets(4, 8) });
    await openExercise(/^Squat,/);
    expect(await line("Your sets: 4 × 8 reps · rest 1:00")).toBeTruthy();
    // The account's list heard: an exercise it holds nothing for is the Library's, suggested.
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openExercise(/^Barbell Curl,/);
    expect(await line("Suggested: 3 × 10 reps · rest 1:00")).toBeTruthy();
  });

  it("Ravi's change still waiting on the phone is never sent to Sita's account, and reaches his once he is back", async () => {
    let offline = true;
    const ravi = withOwn([], () => offline);
    await openLibrary(ravi.ask);
    await openExercise(/^Squat,/);
    await fourByEight("To start: 3 × 12 reps · rest 1:00");
    await settle(50);
    expect(ravi.puts).toEqual([]);
    await screen.unmount();
    // It waits in his own file, under his own id; Sita has none.
    const fileOf = (user: { id: string }) => new File(Paths.document, `own-sets-${user.id}.json`);
    const waiting = (JSON.parse(await fileOf(RAVI).text()) as { waiting: { exercise: string }[] }).waiting;
    expect(waiting.map((w) => w.exercise)).toEqual(["squat"]);
    expect(fileOf(SITA).exists).toBe(false);
    // Sita signs in on the same phone, with signal: nothing of his is sent to her account, nor shown to her.
    forgetStores();
    const sita = withOwn();
    await render(<App extra={extra} store={memoryStore(kept(1, SITA))} ask={sita.ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await openExercise(/^Squat,/);
    expect(await line("Suggested: 3 × 12 reps · rest 1:00")).toBeTruthy();
    await settle(50);
    expect(sita.puts).toEqual([]);
    expect(sita.held.size).toBe(0);
    await screen.unmount();
    // Ravi back, with signal: his change reaches his own account.
    offline = false;
    forgetStores();
    await openLibrary(ravi.ask);
    await waitFor(() => {
      expect(ravi.puts.map((p) => [p.exercise, p.body.plan])).toEqual([["squat", { measuredIn: "reps", sets: sets(4, 8) }]]);
    });
  });

  it("numbers changed on another phone show when the app comes back to the front", async () => {
    const heard: ((state: AppStateStatus) => void)[] = [];
    // The test setup's own stand-in, put back after, as the day box's test does.
    const spy = jest.spyOn(AppState, "addEventListener");
    const setup = spy.getMockImplementation();
    spy.mockImplementation((_type, handler) => {
      heard.push(handler);
      return { remove: () => undefined };
    });
    try {
      const server = withOwn();
      await openLibrary(server.ask);
      await openExercise(/^Squat,/);
      expect(await line("Suggested: 3 × 12 reps · rest 1:00")).toBeTruthy();
      // Set to 2 × 5 on another phone while this one was put away.
      server.held.set("squat", { exercise: "squat", editedAt: new Date().toISOString(), plan: { measuredIn: "reps", sets: sets(2, 5) } });
      await act(async () => {
        for (const h of heard) h("active");
        await Promise.resolve();
      });
      expect(await line("Your sets: 2 × 5 reps · rest 1:00")).toBeTruthy();
      expect(screen.getByLabelText("To start, 2 sets of 5 reps")).toBeTruthy();
      await settle(50);
      await screen.unmount();
      forgetStores();
    } finally {
      if (setup === undefined) spy.mockRestore();
      else spy.mockImplementation(setup);
    }
  });

  it("the box from the page has no About; Back to suggested shows once a number differs, and puts the Library's back", async () => {
    const server = withOwn();
    await openLibrary(server.ask);
    await openExercise(/^Squat,/);
    await fireEvent.press(await line("Suggested: 3 × 12 reps · rest 1:00"));
    expect(screen.queryByRole("button", { name: "About Squat" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to the suggested sets for Squat" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "More rest" }));
    expect(screen.getByLabelText("Rest, 01:15")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to the suggested sets for Squat" })).toBeTruthy();
    // Pressed back to the same numbers by hand, it goes again.
    await fireEvent.press(screen.getByRole("button", { name: "Less rest" }));
    expect(screen.queryByRole("button", { name: "Back to the suggested sets for Squat" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "More rest" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await line("Your sets: 3 × 12 reps · rest 1:15")).toBeTruthy();
    // Back to suggested: the box shows the Library's at once, the page says Suggested, and the account is told.
    await fireEvent.press(await line("Your sets: 3 × 12 reps · rest 1:15"));
    await fireEvent.press(screen.getByRole("button", { name: "Back to the suggested sets for Squat" }));
    expect(screen.getByLabelText("Rest, 01:00")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back to the suggested sets for Squat" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await line("Suggested: 3 × 12 reps · rest 1:00")).toBeTruthy();
    await waitFor(() => {
      expect(server.puts.map((p) => p.body.plan)).toEqual([{ measuredIn: "reps", sets: sets(3, 12, 75) }, null]);
    });
    // Opened and closed with no change: nothing more is sent.
    await fireEvent.press(await line("Suggested: 3 × 12 reps · rest 1:00"));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await settle(50);
    expect(server.puts).toHaveLength(2);
  });

  it("Add to workout and the card's plus copy the numbers; a later change on the page, or in the workout, changes only its own", async () => {
    await openLibrary(withOwn([{ exercise: "barbell_curl", editedAt: EARLIER, plan: { measuredIn: "reps", sets: sets(2, 6, 120) } }]).ask);
    // The card's plus copies the Curl's own numbers.
    expect(await screen.findByRole("button", { name: /^Barbell Curl, .*2 × 6 reps/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add Barbell Curl to My Workout" }));
    await openExercise(/^Squat,/);
    await fourByEight();
    await fireEvent.press(screen.getByRole("button", { name: "Add to workout" }));
    // Changed on the page after it was added: 5 × 8.
    await fireEvent.press(await line("Your sets: 4 × 8 reps · rest 1:00"));
    await fireEvent.press(screen.getByRole("button", { name: "More sets" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await line("Your sets: 5 × 8 reps · rest 1:00")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open My Workout" }));
    expect(await screen.findByText("4 × 8 reps · rest 1:00")).toBeTruthy();
    expect(screen.getByText("2 × 6 reps · rest 2:00")).toBeTruthy();
    // Changed in the workout: the page keeps its own.
    await fireEvent.press(await screen.findByRole("button", { name: /^Squat, .*Set up its sets$/ }));
    await fireEvent.press(screen.getByRole("button", { name: "More reps" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("4 × 9 reps · rest 1:00")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Exercises" }));
    await openExercise(/^Squat,/);
    expect(await line("Your sets: 5 × 8 reps · rest 1:00")).toBeTruthy();
  });

  it("a timed exercise is set in time; numbers the account holds in reps for it are set aside, and the Library's time shows", async () => {
    const server = withOwn([{ exercise: "plank", editedAt: EARLIER, plan: { measuredIn: "reps", sets: sets(3, 12) } }]);
    await openLibrary(server.ask);
    await openExercise(/^Plank,/);
    expect(await line("Suggested: 3 × 30 s · rest 1:00")).toBeTruthy();
    expect(screen.getByLabelText("To start, 3 sets of 30 s")).toBeTruthy();
    await fireEvent.press(await line("Suggested: 3 × 30 s · rest 1:00"));
    expect(screen.getByLabelText("Time, 00:30")).toBeTruthy();
    expect(screen.queryByLabelText(/^Reps/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "More time" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await line("Your sets: 3 × 35 s · rest 1:00")).toBeTruthy();
    await waitFor(() => {
      expect(server.held.get("plank")?.plan).toEqual({ measuredIn: "time", sets: sets(3, 35) });
    });
  });
});

// ── 14f: the training questions, asked where Workout needs them ─────────────────────────────────────────────────────

describe("the training questions, asked where Workout needs them (14f)", () => {
  const SETUP = "/v1/users/me/onboarding";
  /** A person who finished the shorter setup: no level, no places, no equipment. */
  const notAnswered = () => setupAnswers({ fitnessLevel: null, availableEquipment: [], trainingPlaces: [] });
  const saved = (asked: { path: string; body: unknown }[]) => asked.filter((a) => a.path === SETUP && a.body !== undefined).map((a) => a.body);
  const off = (name: string | RegExp): unknown => {
    const state: unknown = within(screen.getByTestId("sheet")).getByRole("button", { name }).props.accessibilityState;
    return typeof state === "object" && state !== null && "disabled" in state ? state.disabled : undefined;
  };
  /** Both steps answered in the box: Beginner, then Gym and Dumbbells, and its last button pressed. */
  const answerBoth = async (last: string) => {
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("header", { name: "Your training" })).toBeTruthy();
    await waitFor(() => {
      expect(off("Next")).toBe(true);
    });
    await fireEvent.press(sheet.getByRole("button", { name: /^Beginner\./ }));
    await waitFor(() => {
      expect(off("Next")).toBe(false);
    });
    await fireEvent.press(sheet.getByRole("button", { name: "Next" }));
    expect(await sheet.findByRole("header", { name: "Where you train" })).toBeTruthy();
    expect(off(last)).toBe(true);
    await fireEvent.press(sheet.getByRole("button", { name: "Gym" }));
    expect(off(last)).toBe(true);
    await fireEvent.press(sheet.getByRole("button", { name: "Dumbbells" }));
    await waitFor(() => {
      expect(off(last)).toBe(false);
    });
    await fireEvent.press(sheet.getByRole("button", { name: last }));
    await waitFor(() => {
      expect(screen.queryByTestId("sheet")).toBeNull();
    });
  };

  it("Exercises asks them as it opens, in two steps, saves each tap, and then says them under the switch with Change", async () => {
    const held = notAnswered();
    const server = libraryServer({ onboarding: held.route });
    await openLibrary(server.ask);
    await answerBoth("Done");
    expect(saved(server.asked)).toEqual([{ fitnessLevel: "beginner" }, { trainingPlaces: ["gym"] }, { availableEquipment: ["dumbbells"] }]);
    expect(held.answers).toMatchObject({ fitnessLevel: "beginner", trainingPlaces: ["gym"], availableEquipment: ["dumbbells"] });
    const line = within(await screen.findByTestId("training-answers"));
    expect(line.getByText("Beginner")).toBeTruthy();
    expect(line.getByText(" · Gym · Dumbbells")).toBeTruthy();
    // Answered, nothing is asked again: My Workout and back open with no box.
    await fireEvent.press(screen.getByRole("button", { name: /^My Workout/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Exercises" }));
    expect(screen.queryByTestId("sheet")).toBeNull();
    // Change opens the same box on the answers given, its last button Done.
    await fireEvent.press(within(await screen.findByTestId("training-answers")).getByRole("button", { name: "Change your level and equipment" }));
    const sheet = within(await screen.findByTestId("sheet"));
    await waitFor(() => {
      expect((sheet.getByRole("button", { name: /^Beginner\./ }).props.accessibilityState as { selected: boolean }).selected).toBe(true);
    });
  });

  it("✕ leaves the Library as it is; My Workout asks again as it opens; the line says what is still to answer", async () => {
    const held = notAnswered();
    await openLibrary(libraryServer({ onboarding: held.route }).ask);
    const sheet = within(await screen.findByTestId("sheet"));
    await fireEvent.press(sheet.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("sheet")).toBeNull();
    });
    const line = within(await screen.findByTestId("training-answers"));
    expect(line.getByText("Your level and equipment")).toBeTruthy();
    expect(line.getByRole("button", { name: "Answer your level and equipment" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^My Workout/ }));
    expect(await screen.findByTestId("sheet")).toBeTruthy();
    expect(within(screen.getByTestId("sheet")).getByRole("header", { name: "Your training" })).toBeTruthy();
  });

  it("an exercise's Start asks them first, its last button Start, then starts that exercise", async () => {
    const held = notAnswered();
    await openLibrary(libraryServer({ onboarding: held.route }).ask);
    // Left for now as Exercises opened.
    await fireEvent.press(within(await screen.findByTestId("sheet")).getByRole("button", { name: "Close" }));
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    // Nothing starts on the way: the questions first.
    expect(screen.queryByText("Exercise 1 of 1 · Set 1 of 3")).toBeNull();
    await answerBoth("Start");
    // On an iPhone (as here) the workout is asked for once the box has gone: it drops a window asked for while one closes (41p).
    expect(screen.queryByText("Exercise 1 of 1 · Set 1 of 3")).toBeNull();
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("while the box's answers load it shows their shape, never an empty box, and Next waits", async () => {
    const held = notAnswered();
    // The tabs' read answers at once; the box's own read is still on its way.
    let reads = 0;
    const route = (body: unknown): Reply | Promise<Reply> => (reads++ === 0 ? held.route(body) : never());
    await openLibrary(libraryServer({ onboarding: route }).ask);
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByLabelText("Loading your answers")).toBeTruthy();
    expect(sheet.queryByText("How fit do you feel?")).toBeNull();
    expect(off("Next")).toBe(true);
  });

  it("with the answers given nothing is asked: Exercises opens and Start starts at once", async () => {
    await openLibrary(libraryServer().ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3")).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Your training" })).toBeNull();
  });

  it("answers that do not load hold nothing up: nothing is asked and Start starts", async () => {
    await openLibrary(libraryServer({ onboarding: lost }).ask);
    await openExercise(/^Barbell Curl,/);
    await fireEvent.press(await screen.findByRole("button", { name: "Start Barbell Curl now" }));
    expect(await screen.findByText("Exercise 1 of 1 · Set 1 of 3")).toBeTruthy();
  });
});
