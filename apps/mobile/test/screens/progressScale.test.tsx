import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { weighInsFromAppRequestSchema, type WeighInFromApp } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import type { Ask, AskInit } from "../../src/session/calls";
import { weighInId } from "../../src/watch/weightSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens } from "../kit";

// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 item 40c), on the phone, through the whole app.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody else's weight taken as theirs, which moves their day's
// calories. Android lets the APP read Health Connect: somebody who signs in after another on the same phone must never be
// sent the other's weighings. That comes first. Then the task in the person's own words: "I step on my smart scale, and
// my weight in KWAZO is that weighing."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
const PATH = "/v1/nutrition/body-measurements";
const FROM_APP = `${PATH}/from-app`;
const RENPHO = "com.qingniu.renpho";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const READ_WEIGHT = "android.permission.health.READ_WEIGHT";
const HOUR = 3_600_000;

interface Health {
  missing: boolean;
  status: string;
  granted: string[];
  allows: string[];
  weightAllows: string[];
  weighIns: [string, number, number, string, string | null][];
  allAsks: number;
  weightAsks: number;
  opened: string[];
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;

interface Row { id: string; measuredAt: string; weightKg: number | null; metrics: Record<string, number>; source: string; fromApp?: string; createdAt: string }

/** The server: the person's body history, weighings from an app kept once for their id, a DELETE that removes. */
function scaleServer(user = RAVI) {
  const yesterday = new Date(Date.now() - 26 * HOUR).toISOString();
  const rows: Row[] = [{ id: "76f3008b-7b75-4846-af4e-9e8278028445", measuredAt: yesterday, weightKg: 83.4, metrics: {}, source: "manual", createdAt: yesterday }];
  const sent: WeighInFromApp[] = [];
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, user) }),
    [PATH]: () => ({ status: 200, body: { items: [...rows].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)), nextCursor: null } }),
    [FROM_APP]: (body) => {
      const list = weighInsFromAppRequestSchema.parse(body).weighIns;
      sent.push(...list);
      const results = list.map((w) => {
        if (rows.some((r) => r.id === w.id)) return { id: w.id, status: "had" };
        rows.push({ id: w.id, measuredAt: w.measuredAt, weightKg: w.weightKg, metrics: {}, source: "health_connect", fromApp: w.appName, createdAt: new Date().toISOString() });
        return { id: w.id, status: "added" };
      });
      return { status: 200, body: { results } };
    },
  });
  const ask: Ask = async (url: string, init: AskInit) => {
    const path = new URL(url).pathname;
    if (init.method === "DELETE" && path.startsWith(`${PATH}/`)) {
      const at = rows.findIndex((r) => r.id === path.slice(PATH.length + 1));
      if (at >= 0) rows.splice(at, 1);
      return { ok: true, status: 204, json: () => Promise.resolve(null) };
    }
    return server.ask(url, init);
  };
  return { ask, rows, sent, user };
}

async function openBody(s: ReturnType<typeof scaleServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, s.user))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
  await fireEvent.press(await screen.findByRole("tab", { name: "Body" }));
  expect(await screen.findByText("Recent entries")).toBeTruthy();
}

/** This morning's weighing on Ravi's scale, and yesterday's. */
const MORNING = (): Health["weighIns"] => [
  ["rp-yesterday", Date.now() - 25 * HOUR, 83.1, RENPHO, "Renpho"],
  ["rp-today", Date.now() - HOUR, 82.6, RENPHO, "Renpho"],
];
const setUpFile = (userId: string, more: Record<string, unknown> = { weightAsked: true, weightAllowed: true }) =>
  phoneRunFiles.write(`health-connect-${userId}.json`, JSON.stringify({ version: 1, connected: true, ...more }));

let handlers: ((state: AppStateStatus) => void)[] = [];
let wasOS: typeof Platform.OS;
const turn = async (state: AppStateStatus) => {
  await act(async () => {
    for (const handler of handlers) handler(state);
    await Promise.resolve();
  });
};

beforeEach(async () => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  handlers = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    handlers.push(handler);
    return { remove: () => undefined };
  });
  health.reset();
  health.missing = false;
  for (const who of [RAVI.id, ASHA.id]) {
    for (const kind of ["watch-runs", "steps", "health-connect", "weight"]) for (const name of [`${kind}-${who}.json`, `${kind}-${who}.unread.json`]) phoneRunFiles.remove(name);
  }
  await Promise.resolve();
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
  jest.restoreAllMocks();
});

