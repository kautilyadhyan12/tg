import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Dimensions, StyleSheet, Text, type TextStyle, type ViewStyle } from "react-native";
import { WAY_HELD_MS } from "../../src/camera/phoneWay";
import { NO_VIEW, type LiveSet, type LiveView } from "../../src/camera/liveSet";
import type { BodyDrawing } from "../../src/camera/poseCameraNative";
import type { PoseEvent } from "../../src/camera/poseFrame";
import { startTry } from "../../src/camera/trySet";
import { CAMERA_SIDE } from "../../src/look/sizing";
import { CameraBox } from "../../src/screens/camera/CameraBox";
import { CameraSet, FOLLOW_LINE, REPS_BOX_WORDS, SET_UP_LINE, SET_UP_WORDS } from "../../src/screens/camera/CameraSet";
import { TURN_WAIT_MS } from "../../src/screens/camera/useCameraWay";

// The camera screen turned with the phone (ROADMAP Stage 5 53q-i; Kd's drawing of 2026-12-30): upright, or the wide way on a phone
// laid on its side, with everything the upright screen has.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: their proper reps not counted once the phone is turned. What the camera counts
// both ways is cameraTurned.test.ts's; here, that a phone standing in a set never turns the screen under it, and that the camera
// always starts.

const poseCamera = jest.requireMock<{ poseCamera: { props: { active: boolean; drawing: BodyDrawing } | null; actives: boolean[]; answer: (e: PoseEvent) => void; reset: () => void } }>("../../src/camera/poseCameraNative").poseCamera;
const screenTurn = jest.requireMock<{ screenTurn: { missing: boolean; asked: string[]; heard: number; tilt: (gravity: unknown) => void; reset: () => void } }>("../../src/camera/screenTurnNative").screenTurn;

const EVENT: PoseEvent = { t: 0, width: 480, height: 640, gravity: [0, 9.81, 0], turn: 0, people: [] };
const COUNTING: LiveView = { ...NO_VIEW, stage: "counting", reps: 7 };
const UP = [0, 9.7, 1.5];
const LEFT = [9.7, 0, 1.5];
const RIGHT = [-9.7, 0, 1.5];

/** A set whose camera sees what each test says, and that says whether the screen may turn. */
class Seen {
  view: LiveView = NO_VIEW;
  mayTurn = true;
  next = () => this.view;
  placeWords = () => null;
}

let seen: Seen;
const nothing = () => undefined;
const props = (over: Partial<ComponentProps<typeof CameraSet>> = {}): ComponentProps<typeof CameraSet> => ({
  live: seen as unknown as LiveSet,
  title: "Dumbbell Hip Thrust · Set 2 of 3",
  sets: { at: 2, of: 3 },
  digits: "07",
  of: "/ 10",
  done: 7,
  timed: false,
  paused: false,
  sound: false,
  now: { byHand: 0, target: 10 },
  stopped: null,
  reference: <Text testID="clip"> </Text>,
  shape: { width: 1280, height: 720 },
  onCamera: nothing,
  onProblem: nothing,
  onTap: nothing,
  boxWords: REPS_BOX_WORDS,
  onFollow: nothing,
  onEnd: nothing,
  onResume: nothing,
  ...over,
});
const see = async (view: LiveView) => {
  seen.view = view;
  await act(() => {
    poseCamera.answer(EVENT);
  });
};
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style as TextStyle & ViewStyle);
const wordsStyle = (words: string | RegExp) => StyleSheet.flatten(screen.getAllByText(words).at(-1)?.props.style as TextStyle);

const was = { window: Dimensions.get("window"), screen: Dimensions.get("screen") };
/** Kd's phone in its own points (1080x2400 at 400 dots an inch), upright and on its side. */
const PHONE = { width: 432, height: 960 };
const SIDE = { width: 960, height: 432 };
const show = async (size: { width: number; height: number }) => {
  await act(() => {
    Dimensions.set({ window: { ...was.window, ...size, fontScale: 1 }, screen: { ...was.screen, ...size, fontScale: 1 } });
  });
};

let clock = 1_000_000;
/** The phone read held one way for `ms`, a reading every 120 ms. */
const held = async (gravity: unknown, ms = 0) => {
  for (let at = 0; at <= ms; at += 120) {
    clock += 120;
    await act(() => {
      screenTurn.tilt(gravity);
    });
  }
};

