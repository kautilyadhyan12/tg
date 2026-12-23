import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { MovementFrame } from "@app/shared";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AppState, Linking, StyleSheet, processColor, type AppStateStatus } from "react-native";
import { decodeBodyPoints } from "../../../../packages/movement/scripts/bodyPoints";
import { App } from "../../src/App";
import { ASIDE_WORDS, STILL_WORDS } from "../../src/camera/liveSet";
import type { PoseEvent } from "../../src/camera/poseFrame";
import { CAMERA_PRIVACY } from "../../src/look/cameraWords";
import { FIRST_TITLE } from "../../src/screens/camera/CameraFirst";
import type { BodyDrawing } from "../../src/camera/poseCameraNative";
import { BODY_LINES } from "../../src/camera/skeleton";
import { colours } from "../../src/look/colours";
import { FOLLOW_LINE, FOLLOW_WORDS, PAUSED_WORDS, REPS_BOX_WORDS, SET_UP_LINE, SET_UP_WORDS, SET_UP_WORDS_ALONE, STOPPED_WORDS, TIME_BOX_WORDS } from "../../src/screens/camera/CameraSet";
import { ASK_REPS_WORDS, CAMERA_OFF_WORDS, CAMERA_ON_WORDS, FOLLOW_BOX_WORDS } from "../../src/screens/camera/FollowAlong";
import { FOLLOW_TICK_MS } from "../../src/screens/camera/TryCamera";
import { RAVI, fakeServer, kept, memoryStore, tokens } from "../kit";

// The camera screen (ROADMAP Stage 5 53a), tried from a folder's copy: Me → Try the camera → an exercise → the set, as Kd's
// drawing of 2026-11-26 has it. The task in the person's own words: "I stand my phone up, step back, do my squats, and the
// phone counts them."
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: keep or send their video or their body's points (Kd, 2026-10-18:
// "NOTHING SHOULD BE ONLINE ... EXCEPT THE END RESULT"). That comes first: a whole set of a real person's squats played to
// the screen, and nothing of it reaches the server, the phone's files or its log. (The camera module's own code writes
// nothing and sends nothing: test/poseCamera.test.ts.)

const extra = { copyName: "Exercise 1", apiUrl: "http://localhost:3000" };

interface PoseCameraFake {
  missing: boolean;
  props: { active: boolean; drawing: BodyDrawing } | null;
  actives: boolean[];
  answer: (e: PoseEvent) => void;
  fail: (reason: string) => void;
  reset: () => void;
}
const poseCamera = jest.requireMock<{ poseCamera: PoseCameraFake }>("../../src/camera/poseCameraNative").poseCamera;
const camera = jest.requireMock<{ camera: { permission: unknown; afterAsk: unknown; asked: number } }>("expo-camera").camera;
const sounds = jest.requireMock<{ sounds: { played: string[]; spoken: { id: string; index: number }[]; lasting: { id: string; index: number }[]; hushed: number; speaking: boolean } }>("../../src/sound/soundNative").sounds;
interface FakeFile {
  delete: () => void;
  exists: boolean;
}
const files = jest.requireMock<{
  File: { new (dir: unknown, name: string): FakeFile; prototype: { write: (text: string) => void; create: () => void } };
  Paths: { document: unknown };
}>("expo-file-system");

const GRANTED = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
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

// A real person's set: the living-room woman's three prisoner squats, facing the phone (spec §12.5, counted by eye 3), her
// first and last pictures held a second each, as the proof plays every video (movementCheck.ts `withLeadIn`): a live set
// starts and ends with the person in view. Another kept video by its name, from `cut` (its seconds, as the proof cuts it),
// played `speed` times as fast.
const squats = (name = "prisoner_squat_1", cut: readonly [number, number] | null = null, speed = 1): PoseEvent[] => {
  const file = join(__dirname, "..", "..", "..", "..", "packages", "movement", "test", "movement-points", `${name}.bodypoints`);
  const whole = decodeBodyPoints(new Uint8Array(readFileSync(file))).frames;
  const t0 = whole[0]?.t ?? 0;
  const frames = cut === null ? whole : whole.filter((f) => f.t - t0 >= cut[0] * 1000 && f.t - t0 <= cut[1] * 1000);
  const first = frames[0];
  const last = frames[frames.length - 1];
  const step = (frames[1]?.t ?? 0) - (first?.t ?? 0);
  if (first === undefined || last === undefined || step <= 0) throw new Error("no video");
  const n = Math.round(1000 / step);
  const lead = Array.from({ length: n }, (_, k) => ({ ...first, t: first.t + k * step }));
  const body = frames.map((f) => ({ ...f, t: f.t + n * step }));
  const tail = Array.from({ length: n }, (_, k) => ({ ...last, t: last.t + (n + k + 1) * step }));
  return [...lead, ...body, ...tail].map((f) => eventOf({ ...f, t: f.t / speed }));
};
const SQUATS = squats();
/** The dark gym's woman's squat jumps (her proof cut) played three times as fast: three counted, 0.42 s and 0.46 s apart,
 *  each while the green of the one before is still on (measured with the app's own counter, 2026-12-01). */
const FAST_JUMPS = squats("squat_jump_1", [0.69, 6.7], 3);

async function play(events: readonly PoseEvent[]) {
  for (const e of events) {
    await act(() => {
      poseCamera.answer(e);
    });
  }
}

const server = () =>
  fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
  });

