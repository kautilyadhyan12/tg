import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import { memberReferralResponseSchema, referralMemberGiftWords, referralTickets } from "@app/shared";
import { App } from "../../src/App";
import { toSignWords } from "../../src/screens/gym/PlaceCards";
import { placeLogo } from "../../src/screens/gym/placeLogos";
import { fakeServer, kept, memoryStore, refusal, tokens, type Route } from "../kit";
import { openPlaces, placeInFront, showPlace } from "./places";

// The Gym tab as drawn (44a): a picture on top, one place at a time as a card, its things as stickers on shelves, and every
// other place in one list.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000", webUrl: "http://localhost:5173" };
const noWait = () => Promise.resolve();

const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym" };
const LOTUS = { id: "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", name: "Lotus Yoga", city: "London", orgType: "yoga_studio" };
const org = (gym: typeof IRON | typeof LOTUS, more: object = {}) => ({
  ...gym,
  slug: gym.name.toLowerCase().replace(" ", "-"),
  timezone: "Asia/Kolkata",
  locale: "en",
  currencyDisplay: "INR",
  status: "active",
  staffRole: null,
  isMember: true,
  joinedAt: "2026-10-01T00:00:00.000Z",
  ...more,
});
const mine = (...orgs: object[]): Route => () => ({ status: 200, body: { orgs, formerOrgs: [] } });

async function openGym(routes: Record<string, Route>) {
  const server = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), ...routes });
  await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
  // An invitation still waiting is asked first, before the tabs: it is put off here.
  await waitFor(() => {
    expect(screen.queryAllByRole("tab").length + screen.queryAllByRole("button", { name: "Not now" }).length).toBeGreaterThan(0);
  });
  const notNow = screen.queryByRole("button", { name: "Not now" });
  if (notNow !== null) await fireEvent.press(notNow);
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  return server;
}
const pick = showPlace;

const { notifications } = jest.requireMock<{ notifications: { taps: ((response: unknown) => void)[] } }>("expo-notifications");
const tapInbox = (gymId: string) => ({ notification: { request: { identifier: `n-${gymId}`, content: { data: { kind: "gym_inbox", gymId } } } } });

/** Iron House's days: the first of the month asked for, a check-in by pass. */
const ironDays: Route = (_, search) => {
  const month = new URLSearchParams(search ?? "").get("from")?.slice(0, 7) ?? "";
  return {
    status: 200,
    body: { attendance: { timezone: "Asia/Kolkata", clockFormat: "12h", visits: [{ day: `${month}-01`, markedAt: `${month}-01T06:32:00.000Z`, method: "pass", hoursStatus: "in_session", session: null }], nextCursor: null } },
  };
};
const TEN_POUNDS = referralMemberGiftWords({ kind: "amount", percentBp: null, amountMinor: 1000, currency: "GBP", on: "membership" });
const ironInvite: Route = () => ({
  status: 200,
  body: memberReferralResponseSchema.parse({
    status: "on",
    gymId: IRON.id,
    gymName: IRON.name,
    path: "/invite/ironmaya2345abcd",
    memberGift: TEN_POUNDS.gift,
    friendGift: null,
    lines: ["The offer's lines."],
    tickets: referralTickets(IRON.name, TEN_POUNDS, null, "Maya"),
  }),
});
const broken: Route = () => refusal(500, "internal", "Something went wrong.");

describe("the worst thing: one place's pass, membership or messages never shown under another place's name after the switch", () => {
  it("switched to Lotus Yoga, every box, the pass's words and the calendar are Lotus's, and a box opens Lotus's page alone", async () => {
    const server = await openGym({ "/v1/orgs/mine": mine(org(IRON, { newMessages: 2 }), org(LOTUS)) });
    // The first is in front: Iron House's things, its two new messages on the Inbox.
    expect(await screen.findByLabelText("Inbox at Iron House, 2 new messages")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.queryByLabelText(/at Lotus Yoga/)).toBeNull();

    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    // Nothing of Iron House is left on the page, not even its name.
    expect(screen.queryByLabelText(/at Iron House/)).toBeNull();
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.queryByText("Iron House")).toBeNull();
    expect(within(screen.getByTestId(`place-card-${LOTUS.id}`)).getByText("Yoga studio · London")).toBeTruthy();
    // The days they came are read for Lotus Yoga.
    await waitFor(() => {
      expect(server.paths().some((path) => path.includes(LOTUS.id) && path.includes("attendance"))).toBe(true);
    });

    const before = server.paths().length;
    await fireEvent.press(screen.getByLabelText("My membership at Lotus Yoga"));
    await waitFor(() => {
      expect(server.paths().slice(before).some((path) => path.includes(LOTUS.id))).toBe(true);
    });
    expect(server.paths().slice(before).some((path) => path.includes(IRON.id))).toBe(false);
  });
});