beforeEach(async () => {
  poseCamera.reset();
  screenTurn.reset();
  screenTurn.missing = false;
  seen = new Seen();
  jest.useFakeTimers({ doNotFake: ["queueMicrotask", "setImmediate", "nextTick", "performance", "Date"] });
  jest.spyOn(Date, "now").mockImplementation(() => clock);
  await show(PHONE);
});
afterEach(async () => {
  await cleanup();
  await act(() => {
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
  await act(() => {
    Dimensions.set(was);
  });
});

describe("the worst thing first: a set under way is never turned by a phone that stands, and the camera always starts", () => {
  it("while the set counts and the phone stands, no reading turns the screen; once the phone itself moves, it follows", async () => {
    await render(<CameraSet {...props()} />);
    await held(UP);
    await see(COUNTING);
    seen.mayTurn = false;
    await held(LEFT, 3000);
    expect(screenTurn.asked).toEqual([]);
    expect(poseCamera.props?.active).toBe(true);
    seen.mayTurn = true;
    await held(LEFT, WAY_HELD_MS + 120);
    expect(screenTurn.asked).toEqual(["left"]);
  });

  it("paused, the phone in the hand turns the screen, whatever the set last said", async () => {
    const view = await render(<CameraSet {...props()} />);
    await held(UP);
    seen.mayTurn = false;
    await view.rerender(<CameraSet {...props({ paused: true })} />);
    await held(RIGHT, WAY_HELD_MS + 120);
    expect(screenTurn.asked).toEqual(["right"]);
  });

  it("stood upright: the camera starts at the phone's first reading, and nothing is turned", async () => {
    await render(<CameraSet {...props()} />);
    expect(poseCamera.props?.active).toBe(false);
    await held(UP);
    expect(poseCamera.props?.active).toBe(true);
    expect(screenTurn.asked).toEqual([]);
  });

  it("laid on its side as the set opens: turned at the first reading, and the camera started once, when the screen is the wide one", async () => {
    await render(<CameraSet {...props()} />);
    await held(LEFT);
    expect(screenTurn.asked).toEqual(["left"]);
    expect(poseCamera.actives).not.toContain(true);
    await show(SIDE);
    expect(poseCamera.props?.active).toBe(true);
  });

  it("a phone that says nothing, or whose screen will not turn, starts the camera all the same", async () => {
    await render(<CameraSet {...props()} />);
    await act(() => {
      jest.advanceTimersByTime(TURN_WAIT_MS - 1);
    });
    expect(poseCamera.props?.active).toBe(false);
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(poseCamera.props?.active).toBe(true);
    // Turned in a share of split screen, which stays as it is.
    await held(LEFT);
    expect(poseCamera.props?.active).toBe(true);
  });

  it("a copy of the app without the phone's own code, and a big screen, which turns by itself: the camera starts at once and nothing is asked", async () => {
    screenTurn.missing = true;
    const view = await render(<CameraSet {...props()} />);
    expect(poseCamera.actives).toEqual([true]);
    await view.unmount();
    screenTurn.missing = false;
    poseCamera.reset();
    await show({ width: 690, height: 829 });
    await render(<CameraSet {...props()} />);
    expect(poseCamera.actives).toEqual([true]);
    expect(screenTurn.heard).toBe(0);
    expect(screenTurn.asked).toEqual([]);
  });
});

describe("the rest of the app stays upright", () => {
  it("the camera screen gone, the app is shown upright again and nobody listens to the phone", async () => {
    const view = await render(<CameraSet {...props()} />);
    await held(RIGHT);
    expect(screenTurn.heard).toBe(1);
    await view.unmount();
    await act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(screenTurn.asked).toEqual(["right", "upright"]);
    expect(screenTurn.heard).toBe(0);
  });

  it("the next set in the place of the one before, with no rest: never turned upright between the two", async () => {
    const view = await render(<CameraSet key="one" {...props()} />);
    await held(LEFT);
    await show(SIDE);
    await view.rerender(<CameraSet key="two" {...props()} />);
    await act(() => {
      jest.runOnlyPendingTimers();
    });
    await held(LEFT);
    expect(screenTurn.asked).toEqual(["left"]);
    expect(poseCamera.props?.active).toBe(true);
  });
});

/** Every word a person reads on the screen, however it is laid. */
const words = (): string[] =>
  screen
    .getAllByText(/\S/)
    .map((t) => [t.props.children].flat().join("").replace("\n", " · "))
    .sort();

describe("the wide screen has everything the upright one has", () => {
  const VIEWS: readonly (readonly [string, LiveView, Partial<ComponentProps<typeof CameraSet>>])[] = [
    ["setting up", NO_VIEW, {}],
    ["counting", COUNTING, {}],
    ["the coach's line", { ...COUNTING, line: { words: "Good form. Keep it up.", tone: "coach" } }, {}],
    ["the red line", { ...COUNTING, line: { words: "Keep your whole body in view.", tone: "unseen" } }, {}],
    ["the amber line", { ...COUNTING, line: { words: "Go lower to count.", tone: "short" } }, {}],
    ["paused", COUNTING, { paused: true }],
    ["the camera stopped", COUNTING, { stopped: "failed" }],
    ["an exercise with no clip yet", COUNTING, { reference: null, shape: null }],
    ["Try the camera, with no End", COUNTING, { onEnd: undefined }],
  ];
  it.each(VIEWS)("%s: the same words, and the same buttons", async (_, view, over) => {
    const read = async (size: { width: number; height: number }) => {
      poseCamera.reset();
      screenTurn.reset();
      await show(size);
      const drawn = await render(<CameraSet {...props({ ...over, paused: false })} />);
      if (over.stopped === undefined || over.stopped === null) await see(view);
      if (over.paused === true) await drawn.rerender(<CameraSet {...props(over)} />);
      const out = { words: words(), buttons: screen.getAllByRole("button").map((b) => String(b.props.accessibilityLabel)).sort() };
      await drawn.unmount();
      return out;
    };
    const upright = await read(PHONE);
    const wide = await read(SIDE);
    // As Kd's drawing has it: the set's name stands under the clip all through, while it sets up too.
    if (view.stage === "setUp") upright.words = [...upright.words, "Dumbbell Hip Thrust · Set 2 of 3"].sort();
    expect(wide).toEqual(upright);
    expect(upright.words.length).toBeGreaterThan(3);
    await render(<CameraSet {...props()} />);
  });

  it("the words are smaller than upright (Kd: \"other wise it looks to be covering everything\"), never under 14", async () => {
    await show(SIDE);
    await render(<CameraSet {...props()} />);
    await held(LEFT);
    expect(wordsStyle(SET_UP_WORDS).fontSize).toBe(19);
    expect(wordsStyle(SET_UP_LINE).fontSize).toBe(14);
    expect(wordsStyle(FOLLOW_LINE).fontSize).toBe(14);
    await see({ ...COUNTING, line: { words: "Good form. Keep it up.", tone: "coach" } });
    expect(wordsStyle("Good form. Keep it up.").fontSize).toBe(24);
    await see({ ...COUNTING, line: { words: "Keep your whole body in view.", tone: "unseen" } });
    expect(wordsStyle("Keep your whole body in view.").fontSize).toBe(22);
    expect(wordsStyle(/^Dumbbell Hip Thrust/).fontSize).toBe(14);
  });

  it("the count and the clip at the two sides, the foot between them; the body's tag beside the count", async () => {
    await show(SIDE);
    await render(<CameraSet {...props()} />);
    await held(LEFT);
    const foot = style("camera-foot");
    // As much room at both sides, so that the words stand in the middle of the phone.
    expect(foot.left).toBe(foot.right);
    expect(foot.left).toBeGreaterThanOrEqual(CAMERA_SIDE.beside);
    expect(style("camera-tile")).toMatchObject({ width: 166, height: 94 });
    expect(style("camera-count-row").flexDirection).toBe("column");
    // The set's dots under its name, however short the name is.
    expect(style("camera-title").flexDirection).toBe("column");
    expect(poseCamera.props?.drawing.tagLeft).toBe(foot.left);
    // 14 from the side and its own width: the clip ends before the foot begins.
    expect(166 + 14).toBeLessThanOrEqual(Number(foot.right));
  });

  it("a tall clip keeps its own shape, so its head and feet are not cut", async () => {
    await show(SIDE);
    await render(<CameraSet {...props({ shape: { width: 720, height: 1280 } })} />);
    await held(LEFT);
    const tile = style("camera-tile");
    expect(Number(tile.width) / Number(tile.height)).toBeCloseTo(720 / 1280, 2);
  });
});

describe("the set's box on a phone on its side", () => {
  const box = () => (
    <CameraBox
      set={startTry("reps", 10)}
      units="metric"
      sound={{ on: true, flip: nothing }}
      press={nothing}
      plan={{ sets: 3, restSeconds: 60, can: () => true, press: nothing }}
      byHand={false}
      onClose={nothing}
      onByHand={nothing}
      onEnd={nothing}
      onSkip={nothing}
    />
  );
  it("the same rows and the same buttons as upright, the rows beside what acts", async () => {
    const buttons = () => screen.getAllByRole("button").map((b) => String(b.props.accessibilityLabel));
    const upright = await render(box());
    const before = buttons();
    expect(screen.queryByTestId("camera-box-beside")).toBeNull();
    await upright.unmount();
    await show(SIDE);
    await render(box());
    expect(buttons()).toEqual(before);
    const beside = within(screen.getByTestId("camera-box-beside"));
    for (const label of ["REPS", "TARGET", "WEIGHT", "SETS", "REST"]) expect(beside.getByText(label)).toBeTruthy();
    for (const label of ["One rep more", "Set done · 0 reps", "Pause", "Sound on", "End", "Reset set", "Count this set myself", "Skip exercise"]) expect(beside.getByLabelText(label)).toBeTruthy();
    await fireEvent.press(beside.getByLabelText("Pause"));
  });
});
