import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { heartMaxOf, heartSums, heartZoneSeconds, putHeartMaxRequestSchema, runSums, saveRunRequestSchema, type HeartMaxResponse, type HeartZones, type SaveRunRequest } from "@app/shared";
import { App } from "../../src/App";
import { HeartCard } from "../../src/heart/HeartZones";
import type { HeartMaxRead } from "../../src/heart/heartMax";
import { forgetHeartMax } from "../../src/heart/heartMax";
import { heartNative } from "../../src/heart/heartNative";
import { loadMonitor, resetHeart, saveMonitor } from "../../src/heart/monitor";
import { closedPauses, pauseRun, phoneRunFiles, resetRecorder, runNow, takeLocations } from "../../src/screens/running/recorder";
import { clock } from "../../src/screens/running/runWords";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// The heart rate chart and the five heart rate zones (ROADMAP Stage 5 item 37f-ii-a), on the phone.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: show an easier zone than the one they are in, so
// they push harder than they meant to; or a zone worked from no maximum at all. Those come first. The
// zones are Polar's (polar.com, "Heart rate zones"); 220 less the age where no maximum is typed. Then
// the task in the person's own words: "I set my maximum heart rate once, and my runs show my zones."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const PATH = "/v1/geo/runs";
const MINE = "F8:A6:6F:94:AA:27";
const polar = (bpm: number): number[] => [16, bpm, 25, 3, 15, 3, 0];

interface Strap {
  watched: string | null;
  send: (id: string, bytes: number[], at?: number) => void;
  reset: () => void;
}
const strap = jest.requireMock<{ strap: Strap }>("../../src/heart/heartNative").strap;
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;

beforeEach(async () => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true });
  for (const name of ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-heart-0.json", "run-settings.json", "run-map.json", `heart-monitor-${RAVI.id}.json`]) phoneRunFiles.remove(name);
  strap.reset();
  resetHeart(heartNative);
  resetRecorder();
  forgetHeartMax();
  await loadMonitor(RAVI.id);
  await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
});

/** The server: the person's age (null for none) and own maximum, changed by a PUT; a run saved once.
 *  `maxDown`: the maximum's route does not answer (no signal, the server busy). */
/** `held`: the save's answer waits for it. `heldMax`: the maximum the server works a saved run's zones out from, where it is
 *  not the one the phone was told; `answers`: it will not take the run (400), or says it was deleted (410). */
function server(age: number | null, own: number | null = null, maxDown = false, more: { held?: Promise<void>; heldMax?: number; answers?: 400 | 410 } = {}) {
  const saved: SaveRunRequest[] = [];
  const puts: unknown[] = [];
  let mine = own;
  const max = (): HeartMaxResponse => ({ own: mine, fromAge: heartMaxOf(null, age), max: heartMaxOf(mine, age) });
  const fake = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/geo/map": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs/climb": () => ({ status: 200, body: { climb: { state: "none" } } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
    "/v1/geo/heart-max": (body): Reply => {
      if (maxDown) return { status: 503, body: { error: "unavailable" } };
      if (body !== undefined) {
        puts.push(body);
        mine = putHeartMaxRequestSchema.parse(body).own;
      }
      return { status: 200, body: max() };
    },
    [PATH]: async (body): Promise<Reply> => {
      if (body === undefined) return { status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } };
      const run = saveRunRequestSchema.parse(body);
      if (more.held !== undefined) await more.held;
      if (more.answers !== undefined) return { status: more.answers, body: { error: "x", message: "No.", requestId: "r1" } };
      saved.push(run);
      // As the api works them out as it takes the run, from the maximum it holds then.
      const heldMax = more.heldMax ?? heartMaxOf(mine, age);
      const seconds = heldMax === null ? null : heartZoneSeconds(run.heart ?? [], run.pauses, run.elapsedMs, heldMax);
      const [z1, z2, z3, z4, z5] = seconds ?? [];
      const heartZones = heldMax === null || z1 === undefined || z2 === undefined || z3 === undefined || z4 === undefined || z5 === undefined ? null : { max: heldMax, seconds: [z1, z2, z3, z4, z5] };
      const sums = runSums(run.points, run.pauses, run.elapsedMs, 60);
      const heart = heartSums(run.heart ?? [], run.pauses, run.elapsedMs);
      return {
        status: 201,
        body: {
          status: "created",
          run: {
            id: run.runId, startedAt: run.startedAt, name: run.name, effort: run.effort, note: run.note, distanceM: sums.distanceM, movingS: sums.movingS,
            elapsedS: sums.elapsedS, leftOutM: sums.leftOutM, leftOutS: sums.leftOutS, kcal: sums.kcal, splitsKm: sums.splitsKm, splitsMi: sums.splitsMi,
            polyline: "", trackStarts: sums.trackStarts, climbM: null, heartAvg: heart?.avg ?? null, heartMax: heart?.max ?? null, heartZones,
          },
        },
      };
    },
  });
  let file: string | null = null;
  const runStore = () => ({
    read: () => Promise.resolve(file),
    write: (t: string) => {
      file = t;
      return Promise.resolve();
    },
  });
  const ask: Ask = (url: string, init: AskInit) => fake.ask(url, init);
  return { ask, saved, puts, runStore };
}