describe("the worst thing, where the second place's reads fail", () => {
  it("Iron House's days and its Invite a friend gift are gone after the switch, never left under Lotus Yoga's name", async () => {
    await openGym({
      "/v1/orgs/mine": mine(org(IRON), org(LOTUS)),
      [`/v1/orgs/${IRON.id}/attendance/history`]: ironDays,
      [`/v1/orgs/${LOTUS.id}/attendance/history`]: broken,
      [`/v1/orgs/${IRON.id}/referral`]: ironInvite,
      [`/v1/orgs/${LOTUS.id}/referral`]: broken,
    });
    // Iron House's own, first.
    const line = await screen.findByTestId(`invite-line-${IRON.id}`);
    expect(within(line).getByText(/^Get £10.00 off/)).toBeTruthy();
    await waitFor(() => {
      expect(within(screen.getByTestId(`days-${IRON.id}`)).queryAllByLabelText(/, checked in$/)).toHaveLength(1);
    });

    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByTestId(`invite-line-${IRON.id}`)).toBeNull();
    expect(screen.queryByText(/^Get £10.00 off/)).toBeNull();
    expect(screen.queryByTestId(`days-${IRON.id}`)).toBeNull();
    expect(screen.queryAllByLabelText(/, checked in$/)).toHaveLength(0);
  });
});

