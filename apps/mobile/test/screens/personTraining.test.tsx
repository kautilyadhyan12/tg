import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { MY_PICTURE_PATH, MY_TRAINING_PATH, leaderboardProfileResponseSchema, personGymPostsResponseSchema, gymPostsResponseSchema, personTrainingPath, personTrainingSchema, type PersonTraining } from "@app/shared";
import { App } from "../../src/App";
import { badgeRow, profileBadges, trainingCells, trainingSaid } from "../../src/screens/gym/personView";
import type { Ask } from "../../src/session/calls";
import { RAVI, fakeServer as kitServer, kept, memoryStore, profile, refusal, tokens, type Reply, type Route } from "../kit";

// A person's training on their profile (38b). The worst thing: the numbers or badges of somebody the server no longer
// shows stay on the screen. Those tests are first.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

/** The kit's server, with routes that also name their query. */
function fakeServer(routes: Record<string, Route>) {
  const server = kitServer(routes);
  const ask: Ask = async (url, init) => {
    const { pathname, search } = new URL(url);
    const exact = search === "" ? undefined : routes[pathname + search];
    if (exact === undefined) return server.ask(url.replace(search, ""), init);
    server.asked.push({ method: init.method ?? "GET", path: pathname + search, body: undefined, headers: init.headers ?? {} });
    const reply = await exact(undefined);
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) };
  };
  return { ...server, ask };
}

const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const myGyms = ok({
  orgs: [{ ...IRON, city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "UTC", locale: "en", currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }],
  formerOrgs: [],
});

const TOM = "11111111-1111-4111-8111-111111111111";
const P1 = "a1111111-1111-4111-8111-111111111111";
const BLOCK = "b1111111-1111-4111-8111-111111111111";
const STAFF_POST = "a3333333-3333-4333-8333-333333333333";

type Row = Record<string, unknown>;
const post = (id: string, over: Row = {}): Row => ({
  id,
  author: { name: "Tom B.", initials: "TB" },
  body: `Words of ${id}`,
  photos: [],
  pinned: false,
  createdAt: "2026-10-28T09:05:00.000Z",
  reactions: { like: 0, love: 0, strong: 0, fire: 0 },
  mine: null,
  fromMember: true,
  authorId: TOM,
  own: false,
  wrote: false,
  reported: false,
  hidden: false,
  commentCount: 0,
  challengeResult: null,
  ...over,
});
const feed = (posts: Row[]) =>
  gymPostsResponseSchema.parse({ gymId: IRON.id, gymName: IRON.name, pinned: [], posts, next: null, status: "shown", posting: "off", commenting: "on", blockedCount: 0, supportEmail: null });
const theirPosts = (posts: Row[], over: Row = {}) => personGymPostsResponseSchema.parse({ posts, next: null, total: posts.length, blocked: false, commenting: "on", blockedCount: 0, ...over });
const places = (userId = TOM, name = "Tom B.") =>
  leaderboardProfileResponseSchema.parse({
    userId,
    name,
    initials: "TB",
    boards: [
      { board: "gym_days", period: "this_week", place: 3, value: 4 },
      { board: "streak", period: null, place: 5, value: 2 },
    ],
  });
const noPlaces = (): Reply => refusal(404, "org_not_found", "Organisation not found.");

const FEED = `/v1/orgs/${IRON.id}/posts`;
const POSTS_OF = (id = TOM) => `/v1/orgs/${IRON.id}/posts/people/${id}`;
const PLACES_OF = (id = TOM) => `/v1/orgs/${IRON.id}/leaderboard/people/${id}?period=this_week`;
const ROUTES = {
  "/v1/auth/refresh": ok({ tokens: tokens(2) }),
  "/v1/orgs/mine": myGyms,
  [FEED]: ok(feed([post(P1), post(STAFF_POST, { fromMember: false, authorId: null, author: { name: "Sam Coach", initials: "SC" } })])),
};

