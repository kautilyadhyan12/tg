import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  PRIVACY_VERSION,
  START_VERSION,
  START_WORDS,
  TERMS_VERSION,
} from "@app/shared";
import { App } from "../../src/App";
import { NOTE_CHECK_WAIT_MS, NOTE_WORDS } from "../../src/screens/BeforeYouStart";
import { RAVI, fakeServer, kept, lost, memoryStore, never, profile, refusal, tokens, type Route } from "../kit";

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
/** Born on 1 January of the year that makes them `age` today, whatever today is. */
const bornYear = (age: number): string => String(THIS_YEAR - age);

const press = (button: string) => fireEvent.press(screen.getByRole("button", { name: button }));
const tick = (name: string) => fireEvent.press(screen.getByRole("checkbox", { name }));
const AGREE = `${START_WORDS.agreeBefore}${START_WORDS.terms}${START_WORDS.agreeMiddle}${START_WORDS.privacy}`;
const noTabs = () => {
  expect(screen.queryAllByRole("tab")).toHaveLength(0);
};
const continueIs = (state: "off" | "on") => {
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState).toMatchObject({ disabled: state === "off" });
};

async function typeDate(day: string, month: string, year: string) {
  await fireEvent.changeText(screen.getByLabelText(START_WORDS.day), day);
  await press(START_WORDS.month);
  await press(month);
  await fireEvent.changeText(screen.getByLabelText(START_WORDS.year), year);
}
async function tickBoth() {
  await tick(START_WORDS.noteTick);
  await tick(AGREE);
}

describe("the worst thing: nobody too young gets in, and nothing of theirs is kept on the phone", () => {
  it("somebody the server turns away sees only the sorry, the phone keeps nobody, and opening again still shows it", async () => {
    const turnedAway = memoryStore();
    const { server, store } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": turnedAwayReply }, null, turnedAway);
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("1", "January", bornYear(14));
    await tickBoth();
    // Under 18 on the phone's own day: the parent's box, then Continue.
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    continueIs("off");
    await tick(START_WORDS.parentTick);
    await press("Continue");
    await press(START_WORDS.confirmYes);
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

  it("names no age before the date is given, and Continue does nothing until every box is done", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    expect(screen.getByText(NOTE_WORDS)).toBeTruthy();
    expect(screen.queryByText(/\b1[3-9]\b|\b2[01]\b/)).toBeNull();
    noTabs();
    continueIs("off");
    await tickBoth();
    continueIs("off");
    expect(screen.getByText(START_WORDS.stillToDo)).toBeTruthy();
  });

  it("a date that is not one is said so, and Continue stays off", async () => {
    await openApp({ "/v1/users/me": notTicked });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("31", "February", "1994");
    await tickBoth();
    expect(screen.getByText(START_WORDS.notADate)).toBeTruthy();
    continueIs("off");
    await fireEvent.changeText(screen.getByLabelText(START_WORDS.day), "28");
    expect(screen.queryByText(START_WORDS.notADate)).toBeNull();
    continueIs("on");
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

  it("a mark kept on older words (the note's v4, before the date of birth) is not enough: the server is asked", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked }, "v4");
    expect(await screen.findByRole("header", { name: START_WORDS.heading })).toBeTruthy();
    expect(server.paths()).toContain("/v1/users/me");
    noTabs();
  });
});

describe("giving the date and agreeing", () => {
  it("an adult: Continue asks once whether the date is right, then sends it with every tick, and the tabs open", async () => {
    const { server, store } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("21", "April", "1994");
    await tickBoth();
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    await press("Continue");
    // Nothing is sent until the person says the date is right.
    expect(server.paths()).not.toContain("/v1/users/me/start");
    expect(screen.getByText(START_WORDS.confirmTitle)).toBeTruthy();
    expect(screen.getByText("21 April 1994")).toBeTruthy();
    expect(screen.getByText(START_WORDS.confirmNote)).toBeTruthy();
    await press(START_WORDS.confirmYes);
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
    expect(JSON.parse(store.value ?? "")).toEqual(JSON.parse(kept(2, RAVI, START_VERSION)));
  });

  it("Change it closes the box and sends nothing", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("21", "April", "1994");
    await tickBoth();
    await press("Continue");
    await press(START_WORDS.confirmChange);
    await waitFor(() => {
      expect(screen.queryByText(START_WORDS.confirmTitle)).toBeNull();
    });
    expect(server.paths()).not.toContain("/v1/users/me/start");
    noTabs();
  });

  it("under 18: the parent's tick is needed, and sent", async () => {
    const { server } = await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": started });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("1", "January", bornYear(17));
    await tickBoth();
    expect(screen.getByText(START_WORDS.parentText)).toBeTruthy();
    continueIs("off");
    await tick(START_WORDS.parentTick);
    await press("Continue");
    await press(START_WORDS.confirmYes);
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
    await typeDate("21", "April", "1994");
    await tickBoth();
    await press("Continue");
    await press(START_WORDS.confirmYes);
    expect(await screen.findByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(screen.getAllByText("You're under 18, so a parent or guardian needs to agree too. Tick the box for them to continue.").length).toBeGreaterThan(0);
    noTabs();
  });

  it("no answer from the server keeps the person on the screen, with the sentence", async () => {
    await openApp({ "/v1/users/me": notTicked, "/v1/users/me/start": lost });
    await screen.findByRole("header", { name: START_WORDS.heading });
    await typeDate("21", "April", "1994");
    await tickBoth();
    await press("Continue");
    await press(START_WORDS.confirmYes);
    expect((await screen.findAllByText("Can’t connect. Check your internet and try again.")).length).toBeGreaterThan(0);
    noTabs();
  });

  it("a person who gave it all in the browser goes straight to the tabs, and the phone remembers it", async () => {
    const { store } = await openApp({ "/v1/users/me": ticked });
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    await waitFor(() => {
      expect(JSON.parse(store.value ?? "")).toEqual(JSON.parse(kept(2, RAVI, START_VERSION)));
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