describe("a place's page is that place's alone (Kd, 2026-12-23), and nothing that waits elsewhere is lost", () => {
  const invited = (state = "pending") => ({
    status: 200,
    body: {
      address: "ravi@example.com",
      addressProved: true,
      invitations: [{ id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", state, gym: { id: "3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f61", name: "Riverside Climbing", city: "Austin", orgType: "gym" }, canTakeMembers: true, notMe: false, yourPlan: null, waiver: null }],
    },
  });
  const goneOrg = { ...org({ ...IRON, id: "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a72", name: "Harbour Boxing" }), removedAt: "2026-12-20T10:00:00.000Z" };

  it("another place's waiver, an invitation and a place that removed them are not on it; the line counts what waits, and the list says each", async () => {
    await openGym({
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(IRON, { waiver: "to_sign" }), org(LOTUS, { waiver: "to_sign" })], formerOrgs: [goneOrg] } }),
      "/v1/orgs/invitations": () => invited(),
    });
    // Its own ask is on its own card, and nothing of anybody else's is on the page.
    expect(await screen.findByTestId(`waiver-ask-${IRON.id}`)).toBeTruthy();
    // A place that removed them is never silent, and counts as nothing waiting.
    expect(await screen.findByLabelText("2 places · choose another, 2 waiting for you, 1 membership ended")).toBeTruthy();
    expect(screen.getByText("1 membership ended")).toBeTruthy();
    for (const name of ["Lotus Yoga", "Riverside Climbing", "Harbour Boxing"]) expect(screen.queryByText(new RegExp(name))).toBeNull();
    expect(screen.queryByTestId(`waiver-ask-${LOTUS.id}`)).toBeNull();

    const list = await openPlaces();
    expect(list.getByRole("radio", { name: "Lotus Yoga, Yoga studio · London, Waiver to sign" })).toBeTruthy();
    expect(list.getByRole("button", { name: "View invitation from Riverside Climbing" })).toBeTruthy();
    expect(list.getByText("You’re no longer a member of Harbour Boxing")).toBeTruthy();
    // Picked, Lotus Yoga's ask is on its own card.
    await fireEvent.press(list.getByRole("radio", { name: /^Lotus Yoga, / }));
    expect(await screen.findByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`waiver-ask-${IRON.id}`)).toBeNull();
  });

  it("an invitation opens from the list, the list closed; a declined one is there and counts as nothing waiting", async () => {
    const server = await openGym({
      "/v1/orgs/mine": mine(org(IRON)),
      "/v1/orgs/invitations": () => invited(),
      "/v1/orgs/invitations/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d/decline": () => ({ status: 200, body: { state: "declined" } }),
    });
    expect(await screen.findByLabelText("1 invitation, 1 waiting for you")).toBeTruthy();
    const list = await openPlaces();
    await fireEvent.press(list.getByRole("button", { name: "View invitation from Riverside Climbing" }));
    expect(await screen.findByText("Riverside Climbing invited you to join as a member.")).toBeTruthy();
    expect(screen.queryByTestId("places-list")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Decline" }));
    expect(await screen.findByText("You declined this invitation. You can still join.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByLabelText("1 invitation")).toBeTruthy();
    expect((await openPlaces()).getByText("Declined")).toBeTruthy();
    expect(server.paths().filter((path) => path.endsWith("/decline"))).toHaveLength(1);
  });

  it("with one place and nothing else there is no line at all; with one that removed them there is", async () => {
    let gone: object[] = [];
    await openGym({ "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(IRON)], formerOrgs: gone } }) });
    expect(await screen.findByTestId(`place-card-${IRON.id}`)).toBeTruthy();
    expect(screen.queryByTestId("places-line")).toBeNull();
    gone = [goneOrg];
    // My membership closing reads the places again, as the tab does.
    await fireEvent.press(screen.getByLabelText("My membership at Iron House"));
    await fireEvent.press(within(await screen.findByTestId("membership-page")).getByLabelText("Back"));
    expect(await screen.findByLabelText("Your places, 1 membership ended")).toBeTruthy();
    expect((await openPlaces()).getByText("You’re no longer a member of Harbour Boxing")).toBeTruthy();
  });

  it("an ask that arrives later at another place is counted at the next read, and the tab does not move", async () => {
    let lotusAsks = false;
    await openGym({ "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(IRON), org(LOTUS, lotusAsks ? { waiver: "to_sign" } : {})], formerOrgs: [] } }) });
    expect(await screen.findByLabelText("2 places · choose another")).toBeTruthy();
    lotusAsks = true;
    await fireEvent.press(screen.getByLabelText("My membership at Iron House"));
    await fireEvent.press(within(await screen.findByTestId("membership-page")).getByLabelText("Back"));
    expect(await screen.findByLabelText("2 places · choose another, 1 waiting for you")).toBeTruthy();
    expect(placeInFront()).toBe("Iron House");
  });
});

describe("what a place asks to sign, in the list's few words", () => {
  const agreement = (n: number) => Array.from({ length: n }, (_, i) => ({ membershipId: `1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e${String(50 + i)}`, name: "Unlimited" }));
  it.each([
    [null, 0, null],
    ["signed", 0, null],
    ["to_sign", 0, "Waiver to sign"],
    ["signed", 1, "Agreement to sign"],
    [null, 2, "Agreements to sign"],
    ["to_sign", 1, "Waiver and agreement to sign"],
    ["to_sign", 3, "Waiver and agreements to sign"],
  ] as const)("waiver %s, %i agreements: %s", (waiver, n, words) => {
    expect(toSignWords({ waiver, agreementsToSign: agreement(n) })).toBe(words);
  });
});

describe("a tapped notification", () => {
  it("opens its place's page, and back on the tab that place is picked, with its own boxes", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS)) });
    expect(await screen.findByLabelText("Inbox at Iron House")).toBeTruthy();
    await act(async () => {
      for (const tap of notifications.taps) tap(tapInbox(LOTUS.id));
      await Promise.resolve();
    });
    const page = within(await screen.findByTestId("inbox-page"));
    await fireEvent.press(page.getByLabelText("Back"));
    await waitFor(() => {
      expect(placeInFront()).toBe("Lotus Yoga");
    });
    expect(screen.getByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    expect(screen.queryByLabelText("Inbox at Iron House")).toBeNull();
  });
});

describe("one place at a time", () => {
  it("with one place there is no other card, and its eight things show with the picture's heading", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON)) });
    expect(await screen.findByRole("header", { name: "My gyms" })).toBeTruthy();
    // "Member" over the heading, and the place's green pill.
    expect(screen.getAllByText("Member")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Show (?!my pass)/ })).toBeNull();
    expect(screen.queryByText(/choose another/)).toBeNull();
    for (const thing of ["Inbox", "Updates", "Classes", "Events", "Leaderboard", "Challenges", "Personal training", "My membership"]) {
      expect(screen.getByLabelText(thing === "Inbox" ? "Inbox at Iron House" : `${thing} at Iron House`)).toBeTruthy();
    }
    // A name under each and nothing else; no new messages, no count.
    for (const line of ["Book a class", "What’s on", "Your rank", "This month", "Your sessions", "Plan and payments"]) expect(screen.queryByText(line)).toBeNull();
    expect(within(screen.getByLabelText("Inbox at Iron House")).queryByText(/\d/)).toBeNull();
  });

  it("with two places the line under the card opens both; the one picked is the page, and the other is in the list", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS)) });
    expect(await screen.findByLabelText("Classes at Iron House")).toBeTruthy();
    expect(screen.queryByText("Lotus Yoga")).toBeNull();
    const list = await openPlaces();
    expect(list.getByRole("radio", { name: "Iron House, Gym · Pune" }).props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(list.getByRole("radio", { name: "Lotus Yoga, Yoga studio · London" }));
    expect(await screen.findByLabelText("Classes at Lotus Yoga")).toBeTruthy();
    expect(screen.queryByLabelText("Classes at Iron House")).toBeNull();
    expect(screen.getByTestId(`place-card-${LOTUS.id}`)).toBeTruthy();
  });

  it("with four, the same line opens them all; every thing the tab has shown every business stays, a trainer's too", async () => {
    const more = [
      { ...IRON, id: "3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f60", name: "Harbour Boxing" },
      { ...IRON, id: "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a71", name: "Coach Maya", orgType: "personal_trainer" },
    ];
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS), ...more.map((one) => org(one))) });
    expect(await screen.findByLabelText("Classes at Iron House")).toBeTruthy();
    expect(screen.queryByText("Coach Maya")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "4 places · choose another" }));
    const list = within(await screen.findByTestId("places-list"));
    expect(list.getAllByRole("radio")).toHaveLength(4);
    expect(list.getByRole("radio", { name: "Iron House, Gym · Pune" }).props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(list.getByRole("radio", { name: "Coach Maya, Trainer · Pune" }));
    await waitFor(() => {
      expect(placeInFront()).toBe("Coach Maya");
    });
    expect(screen.queryByTestId("places-list")).toBeNull();
    // Every thing the tab has shown every business stays, a trainer's too.
    for (const thing of ["Classes", "Events", "Leaderboard", "Challenges"]) expect(screen.getByLabelText(`${thing} at Coach Maya`)).toBeTruthy();
  });

  it("a place asking for a signature is shown first, and the tab stays on it", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS, { waiver: "to_sign" })) });
    expect(await screen.findByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(placeInFront()).toBe("Lotus Yoga");
    // The ask is inside its place's own card.
    expect(within(screen.getByTestId(`place-card-${LOTUS.id}`)).getByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(screen.queryByLabelText("Inbox at Iron House")).toBeNull();
  });

  it("a thing a place does not offer is not on its shelves: Waiver only once signed, at that place alone", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS, { waiver: "signed" })) });
    expect(await screen.findByLabelText("Inbox at Iron House")).toBeTruthy();
    expect(screen.queryByText("Waiver")).toBeNull();
    expect(screen.queryByText("Buy")).toBeNull();
    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Waiver at Lotus Yoga")).toBeTruthy();
  });
});