/** Me → Try the camera → the exercise, signed in on a folder's copy; the phone's key store it signed in with. */
async function openTry(name = "Squat", ask = server().ask, copy: { copyName?: string; apiUrl: string } = extra, store = memoryStore(kept(1))) {
  await render(<App extra={copy} store={store} ask={ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
  if (copy.copyName === undefined) return;
  await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
  await fireEvent.press(await screen.findByText(name));
}

/** Past the first-time screen to the camera. */
async function turnOn() {
  expect(await screen.findByText(FIRST_TITLE)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Turn on the camera" }));
  await screen.findByTestId("pose-camera");
}

const countSays = (): string | undefined => screen.getByLabelText(/^\d+ \/ \d+$/).props.accessibilityLabel as string | undefined;

beforeEach(() => {
  // Each test is a person not yet told what the camera keeps private.
  for (const name of [`camera-told-${RAVI.id}.json`, `camera-told-${RAVI.id}.json.next`]) {
    const told = new files.File(files.Paths.document, name);
    if (told.exists) told.delete();
  }
  poseCamera.reset();
  camera.permission = GRANTED;
  camera.afterAsk = GRANTED;
  camera.asked = 0;
  sounds.played.length = 0;
  sounds.spoken.length = 0;
  sounds.lasting.length = 0;
  sounds.hushed = 0;
  sounds.speaking = false;
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("the worst thing first: nothing of the person leaves the screen", () => {
  it("a whole set of a real person's squats reaches neither the server, nor the phone's files, nor its log", async () => {
    const fake = server();
    const store = memoryStore(kept(1));
    await openTry("Squat", fake.ask, extra, store);
    await turnOn();
    const asked = fake.asked.length;
    const keyStoreBefore = store.value;
    const keyStore = [jest.spyOn(store, "write"), jest.spyOn(store, "clear")];
    const written: string[] = [];
    const write = jest.spyOn(files.File.prototype, "write").mockImplementation(function (this: { uri: string }, text: string) {
      written.push(`${this.uri}: ${text.slice(0, 80)}`);
    });
    jest.spyOn(files.File.prototype, "create").mockImplementation(function (this: { uri: string }) {
      written.push(this.uri);
    });
    const moved = jest.spyOn(files.File.prototype as unknown as { move: (to: unknown) => void }, "move");
    const logged: unknown[] = [];
    for (const kind of ["log", "info", "warn", "error", "debug"] as const) jest.spyOn(console, kind).mockImplementation((...args: unknown[]) => { logged.push(args); });
    const fetched = jest.fn();
    const before = global.fetch;
    global.fetch = fetched;
    try {
      await play(SQUATS);
      expect(countSays()).toBe("03 / 10");
      await fireEvent.press(screen.getByTestId("camera-tap"));
      await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
      expect(await screen.findByText("Set done")).toBeTruthy();
    } finally {
      global.fetch = before;
    }
    // Not one request since the camera came on, so nothing of the set could ride in one; and none at all by the phone's own
    // fetch.
    expect(fake.asked.slice(asked)).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
    expect(written).toEqual([]);
    expect(write).not.toHaveBeenCalled();
    expect(moved).not.toHaveBeenCalled();
    // Nor in the phone's key store, the one other place the app keeps anything.
    for (const spy of keyStore) expect(spy).not.toHaveBeenCalled();
    expect(store.value).toBe(keyStoreBefore);
    expect(logged).toEqual([]);
  });

  it("what the person is told before the camera first comes on, and the screen keeps saying it", async () => {
    await openTry();
    expect(await screen.findByText(CAMERA_PRIVACY)).toBeTruthy();
    await turnOn();
    await play(SQUATS.slice(0, 5));
    // While setting up, the set-up's words; the line of privacy is the first screen's, and the camera screen's in its box
    // (spec Part 2 §11.8, step 7), never over the person.
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    expect(screen.queryByText(CAMERA_PRIVACY)).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    expect(within(screen.getByTestId("camera-box")).getByText(CAMERA_PRIVACY)).toBeTruthy();
  });
});

describe("I stand my phone up, step back, do my squats, and the phone counts them", () => {
  it("set-up words until I stand ready, then each squat counted, green, with a short sound", async () => {
    await openTry();
    await turnOn();
    expect(countSays()).toBe("00 / 10");
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    // The squat has no picture of its own in the Library yet: the app's own picture of it is the reference in the corner.
    expect(screen.getByTestId("camera-picture-squat")).toBeTruthy();
    await play(SQUATS);
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    expect(countSays()).toBe("03 / 10");
    expect(sounds.played.filter((s) => s === "rep")).toHaveLength(3);
    expect(screen.getByText("Squat · Set 1 of 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: REPS_BOX_WORDS })).toBeTruthy();
  });

  it("a button says where reps, weight and pause are, while setting up and while counting, and opens their box (Kd's click-through of 53b-ii)", async () => {
    await openTry();
    await turnOn();
    // Setting up: the target can be set before the first rep.
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: REPS_BOX_WORDS }));
    const box = screen.getByTestId("camera-box");
    await fireEvent.press(within(box).getByRole("button", { name: "Lower the target" }));
    expect(countSays()).toBe("00 / 9");
    // Open, the box is all there is: the button waits under it.
    expect(screen.queryByRole("button", { name: REPS_BOX_WORDS })).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await play(SQUATS);
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: REPS_BOX_WORDS }));
    expect(screen.getByTestId("camera-box")).toBeTruthy();
  });

  it("a hold's button names its time", async () => {
    await openTry("L-sit");
    await turnOn();
    expect(screen.getByRole("button", { name: TIME_BOX_WORDS })).toBeTruthy();
    expect(screen.queryByRole("button", { name: REPS_BOX_WORDS })).toBeNull();
  });

  it("the phone is told how to draw my body on its own picture, and the screen draws no second one behind it", async () => {
    await openTry();
    await turnOn();
    const drawing = poseCamera.props?.drawing;
    expect(drawing?.lines).toEqual(BODY_LINES.flatMap(([a, b]) => [a, b]));
    expect(drawing?.words).toBe("TRACKING YOU");
    expect(drawing?.font).toBe("Inter_700Bold");
    // The look's colours by their names, made the phone's own numbers.
    expect(drawing?.line).toBe(processColor(colours.bodyLine));
    expect(drawing?.glow).toBe(processColor(colours.bodyGlow));
    expect(drawing?.gold).toBe(processColor(colours.gold));
    // The box round me and its tag, bright green on a dark line (53p).
    expect([drawing?.box, drawing?.boxEdge, drawing?.onBox]).toEqual([colours.trackBox, colours.trackBoxEdge, colours.onTrackBox].map((c) => processColor(c)));
    await play(SQUATS.slice(0, 40));
    // Drawn by the app's script, the lines reached the screen after the picture (Kd at 53a's run).
    expect(screen.queryByTestId("camera-body")).toBeNull();
    expect(screen.queryByText(/Tracking you/i)).toBeNull();
  });

  it("a tap opens everything else; a rep put right by hand, the target and the weight; Set done says what I did", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const box = screen.getByTestId("camera-box");
    for (const name of ["Pause", "Sound on", "End", "Reset set", "Count this set myself", "Skip exercise"]) expect(within(box).getByRole("button", { name })).toBeTruthy();
    const lit = () => screen.queryAllByTestId("notch-lit", { includeHiddenElements: true }).length;
    expect(lit()).toBe(3);
    await fireEvent.press(within(box).getByRole("button", { name: "One rep more" }));
    expect(countSays()).toBe("04 / 10");
    // The torch's lane says the same count (53p).
    expect(lit()).toBe(4);
    await fireEvent.press(within(box).getByRole("button", { name: "Lower the target" }));
    expect(countSays()).toBe("04 / 9");
    expect(within(box).getByText("None")).toBeTruthy();
    await fireEvent.press(within(box).getByRole("button", { name: "More weight" }));
    expect(within(box).queryByText("None")).toBeNull();
    // Closed by a tap above it, the camera's screen is back as it was.
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    expect(screen.queryByTestId("camera-box")).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 4 reps" }));
    const done = await screen.findByTestId("camera-done");
    expect(within(done).getByText("4 reps")).toBeTruthy();
    // A rep put right by hand: the count is no longer the camera's alone, so no form score beside it (the engine hunt's A2).
    expect(within(done).queryByText(/^Form score/)).toBeNull();
    await fireEvent.press(within(done).getByRole("button", { name: "Done" }));
    await waitFor(() => { expect(screen.queryByTestId("camera-done")).toBeNull(); });
    expect(screen.getByRole("button", { name: "Try the camera" })).toBeTruthy();
  });

  it("the coach says the squat's how-to as I set up, the count as I near my target, and \"Set complete. Great form.\" when I end the set (53b-i, 54a)", async () => {
    await openTry();
    await turnOn();
    // Her three squats against a target of 4: "Two more." after the second, "Last one." after the third.
    await fireEvent.press(screen.getByTestId("camera-tap"));
    for (let n = 0; n < 6; n++) await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await play(SQUATS);
    expect(countSays()).toBe("03 / 4");
    // First, as she sets up, where the phone goes (53l), then, seen, the squat's how-to (54a): Try the camera's set is the
    // exercise's first.
    expect(sounds.spoken).toEqual([
      { id: "place_phone", index: 0 },
      // A folder's copy has every how-to built in (53k), most exercises not being in the Library yet.
      { id: "how_squat", index: 0, from: expect.any(Number) as number },
      { id: "two_more", index: 0 },
      { id: "last_one", index: 0 },
    ]);
    // Proper squats: nothing to correct, and the line at the foot says nothing of the coach's.
    expect(screen.queryByTestId("camera-line")).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    const done = await screen.findByTestId("camera-done");
    // Her three squats' knees seen and right: "Set complete. Great form." (54a), true whenever heard, so never dropped for
    // waiting behind a long line (the camera hunt's B4); nothing else is.
    expect(sounds.spoken[sounds.spoken.length - 1]).toEqual({ id: "great_set", index: 0 });
    expect(sounds.lasting).toEqual([{ id: "great_set", index: 0 }]);
    // Every rep the camera's own: the squat's form is judged on each (52b-ii), and its score is said.
    expect(within(done).getByText(/^Form score \d+$/)).toBeTruthy();
  });

  it("the camera counts 3, then I count this set myself up to my target: Set done shows no form score (the engine hunt's A2)", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    for (let n = 0; n < 7; n++) await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "One rep more" }));
    const done = await screen.findByTestId("camera-done");
    expect(within(done).getByText("10 reps")).toBeTruthy();
    expect(within(done).queryByText(/^Form score/)).toBeNull();
    // Nor "Great form.": the count is not the camera's alone (the camera hunt's B7). "Set complete." is true whenever heard.
    expect(sounds.spoken[sounds.spoken.length - 1]).toEqual({ id: "set_complete", index: 0 });
    expect(sounds.lasting).toEqual([{ id: "set_complete", index: 0 }]);
  });

  it("a tick for each rep counted, even squat jumps counted 0.4 s apart, while the green of the one before is still on (the camera hunt's B10)", async () => {
    await openTry("Squat Jump");
    await turnOn();
    await play(FAST_JUMPS);
    expect(countSays()).toBe("03 / 10");
    expect(sounds.played.filter((s) => s === "rep")).toHaveLength(3);
  });

  it("Reset set: the how-to, said as the set was first set up, is not said again (the camera hunt's B9)", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS.slice(0, 40));
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "Reset set" }));
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toHaveLength(1);
  });

  it("Reset set: the coach falls silent at once, nothing of the set thrown away said after it (the engine hunt's A4)", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS.slice(0, 40));
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const from = sounds.hushed;
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "Reset set" }));
    expect(sounds.hushed - from).toBe(1);
  });

  it("I pick up the phone after my first squat: the screen and the coach say \"Keep the phone still.\", once; I put it back and the line goes (53c)", async () => {
    await openTry();
    await turnOn();
    // A phone standing still turns a few hundred-thousandths of a radian between two answers; a hand, about a degree.
    const still = [0.00002, -0.00001, 0.00001];
    let heldFrom: number | null = null;
    let shownWhileHeld = false;
    for (const [k, e] of SQUATS.entries()) {
      const holding = heldFrom !== null && k >= heldFrom && k < heldFrom + 45;
      await act(() => {
        poseCamera.answer({ ...e, spin: holding ? [k % 2 === 0 ? 0.02 : -0.02, 0.005, 0] : still });
      });
      if (heldFrom === null && countSays() === "01 / 10") heldFrom = k + 1;
      if (heldFrom !== null && k === heldFrom + 30) {
        shownWhileHeld = screen.queryByText(STILL_WORDS) !== null;
        expect(countSays()).toBe("01 / 10");
      }
    }
    expect(shownWhileHeld).toBe(true);
    expect(sounds.spoken.filter((s) => s.id === "phone_still")).toEqual([{ id: "phone_still", index: 0 }]);
    expect(screen.queryByText(STILL_WORDS)).toBeNull();
  });

  it("I hold the phone in my hand from the start: 8 s after being told where it goes the set-up says \"Keep the phone still.\", the coach says it once, and nothing counts (53c)", async () => {
    await openTry();
    await turnOn();
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    // Nine seconds of answers, the phone in the hand all through: putting it in its place takes them a while (53l).
    const first = SQUATS[0];
    if (first === undefined) throw new Error("no video");
    for (let k = 0; k < 270; k++) {
      if (k === 235) expect(screen.queryByText(STILL_WORDS)).toBeNull();
      await act(() => {
        poseCamera.answer({ ...first, t: first.t + (k * 1000) / 30, spin: [k % 2 === 0 ? 0.02 : -0.02, 0.005, 0] });
      });
    }
    expect(screen.getByText(STILL_WORDS)).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    // The line that says where the phone stands stays under it.
    expect(screen.getByText(SET_UP_LINE)).toBeTruthy();
    expect(countSays()).toBe("00 / 10");
    expect(sounds.spoken.filter((s) => s.id === "phone_still")).toEqual([{ id: "phone_still", index: 0 }]);
  });

  it("with Sound off the coach says nothing, and no rep sounds", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    for (let n = 0; n < 6; n++) await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    await fireEvent.press(screen.getByRole("button", { name: "Sound on" }));
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await play(SQUATS);
    expect(countSays()).toBe("03 / 4");
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    await screen.findByTestId("camera-done");
    expect(sounds.spoken).toEqual([]);
    expect(sounds.played).toEqual([]);
  });

  it("the coach falls silent at once on Sound off, on Pause, on Count this set myself and when the screen closes (round one, L1)", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS.slice(0, 40));
    // Counted from here: the screen of the test before may close after this test began (an unmount is not awaited).
    await fireEvent.press(screen.getByTestId("camera-tap"));
    // The person's own Sound choice is kept on the phone: a test before may have left it off. On first, then counted.
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    const from = sounds.hushed;
    await fireEvent.press(screen.getByRole("button", { name: "Sound on" }));
    expect(sounds.hushed - from).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    expect(sounds.hushed - from).toBe(2);
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    expect(sounds.hushed - from).toBe(3);
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    await waitFor(() => { expect(sounds.hushed - from).toBe(4); });
  });

  it("after Count this set myself, answers still on their way are neither counted nor heard (the integrity pass, L1)", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    const late = poseCamera.props as unknown as { onPose: (e: { nativeEvent: PoseEvent }) => void };
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    sounds.played.length = 0;
    sounds.spoken.length = 0;
    for (const e of SQUATS) {
      await act(() => {
        late.onPose({ nativeEvent: e });
      });
    }
    expect(countSays()).toBe("00 / 10");
    expect(sounds.played).toEqual([]);
    expect(sounds.spoken).toEqual([]);
  });

  it("the set ends by itself at its target", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    await fireEvent.press(screen.getByTestId("camera-tap"));
    // From 10 to 4 the camera's 3 do not reach it; at 3 they do.
    for (let n = 0; n < 6; n++) await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    expect(screen.queryByTestId("camera-done")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    expect(within(await screen.findByTestId("camera-done")).getByText("3 reps")).toBeTruthy();
  });

  it("paused, the camera rests and counts nothing; resumed, it counts again", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    // Sound on, so that anything heard would be heard; the person's own choice is kept on the phone between tests.
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    expect(poseCamera.actives[poseCamera.actives.length - 1]).toBe(false);
    sounds.played.length = 0;
    sounds.spoken.length = 0;
    // A whole set of answers still on their way after Pause: none counted, and none heard (the integrity pass, L1).
    await play(SQUATS);
    expect(countSays()).toBe("00 / 10");
    expect(sounds.played).toEqual([]);
    expect(sounds.spoken).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    expect(poseCamera.actives[poseCamera.actives.length - 1]).toBe(true);
    // The same three squats a minute later: counted now.
    await play(SQUATS.map((e) => ({ ...e, t: e.t + 60_000 })));
    expect(countSays()).toBe("03 / 10");
  });

  // 53g (the camera hunt's B9): a paused set with its box shut showed a still picture and said nothing.
  it("paused with the box shut: the screen says Paused, with Resume, and no set-up words; Resume turns the camera on again", async () => {
    await openTry();
    await turnOn();
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    // With the box open there is one Resume, the box's own.
    expect(screen.getAllByRole("button", { name: "Resume" })).toHaveLength(1);
    expect(screen.queryByText(PAUSED_WORDS)).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    expect(screen.getByText(PAUSED_WORDS)).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    expect(screen.queryByText(SET_UP_LINE)).toBeNull();
    expect(poseCamera.actives.at(-1)).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    expect(poseCamera.actives.at(-1)).toBe(true);
    expect(screen.queryByText(PAUSED_WORDS)).toBeNull();
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
  });

  it("the set over, its result is said, never Paused (Try the camera holds the camera still once the set is over)", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 3 reps" }));
    expect(await screen.findByTestId("camera-done")).toBeTruthy();
    expect(screen.queryByText(PAUSED_WORDS)).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("Try the camera's box has no Sets or Rest: one set, no rest", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const box = within(screen.getByTestId("camera-box"));
    expect(box.queryByText("SETS")).toBeNull();
    expect(box.queryByText("REST")).toBeNull();
    expect(box.queryByRole("button", { name: "One more set" })).toBeNull();
  });

  it("Reset set starts the set again: its count, and its form score only from the reps after it", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: "Reset set" }));
    expect(countSays()).toBe("00 / 10");
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 0 reps" }));
    const done = await screen.findByTestId("camera-done");
    expect(within(done).getByText("0 reps")).toBeTruthy();
    // The three reset reps judged no form of this set.
    expect(within(done).queryByText(/^Form score/)).toBeNull();
  });
});

