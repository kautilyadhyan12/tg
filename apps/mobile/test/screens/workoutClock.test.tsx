import { act, render } from "@testing-library/react-native";
import { AppState, Text } from "react-native";
import type { RunExercise, WorkoutRun } from "@app/shared";
import { press, startRun } from "../../src/library/workoutRun";
import { placeKey, WorkoutClock } from "../../src/screens/workout/WorkoutLayer";

// What the pages under a workout draw (53g; the camera hunt's A4 and D4): a rep counted draws none of them again, and My
// Workout's clock rests while the app is away, as the workout's own clock does.

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const curl: RunExercise = { exercise: "barbell_curl", name: "Barbell Curl", kind: "strength", measuredIn: "reps", barbell: true, sets: [{ target: 10, weightGrams: null, restSeconds: 60 }, { target: 10, weightGrams: null, restSeconds: 60 }] };

function begun(): WorkoutRun {
  const run = startRun({ workoutId: "55555555-5555-4555-8555-555555555555", name: "Arms", now: T0, timeZone: "UTC", exercises: [curl] });
  if (run === null) throw new Error("no run");
  return run;
}
const pressed = (run: WorkoutRun, p: Parameters<typeof press>[1], at: number): WorkoutRun => {
  const out = press(run, p, T0 + at);
  if (out.kind !== "on") throw new Error("gone");
  return out.run;
};

describe("the pages' copy of the workout", () => {
  it("a rep counted changes nothing the pages show; a set done does", () => {
    const run = begun();
    const rep = pressed(run, { kind: "count", by: 1 }, 1000);
    expect(rep.count).toBe(1);
    expect(placeKey(rep)).toBe(placeKey(run));
    expect(placeKey(pressed(rep, { kind: "main" }, 2000))).not.toBe(placeKey(run));
  });
});

describe("My Workout's clock (WorkoutClock)", () => {
  const was = Object.getOwnPropertyDescriptor(AppState, "currentState");
  afterEach(() => {
    if (was !== undefined) Object.defineProperty(AppState, "currentState", was);
    jest.restoreAllMocks();
  });
  const away = (state: string) => {
    Object.defineProperty(AppState, "currentState", { value: state, configurable: true, writable: true });
  };

  it("does not move while the app is away; back in front, the next tick shows the whole time", async () => {
    away("active");
    const clock = jest.spyOn(Date, "now").mockReturnValue(T0 + 1000);
    const every = jest.spyOn(globalThis, "setInterval");
    const drawn: number[] = [];
    const view = await render(
      <WorkoutClock run={begun()}>
        {(ms) => {
          drawn.push(ms);
          return <Text>{String(ms)}</Text>;
        }}
      </WorkoutClock>,
    );
    const tick = every.mock.calls.find(([, ms]) => ms === 250)?.[0];
    if (typeof tick !== "function") throw new Error("no clock");
    expect(drawn.at(-1)).toBe(1000);
    const before = drawn.length;
    away("background");
    clock.mockReturnValue(T0 + 61_000);
    await act(() => {
      tick();
    });
    expect(drawn.length).toBe(before);
    away("active");
    await act(() => {
      tick();
    });
    expect(drawn.at(-1)).toBe(61_000);
    await view.unmount();
  });
});