async function openUpdates(ask: Ask) {
  await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} />);
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
}
async function openTom(ask: Ask) {
  await openUpdates(ask);
  await fireEvent.press(await screen.findByLabelText("See Tom B.'s profile"));
  return screen.findByTestId("person-profile");
}
const profilePage = () => within(screen.getByTestId("person-profile"));
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));
function listenForComeBack(): () => Promise<void> {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listeners.push(handler as (state: string) => void);
    return { remove: () => undefined };
  });
  return async () => {
    await act(() => {
      for (const listener of listeners) listener("active");
    });
  };
}
afterEach(() => {
  jest.restoreAllMocks();
});


const TRAINING_OF = (id = TOM) => personTrainingPath(IRON.id, id);
const training = (over: Partial<PersonTraining> = {}): PersonTraining =>
  personTrainingSchema.parse({ workouts: 48, reps: 3120, runMetres: 86_400, weekStreak: 12, medals: ["streak_7", "ten_workouts", "form_master", "early_bird", "form_perfect", "first_workout"], ...over });
const tomRoutes = (over: Record<string, Route> = {}) => ({ ...ROUTES, [POSTS_OF()]: ok(theirPosts([post(P1)])), [PLACES_OF()]: ok(places()), [TRAINING_OF()]: ok(training()), ...over });

describe("the worst thing: training the server no longer shows stays on the screen", () => {
  it("somebody hidden: no strip, no badge and no line about training, with their posts still there", async () => {
    const server = fakeServer(tomRoutes({ [PLACES_OF()]: noPlaces, [TRAINING_OF()]: noPlaces }));
    await openTom(server.ask);
    await waitFor(() => {
      expect(server.paths()).toContain(TRAINING_OF());
    });
    await profilePage().findByText(`Words of ${P1}`);
    expect(profilePage().queryByTestId("training-strip")).toBeNull();
    expect(profilePage().queryByTestId("badges-row")).toBeNull();
    expect(profilePage().queryByTestId("training-failed")).toBeNull();
    expect(profilePage().queryByText(/Workout|Reps|Week streak|badge/i)).toBeNull();
  });

  it("somebody who turns Hide me on while the page is open: their training leaves at the next read", async () => {
    const comeBack = listenForComeBack();
    let hidden = false;
    const server = fakeServer(tomRoutes({ [TRAINING_OF()]: () => (hidden ? noPlaces() : { status: 200, body: training() }) }));
    await openTom(server.ask);
    await profilePage().findByTestId("training-strip");
    hidden = true;
    await comeBack();
    await waitFor(() => {
      expect(profilePage().queryByTestId("training-strip")).toBeNull();
    });
    expect(profilePage().queryByTestId("badges-row")).toBeNull();
  });

  it("a read that gets no answer says so and never draws numbers of its own", async () => {
    const server = fakeServer(tomRoutes({ [TRAINING_OF()]: () => ({ status: 500, body: {} }) }));
    await openTom(server.ask);
    await profilePage().findByText("Couldn't load their training.");
    expect(profilePage().queryByTestId("training-strip")).toBeNull();
    expect(profilePage().getByLabelText("Try their training again")).toBeTruthy();
  });
});

describe("a block made on the page", () => {
  it("takes their training off the screen as it takes their posts, and unblocking brings it back at the next read", async () => {
    let blocked = false;
    const server = fakeServer(
      tomRoutes({
        [POSTS_OF()]: () => ({ status: 200, body: blocked ? theirPosts([], { blocked: true, blockedCount: 1 }) : theirPosts([post(P1)]) }),
        [PLACES_OF()]: noPlaces,
        [TRAINING_OF()]: () => (blocked ? noPlaces() : { status: 200, body: training() }),
        [`${FEED}/${P1}/block`]: () => {
          blocked = true;
          return { status: 200, body: { blocked: true } };
        },
        [`${FEED}/blocked`]: ok({ people: [{ id: BLOCK, name: "Tom B.", initials: "TB", blockedAt: "2026-10-30T09:00:00.000Z" }] }),
        [`${FEED}/blocked/${BLOCK}`]: () => {
          blocked = false;
          return { status: 200, body: { blocked: false } };
        },
      }),
    );
    await openTom(server.ask);
    await profilePage().findByTestId("training-strip");
    const before = server.paths().filter((p) => p === TRAINING_OF()).length;
    await fireEvent.press(await profilePage().findByLabelText("Post options"));
    await fireEvent.press(await profilePage().findByLabelText("Block Tom B."));
    await fireEvent.press(await screen.findByText("Block Tom B."));
    await profilePage().findByText("You've blocked Tom B., so their posts aren't shown.");
    await waitFor(() => {
      expect(profilePage().queryByTestId("training-strip")).toBeNull();
    });
    expect(profilePage().queryByTestId("badges-row")).toBeNull();
    // Read again because of the block, not by chance.
    expect(server.paths().filter((p) => p === TRAINING_OF()).length).toBe(before + 1);
    // Unblocked from the list on the same page, it is read once more and comes back.
    await fireEvent.press(profilePage().getByText("People you've blocked"));
    await fireEvent.press(await screen.findByLabelText("Unblock Tom B."));
    await profilePage().findByTestId("training-strip");
    expect(server.paths().filter((p) => p === TRAINING_OF()).length).toBe(before + 2);
  });
});