describe("I picked the squat and curl instead: after three of them the coach says how to squat (53n)", () => {
  // A seated man's two curls four times over, his last picture held between them.
  const over = (events: readonly PoseEvent[]): PoseEvent[] => {
    const whole = (events[events.length - 1]?.t ?? 0) - (events[0]?.t ?? 0) + 33;
    return [0, 1, 2, 3].flatMap((k) => events.map((e) => ({ ...e, t: e.t + k * whole })));
  };
  const CURLS = over(squats("curl_seated_dumbbell_1"));
  const HOW = "Feet shoulder-width apart. Push your hips back and keep your chest up.";

  it.each([true, false])("sound on: %s. How to squat is on the screen, said the same, and my curls count nothing", async (sound) => {
    await openTry();
    await turnOn();
    const press = async (name: string) => {
      await fireEvent.press(screen.getByTestId("camera-tap"));
      await fireEvent.press(screen.getByRole("button", { name }));
      await fireEvent.press(screen.getByTestId("camera-box-close"));
    };
    if (!sound) await press("Sound on");
    const shown: number[] = [];
    for (const e of CURLS) {
      await play([e]);
      const words = within(screen.getByTestId("camera-screen")).queryByText(HOW);
      if (words === null) continue;
      shown.push(e.t);
      // Its lines as tall as their letters: a height of their own cut the last one's "g" on the phone.
      expect(StyleSheet.flatten(words.props.style as object)).toHaveProperty("lineHeight", undefined);
    }
    expect(countSays()).toBe("00 / 10");
    // For as long as it takes to say, and gone again before the pictures end.
    const [first = 0, last = 0] = [shown[0], shown[shown.length - 1]];
    expect(Math.round((last - first) / 1000)).toBe(8);
    expect(last).toBeLessThan((CURLS[CURLS.length - 1]?.t ?? 0) - 500);
    // As the set is set up, and once after the three.
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toHaveLength(sound ? 2 : 0);
    // The choice is kept on the phone: on again for the tests after this one.
    if (!sound) await press("Sound off");
  });
});

