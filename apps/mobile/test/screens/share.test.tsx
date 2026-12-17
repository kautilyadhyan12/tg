import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, StyleSheet } from "react-native";
import * as Sharing from "expo-sharing";
import { encodePolyline, routeShape, type RunDetail } from "@app/shared";
import { App } from "../../src/App";
import { dayKey } from "../../src/screens/running/RunCalendar";
import { resetMapSource } from "../../src/screens/running/mapSource";
import { phoneRunFiles, resetRecorder } from "../../src/screens/running/recorder";
import { sizes } from "../../src/look/colours";
import { INSTAGRAM_APP_ID } from "../../src/screens/share/sharePicture";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, tokens } from "../kit";

// Share a run (ROADMAP Stage 5 39a), through the whole app: a run's page, its Share button, the Share page's two cards
// (Your photo and Sticker; Kd: no Poster), Edit card, a photo chosen or taken with the app's own camera, Share and Save
// to phone. The worst thing it could do to a real person: put a business's name on a run's card, which since 39c's
// click-through carries none (Kd: a workout's card carries it, for its members only: `shareWorkout.test.tsx`), so nobody
// advertises a place on a run they did not do there. Then: the card's numbers are the run page's own, and nothing of the
// card goes to the server.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const RUNS = "/v1/geo/runs";
const { shots } = jest.requireMock<{ shots: { made: { view: unknown; options: { format: string; width: number; height: number } }[]; fails: boolean } }>("react-native-view-shot");
const { photos } = jest.requireMock<{ photos: { saved: string[]; granted: boolean; asked: number } }>("expo-media-library");
const { picker } = jest.requireMock<{ picker: { next: unknown; opened: number; taken: unknown; cameraOpened: number; allowed: boolean } }>("expo-image-picker");
const camera = jest.requireMock<{ camera: { permission: unknown; afterAsk: unknown; asked: number; pictures: number } }>("expo-camera").camera;
const { drawing } = jest.requireMock<{ drawing: { fails: boolean } }>("expo-image-manipulator");
const { instagram } = jest.requireMock<{
  instagram: { there: boolean; asked: number; opened: { appId: string; sticker: string; backdrop: string | null; top: string; bottom: string }[]; opens: boolean; missing: boolean; fails: boolean; reset: () => void };
}>("../../src/screens/share/instagramNative");
const GRANTED = { granted: true, canAskAgain: true, status: "granted", expires: "never" };

// Android's own answers (Kd's phone is Android 15): a test that is about an iPhone or an older Android says so.
let wasOS: typeof Platform.OS;
let wasVersion: typeof Platform.Version;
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
  drawing.fails = false;
  instagram.reset();
  await Promise.resolve();
});

const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const LOTUS = "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b";
const PULSE = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";
/** A place on the Gym tab, as `/v1/orgs/mine` answers it. */
const place = (id: string, name: string, isMember: boolean, staffRole: "owner" | "trainer" | null = null) => ({
  id, name, slug: name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", clockFormat: "12h", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole, isMember, joinedAt: isMember ? "2026-10-01T00:00:00.000Z" : null,
});

