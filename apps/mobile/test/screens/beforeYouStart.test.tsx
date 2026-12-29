import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  LEGAL_FACTS,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
} from "@app/shared";
import { App } from "../../src/App";
import { colours } from "../../src/look/colours";
import { NOTE_CHECK_WAIT_MS, NOTE_WORDS } from "../../src/screens/BeforeYouStart";
import { RAVI, fakeServer, kept, lost, memoryStore, never, profile, refusal, tokens, type Route } from "../kit";

/** The sign-in kept on the phone, with what the Dashboard has read since: no business (21o). */
const keptAlone = { ...(JSON.parse(kept(2, RAVI, START_VERSION)) as Record<string, unknown>), belongs: false };

// Before you start (14e-i): the date of birth, the fitness notice and "I agree". The worst thing it could
// do: let somebody under the app's age in, or keep anything about a person it turned away.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();

const refreshed: Route = () => ({ status: 200, body: { tokens: tokens(2) } });
const notTicked: Route = () => ({ status: 200, body: profile(false) });
const ticked: Route = () => ({ status: 200, body: profile(true) });
const started: Route = () => ({ status: 200, body: { result: "started" } });
const turnedAwayReply: Route = () => ({ status: 200, body: { result: "turned_away" } });

/** The app as a phone opens it, signed in as Ravi; `note`: the mark the phone kept, if any. */
async function openApp(routes: Record<string, Route>, note: string | null = null, turnedAway = memoryStore()) {
  const server = fakeServer({ "/v1/auth/refresh": refreshed, ...routes });
  const store = memoryStore(kept(1, RAVI, note));
  await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} turnedAwayStore={turnedAway} />);
  return { server, store, turnedAway };
}

const THIS_YEAR = new Date().getFullYear();
/** Born in the year that makes them `age` on 1 January of it, whatever today is. */
const bornYear = (age: number): number => THIS_YEAR - age;

const press = (button: string) => fireEvent.press(screen.getByRole("button", { name: button }));
const tick = (name: string) => fireEvent.press(screen.getByRole("checkbox", { name }));
const noTabs = () => {
  expect(screen.queryAllByRole("tab")).toHaveLength(0);
};
const agreeIs = (state: "off" | "on") => {
  expect(screen.getByRole("button", { name: START_WORDS.agreeButton }).props.accessibilityState).toMatchObject({ disabled: state === "off" });
};

/** A wheel turned a row at a time, as a screen reader turns it. */
async function spin(label: string, rows: number) {
  const wheel = screen.getByTestId(`wheel-${label}`);
  for (let i = 0; i < rows; i += 1) await act(() => fireEvent(wheel, "accessibilityAction", { nativeEvent: { actionName: "increment" } }));
}
/** The date picked on the three wheels (the year newest first), then Done. */
async function pickDate(day: number, month: number, year: number) {
  await press(START_WORDS.dateLabel);
  await spin(START_WORDS.year, THIS_YEAR - year + 1);
  await spin(START_WORDS.month, month);
  await spin(START_WORDS.day, day);
  await press(START_WORDS.done);
}