// 53o, and its round one H1: he squats with no pause, is asked to hold still, does, and the voice must not go on asking under "go".
describe("squats begun before standing still", () => {
  const file = join(__dirname, "..", "..", "..", "..", "packages", "movement", "test", "movement-points", "prisoner_squat_3.bodypoints");
  const whole = decodeBodyPoints(new Uint8Array(readFileSync(file))).frames.filter((_, i) => i % 2 === 0);
  const [first] = whole;
  if (first === undefined) throw new Error("no video");
  const t0 = first.t;
  const upTo = whole.filter((f) => f.t - t0 < 5_500);
  const end = (upTo[upTo.length - 1]?.t ?? 0) + 66;
  const AT_ONCE = [...upTo, ...Array.from({ length: 30 }, (_, k) => ({ ...first, t: end + k * 66 }))].map(eventOf);

  it("asked on the screen and aloud; found, the voice is stopped before \"go\", and the words are gone", async () => {
    const { soundNative } = jest.requireMock<{ soundNative: { hush: () => void; play: (name: string) => void } }>("../../src/sound/soundNative");
    const order: string[] = [];
    await openTry();
    await turnOn();
    jest.spyOn(soundNative, "hush").mockImplementation(() => order.push("hush"));
    jest.spyOn(soundNative, "play").mockImplementation((name) => order.push(name));
    let asked = false;
    for (const e of AT_ONCE) {
      await play([e]);
      if (!asked && sounds.spoken.some((c) => c.id === "hold_still")) {
        asked = true;
        expect(screen.getByText("Hold still so the camera can find you.")).toBeTruthy();
        // The clip is being said from here on.
        sounds.speaking = true;
      }
    }
    expect(asked).toBe(true);
    expect(order).toEqual(["hush", "go"]);
    expect(screen.queryByText("Hold still so the camera can find you.")).toBeNull();
    expect(countSays()).toBe("00 / 10");
  });
});

