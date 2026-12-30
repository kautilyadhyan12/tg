import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Dimensions, StyleSheet, Text, type ViewStyle } from "react-native";
import type { RunExercise, WorkoutRun } from "@app/shared";
import { followPress, startFollow, type Follow } from "../../src/camera/followAlong";
import { exercisePicture } from "../../src/library/pictures";
import { press, startRun, type Press } from "../../src/library/workoutRun";
import { BESIDE_CLIP, besideClip } from "../../src/look/sizing";
import { FollowAlong, FollowBox, FollowDone } from "../../src/screens/camera/FollowAlong";
import { CameraRest } from "../../src/screens/workout/WorkoutCamera";

// Follow along and the rest between two sets, turned with the phone as the camera's own screen is (ROADMAP Stage 5 53q-ii; Kd, 2026-12-30:
// "in whatevr the way they keep the mibile thngs should work properly"; his drawings of that day). Upright they are as they were.
//
// THE WORST THING HERE: a member two metres from a phone on its side who cannot read the time, or has lost a button the upright screen has.

// The clip itself, whole both ways, is played in workoutCamera.test.tsx, where the Library and a signed-in person are.
jest.mock("../../src/screens/camera/Reference", () => ({ useReference: jest.fn(() => () => null) }));
const playing = jest.requireMock<{ useReference: jest.Mock }>("../../src/screens/camera/Reference").useReference;
const screenTurn = jest.requireMock<{ screenTurn: { missing: boolean; asked: string[]; heard: number; tilt: (gravity: unknown) => void; reset: () => void } }>("../../src/camera/screenTurnNative").screenTurn;
const UP = [0, 9.7, 1.5];
const LEFT = [9.7, 0, 1.5];

const was = { window: Dimensions.get("window"), screen: Dimensions.get("screen") };
/** Kd's phone in its own points, upright and on its side; and a small phone. */
const PHONE = { width: 432, height: 960 };
const SIDE = { width: 960, height: 432 };
const SMALL_SIDE = { width: 760, height: 360 };
const show = async (size: { width: number; height: number }) => {
  await act(() => {
    Dimensions.set({ window: { ...was.window, ...size, fontScale: 1 }, screen: { ...was.screen, ...size, fontScale: 1 } });
  });
};
const tilt = async (gravity: unknown) => {
  await act(() => {
    screenTurn.tilt(gravity);
  });
};
const nothing = () => undefined;
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style as ViewStyle);
const buttons = () => screen.getAllByRole("button").map((b) => String(b.props.accessibilityLabel)).sort();
const words = () => screen.getAllByText(/\S/).map((t) => [t.props.children].flat().join(""));

beforeEach(async () => {
  screenTurn.reset();
  screenTurn.missing = false;
  await show(PHONE);
});
afterEach(async () => {
  await cleanup();
  // A screen that has gone turns the phone back a moment later: in its own test, never in the next.
  await act(async () => {
    Dimensions.set(was);
    await new Promise((r) => setTimeout(r, 5));
  });
});

/** What a screen says and offers, upright and on its side. */
async function bothWays(ui: ReactElement, side = SIDE) {
  const read = async (size: { width: number; height: number }) => {
    await show(size);
    const drawn = await render(ui);
    const out = { words: words(), buttons: buttons() };
    await drawn.unmount();
    return out;
  };
  return { upright: await read(PHONE), wide: await read(side) };
}

const sound = { on: true, flip: nothing };
const T0 = 1_000_000;
const following = (over: Partial<Follow> = {}): Follow => ({ ...followPress(startFollow("reps", 10, T0), { kind: "start" }, T0), ...over });
const follow = (state: Follow, more: { children?: ReactElement } = {}) => (
  <FollowAlong follow={state} name="Kettlebell Front Squat" setWords="Set 1 of 3" reference={<Text testID="clip"> </Text>} press={nothing} onTap={nothing} onCamera={nothing} onEnd={nothing} {...more} />
);