describe("the training, in words", () => {
  it("each number with its word, one and many, in kilometres and in miles", () => {
    const t = training();
    expect(trainingCells(t, "metric").map((c) => `${c.number}${c.unit ?? ""} ${c.label}`)).toEqual(["48 Workouts", "3,120 Reps", "86.4km Run", "12 Week streak"]);
    expect(trainingCells(t, "imperial")[2]).toMatchObject({ number: "53.6", unit: "mi" });
    expect(trainingCells(training({ workouts: 1, reps: 1, runMetres: 0, weekStreak: 1 }), "metric").map((c) => `${c.number} ${c.label}`)).toEqual(["1 Workout", "1 Rep", "0 Run", "1 Week streak"]);
    // Never rounded up past what was run; whole from 100.
    expect(trainingCells(training({ runMetres: 9_990 }), "metric")[2]?.number).toBe("9.9");
    expect(trainingCells(training({ runMetres: 5_000 }), "metric")[2]?.number).toBe("5");
    expect(trainingCells(training({ runMetres: 1_234_900 }), "metric")[2]?.number).toBe("1,234");
    expect(trainingSaid(t, "metric")).toBe("48 workouts, 3,120 reps counted by the camera, 86.4 kilometres run, 12-week streak");
  });

  it("a badge this phone cannot name or draw is left out, never shown raw, and none is shown twice", () => {
    const drawn = (code: string) => code !== "night_owl";
    const badges = profileBadges(["streak_7", "a_badge_from_next_year", "night_owl", "streak_7", "__proto__", "first_workout"], drawn);
    expect(badges).toEqual([{ code: "streak_7", name: "Week Streak", stage: "Silver" }, { code: "first_workout", name: "Workouts", stage: "Bronze" }]);
    // One medal a badge, at the highest stage, wherever its lower ones stand in the list.
    expect(profileBadges(["first_workout", "form_master", "fifty_workouts", "ten_workouts"], () => true).map((b) => b.code)).toEqual(["fifty_workouts", "form_master"]);
    const five = profileBadges(["streak_7", "ten_workouts", "form_master", "early_bird", "form_perfect", "first_workout"], () => true);
    expect(badgeRow(five)).toMatchObject({ more: 1 });
    expect(badgeRow(five).shown.map((b) => b.code)).toEqual(["streak_7", "ten_workouts", "form_master", "early_bird"]);
    expect(badgeRow(five.slice(0, 4)).more).toBe(0);
  });
});

describe("the page", () => {
  it("a member's page shows their four numbers and newest four badges, and the row opens them all by name", async () => {
    const server = fakeServer(tomRoutes());
    await openTom(server.ask);
    const strip = await profilePage().findByTestId("training-strip");
    expect(strip.props.accessibilityLabel).toBe("48 workouts, 3,120 reps counted by the camera, 86.4 kilometres run, 12-week streak");
    expect(within(profilePage().getByTestId("training-run")).getByText("86.4")).toBeTruthy();
    const row = profilePage().getByTestId("badges-row");
    expect(within(row).queryByTestId("badge-form_perfect")).toBeNull();
    expect(within(row).getByText("+1")).toBeTruthy();
    await fireEvent.press(row);
    const all = within(await screen.findByTestId("badges-all"));
    expect(all.getByText("Perfect Form")).toBeTruthy();
    expect(all.getByText("Week Streak")).toBeTruthy();
    expect(all.getAllByText("Workouts")).toHaveLength(1);
    expect(all.getAllByText("Silver")).toHaveLength(2);
  });

  it("somebody with no badges has no row at all on their page", async () => {
    const server = fakeServer(tomRoutes({ [TRAINING_OF()]: ok(training({ medals: [] })) }));
    await openTom(server.ask);
    await profilePage().findByTestId("training-strip");
    expect(profilePage().queryByTestId("badges-row")).toBeNull();
    expect(profilePage().queryByText("No badges yet")).toBeNull();
  });
});

