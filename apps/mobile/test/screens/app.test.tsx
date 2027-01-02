import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { App, TABS } from "../../src/App";
import { colours } from "../../src/look/colours";
import { DASHBOARD_READS } from "../../src/screens/Dashboard";
import { weekOf } from "../../src/screens/dashboard/words";
import { monthWords } from "../../src/screens/food/day";
import { fakeServer, isClockWords, kept, memoryStore, tokens } from "../kit";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
/** The server, with its health check up or down; a kept sign-in is always given its new token. */
const answers = (up: boolean) =>
  fakeServer({
    "/health": () => ({ status: up ? 200 : 503, body: { status: "ok" } }),
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
  }).ask;
/** The tabs are a signed-in person's: every test here opens the app already signed in. */
const signedIn = () => memoryStore(kept(1));

interface Drawn {
  props: {
    accessibilityLabel?: unknown;
    accessibilityState?: { selected?: unknown };
    children?: unknown;
    style?: StyleProp<ViewStyle & TextStyle>;
  };
}
const drawn = (node: Drawn) => StyleSheet.flatten(node.props.style);
const label = (tab: Drawn) => tab.props.accessibilityLabel;
const lit = (tab: Drawn) => tab.props.accessibilityState?.selected;
const words = (line: Drawn) => line.props.children;

/** The word under a tab's icon for somebody in no business yet: the fourth tab reads "Places" (Kd, 2026-11-15, 21c-i). */
const shown = (name: string) => (name === "Gym" ? "Places" : name);

async function open(tab: string) {
  await fireEvent.press(await screen.findByRole("tab", { name: shown(tab) }));
}

describe("the five tabs", () => {
  it("are Dashboard, Workout, Food, Places and Me for somebody in no business yet, in that order, opening on Dashboard", async () => {
    await render(<App extra={extra} store={signedIn()} ask={answers(true)} />);
    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map(label)).toEqual(["Dashboard", "Workout", "Food", "Places", "Me"]);
    expect(TABS.map((tab) => tab.name)).toEqual(["Dashboard", "Workout", "Food", "Gym", "Me"]);
    expect(tabs.map(lit)).toEqual([true, false, false, false, false]);
    // The page greets the person by name; the lit tab is what says "Dashboard".
    expect(screen.getByText(/^Good (morning|afternoon|evening)$/)).toBeTruthy();
    expect(screen.getByRole("header", { name: "Ravi" })).toBeTruthy();
  });

  it.each([
    ["Workout", ["Exercise Library"]],
    ["Food", ["Fuel Your Training", "Today’s Macros"]],
    ["Gym", ["Where you train", "You haven’t joined a gym or studio yet."]],
    ["Me", ["ravi@example.com", "Settings"]],
    ["Dashboard", ["Ravi", "Recent Activity"]],
  ])("%s opens its own page and lights its own tab", async (tab, shows) => {
    await render(<App extra={extra} store={signedIn()} ask={answers(true)} />);
    await open(tab === "Dashboard" ? "Me" : "Dashboard");
    await open(tab);
    for (const words of shows) expect(await screen.findByText(words)).toBeTruthy();
    // No page says its tab's name again above itself: the lit tab below already does.
    expect(screen.queryByRole("header", { name: shown(tab) })).toBeNull();
    // The five tabs at the foot; a page's own tabs (Food's Meals, What to eat and Week) are its own.
    const five = async () => (await screen.findAllByRole("tab")).filter((drawn) => TABS.some((each) => shown(each.name) === label(drawn)));
    const on = (await five()).filter((drawn) => lit(drawn) === true);
    expect(on.map(label)).toEqual([shown(tab)]);
    // What is drawn, not only what a screen reader is told: its word is orange, the other four are not.
    const inks = (await five()).map((one) => [
      label(one),
      drawn(within(one).getByText(String(label(one)))).color === colours.orange,
    ]);
    expect(inks).toEqual(TABS.map((each) => [shown(each.name), each.name === tab]));
  });

  it("no tab shows a made-up number", async () => {
    await render(<App extra={extra} store={signedIn()} ask={answers(true)} />);
    for (const tab of TABS) {
      await open(tab.name);
      // Dashboard, its button over the picture; nothing to come says Coming soon on any tab.
      // Gym, for somebody in no gym yet, has nothing to come: it says how an invitation reaches them.
      // Food has nothing to come since its photo log was built (33b-i); Me since Achievements was (35c-iii);
      // Workout since its Exercise Library was (63a).
      const first =
        tab.name === "Gym" ? "Check for an invitation" : tab.name === "Food" ? "Scan food" : tab.name === "Me" ? "Achievements" : tab.name === "Workout" ? "Exercise Library" : "Start Training";
      expect(await screen.findAllByText(first)).toBeTruthy();
      expect(screen.queryAllByText("Coming soon")).toHaveLength(0);
      // The Dashboard's calendar shows this week's dates and its clock the phone's time; Food's plates of the
      // week (32c-i) this week's dates too, and its month; their numbers did not load here, so none shows.
      const dates =
        tab.name === "Dashboard" || tab.name === "Food"
          ? [...weekOf(new Date()).map((day) => String(day.date)), ...(tab.name === "Food" ? [monthWords(new Date())] : [])]
          : [];
      const withDigits = screen
        .queryAllByText(/\d/)
        .map(words)
        .filter((one) => !dates.includes(String(one)) && !isClockWords(String(one)));
      const copyLine = [["Feature 1 test copy · ", "Connected"]];
      expect([tab.name, withDigits]).toEqual([tab.name, tab.name === "Me" ? copyLine : []]);
    }
  });

  it("no drawn words are under 11, and no drawn tab or button is under 44 tall", async () => {
    await render(<App extra={extra} store={signedIn()} ask={answers(false)} />);
    for (const tab of TABS) {
      await open(tab.name);
      const small = screen.getAllByText(/./).filter((line) => !((drawn(line).fontSize ?? 0) >= 11));
      expect([tab.name, small.map(words)]).toEqual([tab.name, []]);
    }
    await screen.findByRole("button", { name: "Try again" });
    const pressed = [...screen.getAllByRole("tab"), ...screen.getAllByRole("button")];
    // A folder's copy also offers Try the camera (53a), under its own line.
    expect(pressed.map(label).slice(5)).toEqual(["Your profile, Ravi, ravi@example.com", "Your plan", "Progress", "Achievements", "Settings", "Sign out", "Try again", "Try the camera"]);
    expect(pressed).toHaveLength(13);
    const heights = pressed.map((one) => Number(drawn(one).height ?? drawn(one).minHeight ?? 0));
    expect(heights.filter((height) => height < 44)).toEqual([]);
  });
});