describe("the worst thing: nobody too young gets in, and nothing of theirs is kept on the phone", () => {
  it("somebody the server turns away sees only the sorry, the phone keeps nobody, and opening again still shows it", async () => {
    const turnedAway = memoryStore();
    const { server, store } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": turnedAwayReply }, null, turnedAway);
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(1, 1, bornYear(14));
    // Under 18 on the phone's own day: the parent's box, then Agree and continue.
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(screen.getByText(START_WORDS.parentStillToDo)).toBeTruthy();
    agreeIs("off");
    await tick(START_WORDS.parentTick);
    await press(START_WORDS.agreeButton);
    expect(await screen.findByRole("header", { name: START_WORDS.turnedAwayTitle })).toBeTruthy();
    expect(screen.getByText(START_WORDS.turnedAwayText)).toBeTruthy();
    noTabs();
    // Nothing of the person on the phone: no sign-in, and the sorry's own key holds only when it ends.
    expect(store.value).toBeNull();
    expect(Date.parse(turnedAway.value ?? "")).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(server.paths().filter((path) => path === "/v1/users/me/start")).toHaveLength(1);
    // No email box: the same person cannot sign in again at once and type an older year.
    expect(screen.queryByText("Get started.")).toBeNull();
    await screen.unmount();
    await render(<App extra={extra} ask={fakeServer({}).ask} store={memoryStore()} wait={noWait} turnedAwayStore={turnedAway} />);
    expect(await screen.findByRole("header", { name: START_WORDS.turnedAwayTitle })).toBeTruthy();
    expect(screen.queryByText("Get started.")).toBeNull();
  });

  it("once the day is over, the sign-in comes back and the old instant is forgotten", async () => {
    const turnedAway = memoryStore(new Date(Date.now() - 60_000).toISOString());
    await render(<App extra={extra} ask={fakeServer({}).ask} store={memoryStore()} wait={noWait} turnedAwayStore={turnedAway} />);
    expect(await screen.findByText("Get started.")).toBeTruthy();
    await waitFor(() => {
      expect(turnedAway.value).toBeNull();
    });
  });

  it("names no age before the date is given, has no tick to make, and Agree and continue waits for the date", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    expect(screen.getByText(NOTE_WORDS)).toBeTruthy();
    expect(screen.queryByText(/\b1[3-9]\b|\b2[01]\b/)).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    noTabs();
    agreeIs("off");
    expect(screen.getByText(START_WORDS.stillToDo)).toBeTruthy();
  });

  it("the wheels start on their names, Done waits for all three, and a day past the month's end moves back", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await press(START_WORDS.dateLabel);
    const done = () => screen.getByRole("button", { name: START_WORDS.done }).props.accessibilityState as { disabled?: boolean };
    expect(done()).toMatchObject({ disabled: true });
    await spin(START_WORDS.day, 31);
    await spin(START_WORDS.month, 2);
    expect(done()).toMatchObject({ disabled: true });
    // 31 February is not a day: the day wheel moves back to the 28th of 1994.
    await spin(START_WORDS.year, THIS_YEAR - 1994 + 1);
    expect(done()).toMatchObject({ disabled: false });
    expect(screen.getByTestId(`wheel-${START_WORDS.day}`).props.accessibilityValue).toEqual({ text: "28" });
    await press(START_WORDS.done);
    expect(screen.getByRole("button", { name: `${START_WORDS.dateLabel}, 28 February 1994` })).toBeTruthy();
    agreeIs("on");
  });

  it("a date still to come is said so, and Agree and continue stays off", async () => {
    // The last day of this year, which is still to come on any day but that one.
    if (new Date().getMonth() === 11 && new Date().getDate() === 31) return;
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(31, 12, THIS_YEAR);
    expect(screen.getByText(START_WORDS.notADate)).toBeTruthy();
    agreeIs("off");
  });

  it.each([
    ["a server error", (): ReturnType<Route> => refusal(500, "internal", "Something went wrong.")],
    ["a reply that is not a profile", (): ReturnType<Route> => ({ status: 200, body: { user: { id: RAVI.id } } })],
    ["no reply at all", never],
  ])("%s on the check is never read as done", async (_, route) => {
    await openApp({ "/v1/users/me": route });
    expect(await screen.findByRole("header", { name: START_WORDS.heading }, { timeout: 6_000 })).toBeTruthy();
    noTabs();
  });

  it("with no internet, a person whose start the phone kept opens on their tabs and asks nothing", async () => {
    const { server } = await openApp({ "/health": lost, "/v1/auth/refresh": lost, "/v1/users/me": notTicked }, START_VERSION);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(server.paths()).not.toContain("/v1/users/me");
  });

  it("a later date of the Terms or the Privacy Policy stops nobody: an earlier date's mark opens the tabs, with no internet (Kd, 2026-12-06)", async () => {
    const [note, , , parent] = START_VERSION.split("|");
    const earlier = `${note ?? ""}|2026-11-08|2026-11-08|${parent ?? ""}`;
    const { server } = await openApp({ "/health": lost, "/v1/auth/refresh": lost, "/v1/users/me": notTicked }, earlier);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: START_WORDS.heading })).toBeNull();
    expect(server.paths()).not.toContain("/v1/users/me");
  });

  it("a mark kept on v5's paragraph still opens the tabs with no internet: it said more than today's line (43b)", async () => {
    const [, terms, privacy, parent] = START_VERSION.split("|");
    const { server } = await openApp({ "/health": lost, "/v1/auth/refresh": lost, "/v1/users/me": notTicked }, `v5|${terms ?? ""}|${privacy ?? ""}|${parent ?? ""}`);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(server.paths()).not.toContain("/v1/users/me");
  });

  it("a mark kept on older words (the note's v4, before the date of birth) is not enough: the server is asked", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked }, "v4");
    expect(await screen.findByRole("header", { name: START_WORDS.heading })).toBeTruthy();
    expect(server.paths()).toContain("/v1/users/me");
    noTabs();
  });
});

