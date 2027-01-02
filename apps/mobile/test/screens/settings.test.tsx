import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Linking, Platform } from "react-native";
import { MY_PICTURE_PATH, LEGAL_FACTS, START_WORDS, missingPlanInputSchema } from "@app/shared";
import { App } from "../../src/App";
import { NO_ANSWER } from "../../src/screens/SignIn";
import { memberSinceText, signInWays } from "../../src/screens/Settings";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import type { Ask } from "../../src/session/calls";
import { appleHealthNative } from "../../src/watch/appleHealthNative";
import { RAVI, fakeServer, kept, lost, memoryStore, never, profile, refusal, tokens, type Reply, type Route } from "../kit";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const HIDE_ME = "/v1/users/me/leaderboard";
const ME = "/v1/users/me";
const SETUP = "/v1/users/me/onboarding";
const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const org = (gym: { id: string; name: string }) => ({
  ...gym,
  city: null,
  orgType: "gym",
  clockFormat: "12h",
  slug: gym.name.toLowerCase().replace(" ", "-"),
  timezone: "Asia/Kolkata",
  locale: "en",
  currencyDisplay: "INR",
  status: "active",
  staffRole: null,
  isMember: true,
  joinedAt: "2026-10-01T00:00:00.000Z",
});
const leaderboardOf = (hidden: boolean, gymName: string) => ({
  gymId: IRON.id,
  gymName,
  timezone: "Asia/Kolkata",
  board: "gym_days",
  period: "this_week",
  from: "2026-10-26",
  to: "2026-11-01",
  circleDays: ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"],
  status: "shown",
  boardsOff: [],
  ranked: 1,
  rows: [],
  me: { value: 2, place: null, hidden: hidden ? "self" : null, toNextPlace: null, nextPlace: null, circles: [] },
  asOf: "2026-11-01T06:00:00.000Z",
});

/** The server's own person: a name, units and Hide me that only its answers change. */
function account() {
  const held = { displayName: RAVI.displayName, units: RAVI.units, hidden: false };
  const me: Route = (body) => {
    if (body !== undefined) Object.assign(held, body);
    return { status: 200, body: { user: { ...profile(true).user, displayName: held.displayName, units: held.units } } };
  };
  const hide: Route = (body) => {
    if (body !== undefined) held.hidden = (body as { hidden: boolean }).hidden;
    return { status: 200, body: { hidden: held.hidden, hideMe: held.hidden, under18: false } };
  };
  return { held, me, hide };
}

/** The leaderboard route names its query, which the kit's server leaves out. */
function withBoard(server: ReturnType<typeof fakeServer>, hidden: () => boolean): Ask {
  return async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname !== `/v1/orgs/${IRON.id}/leaderboard`) return server.ask(url, init);
    return { ok: true, status: 200, json: () => Promise.resolve(leaderboardOf(hidden(), IRON.name)) };
  };
}

/** The app coming back to the front, as Android says it. */
function listenForComeBack(): () => Promise<void> {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listeners.push(handler as (state: string) => void);
    return { remove: () => undefined };
  });
  return async () => {
    await act(() => {
      for (const one of listeners) one("active");
    });
  };
}
afterEach(() => {
  jest.restoreAllMocks();
});

const DOB = "/v1/users/me/date-of-birth";
const THIS_YEAR = new Date().getFullYear();
/** A wheel turned a row at a time, down (positive) or up (negative), as a screen reader turns it. */
async function spin(label: string, rows: number) {
  const wheel = screen.getByTestId(`wheel-${label}`);
  const actionName = rows > 0 ? "increment" : "decrement";
  for (let i = 0; i < Math.abs(rows); i += 1) await act(() => fireEvent(wheel, "accessibilityAction", { nativeEvent: { actionName } }));
}
const saveIs = (state: "off" | "on") => {
  expect(screen.getByRole("button", { name: START_WORDS.saveDate }).props.accessibilityState).toMatchObject({ disabled: state === "off" });
};
/** The server's date of birth, which only Change's answer moves, and every Change it was sent. */
function bornOn(start: string) {
  const held = { born: start };
  const asked: unknown[] = [];
  const me: Route = () => ({ status: 200, body: { user: { ...profile(true).user, dateOfBirth: held.born } } });
  const change =
    (answer?: Reply): Route =>
    (body) => {
      asked.push(body);
      if (answer !== undefined) return answer;
      held.born = (body as { dateOfBirth: string }).dateOfBirth;
      return { status: 200, body: { result: "saved", dateOfBirth: held.born } };
    };
  return { held, asked, me, change };
}