describe("Me says which copy this is and whether it reaches its server", () => {
  it("connected", async () => {
    const asked: string[] = [];
    await render(
      <App
        extra={extra}
        store={signedIn()}
        ask={(url, init) => {
          asked.push(url);
          return answers(true)(url, init);
        }}
      />,
    );
    await open("Me");
    expect(await screen.findByText("Feature 1 test copy · Connected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    // Besides sign-in, the invitations and the places asked on opening, the profile's time zone, setup's answers once (for
    // the questions Food and Workout ask first, 14f) and the Dashboard's own reads, only the copy's own check.
    const dashboard = Object.values(DASHBOARD_READS).map((path) => `http://localhost:3000${path}`);
    expect(asked.filter((url) => url.includes("/v1/users/me/onboarding"))).toHaveLength(1);
    // Their own photo, once for every part of Me that shows it or asks whether they may add one (44d).
    expect(asked.filter((url) => url.endsWith("/v1/users/me/picture"))).toHaveLength(1);
    // Whether the person has KWAZO Pro is read as the app opens too (21e-iii).
    const opening = (url: string) =>
      url.includes("/v1/auth/") || url.includes("/v1/orgs/") || url.endsWith("/v1/users/me") || url.endsWith("/v1/users/me/picture") || url.includes("/v1/users/me/onboarding") || url.endsWith("/v1/entitlements/me");
    expect(asked.filter((url) => !opening(url) && !dashboard.includes(url))).toEqual(["http://localhost:3000/health"]);
  });

  it("not reached, then Try again reaches it", async () => {
    let up = false;
    await render(<App extra={extra} store={signedIn()} ask={(url, init) => answers(up)(url, init)} />);
    await open("Me");
    expect(await screen.findByText("Feature 1 test copy · Can’t reach the server")).toBeTruthy();
    expect(screen.queryByText(/Connected/)).toBeNull();
    up = true;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Feature 1 test copy · Connected")).toBeTruthy();
    expect(screen.queryByText(/Can’t reach the server/)).toBeNull();
  });

  it("the store's app, which has no copy name, says nothing here while its server is reached", async () => {
    const asked: string[] = [];
    await render(
      <App
        extra={{ apiUrl: "https://api.example.com" }}
        store={signedIn()}
        ask={(url, init) => {
          asked.push(url);
          return answers(true)(url, init);
        }}
      />,
    );
    await open("Me");
    expect(await screen.findByText("ravi@example.com")).toBeTruthy();
    // Its server was asked and answered, and still nothing is said of it.
    await waitFor(() => {
      expect(asked).toContain("https://api.example.com/health");
    });
    expect(screen.queryByText(/Connected|Checking|test copy|This app/)).toBeNull();
  });

  it("the store's app says so when its server is not reached, with no copy's name", async () => {
    await render(<App extra={{ apiUrl: "https://api.example.com" }} store={signedIn()} ask={answers(false)} />);
    await open("Me");
    expect(await screen.findByText("Can’t reach the server")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText(/test copy|This app/)).toBeNull();
  });

  it("a copy with no settings says so, shows no sign-in and no tabs, and asks nothing", async () => {
    const ask = jest.fn(answers(true));
    await render(<App extra={null} store={signedIn()} ask={ask} />);
    expect(
      await screen.findByText("This copy of the app has no settings. Stop it and start it again from the laptop."),
    ).toBeTruthy();
    expect(screen.queryByText(/Connected/)).toBeNull();
    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(screen.queryByText("Get started.")).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });
});