describe("giving the date and agreeing", () => {
  it("THE WORST THING (43b): under 18 without the parent's box, Agree and continue stays off and nothing is sent", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(1, 1, bornYear(17));
    agreeIs("off");
    await press(START_WORDS.agreeButton);
    expect(server.paths()).not.toContain("/v1/users/me/start");
    expect(screen.getByText(START_WORDS.parentStillToDo)).toBeTruthy();
    noTabs();
  });

  it("shows the one line and the agreement, with no paragraph and no tick (43b)", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    expect(NOTE_WORDS).toBe("KWAZO gives fitness and nutrition guidance, not medical advice.");
    expect(screen.getByText(NOTE_WORDS)).toBeTruthy();
    expect(screen.queryByText(/not a substitute|note above/)).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("an adult: the date picked shows in its box, Agree and continue sends it with every agreement at once, and the tabs open", async () => {
    const { server, store } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(21, 4, 1994);
    expect(screen.getByText("21 April 1994")).toBeTruthy();
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    expect(screen.queryByText(START_WORDS.stillToDo)).toBeNull();
    expect(server.paths()).not.toContain("/v1/users/me/start");
    await press(START_WORDS.agreeButton);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    const sent = server.asked.find((one) => one.path === "/v1/users/me/start");
    const body = sent?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      dateOfBirth: "1994-04-21",
      agreed: { note: CURRENT_DISCLAIMER_VERSION.sign_up, terms: TERMS_VERSION, privacy: PRIVACY_VERSION },
    });
    expect(body["agreed"]).not.toHaveProperty("parent");
    expect(Object.keys(body).sort()).toEqual(["agreed", "appVersion", "dateOfBirth", "locale", "timeZone"]);
    expect(sent?.headers.authorization).toBe("Bearer access-2");
    await waitFor(() => {
      expect(JSON.parse(store.value ?? "")).toEqual(keptAlone);
    });
  });

  it("a saved date under 18 (14e-i-c round one): its box says an older date is KWAZO's to change, with the address", async () => {
    const before = profile(false);
    const born = `${String(THIS_YEAR - 17)}-01-15`;
    const givenBefore: Route = () => ({ status: 200, body: { ...before, user: { ...before.user, dateOfBirth: born } } });
    await openApp({ "/v1/users/me": givenBefore, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await press(`${START_WORDS.dateLabel}, 15 January ${String(THIS_YEAR - 17)}`);
    expect(screen.getByText(START_WORDS.keptInSettings)).toBeTruthy();
    expect(screen.getByText(START_WORDS.adultByUs)).toBeTruthy();
    expect(screen.getByText(LEGAL_FACTS.supportEmail ?? "no address")).toBeTruthy();
  });

  it("new words in the Terms or the Privacy Policy (14e-i-b): a date already given is a line, never asked again, and sent with the agreement", async () => {
    const before = profile(false);
    const givenBefore: Route = () => ({ status: 200, body: { ...before, user: { ...before.user, dateOfBirth: "1994-04-21" } } });
    const { server } = await openApp({ "/v1/users/me": givenBefore, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    expect(screen.getByText("21 April 1994")).toBeTruthy();
    // No wheels: a press on it says it is changed in Settings (14e-i-c), and changes nothing.
    expect(screen.queryByRole("button", { name: START_WORDS.dateLabel })).toBeNull();
    expect(screen.queryByText(START_WORDS.keptInSettings)).toBeNull();
    await press(`${START_WORDS.dateLabel}, 21 April 1994`);
    expect(screen.getByText(START_WORDS.keptInSettings)).toBeTruthy();
    expect(screen.queryByText(LEGAL_FACTS.supportEmail ?? "no address")).toBeNull();
    expect(screen.queryByTestId(`wheel-${START_WORDS.year}`)).toBeNull();
    await press("Close");
    expect(screen.queryByText(START_WORDS.keptInSettings)).toBeNull();
    expect(screen.queryByText(START_WORDS.stillToDo)).toBeNull();
    agreeIs("on");
    await press(START_WORDS.agreeButton);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    const body = server.asked.find((one) => one.path === "/v1/users/me/start")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ dateOfBirth: "1994-04-21", agreed: { terms: TERMS_VERSION, privacy: PRIVACY_VERSION } });
  });

  it("a date already given that says under 18 still asks the parent's tick (14e-i-b)", async () => {
    const before = profile(false);
    const born = `${String(bornYear(17))}-01-01`;
    const givenBefore: Route = () => ({ status: 200, body: { ...before, user: { ...before.user, dateOfBirth: born } } });
    const { server } = await openApp({ "/v1/users/me": givenBefore, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    agreeIs("off");
    await tick(START_WORDS.parentTick);
    await press(START_WORDS.agreeButton);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    const body = server.asked.find((one) => one.path === "/v1/users/me/start")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ dateOfBirth: born, agreed: { parent: CURRENT_PARENT_VERSION } });
  });

  it("closing the wheels without Done keeps nothing, and opening them again starts where the date is", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await press(START_WORDS.dateLabel);
    await spin(START_WORDS.year, 3);
    await press("Close");
    expect(screen.getByRole("button", { name: START_WORDS.dateLabel })).toBeTruthy();
    agreeIs("off");
    await pickDate(21, 4, 1994);
    await press(`${START_WORDS.dateLabel}, 21 April 1994`);
    expect(screen.getByTestId(`wheel-${START_WORDS.year}`).props.accessibilityValue).toEqual({ text: "1994" });
    expect(screen.getByTestId(`wheel-${START_WORDS.month}`).props.accessibilityValue).toEqual({ text: "Apr" });
    expect(screen.getByTestId(`wheel-${START_WORDS.day}`).props.accessibilityValue).toEqual({ text: "21" });
  });

  it("under 18: the parent's tick is needed, and sent", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(1, 1, bornYear(17));
    expect(screen.getByText(START_WORDS.parentText)).toBeTruthy();
    agreeIs("off");
    await tick(START_WORDS.parentTick);
    await press(START_WORDS.agreeButton);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    const body = server.asked.find((one) => one.path === "/v1/users/me/start")?.body as { agreed: Record<string, string> };
    expect(body.agreed["parent"]).toBe(CURRENT_PARENT_VERSION);
  });

  it("the server's own day saying under 18 brings the parent's box, with its sentence", async () => {
    await openApp({
      "/v1/users/me": notTicked,
      "/v1/users/me/start": () => refusal(409, "parent_needed", "You're under 18, so a parent or guardian needs to agree too. Tick the box for them to continue."),
    });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(21, 4, 1994);
    await press(START_WORDS.agreeButton);
    expect(await screen.findByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(screen.getAllByText("You're under 18, so a parent or guardian needs to agree too. Tick the box for them to continue.").length).toBeGreaterThan(0);
    noTabs();
  });

  it("no answer from the server keeps the person on the screen, with the sentence", async () => {
    await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": lost });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await pickDate(21, 4, 1994);
    await press(START_WORDS.agreeButton);
    expect((await screen.findAllByText("Can’t connect. Check your internet and try again.")).length).toBeGreaterThan(0);
    noTabs();
  });

  // Kd, 2026-12-29: "it is looking like a warning it is human sychology and will think it is danger".
  it("the page is the app's own dark box, never the sign-in's orange one, and says every word of the note", async () => {
    await openApp({ "/v1/users/me": notTicked });
    const box = await screen.findByTestId("before-you-start");
    expect(StyleSheet.flatten(box.props.style as StyleProp<ViewStyle>).backgroundColor).toBe(colours.raised);
    expect(screen.queryByTestId("sign-in-column")).toBeNull();
    expect(within(box).getByText(NOTE_WORDS)).toBeTruthy();
    expect(within(box).getByText(START_WORDS.terms)).toBeTruthy();
    expect(within(box).getByText(START_WORDS.privacy)).toBeTruthy();
  });

  it("a person who gave it all in the browser goes straight to the tabs, and the phone remembers it", async () => {
    const { store } = await openApp({ "/v1/users/me": ticked });
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    await waitFor(() => {
      expect(JSON.parse(store.value ?? "")).toEqual(keptAlone);
    });
  });

  it("an answer that comes after the screen is shown still counts", async () => {
    const late: Route = () =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve({ status: 200, body: profile(true) });
        }, NOTE_CHECK_WAIT_MS + 1_000);
      });
    await openApp({ "/v1/users/me": late });
    expect(await screen.findByRole("header", { name: START_WORDS.heading }, { timeout: 6_000 })).toBeTruthy();
    expect(await screen.findByRole("tab", { name: "Dashboard" }, { timeout: 6_000 })).toBeTruthy();
  });

  it("Sign out goes back to Get started and the phone keeps nobody", async () => {
    const { store } = await openApp({ "/v1/users/me": notTicked, "/v1/auth/logout": lost });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await press("Sign out");
    expect(await screen.findByText("Get started.")).toBeTruthy();
    expect(store.value).toBeNull();
    noTabs();
  });
});
