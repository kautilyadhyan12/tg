// The camera in a workout (ROADMAP Stage 5 64b-ii; spec Part 2 §11.8 steps 3 to 6; Kd's drawing of 2026-11-28 and his own
// words for its question). The task in the person's words: "I start my leg workout, pick the camera for my squats, stand my
// phone up, and it counts my sets and checks my form; the rest is timed and the next set starts by itself."
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a form score saved for a set no camera watched, or the camera still on
// while the screen says it is off (a rest, a set counted by hand, the workout put away). Both come first: a set counted
// manually keeps no camera facts and never turns the camera on; in a rest, after Count this set myself, after the camera
// stops and with the workout put away, there is no camera at all; and a real set of squats saves its numbers and nothing of
// the body.
import { exerciseVoiceOf, formGrade, setFormScore, setQualitySchema, voiceHeardSchema, workoutSaveSchema, type MovementFrame } from "@app/shared";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Directory, File, Paths } from "expo-file-system";
import { AppState, Dimensions, Platform, StyleSheet, type AppStateStatus, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { decodeBodyPoints } from "../../../../packages/movement/scripts/bodyPoints";
import { App } from "../../src/App";
import type { PoseEvent } from "../../src/camera/poseFrame";
import { CAMERA_OFF, CAMERA_PRIVACY } from "../../src/look/cameraWords";
import { colours } from "../../src/look/colours";
import { forgetStores } from "../../src/library/myWorkout";
import { forgetHeldCopy, LIBRARY_PATH } from "../../src/library/store";
import { PAUSED_WORDS, SET_UP_WORDS, STOPPED_WORDS } from "../../src/screens/camera/CameraSet";
import { ASK_ONCE, RESUMES_WORDS } from "../../src/screens/workout/cameraWords";
import type { Ask } from "../../src/session/calls";
import { fakeServer, kept, memoryStore, RAVI, tokens, type Reply } from "../kit";

const extra = { copyName: "Exercise 2", apiUrl: "http://localhost:3000" };
const FOLDER = `${__dirname}/../../../../packages/shared/library/exercises/`;

interface PoseCameraFake {
  missing: boolean;
  props: { active: boolean } | null;
  actives: boolean[];
  answer: (e: PoseEvent) => void;
  fail: (reason: string) => void;
  reset: () => void;
}
const poseCamera = jest.requireMock<{ poseCamera: PoseCameraFake }>("../../src/camera/poseCameraNative").poseCamera;
const camera = jest.requireMock<{ camera: { permission: unknown; afterAsk: unknown; asked: number; late: boolean } }>("expo-camera").camera;
const sounds = jest.requireMock<{ sounds: { played: string[]; spoken: { id: string; index: number; from?: string }[]; lasting: { id: string; index: number }[]; hushed: number } }>("../../src/sound/soundNative").sounds;

const MOVEMENT = `${__dirname}/../../../../packages/movement/`;
const HEARD = voiceHeardSchema.parse(JSON.parse(readFileSync(`${MOVEMENT}voice/heard.json`, "utf8")));
/** An exercise's own voice as the server publishes it (53k), and what each file was heard saying. */
const voiceOf = (id: string) => {
  const file = JSON.parse(readFileSync(`${MOVEMENT}exercises/${id}.json`, "utf8")) as { cue?: { words: string } };
  return exerciseVoiceOf(HEARD, id, file.cue?.words ?? null);
};
const wordsOf = (from: string | undefined) => HEARD.clips.find((c) => from?.endsWith(`/${c.sha256}.m4a`) === true)?.words;
/** Downloaded already: this phone keeps the voice of these exercises. */
const keepVoices = (...ids: string[]) => {
  const folder = new Directory(Paths.document, "library-media");
  folder.create({ intermediates: true, idempotent: true });
  for (const id of ids) for (const file of Object.values(voiceOf(id) ?? {})) if (file !== null) new File(folder, file).write("its recording");
};

const GRANTED = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
const BLOCKED = { granted: false, canAskAgain: false, status: "denied", expires: "never" };
const EARTH = 9.81;

/** A kept frame as the camera module sends it (modules/pose-camera's onPose). */
function eventOf(f: MovementFrame): PoseEvent {
  const down = f.down ?? [0, 1, 0];
  return {
    t: 5_000_000 + f.t,
    width: 480 * f.aspect,
    height: 480,
    gravity: [down[0] * EARTH, down[1] * EARTH, -down[2] * EARTH],
    turn: 0,
    people: f.people.map((p) => ({ points: p.points.flat(), world: p.world === null ? [] : p.world.flat() })),
  };
}

/** A kept video's frames as the camera module sends them, from `from` to `to` ms of its own clock, its first and last
 *  pictures held a second each, as the camera screen's own tests play it. */
function eventsOf(name: string, from = 0, to = Number.POSITIVE_INFINITY): PoseEvent[] {
  const file = join(__dirname, "..", "..", "..", "..", "packages", "movement", "test", "movement-points", `${name}.bodypoints`);
  const all = decodeBodyPoints(new Uint8Array(readFileSync(file))).frames;
  const t0 = all[0]?.t ?? 0;
  const frames = all.filter((f) => f.t - t0 >= from && f.t - t0 <= to);
  const first = frames[0];
  const last = frames[frames.length - 1];
  const step = (frames[1]?.t ?? 0) - (first?.t ?? 0);
  if (first === undefined || last === undefined || step <= 0) throw new Error("no video");
  const n = Math.round(1000 / step);
  const lead = Array.from({ length: n }, (_, k) => ({ ...first, t: first.t + k * step }));
  const body = frames.map((f) => ({ ...f, t: f.t + n * step }));
  const tail = Array.from({ length: n }, (_, k) => ({ ...last, t: last.t + (n + k + 1) * step }));
  return [...lead, ...body, ...tail].map(eventOf);
}

// A real person's set: the living-room woman's three prisoner squats, facing the phone (spec §12.5, counted by eye 3).
const SQUATS = eventsOf("prisoner_squat_1");
// And four squat jumps of one woman (spec §12.5, counted by eye 4), from the first picture of her upright on the floor.
const JUMPS = eventsOf("squat_jump_1", 690, 6700);

async function play(events: readonly PoseEvent[]) {
  for (const e of events) {
    await act(() => {
      poseCamera.answer(e);
    });
  }
}

/** The Library as the server publishes it: the squat (its camera file judges its form), the kettlebell goblet squat (the
 *  squat's twin, judging the squat's mistakes since 54k-i) and the squat jump (its camera file checks no mistake yet). */
function download(change: (exercise: Record<string, unknown>) => Record<string, unknown> = (e) => e) {
  const exercises = ["squat.json", "kettlebell_goblet_squat.json", "squat_jump.json"].map((name) => change({ ...(JSON.parse(readFileSync(`${FOLDER}${name}`, "utf8")) as Record<string, unknown>), voice: voiceOf(name.replace(".json", "")), status: "live", met: 3 }));
  return { fingerprint: "c".repeat(64), version: 1, list: { exercises, camera: [] } };
}

interface Saved {
  sets: { exercise: string; done: number; counted: string; camera?: { done: number; left: string | null; summary: { repScores: number[] } | null } }[];
}

/** The server: the Library, an empty set of records, and the save route, each workout kept once by its id. */
/** `free`: the person is on the free plan, as GET /v1/entitlements/me says (21e-iv-b); otherwise the server does not say,
 *  and the camera counts every exercise it counts, as before. */
function server(library = download(), free = false) {
  const saves: Saved[] = [];
  const bodies: string[] = [];
  const noRecords = (exercise: string): Reply => ({ status: 200, body: { exercise, reps: { heaviest: null, mostReps: null, bestEstimated1rm: null, mostLifted: null }, time: { longestHold: null, heaviest: null }, recent: [], days: {}, limitedToDays: null } });
  const rest = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/training/exercises/squat/records": () => noRecords("squat"),
    "/v1/training/exercises/kettlebell_goblet_squat/records": () => noRecords("kettlebell_goblet_squat"),
    "/v1/training/exercises/squat_jump/records": () => noRecords("squat_jump"),
    ...(free ? { "/v1/entitlements/me": () => ({ status: 200, body: { entitlements: { pro_features: false, history_days: 7 }, source: "free", history_from: null } }) } : {}),
  });
  const ask: Ask = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === LIBRARY_PATH) return { ok: true, status: 200, json: () => Promise.resolve(library) };
    if (path === "/v1/workouts" && init.method === "POST") {
      const body = init.body ?? "{}";
      bodies.push(body);
      const save = JSON.parse(body) as Saved & { workoutId: string };
      saves.push(save);
      return { ok: true, status: 201, json: () => Promise.resolve({ workoutId: save.workoutId, status: "created" }) };
    }
    return rest.ask(url, init);
  };
  return { ask, saves, bodies };
}