async function openRunning(s: ReturnType<typeof server>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} runStore={s.runStore} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  expect(await screen.findByRole("button", { name: "Start run" })).toBeTruthy();
}

async function startRunning() {
  await fireEvent.press(screen.getByRole("button", { name: "Start run" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
  await waitFor(() => {
    expect(runNow()?.phase).toBe("running");
  });
}

/** One point a second going north at 3 m/s, and the strap's reading of that second. */
async function feed(fromS: number, seconds: number, bpm: (s: number) => number) {
  const run = runNow();
  if (run === null) throw new Error("no run going");
  for (let i = 0; i < seconds; i++) strap.send(MINE, polar(bpm(fromS + i)), run.startedAt + (fromS + i) * 1000);
  const locations = Array.from({ length: seconds }, (_, i) => ({
    timestamp: run.startedAt + (fromS + i) * 1000,
    coords: { latitude: 26.1445 + ((fromS + i) * 3) / 111_132, longitude: 91.7362, accuracy: 5, speed: 3 },
  }));
  await act(() => takeLocations({ locations }));
}

/** The time in each zone the summary should show, from the run's own readings by the shared rule, as words. */
function zoneTimes(max: number): string[] {
  const run = runNow();
  if (run === null) throw new Error("no run");
  const finished = run.finishedMs ?? 0;
  const seconds = heartZoneSeconds(run.heart, closedPauses(run, finished), finished, max);
  if (seconds === null) throw new Error("no zones");
  return seconds.map((s) => clock(s));
}

/** Five minutes at 120, five at 175, then Finish. */
async function runTenMinutes() {
  await feed(0, 300, () => 120);
  await feed(300, 300, () => 175);
  const going = runNow();
  if (going === null) throw new Error("no run");
  await act(() => pauseRun(going.startedAt + 600_500));
  await fireEvent.press(await screen.findByRole("button", { name: "Finish" }));
}

describe("the worst thing: an easier zone than the person is in, or a zone from no maximum", () => {
  it("at the person's maximum the heart rate on the run says Zone 5, and the summary counts it as Maximum", async () => {
    // 30 years old: a maximum of 190, Maximum from 171.
    const s = server(30);
    await openRunning(s);
    await startRunning();
    strap.send(MINE, polar(185));
    expect(await screen.findByText("185 bpm · Zone 5", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByLabelText("Heart rate 185 beats a minute, zone 5")).toBeTruthy();
    await runTenMinutes();
    const zones = await screen.findByTestId("heart-zones");
    const times = zoneTimes(190);
    // Half the run at 175 is Maximum, half at 120 is Light; nothing is put in an easier zone. The live
    // reading of 185 lands when the phone's clock says, so a slower machine adds a second or two.
    expect(times[4]).toMatch(/^(4:5[89]|5:0[0-3])$/);
    expect(within(zones).getByLabelText(`Zone 5, Maximum, 171+ bpm: ${times[4] ?? ""}, 50 percent`)).toBeTruthy();
    expect(within(zones).getByLabelText(`Zone 2, Light, 114–132 bpm: ${times[1] ?? ""}, 50 percent`)).toBeTruthy();
    expect(within(zones).getByLabelText("Zone 4, Hard, 152–170 bpm: 0:00, 0 percent")).toBeTruthy();
    expect(within(zones).getByLabelText("Zone 1, Very light, Under 114 bpm: 0:00, 0 percent")).toBeTruthy();
    expect(screen.getByText("From a maximum heart rate of 190 bpm.")).toBeTruthy();
  });

  it("one beat under Maximum's edge is Hard on the run, and the edge itself is Maximum", async () => {
    // 30 years old: 190, Maximum from 171.
    const s = server(30);
    await openRunning(s);
    await startRunning();
    strap.send(MINE, polar(170));
    expect(await screen.findByText("170 bpm · Zone 4", {}, { timeout: 3000 })).toBeTruthy();
    strap.send(MINE, polar(171));
    expect(await screen.findByText("171 bpm · Zone 5", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("with no age and no maximum, no zone is shown anywhere: never Zone 1", async () => {
    const s = server(null);
    await openRunning(s);
    await startRunning();
    strap.send(MINE, polar(185));
    expect(await screen.findByText("185 bpm", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText(/Zone \d/)).toBeNull();
    await runTenMinutes();
    expect(await screen.findByTestId("heart-card")).toBeTruthy();
    expect(screen.queryByTestId("heart-zones")).toBeNull();
    expect(screen.getByText("Add your maximum heart rate to see your zones.")).toBeTruthy();
  });

  it("a maximum that could not be read is never taken for none: no Add, no button, the zones come at Save (round one, H2)", async () => {
    const s = server(30, null, true);
    await openRunning(s);
    await startRunning();
    strap.send(MINE, polar(185));
    // No maximum read: the heart rate with no zone, never a guessed one.
    expect(await screen.findByText("185 bpm", {}, { timeout: 3000 })).toBeTruthy();
    await runTenMinutes();
    expect(await screen.findByText("Your zones are added when you save, if you have a maximum heart rate.")).toBeTruthy();
    expect(screen.queryByText("Add your maximum heart rate to see your zones.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Set maximum heart rate" })).toBeNull();
  });

  it("a saved run shows the zones it was saved with, not today's maximum", async () => {
    await render(
      <HeartCard
        heartAvg={150}
        heartMax={175}
        line={[120, 150, 175]}
        zones={{ max: 200, seconds: [0, 300, 0, 300, 0] }}
        maxRead={{ kind: "ok", data: { own: null, fromAge: 190, max: 190 } }}
        distanceM={1800}
        units="metric"
        when="saved"
        onSetMax={() => undefined}
      />,
    );
    expect(screen.getByText("From a maximum heart rate of 200 bpm.")).toBeTruthy();
    expect(screen.getByLabelText("Zone 4, Hard, 160–179 bpm: 5:00, 50 percent")).toBeTruthy();
  });
});

describe("I set my maximum heart rate once, and my runs show my zones", () => {
  it("from the summary: Set maximum heart rate, typed, saved, and this run's zones appear before Save", async () => {
    const s = server(null);
    await openRunning(s);
    await startRunning();
    await runTenMinutes();
    await fireEvent.press(await screen.findByRole("button", { name: "Set maximum heart rate" }));
    const field = await screen.findByLabelText("Your maximum heart rate (bpm)");
    await fireEvent.changeText(field, "99");
    expect(screen.getByText("Enter a number from 100 to 230.")).toBeTruthy();
    await fireEvent.changeText(field, "200");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(s.puts).toEqual([{ own: 200 }]);
    });
    // At 200: 120 is Light, 175 is Hard.
    const times = zoneTimes(200);
    expect(await screen.findByLabelText(`Zone 4, Hard, 160–179 bpm: ${times[3] ?? ""}, 50 percent`)).toBeTruthy();
    expect(screen.getByLabelText("Zone 5, Maximum, 180+ bpm: 0:00, 0 percent")).toBeTruthy();
    expect(screen.getByText("From a maximum heart rate of 200 bpm.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save run" }));
    await waitFor(() => {
      expect(s.saved).toHaveLength(1);
    });
  });

  // 21o's review, H1: the page a run is saved on said "No heart rate zones for this run." while the server was adding them.
  it("WORST THING: Save pressed with the maximum not read: the page never says the run has no zones, and shows the server's own once it has the run", async () => {
    const answer: { give: () => void } = { give: () => undefined };
    const held = new Promise<void>((resolve) => {
      answer.give = resolve;
    });
    const s = server(40, null, true, { held });
    await openRunning(s);
    await startRunning();
    await runTenMinutes();
    const times = zoneTimes(180);
    expect(await screen.findByText("Your zones are added when you save, if you have a maximum heart rate.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save run" }));
    expect(await screen.findByTestId("run-saved")).toBeTruthy();
    expect(screen.getByText("Your zones will be on this run's page, if you have a maximum heart rate.")).toBeTruthy();
    expect(screen.queryByText("No heart rate zones for this run.")).toBeNull();
    await act(async () => {
      answer.give();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await screen.findByText("Saved to your account")).toBeTruthy();
    expect(screen.getByText("From a maximum heart rate of 180 bpm.")).toBeTruthy();
    expect(screen.getAllByLabelText(new RegExp(`^Zone 5, Maximum, 162\\+ bpm: ${times[4] ?? ""}`))).toHaveLength(1);
    expect(screen.queryByText("No heart rate zones for this run.")).toBeNull();
  });

  // The re-check's N1.
  it.each([
    [400, "This run couldn't be saved."],
    [410, "This run was deleted."],
  ] as const)("a run the server answers %s for is promised no zones: %s", async (answers, words) => {
    const s = server(40, null, true, { answers });
    await openRunning(s);
    await startRunning();
    await runTenMinutes();
    await fireEvent.press(await screen.findByRole("button", { name: "Save run" }));
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByTestId("heart-card")).toBeTruthy();
    expect(screen.queryByText(/zones/i)).toBeNull();
  });

  it("Save pressed with the maximum read: the zones stay on the page, and are the server's once it has the run", async () => {
    const answer: { give: () => void } = { give: () => undefined };
    const held = new Promise<void>((resolve) => {
      answer.give = resolve;
    });
    // The person's maximum was changed on another phone since this one read it.
    const s = server(40, null, false, { held, heldMax: 200 });
    await openRunning(s);
    await startRunning();
    await runTenMinutes();
    expect(await screen.findByText("From a maximum heart rate of 180 bpm.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save run" }));
    expect(await screen.findByTestId("run-saved")).toBeTruthy();
    expect(screen.getByText("From a maximum heart rate of 180 bpm.")).toBeTruthy();
    await act(async () => {
      answer.give();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await screen.findByText("From a maximum heart rate of 200 bpm.")).toBeTruthy();
  });

  it("no maximum set: while the run waits, one set now still counts for it; on the server without zones, it says so and offers the next runs", async () => {
    const answer: { give: () => void } = { give: () => undefined };
    const held = new Promise<void>((resolve) => {
      answer.give = resolve;
    });
    const s = server(null, null, false, { held });
    await openRunning(s);
    await startRunning();
    await runTenMinutes();
    await fireEvent.press(await screen.findByRole("button", { name: "Save run" }));
    expect(await screen.findByTestId("run-saved")).toBeTruthy();
    expect(screen.getByText("Add your maximum heart rate to see your zones.")).toBeTruthy();
    expect(screen.queryByText("Add your maximum heart rate to see zones on your next runs.")).toBeNull();
    await act(async () => {
      answer.give();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await screen.findByText("No heart rate zones for this run.")).toBeTruthy();
    expect(screen.getByText("Add your maximum heart rate to see zones on your next runs.")).toBeTruthy();
  });

  it("in Settings: the maximum from the age, the person's own typed, then back to the age's", async () => {
    const s = server(40);
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} runStore={s.runStore} />);
    const me = (await screen.findAllByRole("tab"))[4];
    if (me === undefined) throw new Error("no fifth tab");
    await fireEvent.press(me);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    expect(await screen.findByText("180 bpm · from your age (40)")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("heart-max-row"));
    expect(await screen.findByText("From your age (40): 180 bpm, 220 less your age.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Your maximum heart rate (bpm)"), "193");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("193 bpm · your own")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("heart-max-row"));
    await fireEvent.press(await screen.findByRole("button", { name: "Use my age instead" }));
    expect(await screen.findByText("180 bpm · from your age (40)")).toBeTruthy();
    expect(s.puts).toEqual([{ own: 193 }, { own: null }]);
  });

  it("with no age, Remove my maximum asks first; Keep it changes nothing", async () => {
    const s = server(null, 190);
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} runStore={s.runStore} />);
    const me = (await screen.findAllByRole("tab"))[4];
    if (me === undefined) throw new Error("no fifth tab");
    await fireEvent.press(me);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    expect(await screen.findByText("190 bpm · your own")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("heart-max-row"));
    // No line sending the person to another page for an age.
    expect(screen.queryByText(/your age/)).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove my maximum" }));
    expect(await screen.findByText("Your next runs won't show heart rate zones.")).toBeTruthy();
    expect(s.puts).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove my maximum" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Not set")).toBeTruthy();
    expect(s.puts).toEqual([{ own: null }]);
  });
});