async function openSettings(ask: Ask, store = memoryStore(kept(1)), turnedAway = memoryStore()) {
  await render(<App extra={extra} ask={ask} store={store} wait={noWait} turnedAwayStore={turnedAway} />);
  const tab = (await screen.findAllByRole("tab"))[4];
  if (tab === undefined) throw new Error("no fifth tab");
  await fireEvent.press(tab);
  await fireEvent.press(await screen.findByLabelText("Settings"));
  return store;
}
const routes = (over: Record<string, Route> = {}): Record<string, Route> => ({
  "/v1/auth/refresh": ok({ tokens: tokens(2) }),
  "/v1/orgs/mine": ok({ orgs: [org(IRON)], formerOrgs: [] }),
  ...over,
});

describe("Hide me in Settings is the leaderboards' own (the worst thing: Settings says hidden while a board shows the person)", () => {
  it("switched on in Settings, the server holds it and the gym's Leaderboard opens with it on", async () => {
    const acct = account();
    const server = fakeServer(routes({ [ME]: acct.me, [HIDE_ME]: acct.hide }));
    await openSettings(withBoard(server, () => acct.held.hidden));
    const settingsSwitch = await screen.findByLabelText("Hide me on leaderboards");
    expect(settingsSwitch.props.value).toBe(false);
    await act(() => fireEvent(settingsSwitch, "valueChange", true));
    await waitFor(() => {
      expect(screen.getByLabelText("Hide me on leaderboards").props.value).toBe(true);
    });
    expect(server.asked.filter((a) => a.path === HIDE_ME && a.method === "PUT").map((a) => a.body)).toEqual([{ hidden: true }]);
    expect(acct.held.hidden).toBe(true);

    await fireEvent.press(screen.getByLabelText("Close"));
    const gymTab = (await screen.findAllByRole("tab"))[3];
    if (gymTab === undefined) throw new Error("no fourth tab");
    await fireEvent.press(gymTab);
    await fireEvent.press(await screen.findByLabelText(`Leaderboard at ${IRON.name}`));
    const boardSwitch = await within(screen.getByTestId("leaderboard-page")).findByLabelText("Hide me on leaderboards");
    expect(boardSwitch.props.value).toBe(true);
  });

  it("changed on another screen while Settings is open, it shows the server's answer when the app comes back", async () => {
    const comeBack = listenForComeBack();
    const acct = account();
    const server = fakeServer(routes({ [ME]: acct.me, [HIDE_ME]: acct.hide }));
    await openSettings(server.ask);
    expect((await screen.findByLabelText("Hide me on leaderboards")).props.value).toBe(false);
    acct.held.hidden = true;
    acct.held.displayName = "Ravi Kumar";
    acct.held.units = "imperial";
    await comeBack();
    await waitFor(() => {
      expect(screen.getByLabelText("Hide me on leaderboards").props.value).toBe(true);
    });
    expect((await within(screen.getByTestId("settings-page")).findAllByText("Ravi Kumar")).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getByLabelText("Pounds, feet and inches").props.accessibilityState).toMatchObject({ selected: true });
    });
  });

  it("shows the server's answer, not the press: a refused save leaves it off and says why", async () => {
    const acct = account();
    const server = fakeServer(
      routes({
        [ME]: acct.me,
        [HIDE_ME]: (body) => (body === undefined ? acct.hide(undefined) : refusal(429, "rate_limited", "Too many changes. Try again in a minute.")),
      }),
    );
    await openSettings(server.ask);
    await act(() => fireEvent(screen.getByLabelText("Hide me on leaderboards"), "valueChange", true));
    expect(await screen.findByText("Too many changes. Try again in a minute.")).toBeTruthy();
    expect(screen.getByLabelText("Hide me on leaderboards").props.value).toBe(false);
  });

  it("with no signal it says so and shows what the server last said", async () => {
    let gone = false;
    const acct = account();
    const server = fakeServer(routes({ [ME]: acct.me, [HIDE_ME]: (body) => (gone ? lost() : acct.hide(body)) }));
    await openSettings(server.ask);
    await screen.findByLabelText("Hide me on leaderboards");
    gone = true;
    await act(() => fireEvent(screen.getByLabelText("Hide me on leaderboards"), "valueChange", true));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.getByLabelText("Hide me on leaderboards").props.value).toBe(false);
  });
});