describe("when the camera cannot count the set", () => {
  it("the camera stops: said in one line, the set goes on by hand with what it had counted", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    await act(() => {
      poseCamera.fail("model");
    });
    expect(screen.getByText(STOPPED_WORDS)).toBeTruthy();
    expect(screen.queryByTestId("pose-camera")).toBeNull();
    const box = screen.getByTestId("camera-box");
    expect(within(box).queryByRole("button", { name: "Count this set myself" })).toBeNull();
    // The box stays: nothing above it closes it.
    expect(screen.queryByTestId("camera-box-close")).toBeNull();
    await fireEvent.press(within(box).getByRole("button", { name: "One rep more" }));
    expect(countSays()).toBe("04 / 10");
  });

  it("Count this set myself: the camera goes, the count and the box stay", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    expect(screen.queryByTestId("pose-camera")).toBeNull();
    expect(screen.queryByText(STOPPED_WORDS)).toBeNull();
    expect(screen.getByTestId("camera-box")).toBeTruthy();
    expect(countSays()).toBe("03 / 10");
  });

  it("the camera turned off for the app in the phone's settings is said so, with the button that opens them", async () => {
    camera.permission = { granted: false, canAskAgain: false, status: "denied", expires: "never" };
    camera.afterAsk = camera.permission;
    const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    await openTry();
    expect(await screen.findByText("Camera access is off")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open settings" }));
    expect(settings).toHaveBeenCalled();
    expect(screen.queryByTestId("pose-camera")).toBeNull();
  });

  it("the camera turned off, then allowed in the phone's settings: back in the app, the page says so with no restart; picked again, the camera comes on (the engine hunt's A3)", async () => {
    camera.permission = { granted: false, canAskAgain: false, status: "denied", expires: "never" };
    camera.afterAsk = camera.permission;
    const heard: ((state: AppStateStatus) => void)[] = [];
    // The test setup's own stand-in, put back after: a restore would leave it with no answer for the tests after this one.
    const spy = jest.spyOn(AppState, "addEventListener");
    const setup = spy.getMockImplementation();
    spy.mockImplementation((_type, handler) => {
      heard.push(handler);
      return { remove: () => undefined };
    });
    try {
      await openTry();
      expect(await screen.findByText("Camera access is off")).toBeTruthy();
      // Allowed in the phone's settings (asked again, the phone then says yes), and back in the app.
      camera.permission = GRANTED;
      camera.afterAsk = GRANTED;
      await act(async () => {
        for (const h of heard) h("active");
        await Promise.resolve();
      });
      await waitFor(() => { expect(screen.queryByText("Camera access is off")).toBeNull(); });
      expect(screen.getByRole("button", { name: "Turn on the camera" })).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Turn on the camera" }));
      expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    } finally {
      if (setup === undefined) spy.mockRestore();
      else spy.mockImplementation(setup);
    }
  });

  it("allowed in the phone's settings while the first screen was closed: picked again, the camera comes on with no restart", async () => {
    // Told once already, then the camera taken away in the phone's settings.
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    await waitFor(() => { expect(screen.queryByTestId("camera-screen")).toBeNull(); });
    camera.permission = { granted: false, canAskAgain: false, status: "denied", expires: "never" };
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Squat"));
    expect(await screen.findByText("Camera access is off")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    // Allowed again in the settings: the next pick reads it.
    camera.permission = GRANTED;
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Squat"));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByText(FIRST_TITLE)).toBeNull();
  });

  it("Count myself on the first screen goes back, the camera never asked for", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    await openTry();
    await fireEvent.press(await screen.findByRole("button", { name: "Count myself" }));
    expect(camera.asked).toBe(0);
    expect(screen.queryByText(FIRST_TITLE)).toBeNull();
  });
});

// 53l, Kd 2026-12-17: "people need to know that so in which circumcentaces should the voice need to say it to user".
describe("somebody new to the camera is told where the phone goes, and where to stand", () => {
  /** Nobody in front of the phone, for this long. */
  const empty = (ms: number, from = 0): PoseEvent[] => Array.from({ length: Math.round(ms / 100) }, (_, k) => ({ ...(SQUATS[0] as PoseEvent), t: from + k * 100, people: [] }));
  const spokenIds = () => sounds.spoken.map((c) => c.id);

  it("the screen opens: where the phone goes; nobody seen 8 s later: step back, said and shown; seen: how to do it, and the reps count", async () => {
    await openTry();
    await turnOn();
    await play(empty(7_500));
    expect(spokenIds()).toEqual(["place_phone"]);
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    await play(empty(1_000, 7_500));
    expect(spokenIds()).toEqual(["place_phone", "step_back_whole"]);
    expect(screen.getByText("Step back until your whole body is in view.")).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
    const t0 = SQUATS[0]?.t ?? 0;
    await play(SQUATS.map((e) => ({ ...e, t: e.t - t0 + 8_500 })));
    expect(spokenIds()).toEqual(["place_phone", "step_back_whole", "how_squat", "good_form"]);
    expect(screen.queryByText("Step back until your whole body is in view.")).toBeNull();
    expect(countSays()).toBe("03 / 10");
  });

  it("the barbell curl, which has no picture yet and needs the upper body alone: told so, and nothing of a picture", async () => {
    await openTry("Barbell Curl");
    await turnOn();
    await play(empty(9_000));
    expect(spokenIds()).toEqual(["place_phone_alone", "step_back_upper"]);
    expect(screen.getByText("Step back until your upper body is in view.")).toBeTruthy();
    expect(screen.queryByText(/picture/)).toBeNull();
  });

  it("at a bench the phone is moved back, not the person", async () => {
    await openTry("Seated Dumbbell Curl");
    await turnOn();
    await play(empty(9_000));
    expect(spokenIds()).toEqual(["place_phone_alone", "phone_back_upper"]);
  });

  it("while the voice is saying something else, none of it is asked for; then it is", async () => {
    await openTry();
    await turnOn();
    sounds.speaking = true;
    await play(SQUATS.slice(0, 20));
    expect(spokenIds()).toEqual([]);
    sounds.speaking = false;
    await play(SQUATS.slice(20, 22));
    expect(spokenIds()).toEqual(["place_phone", "how_squat"]);
  });

  it("with sound off nothing is said, and the screen still says it", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(within(screen.getByTestId("camera-box")).getByRole("button", { name: /^Sound/ }));
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await play(empty(9_000));
    expect(spokenIds()).toEqual([]);
    expect(screen.getByText("Step back until your whole body is in view.")).toBeTruthy();
  });

  it("a calf raise faced straight on: the screen says to turn a little, the one line no voice says (54h's, which the screen was never drawn again for)", async () => {
    await openTry("Standing Dumbbell Calf Raise");
    await turnOn();
    await play(squats("fresh_calf_raise_dumbbell_2"));
    expect(screen.getByText(ASIDE_WORDS)).toBeTruthy();
  });
});