describe("Your profile, for somebody with no place", () => {
  async function openMine(ask: Ask) {
    await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText(/^Your profile, /));
    return within(await screen.findByTestId("my-profile"));
  }
  const alone = (over: Record<string, Route> = {}) => ({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), ...over });

  it("opens from the card on the Me tab with their own numbers, and says so where there is no badge yet", async () => {
    const server = fakeServer(alone({ [MY_TRAINING_PATH]: ok(training({ workouts: 0, reps: 0, runMetres: 0, weekStreak: 0, medals: [] })) }));
    const page = await openMine(server.ask);
    expect((await page.findByTestId("training-strip")).props.accessibilityLabel).toBe("0 workouts, 0 reps counted by the camera, 0 kilometres run, 0-week streak");
    expect(page.getByText("No badges yet")).toBeTruthy();
    // Nobody's page but their own is asked for.
    expect(server.paths().filter((p) => p.endsWith("/training"))).toEqual([MY_TRAINING_PATH]);
  });

  it("the Me tab's own card opens it too, with the round face and the month they joined", async () => {
    const server = fakeServer(alone({ [MY_TRAINING_PATH]: ok(training()) }));
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText(/^Your profile, /));
    const page = within(await screen.findByTestId("my-profile"));
    await page.findByTestId("training-strip");
    expect(page.getByTestId("my-face")).toBeTruthy();
    await page.findByText(/^Member since [A-Z][a-z]+ \d{4}$/);
  });

  it("with badges, the row ends in the circle that opens Achievements, and Back closes the page", async () => {
    const server = fakeServer(alone({ [MY_TRAINING_PATH]: ok(training({ medals: ["first_workout", "streak_3"] })) }));
    const page = await openMine(server.ask);
    const row = await page.findByTestId("badges-row");
    expect(row.props.accessibilityLabel).toBe("2 badges. See all in Achievements");
    expect(within(row).getByTestId("badges-more")).toBeTruthy();
    await fireEvent.press(page.getByLabelText("Back"));
    await waitFor(() => {
      expect(screen.queryByTestId("training-strip")).toBeNull();
    });
  });

  // A photo the check refused is with the staff (44e). At "some", the members of another place see it already.
  it.each([
    ["all", "The staff are checking your photo. Other members see your initials until they allow it."],
    ["some", "Some of the places you belong to are still checking your photo. Members there see your initials until they allow it."],
    [null, null],
  ])("says whose staff are still checking their photo: %s", async (waiting, words) => {
    const server = fakeServer(alone({ [MY_TRAINING_PATH]: ok(training()), [MY_PICTURE_PATH]: () => ({ status: 200, body: { pictureId: IRON.id, mayAdd: true, waiting } }) }));
    const page = await openMine(server.ask);
    await page.findByTestId("training-strip");
    await settle();
    expect(page.queryAllByText(/checking your photo/).map((line) => line.props.children as string)).toEqual(words === null ? [] : [words]);
  });

  it("a read that gets no answer says so with Try again, which reads it", async () => {
    let fail = true;
    const server = fakeServer(alone({ [MY_TRAINING_PATH]: () => (fail ? { status: 500, body: {} } : { status: 200, body: training() }) }));
    const page = await openMine(server.ask);
    await page.findByText("Couldn't load your training.");
    fail = false;
    await fireEvent.press(page.getByLabelText("Try your training again"));
    await page.findByTestId("training-strip");
  });
});