const IRON_LOGO = "5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c81";
const LOTUS_LOGO = "6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d92";
const download = jest.mocked(File.downloadFileAsync);

describe("a business's own logo in its circle (44a)", () => {
  beforeEach(() => {
    download.mockClear();
  });

  it("each place's is read from its own address with this person's sign-in, and drawn in its own circle alone; one with none has its letters", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON, { logoId: IRON_LOGO }), org(LOTUS)) });
    const iron = within(await screen.findByTestId(`place-card-${IRON.id}`));
    const picture = await iron.findByTestId(`place-logo-${IRON.id}`, { includeHiddenElements: true });
    expect(JSON.stringify(picture.props.source)).toContain(IRON_LOGO);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0]?.[0]).toBe(`http://localhost:3000/v1/orgs/${IRON.id}/logo/${IRON_LOGO}`);
    expect(download.mock.calls[0]?.[2]).toMatchObject({ headers: { authorization: "Bearer access-2" } });

    await pick("Lotus Yoga");
    const lotus = within(await screen.findByTestId(`place-card-${LOTUS.id}`));
    expect(within(lotus.getByTestId(`place-circle-${LOTUS.id}`)).getByText("LY")).toBeTruthy();
    expect(screen.queryByTestId(/^place-logo-/, { includeHiddenElements: true })).toBeNull();

    // Kept on the phone under its id: shown again with nothing read.
    await pick("Iron House");
    expect(await screen.findByTestId(`place-logo-${IRON.id}`, { includeHiddenElements: true })).toBeTruthy();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("one already on the phone is shown with nothing read, as at each start with no signal", async () => {
    const kept = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e03";
    const folder = new Directory(Paths.cache, "place-logos");
    folder.create({ intermediates: true, idempotent: true });
    new File(folder, kept).write("a logo");
    await openGym({ "/v1/orgs/mine": mine(org(IRON, { logoId: kept })) });
    expect(await screen.findByTestId(`place-logo-${IRON.id}`, { includeHiddenElements: true })).toBeTruthy();
    expect(download).not.toHaveBeenCalled();
  });

  it("signing out forgets every logo: the folder goes, and the next person's phone asks for it again", async () => {
    const logo = "8d9e0f1a-2b3c-4d4e-8f5a-6b7c8d9e0f14";
    const folder = () => new Directory(Paths.cache, "place-logos");
    await openGym({ "/v1/orgs/mine": mine(org(IRON, { logoId: logo })), "/v1/auth/logout": () => ({ status: 200, body: {} }) });
    expect(await screen.findByTestId(`place-logo-${IRON.id}`, { includeHiddenElements: true })).toBeTruthy();
    expect(folder().exists).toBe(true);
    expect(download).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Sign out" }));
    const inTheBox = screen.getAllByRole("button", { name: "Sign out" })[1];
    if (inTheBox === undefined) throw new Error("the box's Sign out was expected");
    await fireEvent.press(inTheBox);
    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(folder().exists).toBe(false);
    // Neither the file nor the answer in memory is there for whoever is next.
    const signIn = { accessToken: () => "access-9", refresh: () => Promise.resolve(), refreshIfDue: () => Promise.resolve() };
    await placeLogo("http://localhost:3000/v1/orgs/x/logo/y", logo, signIn);
    expect(download).toHaveBeenCalledTimes(2);
    expect(download.mock.calls[1]?.[2]).toMatchObject({ headers: { authorization: "Bearer access-9" } });
  });

  it("one that does not come leaves the letters, and the place works as before", async () => {
    download.mockRejectedValueOnce(new Error("response has status: 404"));
    await openGym({ "/v1/orgs/mine": mine(org(LOTUS, { logoId: LOTUS_LOGO })) });
    const card = within(await screen.findByTestId(`place-card-${LOTUS.id}`));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    expect(card.getByText("LY")).toBeTruthy();
    expect(card.getByRole("button", { name: "Show my pass" })).toBeTruthy();
  });

  it("a place that removed them keeps its name, its letters or logo, and has no pass or thing to open", async () => {
    await openGym({ "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [], formerOrgs: [{ ...org(IRON), removedAt: "2026-12-20T10:00:00.000Z", logoId: null }] } }) });
    const left = within(await screen.findByTestId(`place-left-${IRON.id}`));
    expect(left.getByText("You’re no longer a member of Iron House")).toBeTruthy();
    expect(left.getByText("IH")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show my pass" })).toBeNull();
  });
});

describe("while the places are read (44a)", () => {
  it("an invitation that answers first is not drawn under the grey card: with a place of theirs it belongs in the list", async () => {
    let answer: (reply: { status: number; body: unknown }) => void = () => undefined;
    let reads = 0;
    const invitation = { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", state: "pending", gym: { id: LOTUS.id, name: LOTUS.name, city: "London", orgType: "yoga_studio" }, canTakeMembers: true, notMe: false, yourPlan: null, waiver: null };
    const server = await openGym({
      "/v1/orgs/mine": () => {
        reads += 1;
        if (reads === 1) return { status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } };
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
      "/v1/orgs/invitations": () => ({ status: 200, body: { address: "ravi@example.com", addressProved: true, invitations: [invitation] } }),
    });
    expect(await screen.findByTestId("place-waiting")).toBeTruthy();
    // The invitations have been read for the tab (the first read was the page before the tabs).
    await waitFor(() => {
      expect(server.paths().filter((path) => path === "/v1/orgs/invitations").length).toBeGreaterThan(1);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.queryByText("Lotus Yoga")).toBeNull();
    await act(async () => {
      answer({ status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await screen.findByLabelText("1 invitation, 1 waiting for you")).toBeTruthy();
    expect(screen.queryByText("Lotus Yoga")).toBeNull();
  });

  it("the page keeps its shape in soft grey, and nothing of it can be pressed", async () => {
    let answer: (reply: { status: number; body: unknown }) => void = () => undefined;
    let reads = 0;
    await openGym({
      "/v1/orgs/mine": () => {
        reads += 1;
        // The tabs' own read, for the word under the icon, answers; the page's own is the one waited for.
        if (reads === 1) return { status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } };
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    });
    expect(await screen.findByTestId("place-waiting")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /at / })).toBeNull();
    await act(async () => {
      answer({ status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await screen.findByTestId(`place-card-${IRON.id}`)).toBeTruthy();
    expect(screen.queryByTestId("place-waiting")).toBeNull();
  });
});