describe("who is offered it", () => {
  it("the first screen is shown the first time only", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Lunge"));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByText(FIRST_TITLE)).toBeNull();
    // The lunge has no picture of its own yet: there is no picture to stand like.
    expect(screen.getByText(SET_UP_WORDS_ALONE)).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS)).toBeNull();
  });

  // 54n-ii, seen on Kd's phone, its sound off: the coach alone said where the phone goes, the screen "where it can see you".
  it.each([
    ["Incline Dumbbell Chest Fly", "Place your phone in front of the bench, a few steps past your feet."],
    ["Two-Handed Kettlebell Swing", "Stand your phone a few steps away, side on to you."],
  ])("%s: the screen itself says where its phone goes, for somebody with the sound off", async (name, words) => {
    await openTry(name);
    await turnOn();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText(SET_UP_WORDS_ALONE)).toBeNull();
  });

  it("every exercise the camera counts today is offered, with its target", async () => {
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    for (const [name, target] of [
      ["Squat", "10 reps"],
      ["Kettlebell Goblet Squat", "10 reps"],
      ["Barbell Back Squat", "10 reps"],
      ["Barbell Front Squat", "10 reps"],
      ["Kettlebell Front Squat", "10 reps"],
      ["Barbell Zercher Squat", "10 reps"],
      ["PVC Front Squat", "10 reps"],
      ["Barbell Overhead Squat", "10 reps"],
      ["PVC Overhead Squat", "10 reps"],
      ["Plate Goblet Squat", "10 reps"],
      ["Smith Machine Squat", "10 reps"],
      ["Squat Jump", "10 reps"],
      ["Squat Jack", "10 reps"],
      ["Lunge", "10 reps"],
      ["Plate Forward Lunge", "10 reps"],
      ["Kettlebell Forward Lunge", "10 reps"],
      ["Barbell Forward Lunge", "10 reps"],
      ["Dumbbell Reverse Lunge", "10 reps"],
      ["Smith Machine Split Squat", "10 reps"],
      ["Dumbbell Step-Up", "10 reps"],
      ["Sit-up", "10 reps"],
      ["Weighted Sit-up", "10 reps"],
      ["Decline Sit-Up", "10 reps"],
      ["Plate Front Raise", "10 reps"],
      ["Plate Overhead Press", "10 reps"],
      ["Barbell Overhead Press", "10 reps"],
      ["Kettlebell Overhead Press", "10 reps"],
      ["Dumbbell Shoulder Press", "10 reps"],
      ["Hip Thrust", "10 reps"],
      ["Barbell Hip Thrust", "10 reps"],
      ["Dumbbell Hip Thrust", "10 reps"],
      ["Smith Machine Hip Thrust", "10 reps"],
      ["Smith Machine Standing Calf Raise", "10 reps"],
      ["Calf Raise", "10 reps"],
      ["Standing Dumbbell Calf Raise", "10 reps"],
      ["L-sit", "20 s"],
    ]) {
      expect(await screen.findByRole("button", { name: `${name ?? ""}, ${target ?? ""}` })).toBeTruthy();
    }
  });

  it("the list scrolls inside its box, so its last exercise is reached on a small phone or an opened folding one (54c)", async () => {
    await render(<App extra={extra} store={memoryStore(kept(1))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    // Thirteen exercises since 54c, fifteen since 54d: on an opened folding phone the box ended at Weighted Sit-up, with Hip
    // Thrust and the L-sit under the phone's edge and nothing to scroll.
    const list = await screen.findByTestId("try-camera-list");
    expect(list.type).toBe("RCTScrollView");
    // It shrinks to the box rather than growing to all its rows, which would put the last under the phone's edge again.
    expect(StyleSheet.flatten(list.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
    for (const name of ["Squat, 10 reps", "Weighted Sit-up, 10 reps", "Plate Overhead Press, 10 reps", "Hip Thrust, 10 reps", "L-sit, 20 s"]) expect(within(list).getByRole("button", { name })).toBeTruthy();
  });

  it("never the store's app, nor a copy built before the camera", async () => {
    await openTry("Squat", server().ask, { apiUrl: "https://api.kwazo.app" });
    expect(screen.queryByRole("button", { name: "Try the camera" })).toBeNull();
    await screen.unmount();
    poseCamera.missing = true;
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={server().ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await screen.findByText(/Exercise 1 test copy/);
    expect(screen.queryByRole("button", { name: "Try the camera" })).toBeNull();
  });
});

// Follow along (ROADMAP Stage 5 53b-ii; Kd's drawing of 2026-11-27; RULINGS 2026-08-17). The task in the person's own words:
// "the gym is busy, so I tap the clip, follow it on a timer, and say how many reps I did."
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: the camera still watching a busy room after the screen says "Camera
// off", or a count the app made up. So first: Follow along takes the camera away, and a whole set of squats the camera saw
// just before counts nothing; the count asked at the end is the timer's, never the camera's.

/** The phone's clock, held and moved by hand, and Follow along's own timer read again at once (no fake clock: it hangs the
 *  whole app's tests on GitHub). */
function heldClock() {
  let now = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => now);
  const intervals = jest.spyOn(global, "setInterval");
  AppState.currentState = "active";
  /** A second at a time, as the phone reads it (a reading that comes late, the app asleep, sounds nothing). */
  return {
    async pass(ms: number) {
      for (let left = ms; left > 0; left -= 1000) {
        now += Math.min(1000, left);
        const call = [...intervals.mock.calls].reverse().find((c) => c[1] === FOLLOW_TICK_MS);
        const tick = call?.[0];
        if (typeof tick === "function") {
          await act(() => {
            tick();
          });
        }
      }
    },
  };
}

const timerSays = (): string | undefined => screen.getByLabelText(/^(get ready|time left|paused) \d\d:\d\d$/).props.accessibilityLabel as string | undefined;
const CAMERA_BACK = `${CAMERA_OFF_WORDS}. ${CAMERA_ON_WORDS}`;

describe("Follow along (53b-ii): the worst thing first, the camera is off and counts nothing", () => {
  it("Follow along takes the camera away; squats the camera saw just before count nothing, and the count asked is the timer's", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    // A target of 3, so that the camera's three squats, were they taken, would end the camera's set.
    await fireEvent.press(screen.getByTestId("camera-tap"));
    for (let n = 0; n < 7; n++) await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    // The person's own Sound choice is kept on the phone: a test before may have left it off. On, so a sound would be heard.
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    const late = poseCamera.props as unknown as { onPose: (e: { nativeEvent: PoseEvent }) => void };
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    // The camera is gone: its view is no longer drawn, so the phone's camera is let go.
    expect(screen.queryByTestId("pose-camera")).toBeNull();
    expect(poseCamera.props).toBeNull();
    expect(screen.getByRole("button", { name: CAMERA_BACK })).toBeTruthy();
    sounds.played.length = 0;
    sounds.spoken.length = 0;
    // Answers still on their way from the camera as it went: a whole set of squats.
    for (const e of SQUATS) {
      await act(() => {
        late.onPose({ nativeEvent: e });
      });
    }
    // Not one of them heard: no rep's sound, no coach, no "Set complete." of the camera's set.
    expect(sounds.played).toEqual([]);
    expect(sounds.spoken).toEqual([]);
    expect(screen.getByTestId("follow-screen")).toBeTruthy();
    expect(screen.queryByTestId("camera-done")).toBeNull();
    expect(timerSays()).toBe("get ready 00:10");
    // 3 reps are 9 s: followed to the end, the count asked is the timer's 3, at 3 s a rep.
    await clock.pass(10_000);
    await clock.pass(9_000);
    const done = await screen.findByTestId("follow-done");
    expect(within(done).getByText(`9 s · ${ASK_REPS_WORDS}`)).toBeTruthy();
    expect(within(done).getByRole("button", { name: "Done · 3 reps" })).toBeTruthy();
    expect(screen.queryByTestId("pose-camera")).toBeNull();
  });

  it("back to the camera after answers still on their way, its set is a new one: none of them counted", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    for (let n = 0; n < 7; n++) await fireEvent.press(screen.getByRole("button", { name: "Lower the target" }));
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    const late = poseCamera.props as unknown as { onPose: (e: { nativeEvent: PoseEvent }) => void };
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    for (const e of SQUATS) {
      await act(() => {
        late.onPose({ nativeEvent: e });
      });
    }
    await fireEvent.press(screen.getByRole("button", { name: CAMERA_BACK }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByTestId("camera-done")).toBeNull();
    expect(countSays()).toBe("00 / 3");
  });

  it("back to the camera, the camera's set starts again: nothing it saw before Follow along is kept", async () => {
    await openTry();
    await turnOn();
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByRole("button", { name: CAMERA_BACK }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(screen.queryByTestId("follow-screen")).toBeNull();
    expect(countSays()).toBe("00 / 10");
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    // And the camera counts again, a minute later; the how-to, said before Follow along, is not said again (the camera
    // hunt's B9).
    await play(SQUATS.map((e) => ({ ...e, t: e.t + 60_000 })));
    expect(countSays()).toBe("03 / 10");
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toHaveLength(1);
  });

  it("Follow along before the coach had said the how-to: back to the camera, it is said then, once (the camera hunt's B9, round one)", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByRole("button", { name: CAMERA_BACK }));
    expect(await screen.findByTestId("pose-camera")).toBeTruthy();
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toEqual([]);
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    expect(sounds.spoken.filter((c) => c.id === "how_squat")).toHaveLength(1);
  });
});