describe("the worst thing: somebody else's weight taken as yours", () => {
  it("Asha signs in on the phone where Ravi set up his scale: nothing of his is sent or shown; Body offers her own Set up, saying the weight may be his", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    await turn("active");
    expect(s.sent).toEqual([]);
    expect(screen.queryByText(/From Renpho/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set up weigh-ins from a smart scale" }));
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the runs, gym workouts, steps and weight in it may be theirs.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    expect(health.allAsks).toBe(0);
    expect(s.sent).toEqual([]);
    expect(await phoneRunFiles.read(`weight-${ASHA.id}.json`)).toBeNull();
  });

  it("Asha set up before weight was read, and Ravi has since allowed Weight on this phone: Body says the weight may be his, and nothing comes in until she allows it", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id, {});
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the weight in it may be theirs.")).toBeTruthy();
    expect(screen.getByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    await turn("active");
    expect(s.sent).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(s.sent.map((w) => w.id)).toEqual([await weighInId(ASHA.id, "rp-yesterday"), await weighInId(ASHA.id, "rp-today")]);
  });

  // Round one, H1: Asha turned Weight off at her own Set up; Ravi then allowed it, which Android gives the app.
  it("Asha turned Weight off at her own Set up, and Ravi has since allowed it on this phone: Body asks her again, saying the weight may be his, and nothing comes in", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id, { weightAsked: true });
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the weight in it may be theirs.")).toBeTruthy();
    expect(screen.getByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await turn("active");
    expect(s.sent).toEqual([]);
  });

  it("Ravi's weighings go under his own ids, never ones Asha's would have", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    await waitFor(() => {
      expect(s.sent).toHaveLength(2);
    });
    expect(s.sent.map((w) => w.id)).toEqual([await weighInId(RAVI.id, "rp-yesterday"), await weighInId(RAVI.id, "rp-today")]);
    expect(s.sent.map((w) => w.id)).not.toContain(await weighInId(ASHA.id, "rp-today"));
  });
});

describe("I step on my smart scale, and my weight in KWAZO is that weighing", () => {
  it("Set up from Body: one box, Android's one box; this morning's weighing is the weight, from Renpho; the line says it is done", async () => {
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 83\.4 kg, /)).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Set up weigh-ins from a smart scale" }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(setUp.getByText("Add your runs, gym workouts, daily steps and weight to KWAZO from Google Health Connect, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(health.allAsks).toBe(1);
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(screen.getByText(/^Logged .*, from Renpho$/)).toBeTruthy();
    expect(screen.getAllByLabelText(/, From Renpho, 8[23]\.[16] kg$/)).toHaveLength(2);
    expect(s.sent.map((w) => [w.weightKg, w.appName, w.app])).toEqual([
      [83.1, "Renpho", RENPHO],
      [82.6, "Renpho", RENPHO],
    ]);
  });

  it("a weighing made since: coming back to the app brings it in, and it is the weight", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    health.weighIns = [...MORNING(), ["rp-now", Date.now() - 60_000, 82.4, RENPHO, "Renpho"]];
    // Coming back reads at most every five minutes: the next day's open is the one that brings it.
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 6 * 60_000);
    await turn("active");
    await waitFor(() => {
      expect(s.sent).toHaveLength(3);
    });
    expect(await screen.findByLabelText(/^Weight 82\.4 kg, /)).toBeTruthy();
  });

  it("set up before weight was read: Body asks with Allow, Weight alone, and says when it is done", async () => {
    await setUpFile(RAVI.id, {});
    health.granted = [READ_EXERCISE];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    expect(health.weightAsks).toBe(1);
    expect(health.allAsks).toBe(0);
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(JSON.parse((await phoneRunFiles.read(`health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: true, weightAsked: true, weightAllowed: true });
  });

  it("Weight left off in Android's box: the line says so with Allow; refused again, it offers Google Health Connect", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE];
    health.weightAllows = [];
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("KWAZO isn't allowed to read your weight in Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open Google Health Connect" }));
    expect(health.opened).toEqual(["settings"]);
    expect(s.sent).toEqual([]);
  });

  it("a weighing removed from Body says first that it won't come back from its app", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    const today = await weighInId(RAVI.id, "rp-today");
    // The newest entry is first: this morning's weighing.
    const [newest] = screen.getAllByRole("button", { name: /^Remove the entry of / });
    if (newest === undefined) throw new Error("Body lists no entry");
    await fireEvent.press(newest);
    const box = within(await screen.findByTestId("sheet"));
    expect(box.getByText("It won't come back from Renpho.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(s.rows.map((r) => r.id)).not.toContain(today);
    });
  });

  it("once in, the line is gone: each weigh-in says where it came from, and nothing more is asked", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    await openBody(scaleServer());
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(screen.queryByTestId("scale-line")).toBeNull();
  });

  it("a phone without Google Health Connect says nothing of a scale; one to update says so, with Update", async () => {
    health.missing = true;
    await openBody(scaleServer());
    expect(screen.queryByTestId("scale-line")).toBeNull();
    await screen.unmount();
    health.missing = false;
    health.status = "update";
    await openBody(scaleServer());
    expect(await screen.findByText("To add weigh-ins from a smart scale, update Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Update Google Health Connect" }));
    expect(health.opened).toEqual(["store"]);
  });
});
