import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Profiler, type ComponentProps } from "react";
import { StyleSheet, Text, type TextStyle, type ViewStyle } from "react-native";
import { ASIDE_WORDS, FACE_WORDS, NO_VIEW, SETTLE_WORDS, STILL_WORDS, type LiveSet, type LiveView } from "../../src/camera/liveSet";
import type { BodyDrawing } from "../../src/camera/poseCameraNative";
import type { PoseEvent } from "../../src/camera/poseFrame";
import { BY_HAND_WORDS } from "../../src/camera/setUpGuide";
import { colours } from "../../src/look/colours";
import { CAMERA_DIGITS, CARVED } from "../../src/look/sizing";
import { CameraSet, FOLLOW_LINE, REPS_BOX_WORDS, SET_UP_LINE, SET_UP_WORDS, SET_UP_WORDS_ALONE, STOPPED_WORDS, TIME_BOX_WORDS } from "../../src/screens/camera/CameraSet";

// The camera screen's new look (ROADMAP Stage 5 53p; Kd's drawing of 2026-12-24). Kd: "there were some words and information in
// camera screen those should stay excaly same ebetything just the redisgn".
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: their good reps not counted, because the new look took the phone's chip
// from the camera. So that comes first: the screen is drawn again only when what it says changes, never with a picture.

const poseCamera = jest.requireMock<{ poseCamera: { props: { drawing: BodyDrawing } | null; answer: (e: PoseEvent) => void; reset: () => void } }>("../../src/camera/poseCameraNative").poseCamera;
const EVENT: PoseEvent = { t: 0, width: 480, height: 640, gravity: [0, 9.81, 0], turn: 0, people: [] };
const COUNTING: LiveView = { ...NO_VIEW, stage: "counting", reps: 7 };

/** A set whose camera sees exactly what each test says it does. */
class Seen {
  view: LiveView = NO_VIEW;
  placed: string | null = null;
  next = () => this.view;
  placeWords = () => this.placed;
}

type Props = ComponentProps<typeof CameraSet>;
let seen: Seen;
let drawn: number;
const nothing = () => undefined;
const props = (over: Partial<Props>): Props => ({
  live: seen as unknown as LiveSet,
  title: "Squat · Set 2 of 3",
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
  onCamera: nothing,
  onProblem: nothing,
  onTap: nothing,
  boxWords: REPS_BOX_WORDS,
  onFollow: nothing,
  onEnd: nothing,
  onResume: nothing,
  ...over,
});
const page = (over: Partial<Props>) => (
  <Profiler id="camera" onRender={() => { drawn += 1; }}>
    <CameraSet {...props(over)} />
  </Profiler>
);
const open = async (over: Partial<Props> = {}) => render(page(over));
const see = async (view: LiveView, times = 1) => {
  seen.view = view;
  for (let k = 0; k < times; k++) await act(() => { poseCamera.answer(EVENT); });
};
/** Every word on the screen from its top to its foot, as a person reads it, but for the count's own numerals. */
const words = (): string[] =>
  screen
    .getAllByText(/\S/)
    .filter((t) => t.props.testID !== "camera-count")
    .map((t) => [t.props.children].flat().join(""));
const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style as TextStyle & ViewStyle);

beforeEach(() => {
  poseCamera.reset();
  seen = new Seen();
  drawn = 0;
});

describe("the worst thing first: the look takes nothing from the counting", () => {
  it("two seconds of pictures that say nothing new draw nothing again; a rep, its green and the coach's words draw it once each", async () => {
    await open();
    await see(COUNTING);
    drawn = 0;
    await see({ ...COUNTING }, 60);
    expect(drawn).toBe(0);
    await see({ ...COUNTING, reps: 8, flash: true });
    expect(drawn).toBe(1);
    await see({ ...COUNTING, reps: 8, flash: true }, 10);
    expect(drawn).toBe(1);
    await see({ ...COUNTING, reps: 8, flash: false });
    expect(drawn).toBe(2);
    await see({ ...COUNTING, reps: 8, line: { words: "Keep your chest up.", tone: "coach" } }, 20);
    expect(drawn).toBe(3);
  });

  it("a hold's time draws it once a second, not with each picture", async () => {
    await open({ timed: true, digits: "18", of: "/ 30 s", done: 18, now: { byHand: 0, target: 30 } });
    await see({ ...COUNTING, reps: 0, heldMs: 18_000 });
    drawn = 0;
    for (let ms = 18_033; ms < 21_000; ms += 33) await see({ ...COUNTING, reps: 0, heldMs: ms });
    expect(drawn).toBe(2);
  });
});

