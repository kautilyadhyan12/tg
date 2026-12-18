// Each exercise's own voice, its name and how to do it, downloaded and kept on the phone (ROADMAP Stage 5 53k), through the
// whole app. The task in the person's words: "I open an exercise and press Start, or add a few and start my workout, and the
// coach tells me what is next and how to do it, whether or not I have internet by then."
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell them how to do another exercise just before they lift. That comes first.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Directory, File, Paths } from "expo-file-system";
import { App } from "../../src/App";
import { forgetAskedMedia, keptMedia } from "../../src/library/media";
import { forgetStores } from "../../src/library/myWorkout";
import { LIBRARY_PATH } from "../../src/library/store";
import type { Ask } from "../../src/session/calls";
import { fakeServer, kept, memoryStore, RAVI, tokens } from "../kit";

const extra = { copyName: "Exercise 1", apiUrl: "http://localhost:3002" };
const FOLDER = `${__dirname}/../../../../packages/shared/library/exercises/`;
const IDS = ["squat", "barbell_curl", "sumo_squat"] as const;
type Id = (typeof IDS)[number];

interface Spoken {
  id: string;
  from?: string;
}
const sounds = jest.requireMock<{ sounds: { spoken: Spoken[] } }>("../../src/sound/soundNative").sounds;

/** Each exercise's two recordings, as bytes of their own, and their files named by their sha256. */
const recording = (id: Id, what: "name" | "howTo") => `${id}, ${what}`;
const fileOf = (id: Id, what: "name" | "howTo") => `${createHash("sha256").update(recording(id, what)).digest("hex")}.m4a`;
const both = (id: Id) => [fileOf(id, "name"), fileOf(id, "howTo")];

/** What the server's media address answers, by name; a name it does not hold is refused. `held`: kept waiting until let go. */
const served = new Map<string, string>();
const asked: string[] = [];
let held: (() => void)[] | null = null;
const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();

function library() {
  const exercises = IDS.map((id) => ({
    ...(JSON.parse(readFileSync(`${FOLDER}${id}.json`, "utf8")) as Record<string, unknown>),
    picture: null,
    clip: null,
    tracked: null,
    voice: { name: fileOf(id, "name"), howTo: fileOf(id, "howTo") },
    status: "live",
    met: 3,
  }));
  return { fingerprint: "d".repeat(64), version: 1, list: { exercises, camera: [] } };
}

/** A saved workout of the account's: a barbell curl alone, in none of the phone's lists yet. */
const PULL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SAVED = { name: "Pull day", editedAt: "2026-11-21T10:00:00.000Z" };
const CURL_SETS = [{ target: 8, weightGrams: 25_000, restSeconds: 60 }];

function server(): Ask {
  const rest = fakeServer({
    "/v1/training/saved": () => ({ status: 200, body: { savedWorkouts: [{ id: PULL, ...SAVED, exercises: ["barbell_curl"], setsCount: 1 }], most: 50 } }),
    [`/v1/training/saved/${PULL}`]: () => ({ status: 200, body: { id: PULL, ...SAVED, exercises: [{ exercise: "barbell_curl", measuredIn: "reps", sets: CURL_SETS }] } }),
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    ...Object.fromEntries(
      IDS.map((id) => [
        `/v1/training/exercises/${id}/records`,
        () => ({ status: 200, body: { exercise: id, reps: { heaviest: null, mostReps: null, bestEstimated1rm: null, mostLifted: null }, time: { longestHold: null, heaviest: null }, recent: [], days: {}, limitedToDays: null } }),
      ]),
    ),
  });
  return async (url, init) => (new URL(url).pathname === LIBRARY_PATH ? { ok: true, status: 200, json: () => Promise.resolve(library()) } : rest.ask(url, init));
}

/** My Workout as the phone keeps it: a set of each, 15 s of rest after it, where the next exercise is announced at once. */
function keptWorkout(ids: readonly Id[]) {
  const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
  file.create();
  file.write(JSON.stringify({ v: 2, name: "Legs", items: ids.map((id) => ({ id, plan: { measuredIn: "reps", sets: [{ target: 5, weightGrams: null, restSeconds: 15 }] } })) }));
}

const settle = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const openWorkoutTab = async () => {
  await render(<App extra={extra} store={memoryStore(kept(1))} ask={server()} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
};
const startMine = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
  await screen.findByRole("button", { name: /^Set done/ });
};
const setDone = async () => {
  await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
};
/** What was said of an exercise's own since the last look: its line, and whose recording it was. */
const own = () => {
  const said = sounds.spoken.filter((c) => /^(name|how)_/.test(c.id)).map((c) => [c.id, IDS.flatMap((id) => (["name", "howTo"] as const).flatMap((w) => (c.from?.endsWith(`/${fileOf(id, w)}`) === true ? [recording(id, w)] : [])))[0] ?? "no recording"]);
  sounds.spoken.length = 0;
  return said;
};
const here = (id: Id) => both(id).map((f) => keptMedia(f) !== null);