describe("Edit profile: the name and the photo in one box with one Save", () => {
  const ME = "/v1/users/me";
  /** The server's own person: a name only its answers change. */
  function account() {
    const held = { displayName: RAVI.displayName, picture: null as string | null };
    const me: Route = (body) => {
      if (body !== undefined) Object.assign(held, body);
      return { status: 200, body: { user: { ...profile(true).user, displayName: held.displayName } } };
    };
    const picture: Route = () => ({ status: 200, body: { pictureId: held.picture, mayAdd: true } });
    return { held, me, picture };
  }
  async function openEdit(server: ReturnType<typeof fakeServer>, store = memoryStore(kept(1))) {
    await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText(/^Your profile, /));
    await fireEvent.press(await within(await screen.findByTestId("my-profile")).findByLabelText("Edit profile"));
    return { box: within(await screen.findByTestId("edit-profile")), store };
  }
  const routes = (acct: ReturnType<typeof account>) => ({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), [ME]: acct.me, [MY_PICTURE_PATH]: acct.picture, [MY_TRAINING_PATH]: ok(training()) });
  const patches = (server: ReturnType<typeof fakeServer>) => server.asked.filter((a) => a.path === ME && a.method === "PATCH").map((a) => a.body);

  it("saves a new name, and the profile and the Me tab call the person by it", async () => {
    const acct = account();
    const server = fakeServer(routes(acct));
    const { box, store } = await openEdit(server);
    const field = await box.findByDisplayValue("Ravi");
    // Nothing changed yet: Save waits.
    expect(box.getByLabelText("Save").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(field, "  Ravi Kumar ");
    expect(patches(server)).toEqual([]);
    await fireEvent.press(box.getByLabelText("Save"));
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    expect(patches(server)).toEqual([{ displayName: "Ravi Kumar" }]);
    expect((JSON.parse(store.value ?? "{}") as { user: { displayName: string } }).user.displayName).toBe("Ravi Kumar");
    expect(within(screen.getByTestId("my-profile")).getAllByText("Ravi Kumar").length).toBeGreaterThan(0);
  });

  it("a blank name is never sent", async () => {
    const acct = account();
    const server = fakeServer(routes(acct));
    const { box } = await openEdit(server);
    await fireEvent.changeText(await box.findByDisplayValue("Ravi"), "   ");
    expect(box.getByText("Enter your name.")).toBeTruthy();
    expect(box.getByLabelText("Save").props.accessibilityState).toMatchObject({ disabled: true });
    expect(patches(server)).toEqual([]);
  });

  it("a name the server refuses is said in the box, which stays open with what was typed", async () => {
    const acct = account();
    const server = fakeServer({ ...routes(acct), [ME]: (body) => (body === undefined ? acct.me(undefined) : refusal(400, "validation_error", "Type your name, not your email address.")) });
    const { box } = await openEdit(server);
    await fireEvent.changeText(await box.findByDisplayValue("Ravi"), "ravi@example.com");
    await fireEvent.press(box.getByLabelText("Save"));
    expect(await box.findByText("Type your name, not your email address.")).toBeTruthy();
    expect(box.getByDisplayValue("ravi@example.com")).toBeTruthy();
  });

  it("closing with a change asks first: Don't save sends nothing, Cancel keeps the box, Save saves", async () => {
    const acct = account();
    const server = fakeServer(routes(acct));
    const { box } = await openEdit(server);
    await fireEvent.changeText(await box.findByDisplayValue("Ravi"), "Ravi Kumar");
    await fireEvent.press(screen.getByLabelText("Close"));
    expect(await box.findByText("Save your changes?")).toBeTruthy();
    await fireEvent.press(box.getByLabelText("Cancel"));
    expect(box.queryByText("Save your changes?")).toBeNull();
    expect(box.getByDisplayValue("Ravi Kumar")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(await box.findByLabelText("Don't save"));
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    expect(patches(server)).toEqual([]);
    // Opened again it starts from what is saved, not from what was thrown away.
    await fireEvent.press(within(screen.getByTestId("my-profile")).getByLabelText("Edit profile"));
    const again = within(await screen.findByTestId("edit-profile"));
    await fireEvent.changeText(await again.findByDisplayValue("Ravi"), "Ravi Kumar");
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(within(await again.findByTestId("edit-leaving")).getByLabelText("Save"));
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    expect(patches(server)).toEqual([{ displayName: "Ravi Kumar" }]);
  });

  // Round one, H1: nobody is told who sees them when nobody does, and nobody is told a photo is seen who has none.
  it("says who sees what only to somebody who belongs to a place, and names no photo to somebody who may have none", async () => {
    const acct = account();
    const alone = fakeServer(routes(acct));
    const first = await openEdit(alone);
    await first.box.findByDisplayValue("Ravi");
    await settle();
    expect(first.box.queryByTestId("edit-who-sees")).toBeNull();
    expect(first.box.queryByText(/see your|never see|email/i)).toBeNull();
    await screen.unmount();

    // Each kind of person in a place reads a sentence that is true of them.
    const hide = (hidden: boolean, under18 = false) => ok({ hidden, hideMe: hidden && !under18, under18 });
    const staffOnly = ok({ orgs: [{ id: IRON.id, name: IRON.name, city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "UTC", locale: "en", currencyDisplay: "INR", status: "active", staffRole: "trainer", isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }], formerOrgs: [] });
    const STAFF = "The staff there see your full name and email address.";
    const cases: [string, Record<string, Route>, string][] = [
      ["shown", { "/v1/orgs/mine": myGyms, "/v1/users/me/leaderboard": hide(false) }, "Other members of the places you belong to see your photo, your first name and the first letter of your last name, and can see your training numbers and badges. They never see your email address."],
      ["Hide me on", { "/v1/orgs/mine": myGyms, "/v1/users/me/leaderboard": hide(true) }, "Other members of the places you belong to see your photo, your first name and the first letter of your last name. Hide me is on, so they don’t see your training numbers and badges. They never see your email address."],
      ["under 18, hidden until they choose, with no photo", { "/v1/orgs/mine": myGyms, "/v1/users/me/leaderboard": hide(true, true), [MY_PICTURE_PATH]: ok({ pictureId: null, mayAdd: false }) }, "Other members of the places you belong to see your first name and the first letter of your last name. Hide me is on, so they don’t see your training numbers and badges. They never see your email address."],
      ["staff wherever they belong", { "/v1/orgs/mine": staffOnly, "/v1/users/me/leaderboard": hide(false) }, "Other members of the places you belong to see your photo, your first name and the first letter of your last name. They never see your email address."],
    ];
    for (const [kind, over, words] of cases) {
      const { box } = await openEdit(fakeServer({ ...routes(acct), ...over }));
      const who = within(await box.findByTestId("edit-who-sees"));
      expect([kind, who.queryByText(words) !== null]).toEqual([kind, true]);
      expect(who.getByText(STAFF)).toBeTruthy();
      await screen.unmount();
    }
    // Hide me's own read unanswered: nothing is claimed about who sees them.
    const unknown = await openEdit(fakeServer({ ...routes(acct), "/v1/orgs/mine": myGyms }));
    await unknown.box.findByDisplayValue("Ravi");
    await settle();
    expect(unknown.box.queryByTestId("edit-who-sees")).toBeNull();
  });


  it("Remove photo takes the photo out of the circle, and it is removed at the server only on Save", async () => {
    const acct = account();
    acct.held.picture = IRON.id;
    const server = fakeServer(routes(acct));
    const { box } = await openEdit(server);
    await fireEvent.press(await box.findByLabelText("Change photo"));
    await fireEvent.press(box.getByLabelText("Remove photo"));
    expect(await box.findByLabelText("Add a photo")).toBeTruthy();
    expect(server.asked.filter((a) => a.path === MY_PICTURE_PATH && a.method === "DELETE")).toHaveLength(0);
    await fireEvent.press(box.getByLabelText("Save"));
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    expect(server.asked.filter((a) => a.path === MY_PICTURE_PATH && a.method === "DELETE")).toHaveLength(1);
  });

  it("Settings no longer holds the name or the photo: one place for each", async () => {
    const acct = account();
    const server = fakeServer(routes(acct));
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    const page = within(await screen.findByTestId("settings-page"));
    await page.findByText("Units");
    expect(page.queryByText(/Your photo|Your name|View profile/)).toBeNull();
    expect(page.queryByLabelText(/Save name|Add a photo|Change photo/)).toBeNull();
  });
});