/** A run going north from Guwahati, saved yesterday at 7:12. */
function makeRun(more: Partial<RunDetail> = {}): RunDetail {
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
function shareServer(run: RunDetail, orgs: unknown[]) {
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
function newest<T>(all: T[]): T {
  const one = all.at(-1);
  if (one === undefined) throw new Error("none on screen");
  return one;
}

/** From the app's first screen to the run's own page, then Share: the Share page, its reel given a phone's room. */
async function openShare(s: ReturnType<typeof shareServer>) {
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
async function swipeTo(i: number) {
  const step = 400 * 0.72 + 12;
  await act(async () => {
    await fireEvent.scroll(screen.getByTestId("share-reel"), { nativeEvent: { contentOffset: { x: i * step, y: 0 }, contentSize: { width: 1000, height: 560 }, layoutMeasurement: { width: 400, height: 560 } } });
    await Promise.resolve();
  });
}

/** The card off the screen has drawn: its photo loaded, whole and blurred, or for a sticker its layout done. */
async function pictureDrawn(kind: "photo" | "sticker") {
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
async function photoShown() {
  await act(async () => {
    await fireEvent(screen.getByTestId("share-card-photo-art"), "load");
    await fireEvent(screen.getByTestId("share-card-photo-blur"), "load");
  });
}

/** Choose a photo from the phone's photos: the picker gives it back, and it loads on the card. */
async function choosePhoto(uri = "file:///photos/after-run.jpg") {
  await fireEvent.press(screen.getByRole("button", { name: "Add a photo" }));
  picker.next = { canceled: false, assets: [{ uri, width: 3000, height: 4000 }] };
  await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
}

const cardText = (kind: "photo" | "sticker") => within(screen.getByTestId(`share-card-${kind}`));

describe("the business's name: on no run's card (Kd, 39c's click-through: \"the business name in meal and runing is not needed\")", () => {
  it("a member of Iron House has no business's name on any run card, nor on the picture that leaves the phone, nor in Edit card", async () => {
    const s = shareServer(makeRun(), [place(PULSE, "Pulse Studio", false, "owner"), place(IRON, "Iron House Fitness", true), place(LOTUS, "Lotus Yoga", true)]);
    await openShare(s);
    for (const kind of ["photo", "sticker"] as const) {
      expect(within(screen.getByTestId(`share-card-${kind}`)).queryByTestId("share-business")).toBeNull();
      for (const name of ["Iron House Fitness", "Lotus Yoga", "Pulse Studio"]) expect(cardText(kind).queryByText(name)).toBeNull();
    }
    expect(screen.getByLabelText(/^Your photo card: 5\.20 km, Morning Run$/)).toBeTruthy();
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    const made = within(await screen.findByTestId("share-picture"));
    expect(made.queryByTestId("share-business")).toBeNull();
    expect(made.queryByText("Iron House Fitness")).toBeNull();
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    // A member of two has nothing to pick on a run's card.
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    expect(screen.queryByText("Business name")).toBeNull();
    expect(screen.queryByText("Lotus Yoga")).toBeNull();
  });

  it("a run's card is shown and shared though the person's businesses could not be read", async () => {
    const s = shareServer(makeRun(), [place(IRON, "Iron House Fitness", true)]);
    const ask: Ask = async (url, init) => {
      if (new URL(url).pathname === "/v1/orgs/mine") throw new Error("no signal");
      return s.ask(url, init);
    };
    await openShare({ ...s, ask });
    expect(screen.queryByText("Your card couldn't load.")).toBeNull();
    expect(cardText("sticker").getByText("5.20")).toBeTruthy();
  });
});

describe("the card's numbers are the run page's own", () => {
  it("each number on the card is one the run's page shows, the distance first and the record in gold", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    const card = cardText("sticker");
    // The run's page, under the Share page, shows the same numbers in its own words.
    for (const [onCard, onPage] of [["5.20", "5.20"], ["29:00", "29:00"], ["5:35", "5:35"], ["338", "338"], ["12", "12 m"], ["152", "152 bpm"]] as const) {
      expect(card.getByText(onCard)).toBeTruthy();
      expect(screen.getAllByText(onPage).length).toBeGreaterThan(card.getAllByText(onCard).length - 1);
    }
    for (const word of ["km", "Time", "Per km", "Kcal", "m climbed", "bpm"]) expect(card.getByText(word)).toBeTruthy();
    expect(card.getByText(/Your fastest 5K/)).toBeTruthy();
    expect(card.getByText(/^Morning Run · /)).toBeTruthy();
  });

  it("a run with no strap, no climb worked out and no record shows none of them, never a 0 or a dash", async () => {
    const s = shareServer(makeRun({ heartAvg: null, heartMax: null, climbM: null, records: [] }), []);
    await openShare(s);
    const card = cardText("sticker");
    expect(card.queryByText("bpm")).toBeNull();
    expect(card.queryByText("m climbed")).toBeNull();
    expect(card.queryByText(/Your fastest|Your longest/)).toBeNull();
    expect(card.queryByText("--")).toBeNull();
  });

  it("an indoor run has no route and no climb", async () => {
    const s = shareServer(makeRun({ indoor: true, polyline: null, shape: null, trackStarts: [], climbM: null, records: [], distanceFrom: "steps", steps: 6400 }), []);
    await openShare(s);
    expect(cardText("sticker").queryByText("m climbed")).toBeNull();
    expect(screen.queryAllByTestId("share-route")).toHaveLength(0);
  });
});

describe("Edit card", () => {
  it("a title emptied leaves no title: the day alone (Kd, 39c's click-through)", async () => {
    await openShare(shareServer(makeRun(), []));
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    await fireEvent.changeText(screen.getByLabelText("Title"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    for (const kind of ["photo", "sticker"] as const) {
      expect(cardText(kind).queryByText(/Morning Run/)).toBeNull();
      expect(cardText(kind).getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/)).toBeTruthy();
    }
  });

  it("changes the title and turns a number off; the distance has no switch", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    expect(screen.queryByLabelText("Distance")).toBeNull();
    expect(screen.getByLabelText("Time")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Calories"), "valueChange", false);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Sunrise 5K");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    const card = cardText("sticker");
    expect(card.queryByText("Kcal")).toBeNull();
    expect(card.queryByText("338")).toBeNull();
    expect(card.getByText(/^Sunrise 5K · /)).toBeTruthy();
    expect(card.getByText("5.20")).toBeTruthy();
    // The picture made carries the same choices as the card on the page (round one, T1).
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    const made = within(await screen.findByTestId("share-picture"));
    expect(made.getByText(/^Sunrise 5K · /)).toBeTruthy();
    expect(made.queryByText("Kcal")).toBeNull();
    expect(made.queryByText("338")).toBeNull();
    await pictureDrawn("sticker");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    // The run itself is not renamed: nothing is sent.
    expect(s.requests.filter((r) => r.path.startsWith(RUNS) && r.method !== "GET")).toEqual([]);
  });
});

describe("Share and Save to phone: made on the phone, nothing sent to the server", () => {
  it("two cards, Your photo and the Sticker: no Poster (Kd, 2026-12-06)", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    expect(screen.getByTestId("share-card-photo")).toBeTruthy();
    expect(screen.getByTestId("share-card-sticker")).toBeTruthy();
    expect(screen.queryByTestId("share-card-poster")).toBeNull();
    expect(screen.queryByText("Poster")).toBeNull();
  });

  it("a photo chosen says it is being added until it shows, then is made into a 1080 by 1920 JPEG and handed to the phone's own share list under its title's name", async () => {
    const s = shareServer(makeRun(), [place(IRON, "Iron House Fitness", true)]);
    await openShare(s);
    expect(screen.getByText("Your photo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    await choosePhoto();
    expect(picker.opened).toBe(1);
    // At once, in the card's own place: nothing can be shared until the photo is on it.
    expect(await screen.findByText("Adding your photo…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share" }).props.accessibilityState).toMatchObject({ disabled: true });
    await photoShown();
    expect(screen.queryByText("Adding your photo…")).toBeNull();
    expect(screen.getByRole("button", { name: "Change photo" })).toBeTruthy();
    const before = s.requests.length;
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(shots.made).toHaveLength(1);
    expect(shots.made[0]?.options).toMatchObject({ format: "jpg", width: 1080, height: 1920 });
    expect(jest.mocked(Sharing.shareAsync).mock.calls[0]).toEqual([expect.stringMatching(/\/KWAZO Morning Run\.jpg$/), { mimeType: "image/jpeg", dialogTitle: "Share your run" }]);
    expect(s.requests.slice(before)).toEqual([]);
  });

  it("the whole photo is on the card, never cut: drawn whole over the same photo blurred", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto();
    expect(screen.getByTestId("share-card-photo-art").props.resizeMode).toBe("contain");
    expect(screen.getByTestId("share-card-photo-blur").props.resizeMode).toBe("cover");
    expect(screen.getByTestId("share-card-photo-blur").props.blurRadius).toBeGreaterThan(0);
  });

  it("the sticker is a see-through PNG; Save to phone puts it in Photos and says so, asking nothing on a new phone", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    expect(await screen.findByText("Sticker")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    expect(shots.made[0]?.options).toMatchObject({ format: "png", width: 1080, height: 1920 });
    expect(photos.saved).toEqual([expect.stringMatching(/\/KWAZO Morning Run sticker\.png$/)]);
    expect(photos.asked).toBe(0);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("a picture that cannot be made says so where it was pressed, and nothing is shared", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    shots.fails = true;
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Couldn't share the card. Try again.")).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("Take a photo opens the app's own camera, never the phone's camera app; the photo taken goes on the card", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await fireEvent.press(screen.getByRole("button", { name: "Add a photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Take a photo" }));
    expect(await screen.findByTestId("post-camera")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    expect(await screen.findByText("Adding your photo…")).toBeTruthy();
    expect(camera.pictures).toBe(1);
    expect(picker.cameraOpened).toBe(0);
    expect(screen.queryByTestId("post-camera")).toBeNull();
    await photoShown();
    expect(screen.getByRole("button", { name: "Share" }).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("the camera not allowed: the camera page asks, in the words of the card", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await fireEvent.press(screen.getByRole("button", { name: "Add a photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Take a photo" }));
    expect(await screen.findByText("Allow camera access")).toBeTruthy();
    expect(screen.getByText("Take a photo for your run's card.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow camera" })).toBeTruthy();
  });

  it("on Android 10 Save to phone asks once; a no is said in one line, and nothing is saved (round one, T2)", async () => {
    Object.defineProperty(Platform, "Version", { value: 29, configurable: true });
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    expect(photos.asked).toBe(1);
    photos.granted = false;
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("KWAZO can't save to your photos. Allow it in your phone's settings.")).toBeTruthy();
    expect(photos.asked).toBe(2);
    expect(photos.saved).toHaveLength(1);
  });

  it("on an iPhone Save to phone asks before it adds to Photos, as an iPhone needs (round one, H1)", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    expect(photos.asked).toBe(1);
    expect(photos.saved).toHaveLength(1);
  });

  it("a card whose picture never draws is given up after 8 seconds, said in one line, and nothing is shared (round one, T3)", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByTestId("share-picture")).toBeTruthy();
    // The card's layout is never said: as a picture that never loads.
    expect(await screen.findByText("Couldn't make the card. Try again.", {}, { timeout: 12_000 })).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId("share-picture")).toBeNull();
  }, 20_000);

  it("a photo gone from the phone before Share is never sent as a card without it (round one, L2)", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto();
    await photoShown();
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    await act(async () => {
      await fireEvent(await screen.findByTestId("share-picture-art"), "error");
    });
    expect(await screen.findByText("Couldn't make the card. Try again.")).toBeTruthy();
    expect(shots.made).toHaveLength(0);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("each press lets the older pictures go: two in the app's cache at most, the one made and the one sent before it (round one, L4)", async () => {
    const { Directory, Paths } = jest.requireMock<{ Directory: new (at: unknown) => { list: () => { name: string }[] }; Paths: { cache: unknown } }>("expo-file-system");
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    for (let i = 0; i < 3; i++) {
      await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
      await pictureDrawn("sticker");
      expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(photos.saved).toHaveLength(3);
    expect(new Directory(Paths.cache).list().filter((entry) => entry.name.startsWith("share-"))).toHaveLength(2);
  });

  it("a photo the phone cannot draw as it is is made a JPEG once and shown; one that still cannot is said so", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto("file:///photos/odd.heic");
    await act(async () => {
      await fireEvent(screen.getByTestId("share-card-photo-art"), "error");
    });
    await waitFor(() => {
      expect(screen.getByTestId("share-card-photo-art").props.source).toEqual({ uri: "file:///cache/small.jpg" });
    });
    await act(async () => {
      await fireEvent(screen.getByTestId("share-card-photo-art"), "error");
    });
    expect(await screen.findByText("Couldn't add that photo. Choose another.")).toBeTruthy();
    expect(screen.queryByTestId("share-card-photo-art")).toBeNull();
  });
});

// Straight into an Instagram story (ROADMAP Stage 5 39d): Instagram's own story screen, opened with the card's words as a
// sticker the person moves and sizes there. The worst thing it could do to a real person: open Instagram with a picture
// that is not the card on their screen (another photo, another run's numbers, words they turned off).
describe("Add to Instagram story: the card on the screen, as a sticker (39d)", () => {
  const STORY = "Add to Instagram story";

  it("the worst thing: from the Sticker, Instagram is handed the sticker the card shows, as edited, and nothing before the press", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Calories"), "valueChange", false);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Sunrise 5K");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await swipeTo(1);
    expect(await screen.findByText("Sticker")).toBeTruthy();
    expect(instagram.opened).toEqual([]);
    const before = s.requests.length;
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    // The picture drawn is the sticker on the page: its words, the title typed, the number turned off left off.
    const made = within(await screen.findByTestId("share-picture"));
    expect(screen.queryByTestId("share-picture-art")).toBeNull();
    expect(made.getByText("5.20")).toBeTruthy();
    expect(made.getByText(/^Sunrise 5K · /)).toBeTruthy();
    expect(made.queryByText(/Morning Run/)).toBeNull();
    expect(made.queryByText("338")).toBeNull();
    expect(made.queryByText("Kcal")).toBeNull();
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(shots.made).toHaveLength(1);
    expect(shots.made[0]?.options).toMatchObject({ format: "png", width: 1080, height: 1920 });
    // The file made from that drawing, and no photo: the app's own dark colour behind it.
    const story = instagram.opened[0];
    expect(story?.sticker).toMatch(/\/share-\d+\/KWAZO Sunrise 5K sticker\.png$/);
    expect(story).toEqual({ appId: INSTAGRAM_APP_ID, sticker: story?.sticker, backdrop: null, top: "#0A0908", bottom: "#0A0908" });
    expect(INSTAGRAM_APP_ID).toMatch(/^\d{15,16}$/);
    // Nothing else: not the share list, not Photos, not the server; and the page says nothing over Instagram's.
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(photos.saved).toEqual([]);
    expect(s.requests.slice(before)).toEqual([]);
    expect(screen.queryByText("Couldn't open Instagram. Try again.")).toBeNull();
    expect(screen.queryByTestId("share-picture")).toBeNull();
  });

  it("from Your photo: the card's words as the sticker, then the photo on the card without its words behind them, never another photo", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto("file:///photos/summit.jpg");
    await photoShown();
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    // First the words, drawn as the sticker is: no photo under them.
    const words = within(await screen.findByTestId("share-picture"));
    expect(screen.queryByTestId("share-picture-art")).toBeNull();
    expect(words.getByText("5.20")).toBeTruthy();
    expect(words.getByText(/^Morning Run · /)).toBeTruthy();
    expect(screen.queryByTestId("share-picture-shade")).toBeNull();
    await pictureDrawn("sticker");
    // Then the photo chosen, whole over its blur, with no word on it.
    const art = await screen.findByTestId("share-picture-art");
    expect(art.props.source).toEqual({ uri: "file:///photos/summit.jpg" });
    expect(art.props.resizeMode).toBe("contain");
    expect(screen.getByTestId("share-picture-blur").props.source).toEqual({ uri: "file:///photos/summit.jpg" });
    // With the card's dark corners, so the words read over a white photo as they do on the card (39d's walk).
    expect(screen.getByTestId("share-picture-shade")).toBeTruthy();
    const photo = within(screen.getByTestId("share-picture"));
    expect(photo.queryByText("5.20")).toBeNull();
    expect(photo.queryByText(/Morning Run/)).toBeNull();
    expect(instagram.opened).toEqual([]);
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(shots.made.map((m) => m.options.format)).toEqual(["png", "jpg"]);
    const story = instagram.opened[0];
    expect(story?.sticker).toMatch(/\/share-\d+\/KWAZO Morning Run sticker\.png$/);
    expect(story?.backdrop).toMatch(/\/share-\d+\/KWAZO Morning Run photo\.jpg$/);
    expect(story).toEqual({ appId: INSTAGRAM_APP_ID, sticker: story?.sticker, backdrop: story?.backdrop, top: "#0A0908", bottom: "#0A0908" });
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId("share-picture")).toBeNull();
  });

  it("a story's two pictures stay while it may be open in Instagram: the next press leaves them (round one, L2)", async () => {
    const { File } = jest.requireMock<{ File: new (uri: string) => { exists: boolean } }>("expo-file-system");
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto();
    await photoShown();
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    const story = instagram.opened[0];
    // One folder for the press: both pictures in it.
    expect(story?.sticker.slice(0, story.sticker.lastIndexOf("/"))).toBe(story?.backdrop?.slice(0, story.backdrop.lastIndexOf("/")));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await fireEvent.press(screen.getByRole("button", { name: "Save to phone" }));
    await pictureDrawn("photo");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    expect(new File(story?.sticker ?? "").exists).toBe(true);
    expect(new File(story?.backdrop ?? "").exists).toBe(true);
  });

  it("each press hands Instagram the pictures it made, never an earlier press's", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Second go");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(2);
    });
    expect(instagram.opened[1]?.sticker).toMatch(/\/KWAZO Second go sticker\.png$/);
    expect(instagram.opened[1]?.sticker).not.toBe(instagram.opened[0]?.sticker);
  });

  it("offered only once the card can go: not on Your photo before it has a photo, the buttons not moving when it is", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    expect(screen.queryByRole("button", { name: STORY })).toBeNull();
    // Its room, a finger's height, is there on the card with no photo, so Share and Save to phone stand in one place on both
    // cards (round one, T2).
    expect(StyleSheet.flatten(screen.getByTestId("share-story-room").props.style)).toMatchObject({ minHeight: sizes.press });
    await swipeTo(1);
    expect(await screen.findByRole("button", { name: STORY })).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId("share-story-room").props.style)).toMatchObject({ minHeight: sizes.press });
  });

  it("not offered on a phone without Instagram, and never asked again while the page is open", async () => {
    instagram.there = false;
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    expect(await screen.findByText("Sticker")).toBeTruthy();
    expect(screen.queryByRole("button", { name: STORY })).toBeNull();
    expect(screen.queryByTestId("share-story-room")).toBeNull();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
    expect(instagram.asked).toBe(1);
  });

  it("not offered where the app has no such code: an iPhone, until item 41 brings it, or a copy built before it", async () => {
    instagram.missing = true;
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    expect(await screen.findByText("Sticker")).toBeTruthy();
    expect(screen.queryByRole("button", { name: STORY })).toBeNull();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
  });

  it("not offered where asking the phone fails, and the page is as it was", async () => {
    instagram.fails = true;
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    expect(await screen.findByText("Sticker")).toBeTruthy();
    expect(screen.queryByRole("button", { name: STORY })).toBeNull();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
  });

  it("Instagram gone since the page opened is said plainly, not offered again, and the page goes on working (round one, L3)", async () => {
    instagram.opens = false;
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Instagram isn't on this phone.")).toBeTruthy();
    expect(screen.queryByText("Couldn't open Instagram. Try again.")).toBeNull();
    expect(instagram.opened).toHaveLength(1);
    // Never a Try again that cannot work: the button goes, its room stays, so nothing moves.
    expect(screen.queryByRole("button", { name: STORY })).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("share-story-room").props.style)).toMatchObject({ minHeight: sizes.press });
    // Share still works, and its press clears the line.
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    expect(screen.queryByText("Instagram isn't on this phone.")).toBeNull();
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
  });

  it("a picture that cannot be made, or Instagram's code failing, is said the same way, and Instagram is handed nothing", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await swipeTo(1);
    shots.fails = true;
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    expect(await screen.findByText("Couldn't open Instagram. Try again.")).toBeTruthy();
    expect(instagram.opened).toEqual([]);
    shots.fails = false;
    instagram.fails = true;
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(screen.queryByTestId("share-picture")).toBeNull();
    });
    expect(screen.getByText("Couldn't open Instagram. Try again.")).toBeTruthy();
    expect(instagram.opened).toEqual([]);
  });

  it("a photo gone from the phone before the press: Instagram is handed nothing, never the words over no photo", async () => {
    const s = shareServer(makeRun(), []);
    await openShare(s);
    await choosePhoto();
    await photoShown();
    await fireEvent.press(screen.getByRole("button", { name: STORY }));
    await pictureDrawn("sticker");
    await act(async () => {
      await fireEvent(await screen.findByTestId("share-picture-art"), "error");
    });
    expect(await screen.findByText("Couldn't make the card. Try again.")).toBeTruthy();
    expect(shots.made).toHaveLength(1);
    expect(instagram.opened).toEqual([]);
  });
});
