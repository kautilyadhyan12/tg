import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { File } from "expo-file-system";
import { memberReferralResponseSchema, referralMemberGiftWords, referralTickets } from "@app/shared";
import { App } from "../../src/App";
import { fakeServer, kept, memoryStore, refusal, tokens, type Route } from "../kit";
import { placeInFront } from "./places";

// The Gym tab as drawn (44a): a picture on top, one place at a time as a card with the others behind it, its things as
// stickers on shelves.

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
const pick = (name: string) => fireEvent.press(screen.getByRole("button", { name: `Show ${name}` }));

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
    // Nothing of Iron House is left on the page but its name on the card behind.
    expect(screen.queryByLabelText(/at Iron House/)).toBeNull();
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.getAllByText("Iron House")).toHaveLength(1);
    expect(within(screen.getByTestId(`place-behind-${IRON.id}`)).getByText("Iron House")).toBeTruthy();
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

describe("no ask to sign is hidden behind another place (43e's review, H1)", () => {
  it("another place's waiver ask is above the cards and names its place; the tab does not move", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON, { waiver: "to_sign" }), org(LOTUS, { waiver: "to_sign" })) });
    // Both ask: the first is shown, and Lotus Yoga's ask is on the screen too.
    expect(await screen.findByTestId(`waiver-ask-${IRON.id}`)).toBeTruthy();
    expect(screen.getByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(String(screen.getByTestId(`waiver-ask-${LOTUS.id}`).props.accessibilityLabel)).toContain("Lotus Yoga");
    expect(placeInFront()).toBe("Iron House");
  });

  it("an ask that arrives later at the place not shown is on the screen at the next read", async () => {
    let lotusAsks = false;
    await openGym({ "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(IRON), org(LOTUS, lotusAsks ? { waiver: "to_sign" } : {})], formerOrgs: [] } }) });
    expect(await screen.findByLabelText("Inbox at Iron House")).toBeTruthy();
    expect(screen.queryByTestId(`waiver-ask-${LOTUS.id}`)).toBeNull();
    lotusAsks = true;
    // My membership closing reads the places again, as the tab does.
    await fireEvent.press(screen.getByLabelText("My membership at Iron House"));
    await fireEvent.press(within(await screen.findByTestId("membership-page")).getByLabelText("Back"));
    expect(await screen.findByTestId(`waiver-ask-${LOTUS.id}`)).toBeTruthy();
    expect(placeInFront()).toBe("Iron House");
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

  it("with two places the other's card looks out behind; pressing it brings that place to the front, and the first goes behind", async () => {
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS)) });
    expect(await screen.findByLabelText("Classes at Iron House")).toBeTruthy();
    expect(screen.getByTestId(`place-card-${IRON.id}`)).toBeTruthy();
    expect(screen.getByTestId(`place-behind-${LOTUS.id}`)).toBeTruthy();
    expect(screen.queryByText(/choose another/)).toBeNull();
    await pick("Lotus Yoga");
    expect(await screen.findByLabelText("Classes at Lotus Yoga")).toBeTruthy();
    expect(screen.queryByLabelText("Classes at Iron House")).toBeNull();
    expect(screen.getByTestId(`place-card-${LOTUS.id}`)).toBeTruthy();
    expect(screen.getByTestId(`place-behind-${IRON.id}`)).toBeTruthy();
  });

  it("with four, two look out behind and one line opens them all; a place that looks out of nowhere is picked there", async () => {
    const more = [
      { ...IRON, id: "3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f60", name: "Harbour Boxing" },
      { ...IRON, id: "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a71", name: "Coach Maya", orgType: "personal_trainer" },
    ];
    await openGym({ "/v1/orgs/mine": mine(org(IRON), org(LOTUS), ...more.map((one) => org(one))) });
    expect(await screen.findByLabelText("Classes at Iron House")).toBeTruthy();
    expect(screen.getAllByTestId(/^place-behind-/)).toHaveLength(2);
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