describe("what the phone keeps drawn, so that a picture of the camera does not make it draw it again", () => {
  it("the count's row, the title and every outlined line are kept as one picture each", async () => {
    await open();
    await see({ ...COUNTING, line: { words: "Keep your chest up.", tone: "coach" } });
    for (const id of ["camera-count-row", "camera-title", "outlined-words"]) expect(screen.getByTestId(id).props.renderToHardwareTextureAndroid).toBe(true);
    await see(NO_VIEW);
    const lines = screen.getAllByTestId("outlined-words");
    expect(lines).toHaveLength(3);
    for (const said of lines) expect(said.props.renderToHardwareTextureAndroid).toBe(true);
  });
});

describe("every word is where it was, as it was", () => {
  const FOOT = ["Squat · Set 2 of 3", "Reps, weight, pause", "End"];
  it.each<[string, Partial<Props>, LiveView, string[]]>([
    ["counting, nothing to say", {}, COUNTING, ["/ 10", "Follow along", ...FOOT]],
    ["the coach", {}, { ...COUNTING, line: { words: "Keep your chest up.", tone: "coach" } }, ["/ 10", "Follow along", "Keep your chest up.", ...FOOT]],
    ["a rep that did not count", {}, { ...COUNTING, line: { words: "Go lower to count.", tone: "short" } }, ["/ 10", "Follow along", "Go lower to count.", ...FOOT]],
    ["out of view", {}, { ...COUNTING, line: { words: "Keep your whole body in view.", tone: "unseen" } }, ["/ 10", "Follow along", "Keep your whole body in view.", ...FOOT]],
    ["still not counting", {}, { ...COUNTING, line: { words: BY_HAND_WORDS, tone: "coach" } }, ["/ 10", "Follow along", "Still not counting? Tap the screen to count this set yourself.", ...FOOT]],
    ["a hold", { timed: true, digits: "18", of: "/ 30 s", boxWords: TIME_BOX_WORDS, title: "Plank · Set 1 of 3", sets: { at: 1, of: 3 } }, COUNTING, ["/ 30 s", "Follow along", "Plank · Set 1 of 3", "Time, weight, pause", "End"]],
    ["paused", { paused: true }, COUNTING, ["/ 10", "Follow along", "Paused", "Resume", ...FOOT]],
    ["the camera stopped", { stopped: "failed" }, COUNTING, ["/ 10", "Follow along", STOPPED_WORDS, ...FOOT]],
    ["Try the camera, with no End", { onEnd: undefined }, COUNTING, ["/ 10", "Follow along", "Squat · Set 2 of 3", "Reps, weight, pause"]],
    ["no clip to follow", { reference: null }, COUNTING, ["/ 10", ...FOOT]],
  ])("%s", async (_, over, view, read) => {
    await open(over);
    await see(view);
    expect(words()).toEqual(read);
  });

  it.each<[string, Partial<LiveView>, string]>([
    ["the phone's place", {}, SET_UP_WORDS],
    ["the phone is moving", { still: true }, STILL_WORDS],
    ["turn to the phone", { facing: true }, FACE_WORDS],
    ["turn a little aside", { aside: true }, ASIDE_WORDS],
    ["hold still", { settling: true }, SETTLE_WORDS],
    ["what the camera needs", { advice: "Step back so your whole body is in view." }, "Step back so your whole body is in view."],
    ["count by hand", { advice: BY_HAND_WORDS }, BY_HAND_WORDS],
  ])("setting up, %s: the words, where the phone stands, the busy room, and no title", async (_, over, said) => {
    await open();
    await see({ ...NO_VIEW, ...over });
    expect(words()).toEqual(["/ 10", "Follow along", said, SET_UP_LINE, FOLLOW_LINE, "Reps, weight, pause", "End"]);
    expect(SET_UP_LINE).toBe("Stand the phone on the floor, a bench or a shelf, 2 to 3 m away. From another angle the count may be wrong.");
  });

  it("setting up with no clip: nothing is said of a picture or a clip", async () => {
    await open({ reference: null });
    expect(words()).toEqual(["/ 10", SET_UP_WORDS_ALONE, SET_UP_LINE, "Reps, weight, pause", "End"]);
  });

  it("a screen reader hears the count once, and the coach's words once though they are drawn nine times for their outline", async () => {
    await open();
    await see({ ...COUNTING, line: { words: "Keep your chest up.", tone: "coach" } });
    expect(screen.getByLabelText("07 / 10")).toBeTruthy();
    expect(screen.getAllByText("Keep your chest up.")).toHaveLength(1);
    expect(screen.getAllByText("Keep your chest up.", { includeHiddenElements: true })).toHaveLength(9);
    // Hidden from both phones' readers, each by its own word for it: the eight copies, the lane, the dots.
    const copies = screen.getByTestId("outlined-words").children[0];
    if (copies === undefined || typeof copies === "string") throw new Error("no outline");
    for (const node of [copies, screen.getByTestId("camera-lane", { includeHiddenElements: true }), screen.getByTestId("camera-set-dots", { includeHiddenElements: true })]) {
      expect([node.props.accessibilityElementsHidden, node.props.importantForAccessibility]).toEqual([true, "no-hide-descendants"]);
    }
  });
});

