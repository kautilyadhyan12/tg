import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { memberReferralResponseSchema, referralMemberGiftWords, referralTickets } from "@app/shared";
import { App } from "../../src/App";
import { fakeServer, kept, memoryStore, refusal, tokens, type Route } from "../kit";

// The Gym tab as drawn (43e): a picture on top, one place at a time on a switch, its things as boxes.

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
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  return server;
}
const pick = (name: string) => fireEvent.press(screen.getByRole("radio", { name }));
const picked = (name: string): unknown => screen.getByRole("radio", { name }).props.accessibilityState;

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
    // The first is picked: Iron House's boxes, its two new messages.
    expect(await screen.findByLabelText("Inbox at Iron House, 2 new messages")).toBeTruthy();
    expect(screen.getByText("2 new")).toBeTruthy();
    expect(screen.queryByLabelText(/at Lotus Yoga/)).toBeNull();

    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    // Nothing of Iron House is left on the page but its name on the switch.
    expect(screen.queryByLabelText(/at Iron House/)).toBeNull();
    expect(screen.queryByText("2 new")).toBeNull();
    expect(screen.getAllByText("Iron House")).toHaveLength(1);
    expect(screen.getByText("From your yoga studio")).toBeTruthy();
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
    expect(within(line).getByText(/^You get/)).toBeTruthy();
    await waitFor(() => {
      expect(within(screen.getByTestId(`days-${IRON.id}`)).queryAllByLabelText(/, checked in$/)).toHaveLength(1);
    });

    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByTestId(`invite-line-${IRON.id}`)).toBeNull();
    expect(screen.queryByText(/^You get/)).toBeNull();
    expect(screen.queryByTestId(`days-${IRON.id}`)).toBeNull();
    expect(screen.queryAllByLabelText(/, checked in$/)).toHaveLength(0);
  });
});

describe("no ask to sign is hidden behind the switch (43e's review, H1)", () => {
  it("another place's waiver ask is above the switch, names its place, and opens that place's waiver; the tab does not move", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON, { waiver: "to_sign" }), org(LOTUS, { waiver: "to_sign" })) });
    // Both ask: the first is shown, and Lotus Yoga's ask is on the screen too.
    expect(await screen.findByTestId(`waiver-ask-${IRON.id}`)).toBeTruthy();
    expect(screen.getByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(String(screen.getByTestId(`waiver-ask-${LOTUS.id}`).props.accessibilityLabel)).toContain("Lotus Yoga");
    expect(picked("Iron House")).toEqual({ selected: true });
  });

  it("an ask that arrives later at the place not shown is on the screen at the next read", async () => {
    let lotusAsks = false;
    await openGym({ "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(IRON), org(LOTUS, lotusAsks ? { waiver: "to_sign" } : {})], formerOrgs: [] } }) });
    expect(await screen.findByLabelText("Inbox at Iron House")).toBeTruthy();
    expect(screen.queryByTestId(`waiver-ask-${LOTUS.id}`)).toBeNull();
    lotusAsks = true;
    // Show my pass closing reads the places again, as the tab does.
    await fireEvent.press(screen.getByLabelText("My membership at Iron House"));
    await fireEvent.press(within(await screen.findByTestId("membership-page")).getByLabelText("Back"));
    expect(await screen.findByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(picked("Iron House")).toEqual({ selected: true });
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
      expect(picked("Lotus Yoga")).toEqual({ selected: true });
    });
    expect(screen.getByLabelText("Inbox at Lotus Yoga")).toBeTruthy();
    expect(screen.queryByLabelText("Inbox at Iron House")).toBeNull();
  });
});

describe("one place at a time", () => {
  it("with one place there is no switch, and the eight boxes show with the picture's heading", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON)) });
    expect(await screen.findByRole("header", { name: "My gyms" })).toBeTruthy();
    // "Member" over the heading, and the place's green pill.
    expect(screen.getAllByText("Member")).toHaveLength(2);
    expect(screen.queryByRole("radio")).toBeNull();
    for (const thing of ["Inbox", "Updates", "Classes", "Events", "Leaderboard", "Challenges", "Personal training", "My membership"]) {
      expect(screen.getByLabelText(thing === "Inbox" ? "Inbox at Iron House" : `${thing} at Iron House`)).toBeTruthy();
    }
    // No new messages: the Inbox box has no line.
    expect(screen.queryByText(/ new$/)).toBeNull();
  });

  it("with two places both names are on the switch, the first picked; pressing the second shows its boxes", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS)) });
    expect(await screen.findByLabelText("Classes at Iron House")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Iron House" }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByRole("radio", { name: "Lotus Yoga" }).props.accessibilityState).toEqual({ selected: false });
    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Classes at Lotus Yoga")).toBeTruthy();
    expect(screen.queryByLabelText("Classes at Iron House")).toBeNull();
    expect(screen.getByRole("radio", { name: "Lotus Yoga" }).props.accessibilityState).toEqual({ selected: true });
  });

  it("a place asking for a signature is shown first, and the tab stays on it", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS, { waiver: "to_sign" })) });
    expect(await screen.findByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lotus Yoga" }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.queryByLabelText("Inbox at Iron House")).toBeNull();
  });

  it("a thing a place does not offer has no box: Waiver only once signed, at that place alone", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS, { waiver: "signed" })) });
    expect(await screen.findByLabelText("Inbox at Iron House")).toBeTruthy();
    expect(screen.queryByText("Waiver")).toBeNull();
    expect(screen.queryByText("Buy")).toBeNull();
    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Waiver at Lotus Yoga")).toBeTruthy();
  });
});
