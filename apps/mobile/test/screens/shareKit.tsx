import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AppState, Platform } from "react-native";
import * as Sharing from "expo-sharing";
import { encodePolyline, routeShape, type RunDetail } from "@app/shared";
import { App } from "../../src/App";
import { dayKey } from "../../src/screens/running/RunCalendar";
import { resetMapSource } from "../../src/screens/running/mapSource";
import { phoneRunFiles, resetRecorder } from "../../src/screens/running/recorder";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, tokens } from "../kit";

// What the tests of a run's Share page share (39a, 39d, 39e): the phone's stand-ins, a run and its server, and the way a
// person gets to the page and round it.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
export const RUNS = "/v1/geo/runs";
export const { shots } = jest.requireMock<{ shots: { made: { view: unknown; options: { format: string; width: number; height: number } }[]; fails: boolean } }>("react-native-view-shot");
export const { photos } = jest.requireMock<{ photos: { saved: string[]; granted: boolean; asked: number } }>("expo-media-library");
export const { picker } = jest.requireMock<{ picker: { next: unknown; opened: number; taken: unknown; cameraOpened: number; allowed: boolean } }>("expo-image-picker");
export const camera = jest.requireMock<{ camera: { permission: unknown; afterAsk: unknown; asked: number; pictures: number; held: Promise<{ uri: string }> | null } }>("expo-camera").camera;
export const { drawing } = jest.requireMock<{ drawing: { fails: boolean } }>("expo-image-manipulator");
export const { instagram } = jest.requireMock<{
  instagram: { there: boolean; asked: number; opened: { appId: string; sticker: string; backdrop: string | null; top: string; bottom: string }[]; opens: boolean; missing: boolean; fails: boolean; reset: () => void };
}>("../../src/screens/share/instagramNative");
export const GRANTED = { granted: true, canAskAgain: true, status: "granted", expires: "never" };

// Android's own answers (Kd's phone is Android 15): a test that is about an iPhone or an older Android says so.
let wasOS: typeof Platform.OS;
let wasVersion: typeof Platform.Version;
/** Before and after each test: a phone as new, on Kd's Android. */
export function freshPhone(): void {
  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
    Object.defineProperty(Platform, "Version", { value: wasVersion, configurable: true });
  });

  beforeEach(async () => {
    wasOS = Platform.OS;
    wasVersion = Platform.Version;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    Object.defineProperty(Platform, "Version", { value: 35, configurable: true });
    jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
    for (const name of ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-1.json", "run-settings.json", "run-map.json"]) phoneRunFiles.remove(name);
    resetRecorder();
    resetMapSource();
    shots.made = [];
    shots.fails = false;
    photos.saved = [];
    photos.granted = true;
    photos.asked = 0;
    picker.next = { canceled: true, assets: null };
    picker.taken = { canceled: true, assets: null };
    picker.opened = 0;
    picker.cameraOpened = 0;
    jest.mocked(Sharing.shareAsync).mockClear();
    camera.permission = GRANTED;
    camera.afterAsk = GRANTED;
    camera.pictures = 0;
    camera.held = null;
    drawing.fails = false;
    instagram.reset();
    await Promise.resolve();
  });
}

export const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
export const LOTUS = "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b";
export const PULSE = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";
/** A place on the Gym tab, as `/v1/orgs/mine` answers it. */
export const place = (id: string, name: string, isMember: boolean, staffRole: "owner" | "trainer" | null = null) => ({
  id, name, slug: name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", clockFormat: "12h", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole, isMember, joinedAt: isMember ? "2026-10-01T00:00:00.000Z" : null,
});

/** A run going north from Guwahati, saved yesterday at 7:12. */
export function makeRun(more: Partial<RunDetail> = {}): RunDetail {
  const at = new Date(Date.now() - 86_400_000);
  at.setHours(7, 12, 0, 0);
  const track: [number, number][] = Array.from({ length: 40 }, (_, i) => [26.1445 + (i * 5200) / 39 / 111_132, 91.7362 + (i % 2) * 0.0001]);
  return {
    id: "00000000-0000-4000-8000-000000000001", startedAt: at.toISOString(), durationS: 1740, distanceM: 5200, routeName: null, kcalPoint: 338,
    source: "mobile", name: "Morning Run", day: dayKey(at), elapsedS: 1830, climbM: 12, shape: routeShape(track, [0]), polyline: encodePolyline(track),
    trackStarts: [0], splitsKm: [], splitsMi: [], effort: null, note: null, leftOutM: 0, leftOutS: 0, bests: { k1: 320, mile: null, k5: 1700, k10: null },
    records: ["k5"], paceLine: [], paceLocked: false, hillLine: [], heartAvg: 152, heartMax: 176, heartLine: [], heartZones: null, indoor: false, fromApp: null,
    distanceFrom: "gps", steps: null, ...more,
  };
}