describe("A name changed elsewhere", () => {
  it("a name and units changed on another device show when Settings opens", async () => {
    const acct = account();
    acct.held.displayName = "Ravi Kumar";
    acct.held.units = "imperial";
    const server = fakeServer(routes({ [ME]: acct.me }));
    const store = await openSettings(server.ask);
    expect((await within(screen.getByTestId("settings-page")).findAllByText("Ravi Kumar")).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getByLabelText("Pounds, feet and inches").props.accessibilityState).toMatchObject({ selected: true });
    });
    expect((JSON.parse(store.value ?? "{}") as { user: { displayName: string; units: string } }).user).toMatchObject({ displayName: "Ravi Kumar", units: "imperial" });
  });
});

describe("Units", () => {
  it("lb · ft is saved to the account and kept on the phone", async () => {
    const acct = account();
    const server = fakeServer(routes({ [ME]: acct.me }));
    const store = await openSettings(server.ask);
    const imperial = await screen.findByLabelText("Pounds, feet and inches");
    expect(screen.getByLabelText("Kilograms and centimetres").props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(imperial);
    await waitFor(() => {
      expect(screen.getByLabelText("Pounds, feet and inches").props.accessibilityState).toMatchObject({ selected: true });
    });
    expect(server.asked.filter((a) => a.path === ME && a.method === "PATCH").map((a) => a.body)).toEqual([{ units: "imperial" }]);
    expect((JSON.parse(store.value ?? "{}") as { user: { units: string } }).user.units).toBe("imperial");
  });

  it("a press made before Settings' opening read answers is not undone by that read", async () => {
    const acct = account();
    let letGo = (): void => undefined;
    // Only the read Settings makes as it opens is held back.
    let armed = false;
    const server = fakeServer(
      routes({
        [ME]: (body) => {
          if (body !== undefined || !armed) return acct.me(body);
          armed = false;
          const then = acct.me(undefined);
          return new Promise<Reply>((resolve) => {
            letGo = () => {
              resolve(then);
            };
          });
        },
      }),
    );
    const store = memoryStore(kept(1));
    await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));
    armed = true;
    await fireEvent.press(await screen.findByLabelText("Settings"));
    await fireEvent.press(await screen.findByLabelText("Pounds, feet and inches"));
    expect(armed).toBe(false);
    await waitFor(() => {
      expect(acct.held.units).toBe("imperial");
    });
    await act(() => {
      letGo();
      return new Promise<void>((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.getByLabelText("Pounds, feet and inches").props.accessibilityState).toMatchObject({ selected: true });
    expect((JSON.parse(store.value ?? "{}") as { user: { units: string } }).user.units).toBe("imperial");
  });

  it("with no signal it stays as it was and says so", async () => {
    const acct = account();
    const server = fakeServer(routes({ [ME]: (body) => (body === undefined ? acct.me(undefined) : lost()) }));
    await openSettings(server.ask);
    await fireEvent.press(await screen.findByLabelText("Pounds, feet and inches"));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.getByLabelText("Kilograms and centimetres").props.accessibilityState).toMatchObject({ selected: true });
  });
});

describe("What each place can see", () => {
  it("lists each place the person belongs to and opens its list", async () => {
    await openSettings(fakeServer(routes()).ask);
    await fireEvent.press(await screen.findByLabelText(`What ${IRON.name} can see`));
    expect(await screen.findByText("While you’re a member.")).toBeTruthy();
    expect(screen.getByText("Never")).toBeTruthy();
  });

  it("is not there for somebody with no place", async () => {
    await openSettings(fakeServer(routes({ "/v1/orgs/mine": ok({ orgs: [], formerOrgs: [] }), [HIDE_ME]: account().hide })).ask);
    await screen.findByText("Account");
    expect(screen.queryByText("Your privacy")).toBeNull();
  });
});

// ROADMAP Stage 5 21o (Kd, 2026-12-29: "some of the things that should only be shown to a user who is using kwazo through a
// business is also being shown to a indivisual user like hide me in leaderboard").
describe("Hide me is for whoever is on a board (the worst thing: a member loses it and is seen on a leaderboard)", () => {
  const noPlaces = ok({ orgs: [], formerOrgs: [] });
  const down: Route = () => ({ status: 503, body: { error: "unavailable", message: "Down" } });
  const keptAs = (belongs: boolean) => memoryStore(JSON.stringify({ ...(JSON.parse(kept(1)) as Record<string, unknown>), belongs }));

  it("WORST THING: a member keeps Hide me, and still has it when their places could not be read", async () => {
    await openSettings(fakeServer(routes({ [HIDE_ME]: account().hide })).ask);
    expect(await screen.findByLabelText("Hide me on leaderboards")).toBeTruthy();
    expect(await screen.findByText("The same at every place you belong to.")).toBeTruthy();
    await screen.unmount();
    // A member whose phone knows it, and somebody whose places this phone never read: a failed read takes nothing away.
    for (const store of [keptAs(true), memoryStore(kept(1))]) {
      await openSettings(fakeServer(routes({ "/v1/orgs/mine": down, [HIDE_ME]: account().hide })).ask, store);
      expect(await screen.findByLabelText("Hide me on leaderboards")).toBeTruthy();
      await screen.unmount();
    }
  });

  it("while their places are still being read nobody meets the part: it would come and go at each opening for somebody with none (21o's review, T4)", async () => {
    const server = fakeServer(routes({ "/v1/orgs/mine": never, [HIDE_ME]: account().hide }));
    await openSettings(server.ask);
    await waitFor(() => {
      expect(server.asked.some((a) => a.path === HIDE_ME)).toBe(true);
    });
    await act(() => new Promise<void>((done) => setTimeout(done, 30)));
    expect(screen.queryByText("Leaderboards")).toBeNull();
  });

  it("somebody with no business has no Leaderboards part, with their places read or, known on this phone, not", async () => {
    for (const [mine, store] of [[noPlaces, memoryStore(kept(1))], [down, keptAs(false)]] as const) {
      const server = fakeServer(routes({ "/v1/orgs/mine": mine, [HIDE_ME]: account().hide }));
      await openSettings(server.ask, store);
      await screen.findByText("Account");
      await waitFor(() => {
        expect(server.asked.some((a) => a.path === HIDE_ME)).toBe(true);
      });
      await act(() => new Promise<void>((done) => setTimeout(done, 30)));
      expect(screen.queryByText("Leaderboards")).toBeNull();
      expect(screen.queryByLabelText("Hide me on leaderboards")).toBeNull();
      expect(screen.queryByText("Couldn’t load your places.")).toBeNull();
      await screen.unmount();
    }
  });
});

describe("Account", () => {
  it("shows the email, the sign-in and the month the account was made", async () => {
    await openSettings(fakeServer(routes()).ask);
    const page = within(await screen.findByTestId("settings-page"));
    expect(await page.findByText("Member since October 2026")).toBeTruthy();
    expect(page.getByText(RAVI.email)).toBeTruthy();
  });

  // An iPhone offers Sign in with Apple too (41k-i): its Settings named an email code and Google alone (41k-ii's walk).
  // The page is drawn as each phone and read by its words written out, never by the function that wrote them.
  it.each([
    ["an iPhone", "ios", "Email code, Apple or Google", "Email code or Google"],
    ["an Android phone", "android", "Email code or Google", "Email code, Apple or Google"],
  ] as const)("names every way to sign in that %s offers, and no other", async (_, os, says, never) => {
    const was = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: os, configurable: true });
    try {
      await openSettings(fakeServer(routes()).ask);
      const page = within(await screen.findByTestId("settings-page"));
      expect(await page.findByText(says)).toBeTruthy();
      expect(page.queryByText(never)).toBeNull();
      expect(signInWays()).toBe(says);
    } finally {
      Object.defineProperty(Platform, "OS", { value: was, configurable: true });
    }
  });

  it("shows the date of birth given on Before you start; Change opens its wheels on it, and Save waits for another date (14e-i-c)", async () => {
    const dob = bornOn("1994-04-21");
    const server = fakeServer(routes({ [ME]: dob.me, [DOB]: dob.change() }));
    await openSettings(server.ask);
    const page = within(await screen.findByTestId("settings-page"));
    expect(await page.findByText("Date of birth")).toBeTruthy();
    expect(page.getByText("21 April 1994")).toBeTruthy();
    await fireEvent.press(page.getByRole("button", { name: START_WORDS.changeDate }));
    expect(screen.getByTestId(`wheel-${START_WORDS.year}`).props.accessibilityValue).toEqual({ text: "1994" });
    expect(screen.getByTestId(`wheel-${START_WORDS.month}`).props.accessibilityValue).toEqual({ text: "Apr" });
    expect(screen.getByTestId(`wheel-${START_WORDS.day}`).props.accessibilityValue).toEqual({ text: "21" });
    saveIs("off");
    // Four years older: 1990, said in words as it is turned.
    await spin(START_WORDS.year, 4);
    expect(screen.getByText("21 April 1990")).toBeTruthy();
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    saveIs("on");
    await fireEvent.press(screen.getByRole("button", { name: START_WORDS.saveDate }));
    expect(await page.findByText(START_WORDS.dateSaved)).toBeTruthy();
    expect(page.getByText("21 April 1990")).toBeTruthy();
    expect(screen.queryByTestId(`wheel-${START_WORDS.year}`)).toBeNull();
    expect(dob.asked).toHaveLength(1);
    const body = dob.asked[0] as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["appVersion", "dateOfBirth", "locale", "timeZone"]);
    expect(body["dateOfBirth"]).toBe("1990-04-21");
  });

  it("an adult who picks a 17-year-old's date is asked for the parent's tick before Save, and it is sent", async () => {
    const dob = bornOn("1994-04-21");
    const server = fakeServer(routes({ [ME]: dob.me, [DOB]: dob.change() }));
    await openSettings(server.ask);
    const page = within(await screen.findByTestId("settings-page"));
    await fireEvent.press(await page.findByRole("button", { name: START_WORDS.changeDate }));
    // The year newest first: up the wheel to 17 years before this one.
    await spin(START_WORDS.year, 1994 - (THIS_YEAR - 17));
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(screen.getByText(START_WORDS.parentText)).toBeTruthy();
    saveIs("off");
    await fireEvent.press(screen.getByRole("checkbox", { name: START_WORDS.parentTick }));
    saveIs("on");
    const pictureReads = () => server.asked.filter((a) => a.method === "GET" && a.path === MY_PICTURE_PATH).length;
    const before = pictureReads();
    await fireEvent.press(screen.getByRole("button", { name: START_WORDS.saveDate }));
    expect(await page.findByText(START_WORDS.dateSaved)).toBeTruthy();
    expect(dob.asked[0]).toMatchObject({ dateOfBirth: `${String(THIS_YEAR - 17)}-04-21`, parent: "v1" });
    // Under 18 they may have no photo (44d): what the phone holds of their own is asked for again at once, so Edit profile
    // and every circle of theirs follow without the app being opened again.
    await waitFor(() => {
      expect(pictureReads()).toBe(before + 1);
    });
  });

  it("saved under 18, the Leaderboards switch on the same page reads the server again and shows them hidden (round one H1)", async () => {
    const dob = bornOn("1994-04-21");
    const teen = { now: false };
    const hide: Route = () => ({ status: 200, body: { hidden: teen.now, hideMe: false, under18: teen.now } });
    const change = dob.change();
    const server = fakeServer(
      routes({
        [ME]: dob.me,
        [HIDE_ME]: hide,
        [DOB]: (body) => {
          teen.now = true;
          return change(body);
        },
      }),
    );
    await openSettings(server.ask);
    const page = within(await screen.findByTestId("settings-page"));
    expect((await screen.findByLabelText("Hide me on leaderboards")).props.value).toBe(false);
    await fireEvent.press(page.getByRole("button", { name: START_WORDS.changeDate }));
    await spin(START_WORDS.year, 1994 - (THIS_YEAR - 17));
    await fireEvent.press(screen.getByRole("checkbox", { name: START_WORDS.parentTick }));
    await fireEvent.press(screen.getByRole("button", { name: START_WORDS.saveDate }));
    expect(await page.findByText(START_WORDS.dateSaved)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByLabelText("Hide me on leaderboards").props.value).toBe(true);
    });
    expect(screen.getByText("You’re under 18, so you’re hidden until you switch this off.")).toBeTruthy();
  });

  it("under 18 by the date they gave, an adult's date says to write to us, Save stays off and nothing is sent", async () => {
    const teen = `${String(THIS_YEAR - 17)}-01-15`;
    const dob = bornOn(teen);
    const server = fakeServer(routes({ [ME]: dob.me, [DOB]: dob.change() }));
    await openSettings(server.ask);
    const page = within(await screen.findByTestId("settings-page"));
    await fireEvent.press(await page.findByRole("button", { name: START_WORDS.changeDate }));
    // The saved date asks nothing again: no parent's box until the date changes.
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    await spin(START_WORDS.year, 20);
    expect(screen.getByText(START_WORDS.adultByUs)).toBeTruthy();
    expect(within(screen.getByTestId("date-of-birth-by-us")).getByText(LEGAL_FACTS.supportEmail ?? "no address")).toBeTruthy();
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    saveIs("off");
    // A younger date, still under 18, is theirs: the parent's tick, then Save.
    await spin(START_WORDS.year, -21);
    expect(screen.queryByText(START_WORDS.adultByUs)).toBeNull();
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(dob.asked).toEqual([]);
  });

  it("a refusal is said in the box and nothing changes; turned away, the phone shows only the sorry", async () => {
    const dob = bornOn("1994-04-21");
    const refused = refusal(409, "adult_by_us", "To change to a date that makes you 18 or over, write to us at support@getkwazo.com.");
    let answer: Reply = refused;
    const server = fakeServer(routes({ [ME]: dob.me, [DOB]: (body) => dob.change(answer)(body) }));
    const turnedAway = memoryStore();
    await openSettings(server.ask, memoryStore(kept(1)), turnedAway);
    const page = within(await screen.findByTestId("settings-page"));
    await fireEvent.press(await page.findByRole("button", { name: START_WORDS.changeDate }));
    await spin(START_WORDS.year, 1);
    await fireEvent.press(screen.getByRole("button", { name: START_WORDS.saveDate }));
    expect(await screen.findByText("To change to a date that makes you 18 or over, write to us at support@getkwazo.com.")).toBeTruthy();
    expect(page.getByText("21 April 1994")).toBeTruthy();
    answer = { status: 200, body: { result: "turned_away" } };
    await fireEvent.press(screen.getByRole("button", { name: START_WORDS.saveDate }));
    expect(await screen.findByRole("header", { name: START_WORDS.turnedAwayTitle })).toBeTruthy();
    expect(turnedAway.value).not.toBeNull();
  });

  it("Start setup again asks first: Cancel sends nothing; Start again clears setup and opens it, in the units chosen", async () => {
    const missing = [...missingPlanInputSchema.options];
    const cleared = { answers: { displayName: "Ravi", weightGoal: null, fitnessGoals: [], age: null, under18: false, gender: null, heightCm: null, weightKg: null, targetWeightKg: null, pace: null, dayActivity: null, fitnessLevel: null, pushUpsMax: null, plankHoldSeconds: null, trainingDays: null, sessionMinutes: null, availableEquipment: [], trainingPlaces: [], diet: null, mealsPerDay: null, onboardingCompleted: false, updatedAt: null }, plan: null, missing };
    const held = structuredClone(cleared);
    const acct = account();
    acct.held.units = "imperial";
    const server = fakeServer(
      routes({
        [ME]: acct.me,
        [SETUP]: (body) => {
          if (typeof body === "object" && body !== null) Object.assign(held.answers, body);
          return { status: 200, body: held };
        },
      }),
    );
    const store = await openSettings(server.ask, memoryStore(kept(1, { ...RAVI, units: "imperial" })));
    await fireEvent.press(await screen.findByLabelText("Start setup again"));
    await fireEvent.press(await screen.findByLabelText("Cancel"));
    expect(server.asked.some((a) => a.path === SETUP && a.method === "DELETE")).toBe(false);

    await fireEvent.press(screen.getByLabelText("Start setup again"));
    await fireEvent.press(await screen.findByLabelText("Start again"));
    await waitFor(() => {
      expect(server.asked.filter((a) => a.path === SETUP && a.method === "DELETE")).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("setup").props.visible).toBe(true);
    });
    expect((JSON.parse(store.value ?? "{}") as { setupDone?: boolean }).setupDone).not.toBe(true);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(server.asked.filter((a) => a.path === ME && a.method === "PATCH")).toEqual([]);
    // And setup itself is in the units chosen: About you, its first screen since 43b, weighs in pounds.
    await screen.findByRole("header", { name: "About you" });
    expect(within(screen.getByTestId("setup")).getByRole("button", { name: "Pounds, feet and inches" }).props.accessibilityState).toMatchObject({ selected: true });
  });
});