beforeEach(() => {
  for (const one of Paths.document.list()) if (/^(library-|figure-|my-workout-|workout|saved-|own-sets-)/.test(one.name)) one.delete();
  const folder = new Directory(Paths.document, "library-media");
  if (folder.exists) folder.delete();
  forgetStores();
  forgetAskedMedia();
  served.clear();
  for (const id of IDS) for (const what of ["name", "howTo"] as const) served.set(fileOf(id, what), recording(id, what));
  asked.length = 0;
  held = null;
  sounds.spoken.length = 0;
  // Every set by hand: the camera's own how-to is workoutCamera.test.tsx's.
  jest.requireMock<{ poseCamera: { missing: boolean } }>("../../src/camera/poseCameraNative").poseCamera.missing = true;
  jest.mocked(File.downloadFileAsync).mockImplementation(async (url, to) => {
    const name = url.slice(url.lastIndexOf("/") + 1);
    asked.push(name);
    const body = served.get(name);
    if (held !== null) await new Promise<void>((let_go) => held?.push(let_go));
    if (body === undefined) throw new Error("UnableToDownload: no internet");
    (to as File).write(body);
    return to as File;
  });
});
afterEach(() => {
  if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
});

it("the worst thing: before each exercise the coach says that exercise's own name and how-to, never another's", async () => {
  keptWorkout(["squat", "barbell_curl", "sumo_squat"]);
  await openWorkoutTab();
  await startMine();
  await settle();
  await setDone();
  expect(own()).toEqual([["name_barbell_curl", "barbell_curl, name"], ["how_barbell_curl", "barbell_curl, howTo"]]);
  await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
  await setDone();
  expect(own()).toEqual([["name_sumo_squat", "sumo_squat, name"], ["how_sumo_squat", "sumo_squat, howTo"]]);
});

describe("it comes by itself, with nothing pressed for it", () => {
  it("an exercise's page opened: its own voice, before Start is pressed, and no other exercise's", async () => {
    await openWorkoutTab();
    expect(await screen.findByRole("button", { name: /^Barbell Curl,/ })).toBeTruthy();
    await settle();
    // Opening the Library asks for nobody's.
    expect(asked).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: /^Barbell Curl,/ }));
    await waitFor(() => { expect(here("barbell_curl")).toEqual([true, true]); });
    expect(asked).toEqual(both("barbell_curl"));
  });

  it("added with a card's plus: its own voice, at once", async () => {
    await openWorkoutTab();
    await fireEvent.press(await screen.findByRole("button", { name: "Add Squat to My Workout" }));
    await waitFor(() => { expect(here("squat")).toEqual([true, true]); });
    expect(asked).toEqual(both("squat"));
  });

  it("My Workout holding exercises already: theirs, as the Workout tab opens, each asked for once", async () => {
    keptWorkout(["squat", "sumo_squat"]);
    await openWorkoutTab();
    await waitFor(() => { expect([...here("squat"), ...here("sumo_squat")]).toEqual([true, true, true, true]); });
    await startMine();
    await settle();
    expect([...asked].sort()).toEqual([...both("squat"), ...both("sumo_squat")].sort());
    expect(here("barbell_curl")).toEqual([false, false]);
  });

  it("a saved workout opened on My Workout: its exercises' voices, before Start is pressed (53k's review, T4)", async () => {
    await openWorkoutTab();
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
    await settle();
    expect(asked).toEqual([]);
    await fireEvent.press(await screen.findByRole("button", { name: /^Load Pull day/ }));
    expect(await screen.findByText("Pull day is in My Workout.")).toBeTruthy();
    await waitFor(() => { expect(here("barbell_curl")).toEqual([true, true]); });
    expect(asked).toEqual(both("barbell_curl"));
    expect(screen.getByRole("button", { name: "Start workout" })).toBeTruthy();
  });
});

describe("not here yet", () => {
  it("Start pressed before any has come: the workout goes on and says the rest; come since, the next exercise has its own", async () => {
    held = [];
    keptWorkout(["squat", "barbell_curl", "sumo_squat"]);
    await openWorkoutTab();
    await startMine();
    await setDone();
    expect(sounds.spoken.map((c) => c.id)).toEqual(["set_complete", "next_exercise"]);
    expect(own()).toEqual([]);
    const waiting = held;
    held = null;
    await act(async () => {
      for (const go of waiting) go();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    await setDone();
    expect(own()).toEqual([["name_sumo_squat", "sumo_squat, name"], ["how_sumo_squat", "sumo_squat, howTo"]]);
  });

  it("no internet as it starts: every set goes on without it; back, it is asked for again at the next set's end", async () => {
    const all = new Map(served);
    served.clear();
    keptWorkout(["squat", "barbell_curl", "sumo_squat"]);
    await openWorkoutTab();
    await startMine();
    await settle();
    const before = asked.length;
    expect(before).toBeGreaterThan(0);
    for (const [name, body] of all) served.set(name, body);
    await setDone();
    expect(own()).toEqual([]);
    await waitFor(() => { expect(here("sumo_squat")).toEqual([true, true]); });
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    await setDone();
    expect(own()).toEqual([["name_sumo_squat", "sumo_squat, name"], ["how_sumo_squat", "sumo_squat, howTo"]]);
  });

  it("what comes under its name is another exercise's recording (swapped): thrown away, and never said", async () => {
    served.set(fileOf("barbell_curl", "howTo"), recording("squat", "howTo"));
    keptWorkout(["squat", "barbell_curl"]);
    await openWorkoutTab();
    await startMine();
    await settle();
    expect(here("barbell_curl")).toEqual([true, false]);
    await setDone();
    expect(own()).toEqual([["name_barbell_curl", "barbell_curl, name"]]);
  });
});