/** My Workout as the phone keeps it: each exercise with `sets` sets of `reps` and the rest after each. */
function keptWorkout(items: { id: string; sets: number; reps: number; rest: number | null }[]) {
  const file = new File(Paths.document, `my-workout-${RAVI.id}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(
    JSON.stringify({
      v: 2,
      name: "Legs",
      items: items.map((i) => ({ id: i.id, plan: { measuredIn: "reps", sets: Array.from({ length: i.sets }, () => ({ target: i.reps, weightGrams: null, restSeconds: i.rest })) } })),
    }),
  );
}

/** Workout → My Workout → Start workout, signed in on a folder's copy. */
async function start(ask: Ask) {
  await render(<App extra={extra} store={memoryStore(kept(1))} ask={ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
  await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
}

const settle = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const cameraOn = () => screen.queryByTestId("pose-camera") !== null;

/** The phone's own Back, as Android hands it to the workout's screen. */
async function back() {
  const shown = screen.container.queryAll((node) => node.props["visible"] === true && typeof node.props["onRequestClose"] === "function").at(-1);
  if (shown === undefined) throw new Error("no screen to go back from");
  await fireEvent(shown, "requestClose");
}

/** The camera's box, from the button at the foot of its screen. */
const openBox = async () => {
  await fireEvent.press(screen.getByRole("button", { name: "Reps, weight, pause" }));
};

/** What a press of this button runs, to run it twice before the screen is drawn again. */
function pressOf(button: { props: Record<string, unknown> }): () => void {
  // A Pressable hands its press to its own view as onClick.
  const onPress = button.props["onClick"];
  if (typeof onPress !== "function") throw new Error("no press on this button");
  return () => {
    Reflect.apply(onPress, undefined, [{}]);
  };
}

/** End and save, from wherever the workout is. */
async function endAndSave() {
  await fireEvent.press(screen.getByRole("button", { name: "End" }));
  await fireEvent.press(await screen.findByRole("button", { name: "End and save" }));
  expect(await screen.findByText("Workout complete")).toBeTruthy();
}

beforeEach(() => {
  for (const one of Paths.document.list()) if (one.name.startsWith("library-") || one.name.startsWith("figure-") || one.name.startsWith("my-workout-") || one.name.startsWith("workout") || one.name.startsWith("saved-")) one.delete();
  const folder = new Directory(Paths.document, "library-media");
  if (folder.exists) folder.delete();
  keepVoices("squat", "kettlebell_goblet_squat", "squat_jump");
  forgetStores();
  poseCamera.reset();
  camera.permission = GRANTED;
  camera.afterAsk = GRANTED;
  camera.asked = 0;
  camera.late = false;
  sounds.played.length = 0;
  sounds.spoken.length = 0;
  sounds.lasting.length = 0;
  sounds.hushed = 0;
});

describe("the worst thing first", () => {
  it("Count manually: the camera never comes on, and no set keeps a camera's facts or a form score", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    const s = server();
    await start(s.ask);
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Count manually" }));
    expect(cameraOn()).toBe(false);
    expect(poseCamera.actives).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    // The same exercise's next set is not asked about again.
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(s.saves).toHaveLength(1);
    expect(s.saves[0]?.sets.map((set) => [set.counted, set.done, set.camera])).toEqual([["hand", 3, undefined], ["hand", 3, undefined]]);
  });

  it("a real set of squats: counted by the camera and judged; the save holds its numbers and nothing of the body; the camera is off in the rest and on again after it", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.getByLabelText("00 / 3")).toBeTruthy();
    await play(SQUATS);
    // At its target the set ends by itself: the rest, read from where the person stands, with the camera off.
    expect(await screen.findByTestId("camera-rest")).toBeTruthy();
    expect(cameraOn()).toBe(false);
    expect(screen.getByText("Set 1 complete")).toBeTruthy();
    expect(screen.getByLabelText("Reps 3")).toBeTruthy();
    expect(screen.getByLabelText(/^Form score \d{1,3}$/)).toBeTruthy();
    expect(screen.getByText("Camera off")).toBeTruthy();
    expect(screen.getByText(RESUMES_WORDS)).toBeTruthy();
    expect(screen.getByText("Set 2 of 2 · 3 reps")).toBeTruthy();
    // The coach said where the phone goes (53l) and the squat's how-to as its first set began, and that the set was complete: her squats' knees seen and
    // right, "Set complete. Great form." (54a), then that it is time to rest (53j).
    expect(sounds.spoken.map((c) => c.id)).toEqual(["place_phone", "how_squat", "last_one", "great_set", "rest"]);
    // Both are true whenever heard: never dropped for waiting behind a long line (the camera hunt's B4).
    expect(sounds.lasting.map((c) => c.id)).toEqual(["great_set", "rest"]);
    // Skip rest: the next set is the camera's, nothing asked.
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(screen.getByLabelText("00 / 3")).toBeTruthy();
    await openBox();
    await endAndSave();
    await settle(50);
    expect(s.saves).toHaveLength(1);
    const first = s.saves[0]?.sets[0];
    expect(first).toMatchObject({ counted: "camera", done: 3, camera: { done: 3, left: null } });
    expect(first?.camera?.summary?.repScores).toHaveLength(3);
    // Nothing of the body: the camera's facts are exactly these fields, numbers and the files' own words, and no other,
    // whatever it might be called.
    expect(Object.keys(first?.camera ?? {}).sort()).toEqual(["done", "engineVersion", "left", "summary"]);
    expect(Object.keys(first?.camera?.summary ?? {}).sort()).toEqual(["definitionVersion", "faultCounts", "quality", "repScores", "romStats", "tempoMsAvg", "view", "watchedMs"]);
    // Each rep's numbers for the form report (65i-b), three of each: her three squats, one after another, each down and up again.
    const { quality, ...summary } = (first?.camera?.summary ?? {}) as Record<string, unknown>;
    expect(setQualitySchema.safeParse(quality).success).toBe(true);
    const q = setQualitySchema.parse(quality);
    expect(Object.keys(q).sort()).toEqual(["at", "back", "backMs", "depth", "outMs", "range", "short", "steadyRule", "stability", "technique", "tempo"].sort());
    expect([q.range, q.tempo, q.depth, q.at, q.outMs, q.backMs].map((list) => list.length)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(q.at).toEqual([...q.at].sort((a, b) => a - b));
    // She stood all the way up after each; of the last nobody asks (65k).
    expect([q.back?.slice(0, 2).every((v) => v !== null && v >= 90), q.back?.slice(2)]).toEqual([true, [null]]);
    expect([...q.outMs, ...q.backMs].every((v) => v !== null && v > 200 && v < 5_000)).toBe(true);
    // The whole workout is one the server takes.
    expect(workoutSaveSchema.safeParse(JSON.parse(s.bodies[0] ?? "")).success).toBe(true);
    // And inside each list or table of them, numbers only.
    for (const v of [...Object.values(summary), ...Object.values({ ...q, back: q.back?.slice(0, 2) })]) {
      const inside: unknown[] = Array.isArray(v) ? v : typeof v === "object" && v !== null ? Object.values(v) : [];
      for (const one of inside) expect(typeof one).toBe("number");
    }
    expect(s.bodies.join("")).not.toMatch(/points|world|people|picture|calibration|"t":/);
  });
});

describe("the question", () => {
  it("in Kd's words, and never a form check for an exercise the camera only counts", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "squat_jump", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    // Headed by the exercise's own name alone (Kd, 2026-12-17: "simplyy be the exercoise name not live form check").
    expect(within(await screen.findByTestId("camera-ask")).getByText("Squat")).toBeTruthy();
    expect(screen.queryByText(/^(SQUAT|Auto rep count & form check)$/)).toBeNull();
    expect(screen.getByText("Your camera checks your form, counts your reps and gives feedback.")).toBeTruthy();
    // What stays private is no small print (Kd, 2026-12-17: "very gloomy like it has no importance"): as bright as the box's own
    // words and no smaller, with its lock.
    const privacy = within(screen.getByTestId("camera-privacy")).getByText(CAMERA_PRIVACY);
    const size = (node: typeof privacy) => StyleSheet.flatten(node.props.style as TextStyle);
    const main = size(screen.getByText("Your camera checks your form, counts your reps and gives feedback."));
    expect([size(privacy).color, (size(privacy).fontSize ?? 0) >= (main.fontSize ?? 99)]).toEqual([colours.text, true]);
    // The answer holds for the exercise after it too (53j), and the box says so.
    expect(screen.getByText(ASK_ONCE)).toBeTruthy();
    // Skipped unanswered, the next exercise the camera counts asks.
    await fireEvent.press(screen.getByRole("button", { name: "Skip exercise" }));
    const box = within(await screen.findByTestId("camera-ask"));
    expect(box.queryByText(ASK_ONCE)).toBeNull();
    // No mistake its camera checks yet, and a form score since 65i-a: its line says the same as the squat's.
    expect(box.getByText("Squat Jump")).toBeTruthy();
    expect(box.getByText("Your camera checks your form, counts your reps and gives feedback.")).toBeTruthy();
    expect(screen.queryByText(/form check|rep count$/i)).toBeNull();
  });

  it("Count manually holds for the next exercise: no question, no camera; a new workout asks again (53j)", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "squat_jump", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect((await screen.findAllByText("Squat Jump")).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(cameraOn()).toBe(false);
    expect(poseCamera.actives).toEqual([]);
    // The camera is still one press away.
    expect(screen.getByRole("button", { name: "Start with camera" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
  });

  it("Start with camera holds for the next exercise: its camera comes on by itself (53j)", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "squat_jump", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(await screen.findByText(/^Squat Jump · Set 1 of 1$/)).toBeTruthy();
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(cameraOn()).toBe(true);
    expect(screen.getByLabelText("00 / 3")).toBeTruthy();
  });

  it("the camera turned off for the app in the phone's settings: the question says so, with the settings and Count manually", async () => {
    camera.permission = BLOCKED;
    camera.afterAsk = BLOCKED;
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    expect(await screen.findByText(CAMERA_OFF.title)).toBeTruthy();
    expect(screen.getByText(CAMERA_OFF.line)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Count manually" }));
    expect(cameraOn()).toBe(false);
    expect(screen.getByRole("button", { name: "Set done · 3 reps" })).toBeTruthy();
  });

  it("asked by the phone first where the camera was never allowed, then on", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(camera.asked).toBe(1);
  });
});

describe("the question with the exercise's own picture (53m-i, Kd's drawing)", () => {
  /** The squat's own question picture, as the Library sends it: its file and its points. */
  const squatTracked = () => (JSON.parse(readFileSync(`${FOLDER}squat.json`, "utf8")) as { tracked: { file: string; points: unknown } }).tracked;
  const inFolder = (file: string) => new File(new Directory(Paths.document, "library-media"), file);
  /** Downloaded already: this phone keeps the squat's question picture. */
  const keepPicture = () => {
    inFolder(squatTracked().file).write("the squat's frame");
  };
  /** The squat's and the goblet squat's question pictures as test bytes, each named by their own sha256, and a server that sends
   *  them: what the phone downloads is kept only when it is the file its name names. */
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const FRAMES: Record<string, string> = { squat: "the squat's frame", kettlebell_goblet_squat: "the goblet squat's frame" };
  const named = (id: string) => `${sha(FRAMES[id] ?? id)}.webp`;
  const withFrames = () => download((e) => (typeof e["id"] === "string" && e["id"] in FRAMES ? { ...e, tracked: { ...(e["tracked"] as Record<string, unknown>), file: named(e["id"]) } } : e));
  const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();
  /** Downloads held back until `release` (no internet yet as the question opens); null: each lands at once. */
  let gate: (() => void)[] | null = null;
  const serveFrames = (held = false) => {
    gate = held ? [] : null;
    jest.mocked(File.downloadFileAsync).mockImplementation(async (url, to) => {
      const name = url.slice(url.lastIndexOf("/") + 1);
      const body = Object.values(FRAMES).find((text) => `${sha(text)}.webp` === name);
      if (body === undefined) throw new Error("UnableToDownload: 404");
      const waiting = gate;
      if (waiting !== null) await new Promise<void>((go) => waiting.push(go));
      (to as File).write(body);
      return to as File;
    });
  };
  const release = async () => {
    const waiting = gate ?? [];
    gate = null;
    await act(async () => {
      for (const go of waiting) go();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  afterEach(() => {
    gate = null;
    if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
  });

  it("on the phone: the picture from the top with the camera's lines on the body, the exercise's name alone over the same words", async () => {
    keepPicture();
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "squat_jump", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    const page = within(await screen.findByTestId("camera-ask"));
    expect(page.getByTestId("camera-ask-picture")).toBeTruthy();
    expect(page.getByTestId("camera-ask-body")).toBeTruthy();
    expect(page.getByText("Squat")).toBeTruthy();
    expect(screen.queryByText(/^(SQUAT|Auto rep count & form check)$/)).toBeNull();
    expect(page.getByText("Your camera checks your form, counts your reps and gives feedback.")).toBeTruthy();
    expect(within(page.getByTestId("camera-privacy")).getByText(CAMERA_PRIVACY)).toBeTruthy();
    expect(page.getByText(ASK_ONCE)).toBeTruthy();
    // Count manually: the camera never comes on, as from the box.
    await fireEvent.press(page.getByRole("button", { name: "Count manually" }));
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(cameraOn()).toBe(false);
    expect(poseCamera.actives).toEqual([]);
  });

  it("Start with camera from the picture turns the camera on for the set", async () => {
    keepPicture();
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
  });

  it("a member's first workout: asked for with My Workout's voices before Start is pressed, the first question is already the picture", async () => {
    serveFrames();
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }]);
    await start(server(withFrames()).ask);
    expect(within(await screen.findByTestId("camera-ask")).getByTestId("camera-ask-picture")).toBeTruthy();
    const asked = jest.mocked(File.downloadFileAsync).mock.calls.map((c) => c[0].slice(c[0].lastIndexOf("/") + 1));
    expect(asked).toEqual(expect.arrayContaining([named("squat"), named("kettlebell_goblet_squat")]));
  });

  it("not come yet as the question opens (no internet till then): 53l's box; come while it is read, the box stays; the next question is the picture", async () => {
    serveFrames(true);
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }]);
    await start(server(withFrames()).ask);
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    expect(screen.queryByTestId("camera-ask-picture")).toBeNull();
    await release();
    expect(inFolder(named("squat")).exists).toBe(true);
    // Come since: the question in front of the person is not changed under them.
    expect(screen.queryByTestId("camera-ask-picture")).toBeNull();
    expect(screen.getByRole("button", { name: "Start with camera" })).toBeTruthy();
    // Skipped unanswered, the next exercise the camera counts asks: its picture is on the phone by then, so it is the picture.
    await fireEvent.press(screen.getByRole("button", { name: "Skip exercise" }));
    const next = within(await screen.findByTestId("camera-ask"));
    expect(next.getByText("Kettlebell Goblet Squat")).toBeTruthy();
    expect(next.getByTestId("camera-ask-picture")).toBeTruthy();
  });

  it("an exercise's own page asks for its picture as it opens (Start is on it): its first question is the picture", async () => {
    serveFrames();
    const from = jest.mocked(File.downloadFileAsync).mock.calls.length;
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server(withFrames()).ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Squat,/ }));
    await settle(50);
    const asked = jest.mocked(File.downloadFileAsync).mock.calls.slice(from).map((c) => c[0].slice(c[0].lastIndexOf("/") + 1));
    expect(asked).toContain(named("squat"));
    // Not the goblet squat's: only the exercise about to be done.
    expect(asked).not.toContain(named("kettlebell_goblet_squat"));
    await fireEvent.press(await screen.findByRole("button", { name: "Start Squat now" }));
    expect(within(await screen.findByTestId("camera-ask")).getByTestId("camera-ask-picture")).toBeTruthy();
  });

  it("while the Library kept on the phone is still being read: the box's own dim cover over the workout, then the question (review D2)", async () => {
    keepPicture();
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
    // From here every read of the Library kept on the phone waits until let go. My Workout has read it already, and every page
    // shares that reading (53m-iii): it is forgotten, as when the app has just opened and nothing has read it yet.
    forgetHeldCopy();
    const waiting: (() => void)[] = [];
    const read = Reflect.get(File.prototype, "text");
    const spy = jest.spyOn(File.prototype, "text").mockImplementation(function held(this: File) {
      const own = read.call(this);
      return this.name.startsWith("library-") ? new Promise<string>((done) => waiting.push(() => void own.then(done))) : own;
    });
    try {
      await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
      const cover = await screen.findByTestId("camera-ask-reading");
      expect(StyleSheet.flatten(cover.props.style as StyleProp<ViewStyle>).backgroundColor).toBe(colours.scrim);
      expect(screen.queryByTestId("camera-ask")).toBeNull();
      await act(async () => {
        for (const go of waiting) go();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(within(await screen.findByTestId("camera-ask")).getByTestId("camera-ask-picture")).toBeTruthy();
      expect(screen.queryByTestId("camera-ask-reading")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("an exercise with no picture for the question (the Library's before 53m-i, or the curl's): the box", async () => {
    const none = download((e) => {
      const rest = { ...e };
      delete rest["tracked"];
      return rest;
    });
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server(none).ask);
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    await settle(50);
    expect(screen.queryByTestId("camera-ask-picture")).toBeNull();
  });

  it("its lines read wrong on the laptop (no points): the picture with no lines, the same question", async () => {
    keepPicture();
    const noLines = download((e) => (e["id"] === "squat" ? { ...e, tracked: { ...(e["tracked"] as Record<string, unknown>), points: null } } : e));
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server(noLines).ask);
    const page = within(await screen.findByTestId("camera-ask"));
    expect(page.getByTestId("camera-ask-picture")).toBeTruthy();
    expect(page.queryByTestId("camera-ask-body")).toBeNull();
    expect(page.getByRole("button", { name: "Start with camera" })).toBeTruthy();
  });

  it("the camera turned off for the app in the phone's settings: the picture's page says so in the box's own words", async () => {
    keepPicture();
    camera.permission = BLOCKED;
    camera.afterAsk = BLOCKED;
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    const page = within(await screen.findByTestId("camera-ask"));
    expect(page.getByTestId("camera-ask-picture")).toBeTruthy();
    expect(await page.findByText(CAMERA_OFF.title)).toBeTruthy();
    expect(page.getByText(CAMERA_OFF.line)).toBeTruthy();
    expect(page.getByRole("button", { name: "Open settings" })).toBeTruthy();
    await fireEvent.press(page.getByRole("button", { name: "Count manually" }));
    expect(cameraOn()).toBe(false);
  });
});

describe("leaving the camera in a set", () => {
  it("Count this set myself: the camera goes off, the set goes on by hand on the workout's own screen, and is kept as the camera's set it was", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 5, rest: null }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 5")).toBeTruthy();
    await openBox();
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    expect(cameraOn()).toBe(false);
    // The workout's own screen, the count kept; no way back to the camera for a set already left.
    expect(await screen.findByRole("button", { name: "Set done · 3 reps" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start with camera" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(s.saves[0]?.sets[0]).toMatchObject({ counted: "camera", done: 5, camera: { done: 3, left: "chosen" } });
  });

  it("the camera stops: the set goes on by hand and the screen says why", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 5, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await act(() => {
      poseCamera.fail("camera");
    });
    expect(cameraOn()).toBe(false);
    expect(await screen.findByText(STOPPED_WORDS)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set done · 5 reps" })).toBeTruthy();
  });

  it("put away in a set the camera counts: no camera while away; opened again, it counts on from the set's own count", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    await back();
    expect(cameraOn()).toBe(false);
    expect(await screen.findByText("Workout in progress")).toBeTruthy();
    // The bar over the tabs (My Workout says Open workout too).
    const open = screen.getAllByRole("button", { name: "Open workout" })[0];
    if (open === undefined) throw new Error("no Open workout");
    await fireEvent.press(open);
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
  });

  it("Count manually, then Start with camera in the set: the reps counted are kept and the camera counts on from them", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.getByLabelText("02 / 10")).toBeTruthy();
    await play(SQUATS);
    expect(screen.getByLabelText("05 / 10")).toBeTruthy();
    // The first set of the squat the camera counts: the how-to is said, though the set already held reps (53g's round one, L1).
    expect(sounds.spoken.map((c) => c.id)).toContain("how_squat");
  });

  it("the torch, the dots and the count agree: after the camera's reps, after + in the box, and in the next set (53p)", async () => {
    keptWorkout([{ id: "squat", sets: 3, reps: 5, rest: 15 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    const hidden = { includeHiddenElements: true };
    const lit = () => screen.queryAllByTestId("notch-lit", hidden).length;
    const dots = () => screen.queryAllByTestId(/^set-(done|now|to-come)$/, hidden).map((d) => d.props.testID as string);
    await play(SQUATS);
    expect([screen.queryByLabelText("03 / 5") !== null, lit()]).toEqual([true, 3]);
    expect(dots()).toEqual(["set-now", "set-to-come", "set-to-come"]);
    await openBox();
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "One rep more" }));
    expect([screen.queryByLabelText("04 / 5") !== null, lit()]).toEqual([true, 4]);
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "Set done · 4 reps" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Skip rest" }));
    await screen.findByTestId("pose-camera");
    await play(SQUATS.slice(0, 40));
    expect([screen.queryByLabelText("00 / 5") !== null, lit()]).toEqual([true, 0]);
    expect(dots()).toEqual(["set-done", "set-now", "set-to-come"]);
  });

  it("Follow along: the camera off, the clip's timer runs the set, and it is kept as the person's own count", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    expect(await screen.findByTestId("follow-screen")).toBeTruthy();
    expect(cameraOn()).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Time, weight, pause" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
    // "Set complete." is true whenever heard: never dropped for waiting behind a long line (the camera hunt's B4).
    expect(sounds.lasting.map((c) => c.id)).toEqual(["set_complete"]);
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Done · \d+ reps?$/ }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    const set = s.saves[0]?.sets[0];
    expect(set?.counted).toBe("hand");
    expect(set?.camera).toBeUndefined();
  });

  it("Follow along stays for the exercise's next set: after its rest the clip again, never the camera", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    // How often the camera had been drawn by the time it was put off: never once more from here.
    const drawn = poseCamera.actives.length;
    await fireEvent.press(await screen.findByRole("button", { name: "Time, weight, pause" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Done · \d+ reps?$/ }));
    // Its rest is the workout's own, with no camera.
    await fireEvent.press(await screen.findByRole("button", { name: "Skip rest" }));
    expect(await screen.findByTestId("follow-screen")).toBeTruthy();
    expect(screen.getByText(/Set 2 of 2/)).toBeTruthy();
    await settle(300);
    expect(cameraOn()).toBe(false);
    expect(poseCamera.actives).toHaveLength(drawn);
  });
});

describe("round one's cases", () => {
  it("Set done pressed twice, no rest before the next set: one set kept, and the next set is its own, from none", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 10, rest: null }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    await openBox();
    // Both presses land before the screen is drawn again, as a double tap does.
    const twice = pressOf(screen.getByRole("button", { name: "Set done · 3 reps" }));
    await act(() => {
      twice();
      twice();
    });
    // Set 2, the camera's, from none, its box shut.
    expect(await screen.findByLabelText("00 / 10")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Set done/ })).toBeNull();
    await openBox();
    await endAndSave();
    await settle(50);
    expect(s.saves[0]?.sets).toHaveLength(1);
    expect(s.saves[0]?.sets[0]).toMatchObject({ counted: "camera", done: 3, camera: { done: 3, left: null } });
  });

  it("Reset set in a camera set: the camera counts again from none, its box still open", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    await openBox();
    const hushed = sounds.hushed;
    await fireEvent.press(screen.getByRole("button", { name: "Reset set" }));
    expect(screen.getByLabelText("00 / 10")).toBeTruthy();
    // The coach falls silent at once: nothing of the set thrown away is said after it (the engine hunt's A4).
    expect(sounds.hushed - hushed).toBe(1);
    expect(screen.getByRole("button", { name: "Reset set" })).toBeTruthy();
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
  });

  it("Pause in a camera set: the camera stops watching; Set done while paused leaves the workout paused in its rest", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 10, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(poseCamera.actives.at(-1)).toBe(true);
    await openBox();
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    expect(poseCamera.actives.at(-1)).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    expect(poseCamera.actives.at(-1)).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByTestId("camera-rest")).toBeTruthy();
    expect(screen.getByText("PAUSED")).toBeTruthy();
    expect(cameraOn()).toBe(false);
  });
});

// The camera hunt of 2026-12-01 (53g). Testers: the count stuck after the app was closed and opened in a camera set; a paused
// camera set that said nothing; no Sets or Rest in a set's box.
describe("the camera set in a workout (53g)", () => {
  const inBox = () => within(screen.getByTestId("camera-box"));

  it("the app closed and opened again in a camera set: the next squat goes on from the kept number, and the how-to is not said again", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    expect(sounds.spoken.map((c) => c.id)).toContain("how_squat");
    await settle(50);
    // A new app over the same files: the phone closed this one.
    await screen.unmount();
    forgetStores();
    sounds.spoken.length = 0;
    sounds.played.length = 0;
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    expect(await screen.findByText("Workout in progress")).toBeTruthy();
    const open = screen.getAllByRole("button", { name: "Open workout" })[0];
    if (open === undefined) throw new Error("no Open workout");
    await fireEvent.press(open);
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    await play(SQUATS);
    expect(screen.getByLabelText("06 / 10")).toBeTruthy();
    expect(sounds.played).toContain("go");
    expect(sounds.spoken.map((c) => c.id)).not.toContain("how_squat");
  });

  it("paused with its box shut: dimmed, Paused where the line goes, and Resume on the screen, which turns the camera on again", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    await openBox();
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    // With the box open there is one Resume, the box's own.
    expect(screen.getAllByRole("button", { name: "Resume" })).toHaveLength(1);
    expect(screen.queryByText(PAUSED_WORDS)).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    expect(screen.getByText(PAUSED_WORDS)).toBeTruthy();
    expect(screen.getByTestId("camera-paused-scrim")).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    expect(poseCamera.actives.at(-1)).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    expect(poseCamera.actives.at(-1)).toBe(true);
    expect(screen.queryByText(PAUSED_WORDS)).toBeNull();
    expect(screen.queryByTestId("camera-paused-scrim")).toBeNull();
  });

  it("Sets and Rest in the camera's box: the title follows, the rest after the set runs for its new length, and one set fewer is faint on the last set", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 10, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByText("Squat · Set 1 of 2")).toBeTruthy();
    await openBox();
    expect(inBox().getByText("SETS")).toBeTruthy();
    expect(inBox().getByLabelText("2 sets")).toBeTruthy();
    expect(inBox().getByLabelText("Rest 01:00")).toBeTruthy();
    await fireEvent.press(inBox().getByRole("button", { name: "One more set" }));
    expect(inBox().getByLabelText("3 sets")).toBeTruthy();
    expect(screen.getByText("Squat · Set 1 of 3")).toBeTruthy();
    await fireEvent.press(inBox().getByRole("button", { name: "15 seconds more rest" }));
    await fireEvent.press(inBox().getByRole("button", { name: "15 seconds more rest" }));
    expect(inBox().getByLabelText("Rest 01:30")).toBeTruthy();
    await fireEvent.press(inBox().getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByTestId("camera-rest")).toBeTruthy();
    expect(screen.getByLabelText(/^rest 01:(29|30)$/)).toBeTruthy();
    // The next set: one fewer twice takes it to 2, and then it can do nothing more.
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    await openBox();
    await fireEvent.press(inBox().getByRole("button", { name: "One set fewer" }));
    expect(inBox().getByLabelText("2 sets")).toBeTruthy();
    expect(inBox().getByRole("button", { name: "One set fewer" })).toBeDisabled();
    expect(inBox().getByRole("button", { name: "One more set" })).toBeEnabled();
  });

  it("Follow along with no rest between sets: Done on set 1 opens set 2 on its own get-ready, never on Set done", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Time, weight, pause" }));
    expect(within(screen.getByTestId("follow-box")).getByLabelText("2 sets")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Done · \d+ reps?$/ }));
    expect(await screen.findByText(/Set 2 of 2/)).toBeTruthy();
    expect(screen.queryByTestId("follow-done")).toBeNull();
    expect(screen.getByText("GET READY")).toBeTruthy();
  });
});

describe("the camera's sounds and voice (53h)", () => {
  it("Sound off in a camera set: the coach falls silent at once; Sound on again hushes nothing (the camera hunt's B3)", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS.slice(0, 40));
    await openBox();
    // The person's own Sound choice is kept on the phone: on first.
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    const hushed = sounds.hushed;
    await fireEvent.press(screen.getByRole("button", { name: "Sound on" }));
    expect(screen.getByRole("button", { name: "Sound off" })).toBeTruthy();
    expect(sounds.hushed - hushed).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Sound off" }));
    expect(sounds.hushed - hushed).toBe(1);
  });

  it("a rep added by hand to the camera's three: the set ends \"Set complete.\", never \"Great form.\" (the camera hunt's B7)", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 4, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 4")).toBeTruthy();
    await openBox();
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "One rep more" }));
    expect(await screen.findByTestId("camera-rest")).toBeTruthy();
    expect(sounds.spoken.some((c) => c.id === "great_set")).toBe(false);
    expect(sounds.lasting.map((c) => c.id)).toEqual(["set_complete", "rest", "encourage"]);
  });
});

// The coach through the whole workout (53j): the rules are test/workoutCoach.test.ts's; here, that the screens speak by them.
describe("the coach in the rest (53j)", () => {
  const ids = () => sounds.spoken.map((c) => c.id);
  const howTosFile = () => new File(Paths.document, `workout-how-tos-${RAVI.id}.json`);

  it("a set counted by hand: its end and the rest are said, nothing cuts them short, and Skip rest stops the voice", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    const hushed = sounds.hushed;
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(ids()).toEqual(["set_complete", "rest", "encourage"]);
    expect(sounds.hushed).toBe(hushed);
    await fireEvent.press(await screen.findByRole("button", { name: "Skip rest" }));
    expect(sounds.hushed).toBe(hushed + 1);
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(ids().at(-1)).toBe("workout_complete");
  });

  // The fault this job found: every set said its lines in the same first words.
  it("two camera sets in a row say the same line in other words: the count of what was said is the whole workout's", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    await fireEvent.press(await screen.findByRole("button", { name: "Skip rest" }));
    await screen.findByTestId("pose-camera");
    await play(SQUATS);
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    const last = sounds.spoken.filter((c) => c.id === "last_one").map((c) => c.index);
    expect(last).toHaveLength(2);
    expect(new Set(last).size).toBe(2);
  });

  it("as the rest runs out the workout's own clock has \"Get ready.\" said, with nothing pressed", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 6 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    // The workout's clock moves only while the app is in front, which a test's phone does not say by itself.
    const was = Object.getOwnPropertyDescriptor(AppState, "currentState");
    Object.defineProperty(AppState, "currentState", { value: "active", configurable: true, writable: true });
    try {
      await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
      expect(ids()).toEqual(["set_complete"]);
      await settle(1500);
      expect(ids()).toEqual(["set_complete", "get_ready"]);
    } finally {
      if (was !== undefined) Object.defineProperty(AppState, "currentState", was);
    }
  });

  it("the rest after a set followed with its clip: said once the person has given their reps, and not cut short as the clip's screen goes", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Time, weight, pause" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "One rep more" }));
    const hushed = sounds.hushed;
    await fireEvent.press(await screen.findByRole("button", { name: /^Done · \d+ reps?$/ }));
    expect(ids()).toEqual(["get_ready", "set_complete", "rest", "encourage"]);
    expect(sounds.hushed).toBe(hushed);
  });

  it("sound off: a set by hand and its rest say nothing", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    await fireEvent.press(screen.getByRole("switch", { name: "Sound" }));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(ids()).toEqual([]);
  });

  it("the how-to said as the camera's set is set up is kept on the phone; a member who has heard it in thirty workouts hears it at the start all the same, once (Kd, 2026-12-22)", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 10, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS.slice(0, 40));
    expect(ids()).toContain("how_squat");
    await settle(50);
    const kept1 = JSON.parse(await howTosFile().text()) as Record<string, { workouts: number; at: number } | undefined>;
    // Where the phone goes is counted beside it, by itself (53l).
    expect([kept1["squat"]?.workouts, kept1["squat/phone"]?.workouts]).toEqual([1, 1]);
    await screen.unmount();
    forgetStores();
    // Another workout, some days on, the how-to heard in thirty before it.
    for (const one of Paths.document.list()) if (one.name.startsWith("workout-now")) one.delete();
    howTosFile().write(JSON.stringify({ squat: { workouts: 30, at: Date.now() - 2 * 24 * 60 * 60_000, workoutId: "before", due: true, said: true } }));
    sounds.spoken.length = 0;
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(screen.getByLabelText("03 / 10")).toBeTruthy();
    expect(ids().filter((id) => id === "how_squat")).toHaveLength(1);
    expect(ids()).toContain("place_phone");
  });

  it("where the phone goes, heard in three workouts, is not said in the fourth (53l), where the how-to is, on the exercise's first set alone", async () => {
    const heard = { workouts: 3, at: Date.now() - 2 * 24 * 60 * 60_000, workoutId: "before", due: true, said: true };
    howTosFile().write(JSON.stringify({ squat: heard, "squat/phone": heard }));
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(ids().filter((id) => /^(place_phone|how_)/.test(id))).toEqual(["how_squat"]);
  });
});

describe("Start on an exercise's page (63e)", () => {
  /** Workout → the Squat's page → Start, with nothing in My Workout. */
  async function startSquat(ask: Ask) {
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Squat,/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start Squat now" }));
  }

  it("asks the same question as My Workout, in the same words, and Count manually turns no camera on", async () => {
    const s = server();
    await startSquat(s.ask);
    const box = within(await screen.findByTestId("camera-ask"));
    expect(box.getByText("Squat")).toBeTruthy();
    expect(box.getByText("Your camera checks your form, counts your reps and gives feedback.")).toBeTruthy();
    expect(box.getByText(CAMERA_PRIVACY)).toBeTruthy();
    expect(box.getByRole("button", { name: "Start with camera" })).toBeTruthy();
    // Nothing is picked before the person picks.
    expect(cameraOn()).toBe(false);
    await fireEvent.press(box.getByRole("button", { name: "Count manually" }));
    expect(cameraOn()).toBe(false);
    expect(poseCamera.actives).toEqual([]);
    expect(screen.getByText("Exercise 1 of 1 · Set 1 of 3")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 12 reps" }));
    await fireEvent.press(screen.getByRole("button", { name: "End workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "End and save" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(s.saves[0]?.sets.map((set) => [set.exercise, set.counted, set.done, set.camera])).toEqual([["squat", "hand", 12, undefined]]);
  });

  it("Start with camera turns the camera on for the set", async () => {
    await startSquat(server().ask);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    await settle(20);
    expect(cameraOn()).toBe(true);
  });
});

describe("back from the camera's question (Kd's click-through of 63e)", () => {
  const was = Platform.OS;
  const on = (os: typeof Platform.OS) => Object.defineProperty(Platform, "OS", { value: os, configurable: true });
  afterEach(() => {
    on(was);
  });
  const runFile = () => new File(Paths.document, `workout-now-${RAVI.id}.json`);
  const nothingKept = async () => !runFile().exists || (await runFile().text()) === "";

  // An iPhone's page has left before the question comes (41p), so back is to the Library; Android's page is still there.
  it.each([["android", "Start Kettlebell Goblet Squat now"], ["ios", /^Kettlebell Goblet Squat,/]] as const)("from an exercise's Start on %s: back before picking leaves no workout in progress, and it can be started again", async (os, again) => {
    on(os);
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Kettlebell Goblet Squat,/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start Kettlebell Goblet Squat now" }));
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    await back();
    expect(await screen.findByRole("button", { name: again })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open the workout in progress" })).toBeNull();
    expect(screen.queryByText("Workout in progress")).toBeNull();
    expect(cameraOn()).toBe(false);
    await settle(20);
    expect(await nothingKept()).toBe(true);
  });

  it("Put workout away on the first question (a screen reader reaches it under the question): the same, no workout (review T1)", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    await start(server().ask);
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Put workout away" }));
    expect(await screen.findByRole("button", { name: "Start workout" })).toBeTruthy();
    expect(screen.queryByText("Workout in progress")).toBeNull();
    await settle(20);
    expect(await nothingKept()).toBe(true);
  });

  it("from My Workout's Start workout: the same, and My Workout offers Start workout again", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    await start(server().ask);
    expect(await screen.findByTestId("camera-ask")).toBeTruthy();
    await back();
    expect(await screen.findByRole("button", { name: "Start workout" })).toBeTruthy();
    expect(screen.queryByText("Workout in progress")).toBeNull();
    await settle(20);
    expect(await nothingKept()).toBe(true);
  });

  it("a later question, a set already done: back puts the workout away, still in progress", async () => {
    // The first exercise is one the camera does not count, so the workout asks at its second.
    keptWorkout([{ id: "box_squat", sets: 1, reps: 3, rest: null }, { id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server(download((e) => (e["id"] === "kettlebell_goblet_squat" ? { ...e, id: "box_squat" } : e))).ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 3 reps" }));
    expect(within(await screen.findByTestId("camera-ask")).getByText("Squat")).toBeTruthy();
    await back();
    expect(await screen.findByText("Workout in progress")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Open workout" }).length).toBeGreaterThan(0);
    expect(await nothingKept()).toBe(false);
  });
});

// The form score after the workout (64b-ii-b, Kd's drawing of 2026-11-29). The worst thing first: no score, grade or box for
// a workout the camera did not judge.
describe("the form score after the workout (64b-ii-b)", () => {
  /** The Sets tab of the screen after the workout. */
  const openSets = async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Sets" }));
  };

  it("counted manually: no form score, no grade and no box, on Results or Sets", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    expect(screen.queryByTestId("form-box")).toBeNull();
    expect(screen.queryByText(/Form score|Grade|Feedback/)).toBeNull();
    await openSets();
    // The Sets tab's own line, and the workout's saved row on My Workout under it, which saved itself (64c).
    expect(await screen.findAllByText("1 exercise · 1 set")).toHaveLength(2);
    expect(screen.queryByText(/Form/)).toBeNull();
  });

  it("the Squat Jump, of whose mistakes the camera checks none: a form score from how each rep held against the best of the set, on Results and on Sets (65i-a)", async () => {
    keptWorkout([{ id: "squat_jump", sets: 1, reps: 4, rest: null }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(JUMPS);
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(s.saves[0]?.sets[0]).toMatchObject({ counted: "camera", done: 4, camera: { summary: { repScores: [100, 100, 100, 100], faultCounts: {} } } });
    const box = within(screen.getByTestId("form-box"));
    expect(box.getByLabelText("Form score 100, Grade A+ · Excellent, 1 set with the camera")).toBeTruthy();
    // Its report (65i-c), from the numbers the phone holds: it checks no mistake, so no Technique.
    await fireEvent.press(box.getByRole("button", { name: "Squat Jump, 1 set · 4 reps, form score 100. Open its form report" }));
    expect(await screen.findByText("Every rep matched your best one.")).toBeTruthy();
    expect(screen.getByLabelText("Range, held in 4 of 4 reps")).toBeTruthy();
    expect(screen.queryByLabelText(/^Technique/)).toBeNull();
    // This test's server gives no last scores: said, and the rest stays.
    expect(await screen.findByText("Your last scores couldn’t load.")).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "Done" }).at(-1) ?? screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("Every rep matched your best one.")).toBeNull();
    await openSets();
    expect(await screen.findByText("1 set · Form score 100")).toBeTruthy();
  });

  it("a real set of squats judged by the camera: its score, grade and what it saw, first on Results; the set's own score on Sets", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    // The number the server will keep, by its own rule, from what the save sent.
    const summary = s.saves[0]?.sets[0]?.camera?.summary as { repScores: number[]; faultCounts: Record<string, number> } | null | undefined;
    const score = setFormScore(summary?.repScores ?? []);
    if (score === null) throw new Error("the camera judged no rep of the video");
    const grade = formGrade(score);
    const box = within(screen.getByTestId("form-box"));
    expect(box.getByText("Form score")).toBeTruthy();
    expect(box.getByLabelText(`Form score ${String(score)}, Grade ${grade?.grade ?? ""} · ${grade?.word ?? ""}, 1 set with the camera`)).toBeTruthy();
    expect(box.getByRole("button", { name: `Squat, 1 set · 3 reps, form score ${String(score)}. Open its form report` })).toBeTruthy();
    expect(summary?.faultCounts).toEqual({});
    await openSets();
    expect(await screen.findByText(`1 set · Form score ${String(score)}`)).toBeTruthy();
    expect(screen.getByLabelText(`Set 1, 3 reps  , form score ${String(score)}`)).toBeTruthy();
  });
});

// Kd's click-through of 64b-ii-b: "will a user know to do these On the rest screen, press Rest, reps, pause, then End". End was
// only inside the box on the three camera screens of a workout, whose button never says End; now it sits beside that button,
// and opens the same question as the box's End.
describe("End in sight on the camera screens of a workout (64b-ii-b, Kd's click-through)", () => {
  /** End, in sight with the box closed: pressed, the workout's own question, and Keep going leaves the screen as it was. */
  const endInSight = async () => {
    expect(screen.queryByTestId("rest-box")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    expect(await screen.findByText("End workout?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep going" }));
    expect(screen.queryByText("End workout?")).toBeNull();
  };

  it("a set the camera counts, and the rest after it: End beside the box's button; End and save from the rest ends the workout", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    expect(screen.getByRole("button", { name: "Reps, weight, pause" })).toBeTruthy();
    await endInSight();
    expect(cameraOn()).toBe(true);
    await play(SQUATS);
    expect(await screen.findByTestId("camera-rest")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rest, reps, pause" })).toBeTruthy();
    await endInSight();
    expect(screen.getByTestId("camera-rest")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    await fireEvent.press(await screen.findByRole("button", { name: "End and save" }));
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(s.saves[0]?.sets.map((x) => [x.counted, x.done])).toEqual([["camera", 3]]);
  });

  it("Follow along: End beside its box's button", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    expect(await screen.findByTestId("follow-screen")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Time, weight, pause" })).toBeTruthy();
    await endInSight();
    expect(screen.getByTestId("follow-screen")).toBeTruthy();
  });

  it("with the box open there is one End, the box's own", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await openBox();
    expect(screen.getAllByRole("button", { name: "End" })).toHaveLength(1);
    expect(screen.queryByTestId("box-end")).toBeNull();
  });
});

// The review of 65a: the camera's corner picture, the exercise's own from the Library, stands in its own room, each side's
// wall down its half and its floor from its line, as on the Library's card and page.
describe("the camera's corner picture (65a)", () => {
  const BYTES = "the squat's own picture";
  const file = `${createHash("sha256").update(BYTES).digest("hex")}.webp`;
  const wall = { left: ["#BBB9BA", "#B1AFAF", "#B3B2B2"], right: ["#BBB9BA", "#C1C0C0", "#B9B9B9"] };
  const picture = { file, width: 720, height: 1280, bytes: 30, ground: "#BBB9BA", wall, floor: { at: 902, colour: "#8F8D8D" } };
  const ownPicture = (e: Record<string, unknown>) => (e["id"] === "squat" ? { ...e, picture, clip: null } : e);

  it("its own picture's wall and floor, from its own file, behind it in the tile", async () => {
    const landed = jest.mocked(File.downloadFileAsync).getMockImplementation();
    jest.mocked(File.downloadFileAsync).mockImplementation((url, to) => {
      if (!url.endsWith(`/${file}`)) return Promise.reject(new Error("UnableToDownload: 404"));
      (to as File).write(BYTES);
      return Promise.resolve(to as File);
    });
    try {
      keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }]);
      await start(server(download(ownPicture)).ask);
      await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
      expect(await screen.findByTestId("pose-camera")).toBeTruthy();
      const ground = await screen.findByTestId("camera-ground-squat");
      expect(StyleSheet.flatten(ground.props.style as StyleProp<ViewStyle>).backgroundColor).toBe("#BBB9BA");
      await fireEvent(ground, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 90, height: 160 } } });
      const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
      expect(styleOf("camera-ground-squat-wall-left")).toMatchObject({ left: 0, width: "50%", experimental_backgroundImage: "linear-gradient(to bottom, #BBB9BA, #B1AFAF, #B3B2B2)" });
      expect(styleOf("camera-ground-squat-wall-right")).toMatchObject({ right: 0, width: "50%", experimental_backgroundImage: "linear-gradient(to bottom, #BBB9BA, #C1C0C0, #B9B9B9)" });
      expect(styleOf("camera-ground-squat-floor")).toMatchObject({ backgroundColor: "#8F8D8D", top: (160 * 902) / 1280 });
    } finally {
      if (landed !== undefined) jest.mocked(File.downloadFileAsync).mockImplementation(landed);
    }
  });
});

describe("the free plan's camera (21e-iv-b; Kd's click-through: \"option should as before when tap camera option shows see kwazo pro\")", () => {
  it("Kettlebell Goblet Squat, not one of the 20 free, is still asked; Start with camera says Auto rep count & form check come with KWAZO Pro, the camera never comes on, and Count manually counts it", async () => {
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    const box = within(await screen.findByTestId("camera-ask"));
    await settle(50);
    await fireEvent.press(box.getByRole("button", { name: "Start with camera" }));
    expect(await box.findByText("Auto rep count & form check come with KWAZO Pro.")).toBeTruthy();
    expect(box.getByRole("button", { name: "See KWAZO Pro" })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Start with camera" })).toBeNull();
    expect(cameraOn()).toBe(false);
    expect(camera.asked).toBe(0);
    await fireEvent.press(box.getByRole("button", { name: "Count manually" }));
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(cameraOn()).toBe(false);
  });

  it("during a set counted by hand, Start with camera says the same in its place, with See KWAZO Pro", async () => {
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Count manually" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    expect(await screen.findByText("Auto rep count & form check come with KWAZO Pro.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "See KWAZO Pro" })).toBeTruthy();
    expect(cameraOn()).toBe(false);
  });

  it("the camera chosen at Squat, one of the 20 free: Kettlebell Goblet Squat after it is by hand, unasked, and says why with nothing pressed (53j)", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    await play(SQUATS);
    expect(await screen.findByTestId("camera-pro-said")).toBeTruthy();
    expect(screen.getByText("Auto rep count & form check come with KWAZO Pro.")).toBeTruthy();
    expect(screen.queryByTestId("camera-ask")).toBeNull();
    expect(cameraOn()).toBe(false);
    // Said once, on its first set.
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(screen.queryByTestId("camera-pro-said")).toBeNull();
  });

  // 63h took the free camera off 24 exercises. The Library read anew in the middle of a workout never takes the camera from it.
  it("63h: a workout begun when its exercise was free keeps the camera though the list, read anew, no longer has it free", async () => {
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
    const whenFree = download((e) => ({ ...e, starter: true }));
    const { unmount } = await render(<App extra={extra} store={memoryStore(kept(1))} ask={server(whenFree, true).ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^My Workout/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start workout" }));
    await screen.findByTestId("camera-ask");
    await settle(50);
    // The app closed and opened again: the new list comes down, and the workout goes on from the phone.
    await unmount();
    forgetStores();
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server({ ...download(), fingerprint: "d".repeat(64) }, true).ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    // The Library as it is now: this exercise's camera is KWAZO Pro's.
    await fireEvent.press(await screen.findByRole("button", { name: /^Kettlebell Goblet Squat,/ }));
    expect(await screen.findByTestId("camera-pro-line")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open workout" }));
    const box = within(await screen.findByTestId("camera-ask"));
    await settle(50);
    await fireEvent.press(box.getByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByText("Auto rep count & form check come with KWAZO Pro.")).toBeNull();
  });

  // Round one, H1: the camera turned back on from Follow along lost the free plan's lock for every exercise after it.
  it("Follow along and back to the camera at Squat: Kettlebell Goblet Squat after it is still by hand", async () => {
    keptWorkout([{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Camera off/ }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    await play(SQUATS);
    expect(await screen.findByTestId("camera-pro-said")).toBeTruthy();
    expect(cameraOn()).toBe(false);
  });

  // Round one, H4: the camera came on for a free exercise though the phone had never been asked.
  it("the phone never asked for its camera: a free exercise after one that is not asks the workout's question, then the phone's, before any camera", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }, { id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    const first = within(await screen.findByTestId("camera-ask"));
    await fireEvent.press(first.getByRole("button", { name: "Start with camera" }));
    await fireEvent.press(await first.findByRole("button", { name: "Count manually" }));
    expect(camera.asked).toBe(0);
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 3 reps" }));
    const again = within(await screen.findByTestId("camera-ask"));
    expect(again.getByText("Squat")).toBeTruthy();
    expect(cameraOn()).toBe(false);
    await fireEvent.press(again.getByRole("button", { name: "Start with camera" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(camera.asked).toBe(1);
  });

  // The re-check's N1: a phone says whether its camera is allowed only a moment after the screen asks.
  it.each([["not allowed: the question, with the camera's screen never drawn and the voice never cut off", false], ["allowed: the camera", true]])("the phone's answer comes a moment late, %s", async (_, allowed) => {
    camera.late = true;
    if (!allowed) camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }, { id: "squat", sets: 1, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    const first = within(await screen.findByTestId("camera-ask"));
    await fireEvent.press(first.getByRole("button", { name: "Start with camera" }));
    await fireEvent.press(await first.findByRole("button", { name: "Count manually" }));
    const hushed = sounds.hushed;
    await fireEvent.press(await screen.findByRole("button", { name: "Set done · 3 reps" }));
    if (allowed) {
      expect(await screen.findByTestId("pose-camera")).toBeTruthy();
      expect(screen.queryByTestId("camera-ask")).toBeNull();
      return;
    }
    expect(within(await screen.findByTestId("camera-ask")).getByText("Squat")).toBeTruthy();
    expect(poseCamera.actives).toEqual([]);
    expect(sounds.hushed).toBe(hushed);
    // How to do it waits for the camera's own screen, once it sees them (53l).
    expect(sounds.spoken.map((c) => c.id)).toEqual(["set_complete", "next_exercise", "name_squat"]);
    // From the very file heard saying the squat's own name (53k).
    expect(sounds.spoken.slice(2).map((c) => wordsOf(c.from))).toEqual(["Squat."]);
  });

  // The re-check's N2: KWAZO Pro bought in the set it was offered in.
  it("KWAZO Pro bought in the middle of a set: the line that the camera comes with it goes", async () => {
    const body = { plan: "free" };
    const heard: ((state: AppStateStatus) => void)[] = [];
    // The test setup's own stand-in, put back after, as the camera's own tests do.
    const spy = jest.spyOn(AppState, "addEventListener");
    const setup = spy.getMockImplementation();
    spy.mockImplementation((type, listener) => {
      if (type === "change") heard.push(listener);
      return { remove: () => undefined };
    });
    try {
      keptWorkout([{ id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
      const s = server(download(), true);
      const ask: Ask = async (url, init) =>
        new URL(url).pathname === "/v1/entitlements/me" && body.plan !== "free"
          ? { ok: true, status: 200, json: () => Promise.resolve({ entitlements: { pro_features: true, history_days: -1 }, source: "own_subscription", history_from: null }) }
          : s.ask(url, init);
      await start(ask);
      await settle(50);
      await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Count manually" }));
      await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
      expect(await screen.findByTestId("camera-pro-said")).toBeTruthy();
      body.plan = "pro";
      await act(async () => {
        for (const told of heard) told("active");
        await Promise.resolve();
      });
      await settle(50);
      expect(screen.queryByTestId("camera-pro-said")).toBeNull();
    } finally {
      if (setup !== undefined) spy.mockImplementation(setup);
    }
  });

  // Round one, L4.
  it("the box says the choice is kept only where it is for another exercise on the person's plan", async () => {
    const two = [{ id: "squat", sets: 1, reps: 3, rest: null }, { id: "kettlebell_goblet_squat", sets: 1, reps: 3, rest: null }];
    keptWorkout(two);
    await start(server(download(), true).ask);
    await settle(50);
    await screen.findByTestId("camera-ask");
    expect(screen.queryByText(ASK_ONCE)).toBeNull();
    await screen.unmount();
    forgetStores();
    for (const one of Paths.document.list()) if (one.name.startsWith("workout-now")) one.delete();
    keptWorkout(two);
    await start(server().ask);
    expect(await screen.findByText(ASK_ONCE)).toBeTruthy();
  });

  it("Squat, one of the 20 free, starts the camera on the free plan", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: null }]);
    await start(server(download(), true).ask);
    await settle(50);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    await settle(50);
    expect(screen.queryByText("Auto rep count & form check come with KWAZO Pro.")).toBeNull();
    expect(cameraOn()).toBe(true);
  });

  it("the worst thing: with no answer about the plan, Kettlebell Goblet Squat starts the camera, as it always has", async () => {
    keptWorkout([{ id: "kettlebell_goblet_squat", sets: 2, reps: 3, rest: null }]);
    await start(server().ask);
    await settle(50);
    await fireEvent.press(within(await screen.findByTestId("camera-ask")).getByRole("button", { name: "Start with camera" }));
    await settle(50);
    expect(screen.queryByText("Auto rep count & form check come with KWAZO Pro.")).toBeNull();
    expect(cameraOn()).toBe(true);
  });
});

// The phone on its side through a whole workout (53q-ii; Kd, 2026-12-30: whichever way they keep the phone, KWAZO works). The task in the
// person's words: "I lay my phone on its side on the floor, and my sets, my rests and the clip I follow all stay readable from there."
describe("the phone on its side, from the first set to the last", () => {
  const screenTurn = jest.requireMock<{ screenTurn: { missing: boolean; asked: string[]; tilt: (gravity: unknown) => void; reset: () => void } }>("../../src/camera/screenTurnNative").screenTurn;
  const was = { window: Dimensions.get("window"), screen: Dimensions.get("screen") };
  const shown = async (size: { width: number; height: number }) => {
    await act(() => {
      Dimensions.set({ window: { ...was.window, ...size, fontScale: 1 }, screen: { ...was.screen, ...size, fontScale: 1 } });
    });
  };
  /** Kd's phone in its own points. */
  const UPRIGHT = { width: 432, height: 960 };
  const SIDE = { width: 960, height: 432 };
  /** The phone laid on its side, its screen turned with it as its own code turns it, where it is asked to. */
  const onSide = async () => {
    await act(() => {
      screenTurn.tilt([9.7, 0, 1.5]);
    });
    if (screenTurn.asked.at(-1) === "left") await shown(SIDE);
  };
  const whole = () => screen.getByTestId("follow-picture-squat", { includeHiddenElements: true }).props.resizeMode as string;

  beforeEach(async () => {
    screenTurn.reset();
    screenTurn.missing = false;
    await shown(UPRIGHT);
  });
  afterEach(async () => {
    await act(() => {
      Dimensions.set(was);
    });
    screenTurn.reset();
  });

  it("two camera sets: the reps count, the rest between is the wide one with the clip whole, and nothing is turned upright until the workout is over", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    const s = server();
    await start(s.ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await onSide();
    await play(SQUATS);
    expect(await screen.findByTestId("camera-rest-side")).toBeTruthy();
    expect(screen.getByLabelText("Reps 3")).toBeTruthy();
    expect(screen.getByLabelText(/^Form score \d{1,3}$/)).toBeTruthy();
    expect(screen.getByText(RESUMES_WORDS)).toBeTruthy();
    expect(whole()).toBe("contain");
    await settle(20);
    // As on a phone: whether the camera is allowed is known only a moment after the next set has begun (round one, H2).
    camera.late = true;
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    await settle(20);
    expect(screenTurn.asked).toEqual(["left"]);
    await play(SQUATS);
    expect(await screen.findByText("Workout complete")).toBeTruthy();
    await settle(50);
    expect(screenTurn.asked).toEqual(["left", "upright"]);
    expect(s.saves[0]?.sets.map((set) => [set.counted, set.done])).toEqual([["camera", 3], ["camera", 3]]);
  });

  it("two sets followed with the clip: the clip whole, the rest between is the wide one too, and stood upright it is the workout's own page, as before", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    await onSide();
    expect(await screen.findByTestId("follow-panel")).toBeTruthy();
    expect(whole()).toBe("contain");
    await fireEvent.press(screen.getByRole("button", { name: "Time, weight, pause" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Set done/ }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Done · \d+ reps?$/ }));
    expect(await screen.findByTestId("camera-rest-side")).toBeTruthy();
    expect(screen.queryByText(/form score/i)).toBeNull();
    // The next set opens with the clip again, never the camera (below): the rest says so.
    expect(screen.getByText("Follow along starts again when the rest ends.")).toBeTruthy();
    expect(screen.queryByText(RESUMES_WORDS)).toBeNull();
    await settle(20);
    expect(screenTurn.asked).toEqual(["left"]);
    // Everything the upright rest does, which here is the workout's own page, the wide one does too, on itself or in its box (round one, T3).
    const labels = () => screen.getAllByRole("button").map((b) => String(b.props.accessibilityLabel));
    const onWide = labels();
    await fireEvent.press(screen.getByRole("button", { name: "Rest, reps, pause" }));
    const wideAll = new Set([...onWide, ...labels()]);
    await fireEvent.press(screen.getByTestId("rest-box-close"));
    // Picked up and stood upright in the rest: the page it always was, with the rest's own buttons; laid down again, the wide one.
    await shown(UPRIGHT);
    const SAME: Record<string, string> = { "Pause workout": "Pause", "End workout": "End" };
    expect(labels().length).toBeGreaterThan(6);
    expect(labels().filter((l) => !wideAll.has(SAME[l] ?? l))).toEqual([]);
    expect(screen.queryByTestId("camera-rest")).toBeNull();
    expect(screen.getByRole("button", { name: "15 seconds more rest" })).toBeTruthy();
    await settle(20);
    expect(screenTurn.asked).toEqual(["left"]);
    await shown(SIDE);
    await fireEvent.press(within(await screen.findByTestId("camera-rest-side")).getByRole("button", { name: "Skip rest" }));
    expect(await screen.findByTestId("follow-panel")).toBeTruthy();
    await settle(20);
    expect(screenTurn.asked).toEqual(["left"]);
  });

  it("the rest plays the exercise that comes next: the same one while sets of it are left, the next one once they are done, both ways", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }, { id: "squat_jump", sets: 1, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Start with camera" }));
    await screen.findByTestId("pose-camera");
    await play(SQUATS);
    const clip = () => within(screen.getByTestId("camera-rest-clip", { includeHiddenElements: true }));
    const plays = (key: string) => clip().queryByTestId(`follow-picture-${key}`, { includeHiddenElements: true }) !== null;
    await screen.findByTestId("camera-rest");
    expect(screen.getByText("Set 2 of 2 · 3 reps")).toBeTruthy();
    expect([plays("squat"), plays("squat-jump")]).toEqual([true, false]);
    await fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
    await screen.findByTestId("pose-camera");
    await play(SQUATS);
    await screen.findByTestId("camera-rest");
    expect(screen.getByText("Squat Jump · Set 1 of 1 · 3 reps")).toBeTruthy();
    expect([plays("squat"), plays("squat-jump")]).toEqual([false, true]);
    await shown(SIDE);
    expect([plays("squat"), plays("squat-jump")]).toEqual([false, true]);
    // The set just done is still the squat's.
    expect(screen.getByText("Set 2 complete")).toBeTruthy();
  });

  it("a set counted by hand, and its rest before another by hand, never turn the screen", async () => {
    keptWorkout([{ id: "squat", sets: 2, reps: 3, rest: 60 }]);
    await start(server().ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Count manually" }));
    await onSide();
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    await onSide();
    expect(screen.queryByTestId("camera-rest")).toBeNull();
    expect(screen.getByRole("button", { name: "15 seconds more rest" })).toBeTruthy();
    expect(screenTurn.asked).toEqual([]);
  });
});