describe("Follow along (53b-ii): the gym is busy, so I tap the clip, follow it on a timer, and say how many reps I did", () => {
  it("before every camera set the app says it is there, and the clip's button stays all through the set", async () => {
    await openTry();
    await turnOn();
    expect(screen.getByText(SET_UP_WORDS)).toBeTruthy();
    expect(screen.getByText(FOLLOW_LINE)).toBeTruthy();
    expect(screen.getByRole("button", { name: FOLLOW_WORDS })).toBeTruthy();
    await play(SQUATS);
    // Standing ready, the set-up's words go; the way to Follow along stays under the clip.
    expect(screen.queryByText(FOLLOW_LINE)).toBeNull();
    expect(screen.getByRole("button", { name: FOLLOW_WORDS })).toBeTruthy();
  });

  it("a press on the clip itself is Follow along too, and the clip then fills the phone", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tile"));
    expect(screen.getByTestId("follow-screen")).toBeTruthy();
    expect(screen.getByTestId("follow-picture-squat")).toBeTruthy();
    expect(screen.queryByTestId("camera-picture-squat")).toBeNull();
  });

  it("the whole set: get ready, follow, the time changed, the end, my own count, Done", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    // The person's own Sound choice is kept on the phone: a test before may have left it off.
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    sounds.spoken.length = 0;
    sounds.played.length = 0;
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    // Getting ready: 10 s, Start now, the set's time, and the coach's "Get ready."
    expect(timerSays()).toBe("get ready 00:10");
    expect(screen.getByText("Set 1 of 1 · 30 s")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start now" })).toBeTruthy();
    expect(sounds.spoken).toEqual([{ id: "get_ready", index: 0 }]);
    await clock.pass(4_000);
    expect(timerSays()).toBe("get ready 00:06");
    await clock.pass(6_000);
    expect(timerSays()).toBe("time left 00:30");
    expect(sounds.played).toEqual(["count", "count", "count", "go"]);
    expect(screen.getByText("Squat · Set 1 of 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: FOLLOW_BOX_WORDS })).toBeTruthy();
    await clock.pass(15_000);
    expect(timerSays()).toBe("time left 00:15");
    expect(sounds.spoken[sounds.spoken.length - 1]).toEqual({ id: "halfway", index: 0 });
    // Its button: the time made longer, and the timer says so at once.
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_BOX_WORDS }));
    const box = screen.getByTestId("follow-box");
    for (const name of ["Pause", "End", "Reset set", "Count this set myself", "Skip exercise", "Set done · 15 s"]) expect(within(box).getByRole("button", { name })).toBeTruthy();
    await fireEvent.press(within(box).getByRole("button", { name: "Lengthen the time" }));
    expect(timerSays()).toBe("time left 00:20");
    await fireEvent.press(screen.getByTestId("follow-box-close"));
    expect(screen.queryByTestId("follow-box")).toBeNull();
    await clock.pass(20_000);
    // The end: how long it was followed, and my own count, started from it at 3 s a rep.
    const done = await screen.findByTestId("follow-done");
    expect(within(done).getByText(`35 s · ${ASK_REPS_WORDS}`)).toBeTruthy();
    // Ended, the only thing left is my own answer: no way back to the camera that would throw it away.
    expect(screen.queryByRole("button", { name: CAMERA_BACK })).toBeNull();
    expect(sounds.spoken[sounds.spoken.length - 1]).toEqual({ id: "set_complete", index: 0 });
    // True whenever heard: never dropped for waiting behind a long line (the camera hunt's B4); nothing else is.
    expect(sounds.lasting).toEqual([{ id: "set_complete", index: 0 }]);
    await fireEvent.press(within(done).getByRole("button", { name: "One rep less" }));
    await fireEvent.press(within(done).getByRole("button", { name: "One rep less" }));
    await fireEvent.press(within(done).getByRole("button", { name: "Done · 10 reps" }));
    await waitFor(() => { expect(screen.queryByTestId("follow-screen")).toBeNull(); });
    expect(screen.getByRole("button", { name: "Try the camera" })).toBeTruthy();
  });

  it("Pause stands the timer still and says so; Reset set gets ready again; Set done ends it with the time followed", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByRole("button", { name: "Start now" }));
    await clock.pass(5_000);
    await fireEvent.press(screen.getByTestId("follow-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    expect(timerSays()).toBe("paused 00:25");
    await clock.pass(30_000);
    expect(timerSays()).toBe("paused 00:25");
    await fireEvent.press(screen.getByRole("button", { name: "Resume" }));
    await clock.pass(4_000);
    expect(timerSays()).toBe("time left 00:21");
    await fireEvent.press(screen.getByRole("button", { name: "Reset set" }));
    expect(timerSays()).toBe("get ready 00:10");
    await fireEvent.press(screen.getByRole("button", { name: "Set done · 0 s" }));
    const done = await screen.findByTestId("follow-done");
    expect(within(done).getByRole("button", { name: "Done · 0 reps" })).toBeTruthy();
  });

  it("the app sent away while following: the timer is not read and says nothing; back, it takes in the time away, silently (round one, tests)", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByRole("button", { name: "Start now" }));
    await clock.pass(5_000);
    expect(timerSays()).toBe("time left 00:25");
    sounds.spoken.length = 0;
    sounds.played.length = 0;
    try {
      // Away over the set's half and its last three seconds but one: nothing read, nothing heard.
      AppState.currentState = "background";
      await clock.pass(21_000);
      expect(timerSays()).toBe("time left 00:25");
      expect(sounds.spoken).toEqual([]);
      expect(sounds.played).toEqual([]);
    } finally {
      AppState.currentState = "active";
    }
    // Back: the first reading takes in the whole time away and sounds none of it; Halfway, passed while away, never comes.
    await clock.pass(1_000);
    expect(timerSays()).toBe("time left 00:03");
    expect(sounds.spoken).toEqual([]);
    expect(sounds.played).toEqual([]);
    await clock.pass(3_000);
    expect(await screen.findByTestId("follow-done")).toBeTruthy();
    expect(sounds.played).toEqual(["count", "count"]);
    expect(sounds.spoken).toEqual([{ id: "set_complete", index: 0 }]);
    expect(sounds.lasting).toEqual([{ id: "set_complete", index: 0 }]);
  });

  it("Sound off pressed in Follow along's own box: the coach falls silent at once and the timer makes no sound after it (round one, tests)", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const off = screen.queryByRole("button", { name: "Sound off" });
    if (off !== null) await fireEvent.press(off);
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByRole("button", { name: "Start now" }));
    await clock.pass(5_000);
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_BOX_WORDS }));
    const hushed = sounds.hushed;
    await fireEvent.press(within(screen.getByTestId("follow-box")).getByRole("button", { name: "Sound on" }));
    expect(sounds.hushed - hushed).toBe(1);
    expect(within(screen.getByTestId("follow-box")).getByRole("button", { name: "Sound off" })).toBeTruthy();
    await fireEvent.press(screen.getByTestId("follow-box-close"));
    sounds.spoken.length = 0;
    sounds.played.length = 0;
    await clock.pass(26_000);
    expect(await screen.findByTestId("follow-done")).toBeTruthy();
    expect(sounds.spoken).toEqual([]);
    expect(sounds.played).toEqual([]);
  });

  it("Count this set myself: the camera stays off, the box with the count stays open", async () => {
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByTestId("follow-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "Count this set myself" }));
    expect(screen.queryByTestId("follow-screen")).toBeNull();
    expect(screen.queryByTestId("pose-camera")).toBeNull();
    const box = screen.getByTestId("camera-box");
    await fireEvent.press(within(box).getByRole("button", { name: "One rep more" }));
    expect(countSays()).toBe("01 / 10");
  });

  it("with Sound off the timer is silent; End closes it", async () => {
    const clock = heldClock();
    await openTry();
    await turnOn();
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const on = screen.queryByRole("button", { name: "Sound on" });
    if (on !== null) await fireEvent.press(on);
    await fireEvent.press(screen.getByTestId("camera-box-close"));
    sounds.spoken.length = 0;
    sounds.played.length = 0;
    await fireEvent.press(screen.getByRole("button", { name: FOLLOW_WORDS }));
    for (let n = 0; n < 45; n++) await clock.pass(1_000);
    expect(await screen.findByTestId("follow-done")).toBeTruthy();
    expect(sounds.spoken).toEqual([]);
    expect(sounds.played).toEqual([]);
    await fireEvent.press(within(screen.getByTestId("follow-done")).getByRole("button", { name: "Done · 10 reps" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try the camera" }));
    await fireEvent.press(await screen.findByText("Squat"));
    await fireEvent.press(await screen.findByRole("button", { name: FOLLOW_WORDS }));
    await fireEvent.press(screen.getByTestId("follow-tap"));
    await fireEvent.press(screen.getByRole("button", { name: "End" }));
    await waitFor(() => { expect(screen.queryByTestId("follow-screen")).toBeNull(); });
  });

  it("an exercise with nothing to follow offers no Follow along", async () => {
    await openTry("Lunge");
    await turnOn();
    expect(screen.queryByRole("button", { name: FOLLOW_WORDS })).toBeNull();
    expect(screen.queryByText(FOLLOW_LINE)).toBeNull();
  });
});

describe("I pause, walk to the phone and back, and the camera tells me it has me again (53d; round one's L1)", () => {
  /** Her three squats, then no answer for 10 s (a Pause), 3 s of answers with nobody (she walks back), then her own last
   *  standing picture for 4 s: the camera has her again. */
  const pauseAndBack = (): PoseEvent[] => {
    const last = SQUATS[SQUATS.length - 1];
    const step = (SQUATS[1]?.t ?? 0) - (SQUATS[0]?.t ?? 0);
    if (last === undefined || step <= 0) throw new Error("no set");
    const from = last.t + 10_000;
    const nobody = Array.from({ length: Math.round(3000 / step) }, (_, k): PoseEvent => ({ ...last, t: from + k * step, people: [] }));
    const back = Array.from({ length: Math.round(4000 / step) }, (_, k): PoseEvent => ({ ...last, t: from + 3000 + k * step }));
    return [...nobody, ...back];
  };
  /** The person's own Sound choice is kept on the phone: a test before may have left it either way. */
  const soundIs = async (on: boolean) => {
    await fireEvent.press(screen.getByTestId("camera-tap"));
    const other = screen.queryByRole("button", { name: on ? "Sound off" : "Sound on" });
    if (other !== null) await fireEvent.press(other);
    expect(screen.getByRole("button", { name: on ? "Sound on" : "Sound off" })).toBeTruthy();
    await fireEvent.press(screen.getByTestId("camera-box-close"));
  };

  it("with Sound on: one short \"go\", when she stands back where she started", async () => {
    await openTry();
    await turnOn();
    await soundIs(true);
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    sounds.played.length = 0;
    await play(pauseAndBack());
    expect(sounds.played.filter((s) => s === "go")).toEqual(["go"]);
    expect(screen.queryByText("The camera can't see you.")).toBeNull();
  });

  it("with Sound off: no \"go\"", async () => {
    await openTry();
    await turnOn();
    await soundIs(false);
    await play(SQUATS);
    expect(countSays()).toBe("03 / 10");
    await play(pauseAndBack());
    expect(sounds.played).toEqual([]);
  });
});