describe("the look", () => {
  it("the count stands in carved numerals as tall as the lit digits were, and does not grow with the phone's text", async () => {
    await open();
    const count = screen.getByTestId("camera-count");
    expect(count.props.children).toBe("07");
    expect(count.props.allowFontScaling).toBe(false);
    const { fontFamily, fontSize, color } = styleOf("camera-count");
    expect([fontFamily, color]).toEqual(["Cinzel_800ExtraBold", colours.text]);
    expect((fontSize ?? 0) * CARVED.tall).toBeLessThanOrEqual(CAMERA_DIGITS);
  });

  it("a counted rep turns the number green for a moment, and nothing else changes; paused it is white", async () => {
    await open();
    await see(COUNTING);
    const others = () => JSON.stringify([screen.getByTestId("camera-lane", { includeHiddenElements: true }), screen.getByTestId("camera-bar"), screen.getByTestId("camera-set-dots", { includeHiddenElements: true })].map((n) => n.toJSON()));
    const before = others();
    await see({ ...COUNTING, flash: true });
    expect(styleOf("camera-count").color).toBe(colours.ledGreen);
    expect(others()).toBe(before);
    await screen.rerender(page({ paused: true }));
    expect(styleOf("camera-count").color).toBe(colours.text);
  });

  it("the torch stands at the reps done; at the target it is gone and the wreath is lit; before the first rep neither", async () => {
    const at = async (done: number) => {
      await screen.rerender(page({ done }));
      return [screen.queryByTestId("camera-torch", { includeHiddenElements: true }) !== null, screen.queryByTestId("camera-wreath-lit", { includeHiddenElements: true }) !== null];
    };
    await open();
    expect(await at(0)).toEqual([false, false]);
    expect(await at(1)).toEqual([true, false]);
    expect(await at(9)).toEqual([true, false]);
    expect(await at(10)).toEqual([false, true]);
  });

  it("the torch climbs: higher at nine than at one, a notch lit for each rep done", async () => {
    await open();
    const at = async (done: number) => {
      await screen.rerender(page({ done }));
      const down = /translate\(\S+ (\S+)\)/.exec(String(screen.getByTestId("camera-torch", { includeHiddenElements: true }).props.transform))?.[1];
      const torch = screen.getByTestId("camera-torch", { includeHiddenElements: true });
      return { down: Number(down ?? (torch.props.matrix as number[] | undefined)?.[5]), lit: screen.queryAllByTestId("notch-lit", { includeHiddenElements: true }).length };
    };
    const [one, nine] = [await at(1), await at(9)];
    expect([one.lit, nine.lit]).toEqual([1, 9]);
    // Down the screen, so less is higher.
    expect(nine.down).toBeLessThan(one.down - 100);
  });

  it("a dot for each set, in their order: done, being done, to come; a set alone has none", async () => {
    await open({ sets: { at: 3, of: 4 }, title: "Squat · Set 3 of 4" });
    await see(COUNTING);
    const dots = () => screen.queryAllByTestId(/^set-/, { includeHiddenElements: true }).map((d) => d.props.testID as string);
    expect(dots()).toEqual(["set-done", "set-done", "set-now", "set-to-come"]);
    await screen.rerender(page({ sets: { at: 1, of: 1 } }));
    expect(dots()).toEqual([]);
  });

  it("the lane ends over what is said at the foot when that is taller than usual, and is not drawn again when it is not", async () => {
    await open();
    await see(COUNTING);
    const tall = () => Number((screen.getByTestId("camera-lane", { includeHiddenElements: true }).children[0] as { props: { bbHeight?: number; height?: number } }).props.bbHeight ?? 0);
    const foot = async (height: number) => {
      await fireEvent(screen.getByTestId("camera-foot"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } });
    };
    const usual = tall();
    expect(usual).toBeGreaterThan(300);
    drawn = 0;
    await foot(120);
    expect([tall(), drawn]).toEqual([usual, 0]);
    await foot(400);
    expect(tall()).toBeLessThan(usual);
    await foot(120);
    expect(tall()).toBe(usual);
  });

  it("the box's tag is told to stay under the count and past the lane", async () => {
    await open();
    const drawing = poseCamera.props?.drawing;
    expect(drawing?.tagTop).toBeGreaterThan(CAMERA_DIGITS);
    expect(drawing?.tagLeft).toBeGreaterThanOrEqual(58);
  });

  it("the coach's words lie on the picture with no box; amber and red keep theirs, each with its mark", async () => {
    await open();
    const line = async (tone: "coach" | "short" | "unseen") => {
      await see({ ...COUNTING, line: { words: `Said ${tone}.`, tone } });
      return [styleOf("camera-line").backgroundColor, screen.queryByTestId("camera-line-mark", { includeHiddenElements: true }) !== null];
    };
    expect(await line("coach")).toEqual([undefined, false]);
    expect(await line("short")).toEqual([colours.footAmber, true]);
    expect(await line("unseen")).toEqual([colours.footRed, true]);
  });

  it("the set-up's words lie on the picture too, with no box and no fill behind them or the bar (Kd, 2026-12-23: \"it should be transparent\")", async () => {
    await open();
    for (const id of ["camera-set-up", "camera-bar"]) expect(styleOf(id).backgroundColor).toBeUndefined();
    for (const said of [SET_UP_WORDS, SET_UP_LINE, FOLLOW_LINE]) {
      expect(screen.getAllByText(said)).toHaveLength(1);
      expect(screen.getAllByText(said, { includeHiddenElements: true })).toHaveLength(9);
    }
  });

  it("the clip is ringed in orange while setting up alone, and opens Follow along by a press on it or on its tab", async () => {
    const followed = jest.fn();
    await open({ onFollow: followed });
    expect(styleOf("camera-tile-ring").borderColor).toBe(colours.orange);
    await see(COUNTING);
    expect(screen.queryByTestId("camera-tile-ring")).toBeNull();
    await fireEvent.press(screen.getByTestId("camera-tile"));
    await fireEvent.press(screen.getByRole("button", { name: "Follow along" }));
    expect(followed).toHaveBeenCalledTimes(2);
  });

  it("the bar holds the box's button and End, each doing what it did", async () => {
    const [tapped, ended] = [jest.fn(), jest.fn()];
    await open({ onTap: tapped, onEnd: ended });
    const bar = within(screen.getByTestId("camera-bar"));
    await fireEvent.press(bar.getByRole("button", { name: REPS_BOX_WORDS }));
    await fireEvent.press(bar.getByRole("button", { name: "End" }));
    expect([tapped.mock.calls.length, ended.mock.calls.length]).toEqual([1, 1]);
  });
});
