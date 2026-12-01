import { useEffect } from "react";
import { render, waitFor } from "@testing-library/react-native";
import type { RunExercise, WorkoutRun } from "@app/shared";
import { cameraSetOf, press, startRun, type Press } from "../../src/library/workoutRun";
import type { TextStore } from "../../src/screens/food/outbox";
import { useWorkoutLayer, WorkoutLayerProvider, type WorkoutFiles } from "../../src/screens/workout/WorkoutLayer";

// 53g, brief 1's rule 2 (round one's test gap): the camera's kept counter lives exactly as long as the workout's store. A store
// read again from the file while an old counter was still kept would take that counter's whole count a second time (3 reps,
// then the old counter's next word of 4 taken whole: 7). The app remounts the layer for another person today; this holds the
// layer open while the person changes, so the rule stands by itself.

type Person = { kind: "in"; user: { id: string; units: string } };
const RAVI: Person = { kind: "in", user: { id: "ravi", units: "metric" } };
const ASHA: Person = { kind: "in", user: { id: "asha", units: "metric" } };
let mockNow: Person = RAVI;
const mockSession = { signedIn: () => Promise.resolve({ kind: "no_answer" }) };
const mockKeeps: unknown[] = [];

jest.mock("../../src/session/SessionProvider", () => ({
  useSession: () => ({ session: mockSession, state: mockNow }),
}));
// The workout's screen, standing in: what matters here is the camera's kept counter it is handed.
jest.mock("../../src/screens/workout/WorkoutScreen", () => ({
  WorkoutScreen: (props: { keep: unknown }) => {
    mockKeeps.push(props.keep);
    return null;
  },
}));

const disk = new Map<string, string>();
const fileOf = (name: string): TextStore => ({
  read: () => Promise.resolve(disk.get(name) ?? null),
  write: (text: string) => {
    disk.set(name, text);
    return Promise.resolve();
  },
});
const FILES: WorkoutFiles = {
  run: (id) => fileOf(`run-${id}`),
  waiting: (id) => fileOf(`waiting-${id}`),
  effort: (id) => fileOf(`effort-${id}`),
  savedCopy: (id) => fileOf(`saved-${id}`),
  savedWaiting: (id) => fileOf(`saved-waiting-${id}`),
};

/** Ravi's workout as the phone keeps it: a camera set of squats at 3 reps. */
function cameraSetAtThree(): WorkoutRun {
  const squat: RunExercise = { exercise: "squat", name: "Squat", kind: "strength", measuredIn: "reps", barbell: false, sets: [{ target: 10, weightGrams: null, restSeconds: null }], camera: true };
  const now = Date.now();
  const begun = startRun({ workoutId: "66666666-6666-4666-8666-666666666666", name: "Legs", now, timeZone: "UTC", exercises: [squat] });
  if (begun === null) throw new Error("no run");
  let run = begun;
  const step = (p: Press, at: number) => {
    const out = press(run, p, now + at);
    if (out.kind !== "on") throw new Error("gone");
    run = out.run;
  };
  step({ kind: "way", way: "camera" }, 1);
  const of = cameraSetOf(run) ?? "none";
  for (const reps of [1, 2, 3]) step({ kind: "camera", of, reps, heldMs: 0 }, 1 + reps);
  return run;
}

/** Opens the workout's screen whenever a workout is there. */
function Opener() {
  const layer = useWorkoutLayer();
  const id = layer?.run?.workoutId ?? null;
  const open = layer?.open;
  useEffect(() => {
    if (id !== null) open?.();
  }, [id, open]);
  return null;
}

const tree = () => (
  <WorkoutLayerProvider files={FILES}>
    <Opener />
  </WorkoutLayerProvider>
);

it("a store made again with the layer still open gets a kept counter of its own, never the old one", async () => {
  disk.clear();
  disk.set("run-ravi", JSON.stringify(cameraSetAtThree()));
  mockNow = RAVI;
  const view = await render(tree());
  await waitFor(() => {
    expect(mockKeeps.length).toBeGreaterThan(0);
  });
  const first = mockKeeps.at(-1);
  // Somebody else signs in, then Ravi again: his store is read again from his file.
  mockNow = ASHA;
  await view.rerender(tree());
  mockNow = RAVI;
  const before = mockKeeps.length;
  await view.rerender(tree());
  await waitFor(() => {
    expect(mockKeeps.length).toBeGreaterThan(before);
  });
  expect(mockKeeps.at(-1)).not.toBe(first);
  await view.unmount();
});