describe("a saved run's heart rate, as its page says it", () => {
  const card = (zones: HeartZones | null, maxRead: HeartMaxRead, said: string | null = null) => (
    <HeartCard heartAvg={150} heartMax={175} line={[120, 150, 175]} zones={zones} maxRead={maxRead} said={said} distanceM={1800} units="metric" when="saved" onSetMax={() => undefined} />
  );

  it("no zones and no maximum ever set: says so truly, and the button is for the next runs (round one, H1)", async () => {
    await render(card(null, { kind: "ok", data: { own: null, fromAge: null, max: null } }));
    expect(screen.getByText("No heart rate zones for this run.")).toBeTruthy();
    expect(screen.getByText("Add your maximum heart rate to see zones on your next runs.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set maximum heart rate" })).toBeTruthy();
    expect(screen.queryByText(/saved before/)).toBeNull();
  });

  it("a run kept before zones, by somebody with an age: nothing false, no button to set what is set", async () => {
    await render(card(null, { kind: "ok", data: { own: null, fromAge: 190, max: 190 } }));
    expect(screen.getByText("No heart rate zones for this run.")).toBeTruthy();
    expect(screen.queryByText(/Add your maximum/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Set maximum heart rate" })).toBeNull();
  });

  it("the maximum not read: no zones said, no button", async () => {
    await render(card(null, { kind: "failed" }));
    expect(screen.getByText("No heart rate zones for this run.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set maximum heart rate" })).toBeNull();
  });

  it("a change of maximum is said under the card, and the zones stay as saved (round one, L1)", async () => {
    await render(card({ max: 190, seconds: [0, 300, 0, 300, 0] }, { kind: "ok", data: { own: 185, fromAge: 190, max: 185 } }, "Saved. Your next runs use 185 bpm; this run keeps its zones."));
    expect(screen.getByText("Saved. Your next runs use 185 bpm; this run keeps its zones.")).toBeTruthy();
    expect(screen.getByText("From a maximum heart rate of 190 bpm.")).toBeTruthy();
  });
});