describe("Follow along with the phone on its side", () => {
  it.each([
    ["getting ready", startFollow("reps", 10, T0)],
    ["following", following()],
    ["paused", following({ paused: true })],
    ["a hold", startFollow("time", 30, T0)],
  ] as const)("%s: every word and every button it has upright", async (_, state) => {
    const { upright, wide } = await bothWays(follow(state));
    expect(wide.buttons).toEqual(upright.buttons);
    // Upright, the name and the set stand in one line while the clip is followed.
    const said = (all: readonly string[]) => all.flatMap((w) => w.split(" · ")).sort();
    expect(said(wide.words)).toEqual(said(upright.words));
    expect(upright.words.length).toBeGreaterThan(4);
  });

  it("the time bigger than upright's share of the phone, the clip beside it from the phone's top to its foot, nothing over it", async () => {
    await show(SIDE);
    await render(follow(following()));
    expect(style("follow-panel").width).toBe(BESIDE_CLIP.panel);
    expect(style("follow-clip")).toMatchObject({ flex: 1 });
    expect(within(screen.getByTestId("follow-clip")).getByTestId("clip")).toBeTruthy();
    expect(within(screen.getByTestId("follow-clip")).queryAllByRole("button")).toEqual([]);
    expect(besideClip(SIDE).digits).toBeGreaterThan(80);
  });

  // Seen on Kd's phone (2026-12-30): at his text size End fell under the box's button and touched the phone's bottom edge.
  it("the button and End are one line at the column's foot, their words smaller before either is cut or pushed under", async () => {
    await show(SIDE);
    await render(follow(following()));
    expect(style("box-foot")).toMatchObject({ flexDirection: "row" });
    expect(style("box-foot").flexWrap).toBeUndefined();
    expect(style("box-button").flexShrink).toBe(1);
    expect(screen.getByText("Time, weight, pause").props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
  });

  it("Start now stands beside the camera's button, which stays in its place once the set has started", async () => {
    await show(SIDE);
    const drawn = await render(follow(startFollow("reps", 10, T0)));
    const row = () => within(screen.getByTestId("follow-column-row"));
    expect(row().getAllByRole("button").map((b) => String(b.props.accessibilityLabel))).toEqual(["Camera off. Tap to turn on", "Start now"]);
    await drawn.rerender(follow(following()));
    expect(row().getAllByRole("button").map((b) => String(b.props.accessibilityLabel))).toEqual(["Camera off. Tap to turn on"]);
  });

  it("a tap anywhere opens its box, whose rows and buttons are upright's, the rows beside what acts", async () => {
    const tapped = jest.fn();
    await show(SIDE);
    await render(<FollowAlong follow={following()} name="Squat" setWords="Set 1 of 3" reference={null} press={nothing} onTap={tapped} onCamera={nothing} />);
    await fireEvent.press(screen.getByTestId("follow-tap"));
    expect(tapped).toHaveBeenCalledTimes(1);
    const box = <FollowBox follow={following()} weightGrams={null} units="metric" sound={sound} press={nothing} onWeight={nothing} plan={{ sets: 3, restSeconds: 60, can: () => true, press: nothing }} onClose={nothing} onByHand={nothing} onEnd={nothing} onSkip={nothing} />;
    await cleanup();
    const { upright, wide } = await bothWays(box);
    expect(wide).toEqual(upright);
    await show(SIDE);
    await render(box);
    const beside = within(screen.getByTestId("follow-box-beside"));
    for (const label of ["TIME", "WEIGHT", "SETS", "REST"]) expect(beside.getByText(label)).toBeTruthy();
    for (const label of ["Pause", "End", "Reset set", "Count this set myself", "Skip exercise"]) expect(beside.getByLabelText(label)).toBeTruthy();
  });

  it("the set over, how many reps is asked the same", async () => {
    const done = followPress(following(), { kind: "done" }, T0 + 20_000);
    const { upright, wide } = await bothWays(follow(done, { children: <FollowDone follow={done} press={nothing} onDone={nothing} /> }));
    expect(wide.buttons).toEqual(upright.buttons);
    expect(wide.words).toContain("Set done");
  });
});

const squat = (n: number): RunExercise => ({ exercise: "squat", name: "Squat", kind: "strength", measuredIn: "reps", barbell: false, camera: true, sets: Array.from({ length: n }, () => ({ target: 10, weightGrams: null, restSeconds: 60 })) });
const pressed = (run: WorkoutRun, p: Press, now: number): WorkoutRun => {
  const after = press(run, p, now);
  if (after.kind !== "on") throw new Error(`the workout ended at ${p.kind}`);
  return after.run;
};
/** A workout in the rest after its first squat set, the camera its way of counting, `by` the presses that did the set. */
function resting(...by: readonly Press[]): WorkoutRun {
  let run = startRun({ workoutId: "3f0e4a52-6f5e-4bb8-9d0f-0a6c7f1e2d3c", name: "Legs", now: T0, timeZone: "UTC", exercises: [squat(3)] });
  if (run === null) throw new Error("no workout");
  let now = T0;
  for (const p of [{ kind: "way", way: "camera" } as const, ...by]) {
    now += 1000;
    run = pressed(run, p, now);
  }
  if (run.phase !== "rest") throw new Error(`not in a rest: ${run.phase}`);
  return run;
}
const rest = (run: WorkoutRun) => {
  const last = run.done[run.done.length - 1];
  if (last === undefined) throw new Error("no set done");
  return <CameraRest run={run} last={last} units="metric" sound={sound} press={nothing} onEnd={nothing} onPutAway={nothing} />;
};

describe("the rest with the phone on its side", () => {
  const FOLLOWED = [{ kind: "follow" }, { kind: "followed", done: 8 }] as const;

  it.each([
    ["Kd's phone", SIDE],
    ["a small phone", SMALL_SIDE],
  ] as const)("%s: every word and every button the rest after a camera set has upright, and Put workout away", async (_, size) => {
    // What it has beside the workout's own page, in whose place it is after a set followed or counted by hand: workoutCamera.test.tsx.
    const run = resting(...FOLLOWED);
    const { upright, wide } = await bothWays(rest(run), size);
    expect(wide.buttons).toEqual([...upright.buttons, "Put workout away"].sort());
    expect([...wide.words].sort()).toEqual([...upright.words].sort());
    expect(wide.words).toEqual(expect.arrayContaining(["REST", "Set 1 complete", "Camera off", "Set 2 of 3 · 10 reps", "Skip rest"]));
  });

  it("before an exercise the camera does not count, that one is shown all the same: its Library clip, or the workout's own picture of it", async () => {
    const plank: RunExercise = { exercise: "plank", name: "Plank", kind: "strength", measuredIn: "time", barbell: false, sets: [{ target: 30, weightGrams: null, restSeconds: 60 }] };
    const run = resting(...FOLLOWED);
    const last: WorkoutRun = { ...run, exercises: [squat(1), plank], ex: 1, set: 0, way: "hand", follow: undefined };
    await render(rest(last));
    expect(screen.getByText(/^Plank · /)).toBeTruthy();
    expect(playing).toHaveBeenLastCalledWith({ key: "plank", libraryId: "plank", picture: exercisePicture("plank", "strength") });
  });

  it("the camera not on yet in this workout: it starts when the rest ends, not again", async () => {
    const run = resting(...FOLLOWED);
    const byHand: WorkoutRun = { ...run, follow: undefined };
    await render(rest(byHand));
    expect(screen.getByText("The camera starts when the rest ends.")).toBeTruthy();
    const seen: WorkoutRun = { ...byHand, done: byHand.done.map((d) => ({ ...d, counted: "camera" as const })) };
    await cleanup();
    await render(rest(seen));
    expect(screen.getByText("The camera starts again when the rest ends.")).toBeTruthy();
  });

  it("paused, it says so and offers Resume, both ways", async () => {
    const run = pressed(resting(...FOLLOWED), { kind: "pause" }, T0 + 5_000);
    const { upright, wide } = await bothWays(rest(run));
    expect([...wide.words].sort()).toEqual([...upright.words].sort());
    expect(wide.words).toContain("PAUSED");
  });

  it("as drawn: the time and the set at the left, the clip, what comes next and the buttons beside them", async () => {
    await show(SIDE);
    await render(rest(resting(...FOLLOWED)));
    expect(screen.getByTestId("camera-rest-side")).toBeTruthy();
    expect(style("camera-rest-side").flexDirection).toBe("row");
    expect(style("camera-rest-clip")).toMatchObject({ flex: 1, overflow: "hidden" });
    await fireEvent.press(screen.getByRole("button", { name: "Rest, reps, pause" }));
    expect(screen.getByTestId("rest-box")).toBeTruthy();
  });
});

describe("they turn with the phone, at any moment", () => {
  it.each([
    ["Follow along", () => follow(following())],
    ["the rest", () => rest(resting({ kind: "follow" }, { kind: "followed", done: 8 }))],
  ] as const)("%s: laid on its side, and upright again once it is gone", async (_, ui) => {
    const drawn = await render(ui());
    await tilt(LEFT);
    expect(screenTurn.asked).toEqual(["left"]);
    await drawn.unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(screenTurn.asked).toEqual(["left", "upright"]);
    expect(screenTurn.heard).toBe(0);
  });

  it("the rest in the place of the set before, and the set after it: never turned upright between them", async () => {
    const run = resting({ kind: "follow" }, { kind: "followed", done: 8 });
    const drawn = await render(<>{[<FollowAlong key="one" follow={following()} name="Squat" setWords="Set 1 of 3" reference={null} press={nothing} onTap={nothing} onCamera={nothing} />]}</>);
    await tilt(LEFT);
    await show(SIDE);
    await drawn.rerender(rest(run));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    await tilt(LEFT);
    await drawn.rerender(follow(following()));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(screenTurn.asked).toEqual(["left"]);
  });

  it("standing upright, nothing is turned", async () => {
    await render(follow(following()));
    await tilt(UP);
    expect(screenTurn.asked).toEqual([]);
  });
});