describe("memberSinceText", () => {
  it.each([
    // The month on the phone's own calendar, as the browser shows it: early on the 1st is that month.
    [new Date(2026, 9, 14, 9, 0).toISOString(), "October 2026"],
    [new Date(2026, 10, 1, 3, 0).toISOString(), "November 2026"],
    [new Date(2026, 0, 31, 23, 59).toISOString(), "January 2026"],
    ["not a date", null],
  ])("%s → %s", (at, words) => {
    expect(memberSinceText(at)).toBe(words);
  });
});

describe("Privacy and terms (21b-i)", () => {
  it("Privacy Policy and Terms of Use open the website's pages in the phone's browser", async () => {
    const opened: string[] = [];
    jest.spyOn(Linking, "openURL").mockImplementation((url: string) => {
      opened.push(url);
      return Promise.resolve(true);
    });
    const acct = account();
    const server = fakeServer(routes({ [ME]: acct.me }));
    await render(<App extra={{ ...extra, webUrl: "http://127.0.0.1:5174" }} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    await fireEvent.press(await screen.findByRole("button", { name: "Privacy Policy" }));
    await fireEvent.press(screen.getByRole("button", { name: "Terms of Use" }));
    expect(opened).toEqual(["http://127.0.0.1:5174/privacy", "http://127.0.0.1:5174/terms"]);
    jest.restoreAllMocks();
  });
});

// One Set up for Google Health Connect (40b; Kd, 2026-12-04): Settings' own line beside the heart rate monitor, the same
// set up as the Steps box's and Runs from a watch's.
describe("Google Health Connect", () => {
  interface Health {
    missing: boolean;
    granted: string[];
    allAsks: number;
    disconnects: number;
    stepsStatus: string;
    stepsAllows: string[];
    stepAsks: number;
    pending: boolean;
    reset: () => void;
  }
  const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;
  const OTHER = "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c";
  const HC = "Google Health Connect";
  let wasOS: typeof Platform.OS;
  const linkOf = async (userId: string): Promise<unknown> => JSON.parse((await phoneRunFiles.read(`health-connect-${userId}.json`)) ?? "null");

  beforeEach(() => {
    wasOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    health.reset();
    health.missing = false;
    for (const who of [RAVI.id, OTHER]) for (const kind of ["health-connect", "watch-runs", "steps", "weight"]) phoneRunFiles.remove(`${kind}-${who}.json`);
  });
  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
  });

  it("Set up here asks Android once for runs and steps, and the line says Connected; Disconnect asks first and stops both", async () => {
    await openSettings(fakeServer(routes()).ask);
    // The Me page's Settings line names it, where it sits on the Settings page.
    expect(screen.getByText("Subscription, units, heart rate monitor, Google Health Connect, notifications, privacy and account")).toBeTruthy();
    expect(await screen.findByText(HC)).toBeTruthy();
    expect(screen.getByText("Runs, workouts, steps and weight")).toBeTruthy();
    expect(await screen.findByText("Not set up")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: `Set up ${HC}` }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(setUp.queryByText(/^Another account on this phone/)).toBeNull();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Set up. KWAZO adds your runs, workouts, steps and weight each time you open it.")).toBeTruthy();
    expect(health.allAsks).toBe(1);
    expect(await linkOf(RAVI.id)).toEqual({ version: 1, connected: true, weightAsked: true, weightAllowed: true });
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Connected")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: `Disconnect ${HC}` }));
    expect(await screen.findByText(`KWAZO will stop reading your runs, workouts, steps and weight from ${HC}. Runs, workouts, steps and weight already saved stay in your account.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep connected" }));
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect(health.disconnects).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: `Disconnect ${HC}` }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    expect(health.disconnects).toBe(1);
    expect(health.granted).toEqual([]);
    expect(await linkOf(RAVI.id)).toEqual({ version: 1, connected: false });
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Not set up")).toBeTruthy();
  });

  it("set up, and Android now allows nothing (switched off in Google Health Connect, or another account's Disconnect): the line says Not allowed, as the Steps box and the runs do; Allow opens the one Set up box, which asks once for all three", async () => {
    await phoneRunFiles.write(`health-connect-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true }));
    health.granted = [];
    await openSettings(fakeServer(routes()).ask);
    expect(await screen.findByText(`Not allowed in ${HC}`)).toBeTruthy();
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.getByRole("button", { name: `Disconnect ${HC}` })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow runs, workouts, steps and weight" }));
    // Round one, L1: the same box as Set up, which says first where another account has set it up; Android only when pressed.
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(health.allAsks).toBe(0);
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Set up. KWAZO adds your runs, workouts, steps and weight each time you open it.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect([health.allAsks, health.stepAsks]).toEqual([1, 0]);
  });

  it("Steps left off: the line says so, with Disconnect; its Allow is the Steps box's own (Kd: Allow in its own place only)", async () => {
    await phoneRunFiles.write(`health-connect-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true }));
    health.granted = ["android.permission.health.READ_EXERCISE"];
    await openSettings(fakeServer(routes()).ask);
    expect(await screen.findByText(`Steps not allowed in ${HC}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: `Disconnect ${HC}` })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow steps" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Allow/ })).toBeNull();
  });

  it("Set up with Steps left off in Android's box: it says set up for runs only, never that it adds steps, and the line says Steps not allowed", async () => {
    health.stepsAllows = [];
    await openSettings(fakeServer(routes()).ask);
    await fireEvent.press(await screen.findByRole("button", { name: `Set up ${HC}` }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await screen.findByText(`Set up for exercise and weight. Steps aren't allowed in ${HC}.`)).toBeTruthy();
    expect(screen.queryByText(/KWAZO adds your runs, workouts, steps and weight/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText(`Steps not allowed in ${HC}`)).toBeTruthy();
  });

  it("disconnected since KWAZO was opened: Set up says to close KWAZO and open it again, and asks and keeps nothing", async () => {
    await phoneRunFiles.write(`health-connect-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true }));
    await openSettings(fakeServer(routes()).ask);
    await fireEvent.press(await screen.findByRole("button", { name: `Disconnect ${HC}` }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    // Android 14 and later take the permissions back only when KWAZO closes.
    health.pending = true;
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await fireEvent.press(await screen.findByRole("button", { name: `Set up ${HC}` }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(setUp.getByText("To set up again, close KWAZO and open it again.")).toBeTruthy();
    expect(setUp.queryByRole("button", { name: "Set up" })).toBeNull();
    await fireEvent.press(setUp.getByRole("button", { name: "Done" }));
    expect(health.allAsks).toBe(0);
    expect(await linkOf(RAVI.id)).toEqual({ version: 1, connected: false });
    expect(await screen.findByText("Not set up")).toBeTruthy();
  });

  it("on the phone where another account set it up: Not set up for this person, and the Set up box says the runs and steps may be theirs", async () => {
    await phoneRunFiles.write(`health-connect-${OTHER}.json`, JSON.stringify({ version: 1, connected: true }));
    health.granted = ["android.permission.health.READ_EXERCISE", "android.permission.health.READ_STEPS"];
    await openSettings(fakeServer(routes()).ask);
    expect(await screen.findByText("Not set up")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: `Set up ${HC}` }));
    expect(await screen.findByText(`Another account on this phone has connected ${HC}, so the runs, workouts, steps and weight in it may be theirs.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    expect(health.allAsks).toBe(0);
    expect(await linkOf(RAVI.id)).toBeNull();
  });

  it("a phone that cannot count steps says Runs, workouts and weight; one without Google Health Connect says so, with nothing to press", async () => {
    health.stepsStatus = "none";
    await openSettings(fakeServer(routes()).ask);
    expect(await screen.findByText("Runs, workouts and weight")).toBeTruthy();
    health.missing = true;
    await screen.unmount();
    await openSettings(fakeServer(routes()).ask);
    expect(await screen.findByText("Not on this phone")).toBeTruthy();
    expect(screen.queryByRole("button", { name: `Set up ${HC}` })).toBeNull();
  });
});

// What the iPhone's pictures showed (ROADMAP Stage 5 item 41b-ii): an iPhone never names Android's Health Connect. Its own,
// Apple Health, is read from item 41f-i (runs and workouts) and 41f-ii (steps and weight). Jest's phone is an iPhone.
describe("Settings on an iPhone", () => {
  const health = jest.requireMock<{ health: { missing: boolean; apple: unknown; reset: () => void } }>("../../src/watch/healthNative").health;
  afterEach(() => {
    health.reset();
  });

  it("names Apple Health on the Me page and in Settings, runs, workouts, steps and weight, with Set up; never Google Health Connect", async () => {
    health.missing = false;
    health.apple = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.feature2",
      asked: () => Promise.resolve(false),
      ask: () => Promise.resolve(true),
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      stepDays: () => Promise.resolve([]),
      weighIns: () => Promise.resolve([]),
      openHealth: () => true,
    });
    await openSettings(fakeServer(routes()).ask);
    expect(screen.getByText("Subscription, units, heart rate monitor, Apple Health, notifications, privacy and account")).toBeTruthy();
    expect(await screen.findByText("Apple Health")).toBeTruthy();
    expect(await screen.findByText("Runs, workouts, steps and weight")).toBeTruthy();
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up Apple Health" })).toBeTruthy();
    expect(screen.queryAllByText(/Health Connect/)).toEqual([]);
  });

  // Round one, L3: Apple never says what was switched on in its box, so Set up's result says where to check, with the button
  // (41f-ii: runs, steps and weigh-ins).
  it("Set up says it is set up, and where to check what never comes, with Open Apple Health", async () => {
    let opened = 0;
    let answered = false;
    health.missing = false;
    health.apple = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.feature2",
      asked: () => Promise.resolve(answered),
      ask: () => {
        answered = true;
        return Promise.resolve(true);
      },
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      stepDays: () => Promise.resolve([]),
      weighIns: () => Promise.resolve([]),
      openHealth: () => {
        opened += 1;
        return true;
      },
    });
    await openSettings(fakeServer(routes()).ask);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up Apple Health" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Set up. KWAZO adds your runs, workouts, steps and weight each time you open it.")).toBeTruthy();
    expect(screen.getByText("Missing runs, steps or weigh-ins? Check that KWAZO is allowed to read them in Apple Health.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Apple Health" }));
    expect(opened).toBe(1);
    expect(screen.queryAllByText(/Health Connect/)).toEqual([]);
  });
});