/** The server: the person's one run and their places; every request kept, to show what was (and was not) sent. */
export function shareServer(run: RunDetail, orgs: unknown[]) {
  const requests: { method: string; path: string }[] = [];
  const base = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/orgs/mine": () => ({ status: 200, body: { orgs, formerOrgs: [] } }),
    "/v1/workouts": () => ({ status: 200, body: { items: [], nextCursor: null, limitedToDays: null, hasAnyWorkouts: false } }),
    "/v1/nutrition/meals": () => ({ status: 200, body: { items: [], nextCursor: null } }),
  });
  const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
  const summary = {
    id: run.id, startedAt: run.startedAt, durationS: run.durationS, distanceM: run.distanceM, routeName: null, kcalPoint: run.kcalPoint, source: run.source,
    name: run.name, day: run.day, elapsedS: run.elapsedS, climbM: run.climbM, shape: run.shape, indoor: run.indoor,
  };
  const ask: Ask = async (url: string, init: AskInit) => {
    const u = new URL(url);
    requests.push({ method: init.method ?? "GET", path: u.pathname });
    if (u.pathname === RUNS) return reply(200, { items: [summary], nextCursor: null, months: [{ month: run.day.slice(0, 7), runs: 1, distanceM: run.distanceM }], total: { runs: 1, distanceM: run.distanceM } });
    if (u.pathname === `${RUNS}/records`) return reply(503, { error: "unavailable" });
    if (u.pathname === `${RUNS}/${run.id}`) return reply(200, { run });
    return base.ask(url, init);
  };
  return { ask, requests };
}

/** The newest of several on screen: a page opened over another holds its own. */
export function newest<T>(all: T[]): T {
  const one = all.at(-1);
  if (one === undefined) throw new Error("none on screen");
  return one;
}

/** From the app's first screen to the run's own page, then Share: the Share page, its reel given a phone's room. */
export async function openShare(s: ReturnType<typeof shareServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  await fireEvent.press(await screen.findByRole("button", { name: "See all your runs" }));
  const rows = await screen.findAllByRole("button", { name: /^Morning Run, / }, { timeout: 4000 });
  await fireEvent.press(newest(rows));
  expect(await screen.findByText("Moving time", {}, { timeout: 4000 })).toBeTruthy();
  await fireEvent.press(await screen.findByRole("button", { name: "Share Morning Run" }));
  expect(await screen.findByText("Share your run")).toBeTruthy();
  await act(async () => {
    await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
    await Promise.resolve();
  });
  expect(await screen.findByTestId("share-card-sticker")).toBeTruthy();
}

/** Swipe to a card, as a finger does: the reel scrolled to its place. */
export async function swipeTo(i: number) {
  const step = 400 * 0.72 + 12;
  await act(async () => {
    await fireEvent.scroll(screen.getByTestId("share-reel"), { nativeEvent: { contentOffset: { x: i * step, y: 0 }, contentSize: { width: 1000, height: 560 }, layoutMeasurement: { width: 400, height: 560 } } });
    await Promise.resolve();
  });
}

/** The card off the screen has drawn: its photo loaded, whole and blurred, or for a sticker its layout done. */
export async function pictureDrawn(kind: "photo" | "sticker") {
  const card = await screen.findByTestId("share-picture");
  await act(async () => {
    if (kind === "sticker") await fireEvent(card, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
    else {
      await fireEvent(screen.getByTestId("share-picture-art"), "load");
      await fireEvent(screen.getByTestId("share-picture-blur"), "load");
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

/** The photo on the card on the page has loaded, whole and blurred. */
export async function photoShown() {
  await act(async () => {
    await fireEvent(screen.getByTestId("share-card-photo-art"), "load");
    await fireEvent(screen.getByTestId("share-card-photo-blur"), "load");
  });
}

/** Choose a photo from the phone's photos: the picker gives it back, and it loads on the card. */
export async function choosePhoto(uri = "file:///photos/after-run.jpg") {
  await fireEvent.press(screen.getByRole("button", { name: "Add a photo" }));
  picker.next = { canceled: false, assets: [{ uri, width: 3000, height: 4000 }] };
  await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
}

export const cardText = (kind: "photo" | "sticker") => within(screen.getByTestId(`share-card-${kind}`));
