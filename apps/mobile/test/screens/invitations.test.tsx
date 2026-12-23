import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import {
  GYM_CAN_SEE,
  GYM_NEVER_SEES,
  GYM_SEES_IF_YOU_ALLOW,
  INVITATION_WORDS,
  WAIVER_AGREE_LABEL,
  WAIVER_GUARDIAN_AGREE_LABEL,
  WAIVER_GUARDIAN_LINE,
  WAIVER_GUARDIAN_NAME_LABEL,
  WAIVER_WORDS,
} from "@app/shared";
import { App } from "../../src/App";
import { NOTE_CHECK_WAIT_MS } from "../../src/screens/BeforeYouStart";
import { GYM_READ_AGAIN_MS } from "../../src/screens/GymTab";
import { RAVI, fakeServer, kept, lost, memoryStore, never, refusal, tokens, type Route } from "../kit";
import { openPlaces } from "./places";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();

const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym" };
const LOTUS = { id: "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", name: "Lotus Yoga", city: null, orgType: "yoga_studio" };
const WAIVER = { id: "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b", version: 1, text: "I train at my own risk." };
const NEW_WAIVER = { id: "4f5a6b7c-8d9e-4f0a-9b2c-3d4e5f6a7b8c", version: 2, text: "I train at my own risk, and I tell staff about any injury." };

const invitation = (gym: typeof IRON | typeof LOTUS, more: object = {}) => ({
  id: gym === IRON ? "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d" : "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
  state: "pending",
  gym,
  canTakeMembers: true,
  notMe: false,
  yourPlan: null,
  waiver: null,
  ...more,
});
const waiting = (...invitations: object[]): Route => () => ({
  status: 200,
  body: { address: RAVI.email, addressProved: true, invitations },
});
const org = (gym: typeof IRON | typeof LOTUS) => ({
  ...gym,
  slug: gym.name.toLowerCase().replace(" ", "-"),
  timezone: "Asia/Kolkata",
  locale: "en",
  currencyDisplay: "INR",
  status: "active",
  staffRole: null,
  isMember: true,
  joinedAt: "2026-10-01T00:00:00.000Z",
});
const joinedTo = (gym: typeof IRON | typeof LOTUS): Reply => ({
  status: 200,
  body: { outcome: "joined", gym: { id: gym.id, slug: "iron-house", name: gym.name, orgType: gym.orgType }, featuresOn: true },
});
type Reply = Awaited<ReturnType<Route>>;

const accept = (id: string) => `/v1/orgs/invitations/${id}/accept`;
const decline = (id: string) => `/v1/orgs/invitations/${id}/decline`;
const notMe = (id: string) => `/v1/orgs/invitations/${id}/not-me`;
const IRON_ID = invitation(IRON).id;

/** Signed in by code just now: "Before you start" ticked, so the next thing is any invitation. */
async function signIn(routes: Record<string, Route>) {
  const server = fakeServer({
    "/v1/auth/code/send": () => ({ status: 200, body: { message: "We emailed you a 6-digit code.", resendAfterSeconds: 60, expiresInSeconds: 600 } }),
    "/v1/auth/code/verify": () => ({ status: 200, body: { user: RAVI, isNewAccount: false, tokens: tokens(1) } }),
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    ...routes,
  });
  const store = memoryStore(null);
  await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} />);
  await fireEvent.changeText(await screen.findByLabelText("Email"), RAVI.email);
  await press("Continue");
  await fireEvent.changeText(await screen.findByLabelText("6-digit code"), "123456");
  await press("Continue");
  return server;
}

/** Already signed in on this phone, opening on the Gym tab. */
async function openGym(routes: Record<string, Route>) {
  const server = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), ...routes });
  await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
  // An invitation still waiting is asked first, before the tabs: it is put off here.
  await waitFor(() => {
    expect(screen.queryAllByRole("tab").length + screen.queryAllByRole("button", { name: "Not now" }).length).toBeGreaterThan(0);
  });
  const notNow = screen.queryByRole("button", { name: "Not now" });
  if (notNow !== null) await fireEvent.press(notNow);
  await fireEvent.press(await gymTab());
  return server;
}

/** The fourth tab, whatever word the person's places give it. */
const gymTab = async () => {
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  return tab;
};
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const answers = (server: { paths: () => string[] }) => server.paths().filter((path) => /\/(accept|decline|not-me)$/.test(path));
/** The invitation's View invitation, by the place's name: it opens the invitation to review. */
const review = async (gym: string) => fireEvent.press(await screen.findByRole("button", { name: `View invitation from ${gym}` }));
const disabled = (name: string): unknown => {
  const state: unknown = screen.getByRole("button", { name }).props.accessibilityState;
  return typeof state === "object" && state !== null && "disabled" in state ? state.disabled : undefined;
};

describe("the worst thing: nobody is put into a gym they did not press Join for, or without its waiver signed", () => {
  it("the invitation is listed, opening it answers nothing, and closing it answers nothing", async () => {
    const server = await signIn({ "/v1/orgs/invitations": waiting(invitation(IRON)) });
    expect(await screen.findByRole("header", { name: "You’re invited" })).toBeTruthy();
    expect(screen.getByText("Invited")).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    await review("Iron House");
    expect(await screen.findByText("Iron House invited you to join as a member.")).toBeTruthy();
    await press("Close");
    expect(answers(server)).toEqual([]);
  });

  it("Not now goes on to the tabs and answers nothing", async () => {
    const server = await signIn({ "/v1/orgs/invitations": waiting(invitation(IRON)), [accept(IRON_ID)]: () => joinedTo(IRON) });
    await screen.findByRole("header", { name: "You’re invited" });
    await press("Not now");
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(answers(server)).toEqual([]);
  });

  it.each([
    ["Decline", decline(IRON_ID), { state: "declined" }],
    ["This invitation isn’t for me", notMe(IRON_ID), { state: "declined", notMe: true }],
  ])("%s sends only its own answer, never a Join", async (button, path, body) => {
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON)),
      [path]: () => ({ status: 200, body }),
      [accept(IRON_ID)]: () => joinedTo(IRON),
    });
    await review("Iron House");
    await press(button);
    await press("Close");
    expect(await screen.findByText("Declined")).toBeTruthy();
    await screen.findByRole("button", { name: "Continue" });
    expect(answers(server)).toEqual([path]);
  });

  it("with a waiver, Join does nothing until the name is typed and the box ticked, then sends both", async () => {
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON, { waiver: WAIVER })),
      [accept(IRON_ID)]: () => joinedTo(IRON),
    });
    await review("Iron House");
    expect(await screen.findByText(WAIVER.text)).toBeTruthy();
    expect(screen.getByText("Written by Iron House")).toBeTruthy();
    expect(disabled("Join Iron House")).toBe(true);
    expect(screen.getByText("Enter your full name and tick the box to join.")).toBeTruthy();
    await press("Join Iron House");
    await fireEvent.changeText(screen.getByLabelText("Full name"), "  Ravi   Kumar ");
    expect(disabled("Join Iron House")).toBe(true);
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    expect(answers(server)).toEqual([]);
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    const sent = server.asked.filter((one) => one.path === accept(IRON_ID));
    expect(sent.map((one) => one.body)).toEqual([{ waiver: { id: WAIVER.id, name: "Ravi Kumar", signer: "person" } }]);
    expect(sent[0]?.headers.authorization).toBe("Bearer access-1");
  });

  it("a waiver the gym changed while it was open is shown again, unticked, and Join signs the new one", async () => {
    let reads = 0;
    const server = await signIn({
      "/v1/orgs/invitations": () => {
        reads += 1;
        return waiting(invitation(IRON, { waiver: reads === 1 ? WAIVER : NEW_WAIVER }))(undefined);
      },
      [accept(IRON_ID)]: (body) =>
        JSON.stringify(body).includes(NEW_WAIVER.id)
          ? joinedTo(IRON)
          : refusal(409, "waiver_changed", WAIVER_WORDS.waiver_changed("Iron House")),
    });
    await review("Iron House");
    await screen.findByText(WAIVER.text);
    await fireEvent.changeText(screen.getByLabelText("Full name"), "Ravi Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    await press("Join Iron House");
    expect(await screen.findByText(WAIVER_WORDS.waiver_changed("Iron House"))).toBeTruthy();
    expect(await screen.findByText(NEW_WAIVER.text)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }).props.accessibilityState).toMatchObject({ checked: false });
    expect(disabled("Join Iron House")).toBe(true);
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    const bodies = server.asked.filter((one) => one.path === accept(IRON_ID)).map((one) => one.body);
    expect(bodies).toEqual([
      { waiver: { id: WAIVER.id, name: "Ravi Kumar", signer: "person" } },
      { waiver: { id: NEW_WAIVER.id, name: "Ravi Kumar", signer: "person" } },
    ]);
  });

  it("under 18 (14e-ii-b): their parent or guardian signs with their own name, never the phone's saved one, and Join sends it as theirs", async () => {
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON, { waiver: WAIVER, minor: true })),
      [accept(IRON_ID)]: () => joinedTo(IRON),
    });
    await review("Iron House");
    expect(await screen.findByText(WAIVER.text)).toBeTruthy();
    expect(screen.getByText(WAIVER_GUARDIAN_LINE)).toBeTruthy();
    expect(screen.queryByLabelText("Full name")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: WAIVER_AGREE_LABEL })).toBeNull();
    const parentName = screen.getByLabelText(WAIVER_GUARDIAN_NAME_LABEL);
    expect(parentName.props.autoComplete).toBe("off");
    expect(disabled("Join Iron House")).toBe(true);
    expect(screen.getByText("Your parent or guardian enters their full name and ticks the box to join.")).toBeTruthy();
    await fireEvent.changeText(parentName, "Asha Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_GUARDIAN_AGREE_LABEL }));
    expect(answers(server)).toEqual([]);
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    const sent = server.asked.filter((one) => one.path === accept(IRON_ID));
    expect(sent.map((one) => one.body)).toEqual([{ waiver: { id: WAIVER.id, name: "Asha Kumar", signer: "guardian" } }]);
  });

  it("who signs changed while it was open (a date of birth changed): the name typed goes, the parent's box shows, and Join sends the parent's", async () => {
    let reads = 0;
    const server = await signIn({
      "/v1/orgs/invitations": () => {
        reads += 1;
        return waiting(invitation(IRON, { waiver: WAIVER, minor: reads > 1 }))(undefined);
      },
      [accept(IRON_ID)]: (body) =>
        JSON.stringify(body).includes('"guardian"') ? joinedTo(IRON) : refusal(409, "guardian_needed", WAIVER_WORDS.guardian_signs),
    });
    await review("Iron House");
    await screen.findByText(WAIVER.text);
    await fireEvent.changeText(screen.getByLabelText("Full name"), "Ravi Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    await press("Join Iron House");
    const parentName = await screen.findByLabelText(WAIVER_GUARDIAN_NAME_LABEL);
    // Said once, over the parent's box, never again at the foot.
    expect(screen.getAllByText(WAIVER_WORDS.guardian_signs)).toHaveLength(1);
    expect(parentName.props.value).toBe("");
    expect(disabled("Join Iron House")).toBe(true);
    await fireEvent.changeText(parentName, "Asha Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_GUARDIAN_AGREE_LABEL }));
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    const bodies = server.asked.filter((one) => one.path === accept(IRON_ID)).map((one) => one.body);
    expect(bodies).toEqual([
      { waiver: { id: WAIVER.id, name: "Ravi Kumar", signer: "person" } },
      { waiver: { id: WAIVER.id, name: "Asha Kumar", signer: "guardian" } },
    ]);
  });

  it("an 18th birthday while it was open: the parent's name goes, the member's own box shows, the page says why, and Join sends their own", async () => {
    let reads = 0;
    const server = await signIn({
      "/v1/orgs/invitations": () => {
        reads += 1;
        return waiting(invitation(IRON, { waiver: WAIVER, minor: reads === 1 }))(undefined);
      },
      [accept(IRON_ID)]: (body) =>
        JSON.stringify(body).includes('"person"') ? joinedTo(IRON) : refusal(409, "person_signs", WAIVER_WORDS.person_signs),
    });
    await review("Iron House");
    await fireEvent.changeText(await screen.findByLabelText(WAIVER_GUARDIAN_NAME_LABEL), "Asha Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_GUARDIAN_AGREE_LABEL }));
    await press("Join Iron House");
    const ownName = await screen.findByLabelText("Full name");
    expect(screen.getByText(WAIVER_WORDS.person_signs)).toBeTruthy();
    expect(screen.queryByText(WAIVER_GUARDIAN_LINE)).toBeNull();
    expect(ownName.props.value).toBe("");
    expect(disabled("Join Iron House")).toBe(true);
    await fireEvent.changeText(ownName, "Ravi Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    const bodies = server.asked.filter((one) => one.path === accept(IRON_ID)).map((one) => one.body);
    expect(bodies).toEqual([
      { waiver: { id: WAIVER.id, name: "Asha Kumar", signer: "guardian" } },
      { waiver: { id: WAIVER.id, name: "Ravi Kumar", signer: "person" } },
    ]);
  });

  it("who signs changed and the second read fails: the server's answer alone puts the parent's box up, and its sentence is said once", async () => {
    let reads = 0;
    const server = await signIn({
      "/v1/orgs/invitations": () => {
        reads += 1;
        return reads === 1 ? waiting(invitation(IRON, { waiver: WAIVER, minor: false }))(undefined) : refusal(500, "internal", "Something went wrong");
      },
      [accept(IRON_ID)]: () => refusal(409, "guardian_needed", WAIVER_WORDS.guardian_signs),
    });
    await review("Iron House");
    await fireEvent.changeText(await screen.findByLabelText("Full name"), "Ravi Kumar");
    await fireEvent.press(screen.getByRole("checkbox", { name: WAIVER_AGREE_LABEL }));
    await press("Join Iron House");
    const parentName = await screen.findByLabelText(WAIVER_GUARDIAN_NAME_LABEL);
    expect(parentName.props.value).toBe("");
    expect(screen.getAllByText(WAIVER_WORDS.guardian_signs)).toHaveLength(1);
    expect(screen.getByText(WAIVER.text)).toBeTruthy();
    expect(disabled("Join Iron House")).toBe(true);
    expect(server.asked.filter((one) => one.path === accept(IRON_ID))).toHaveLength(1);
  });

  it("a gym that cannot take members has no Join, says so, and can still be declined", async () => {
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON, { canTakeMembers: false })),
      [decline(IRON_ID)]: () => ({ status: 200, body: { state: "declined" } }),
    });
    await review("Iron House");
    expect(await screen.findByText(INVITATION_WORDS.gym_not_taking_members("Iron House", "gym"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join Iron House" })).toBeNull();
    await press("Decline");
    expect(await screen.findByText("You declined this invitation.")).toBeTruthy();
    expect(answers(server)).toEqual([decline(IRON_ID)]);
  });
});

describe("You're invited", () => {
  it("shows what the gym can see, only with the person's yes, and never: the browser's own lists", async () => {
    await signIn({ "/v1/orgs/invitations": waiting(invitation(IRON)) });
    await review("Iron House");
    expect(await screen.findByText("What Iron House can see")).toBeTruthy();
    expect(screen.getByText("Can see")).toBeTruthy();
    expect(screen.getByText("Only if you allow it")).toBeTruthy();
    expect(screen.getByText("Never")).toBeTruthy();
    for (const line of [...GYM_CAN_SEE, ...GYM_SEES_IF_YOU_ALLOW, ...GYM_NEVER_SEES]) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText(/before you joined/)).toBeNull();
  });

  it("Join, Done, then Continue to the tabs; the person's place is on the Gym tab", async () => {
    let member = false;
    await signIn({
      "/v1/orgs/invitations": () => waiting(...(member ? [] : [invitation(IRON)]))(undefined),
      [accept(IRON_ID)]: () => {
        member = true;
        return joinedTo(IRON);
      },
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: member ? [org(IRON)] : [], formerOrgs: [] } }),
    });
    await review("Iron House");
    await press("Join Iron House");
    expect(await screen.findByText("Your gym's features are on.")).toBeTruthy();
    await press("Done");
    expect(await screen.findByText("Joined")).toBeTruthy();
    await press("Continue");
    await fireEvent.press(await gymTab());
    expect(await screen.findByRole("header", { name: "My gyms" })).toBeTruthy();
    expect(await screen.findByText("Iron House")).toBeTruthy();
    expect(screen.getByText("Gym · Pune")).toBeTruthy();
    expect(screen.queryByText("Invited")).toBeNull();
  });

  it.each([
    ["the gym is full", () => refusal(409, "gym_full", INVITATION_WORDS.gym_full("Iron House")), INVITATION_WORDS.gym_full("Iron House")],
    ["no internet", lost, "Can’t connect. Check your internet and try again."],
  ])("when %s, Join says so on the page and the person can go on", async (_, route, words) => {
    await signIn({ "/v1/orgs/invitations": waiting(invitation(IRON)), [accept(IRON_ID)]: route });
    await review("Iron House");
    await press("Join Iron House");
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join Iron House" })).toBeTruthy();
    await press("Close");
    expect(screen.getByText("Invited")).toBeTruthy();
    await press("Not now");
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
  });

  it.each([
    ["the read fails", (): Reply => refusal(500, "internal", "Something went wrong.")],
    ["nothing is waiting", waiting()],
    ["only a declined invitation is open", waiting(invitation(IRON, { state: "declined" }))],
  ])("when %s, the tabs open with no stop", async (_, route) => {
    await signIn({ "/v1/orgs/invitations": route });
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(screen.queryByText("You’re invited")).toBeNull();
  });

  it("two invitations, each answered on its own page", async () => {
    const lotusId = invitation(LOTUS).id;
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON), invitation(LOTUS)),
      [accept(lotusId)]: () => joinedTo(LOTUS),
      [decline(IRON_ID)]: () => ({ status: 200, body: { state: "declined" } }),
    });
    expect(await screen.findByRole("header", { name: "You have 2 invitations" })).toBeTruthy();
    expect(screen.getByText("Yoga studio")).toBeTruthy();
    await review("Lotus Yoga");
    await press("Join Lotus Yoga");
    expect(await screen.findByText("You’re a member of Lotus Yoga.")).toBeTruthy();
    expect(screen.getByText("Your yoga studio's features are on.")).toBeTruthy();
    await press("Done");
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    await review("Iron House");
    await press("Decline");
    await press("Close");
    await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(answers(server)).toEqual([accept(lotusId), decline(IRON_ID)]);
  });
});

describe("the fourth tab's word, and a read that never answers", () => {
  it("a yoga member's tab reads Studio on the Dashboard, before the tab is ever opened", async () => {
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(LOTUS)], formerOrgs: [] } }),
    });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    expect(await screen.findByRole("tab", { name: "Studio" }, { timeout: 4_000 })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Gym" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Dashboard" }).props.accessibilityState).toEqual({ selected: true });
  });

  it("an invitations read that never answers lets the person on to the tabs", async () => {
    await signIn({ "/v1/orgs/invitations": never });
    expect(await screen.findByRole("tab", { name: "Dashboard" }, { timeout: NOTE_CHECK_WAIT_MS + 3_000 })).toBeTruthy();
    expect(screen.queryByText("You’re invited")).toBeNull();
  });
});

describe("an invitation opened again", () => {
  it("after Decline it opens declined, with Join and no Decline; after Join its row no longer opens", async () => {
    const lotusId = invitation(LOTUS).id;
    const server = await signIn({
      "/v1/orgs/invitations": waiting(invitation(IRON), invitation(LOTUS)),
      [accept(lotusId)]: () => joinedTo(LOTUS),
      [decline(IRON_ID)]: () => ({ status: 200, body: { state: "declined" } }),
    });
    await review("Iron House");
    await press("Decline");
    await press("Close");
    await review("Iron House");
    expect(await screen.findByText("You declined this invitation. You can still join.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    expect(screen.getByRole("button", { name: "Join Iron House" })).toBeTruthy();
    await press("Close");
    await review("Lotus Yoga");
    await press("Join Lotus Yoga");
    await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
    expect(await screen.findByText("Joined")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View invitation from Lotus Yoga" })).toBeNull();
    expect(answers(server)).toEqual([decline(IRON_ID), accept(lotusId)]);
  });
});

describe("the Gym tab", () => {
  it("a person in no place sees their address; Check for an invitation asks again and says what to do", async () => {
    let reads = 0;
    await openGym({
      "/v1/orgs/invitations": () => {
        reads += 1;
        return waiting()(undefined);
      },
    });
    expect(await screen.findByRole("header", { name: "Where you train" })).toBeTruthy();
    expect(screen.getByText(RAVI.email)).toBeTruthy();
    expect(screen.queryByText(INVITATION_WORDS.no_invitation(RAVI.email))).toBeNull();
    const before = reads;
    await press("Check for an invitation");
    expect(await screen.findByText(INVITATION_WORDS.no_invitation(RAVI.email))).toBeTruthy();
    expect(reads).toBe(before + 1);
  });

  it("a yoga member reads 'My yoga studios', never gyms, with a declined invitation still open to Join", async () => {
    const server = await openGym({
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [org(LOTUS)], formerOrgs: [] } }),
      "/v1/orgs/invitations": waiting(invitation(IRON, { state: "declined" })),
      [accept(IRON_ID)]: () => joinedTo(IRON),
    });
    expect(await screen.findByRole("header", { name: "My yoga studios" })).toBeTruthy();
    expect(screen.getByText("Lotus Yoga")).toBeTruthy();
    // The tab under its icon is a studio's, never "Gym".
    expect(await screen.findByRole("tab", { name: "Studio" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Gym" })).toBeNull();
    // With a place of theirs on the page, it is in the list of places (44a).
    expect(screen.queryByText("Declined")).toBeNull();
    const list = await openPlaces();
    expect(list.getByText("Declined")).toBeTruthy();
    await fireEvent.press(list.getByRole("button", { name: "View invitation from Iron House" }));
    expect(await screen.findByText("You declined this invitation. You can still join.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    expect(answers(server)).toEqual([accept(IRON_ID)]);
  });

  it("joined from the tab, the page still says so, and the place is then listed once, as a member", async () => {
    let member = false;
    await openGym({
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: member ? [org(IRON)] : [], formerOrgs: [] } }),
      "/v1/orgs/invitations": waiting(invitation(IRON)),
      [accept(IRON_ID)]: () => {
        member = true;
        return joinedTo(IRON);
      },
    });
    await review("Iron House");
    await press("Join Iron House");
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    await waitFor(() => {
      // "Member" over the heading, and the place's green pill (43e).
      expect(screen.getAllByText("Member")).toHaveLength(2);
    });
    expect(screen.getByText("You’re a member of Iron House.")).toBeTruthy();
    await press("Done");
    expect(screen.getAllByText("Iron House")).toHaveLength(1);
    expect(screen.queryByText("Invitations")).toBeNull();
    expect(screen.queryByRole("button", { name: "View invitation from Iron House" })).toBeNull();
  });

  it.each([
    ["Join", "joined"],
    ["Decline", "declined"],
  ])("after %s, a gym that invites the person again shows a new invitation on the next read", async (button) => {
    // The server keeps one invitation per gym and address: Invite again makes the same one waiting.
    let answered = false;
    const server = await openGym({
      "/v1/orgs/mine": () => ({
        status: 200,
        body: answered ? { orgs: [], formerOrgs: [{ ...org(IRON), removedAt: "2026-10-27T10:00:00.000Z" }] } : { orgs: [], formerOrgs: [] },
      }),
      "/v1/orgs/invitations": waiting(invitation(IRON)),
      [accept(IRON_ID)]: () => {
        answered = true;
        return joinedTo(IRON);
      },
      [decline(IRON_ID)]: () => {
        answered = true;
        return { status: 200, body: { state: "declined" } };
      },
    });
    await review("Iron House");
    await press(button === "Join" ? "Join Iron House" : "Decline");
    await press(button === "Join" ? "Done" : "Close");
    expect(await screen.findByText(button === "Join" ? "Joined" : "Declined")).toBeTruthy();
    // Later: the tab is opened again and reads the server, which has the invitation waiting again.
    const later = Date.now() + GYM_READ_AGAIN_MS + 1_000;
    const clock = jest.spyOn(Date, "now").mockReturnValue(later);
    try {
      await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
      await fireEvent.press(await gymTab());
      expect(await screen.findByText("Invited")).toBeTruthy();
      expect(screen.queryByText("Joined")).toBeNull();
      expect(screen.queryByText("Declined")).toBeNull();
      await review("Iron House");
      expect(await screen.findByText("Iron House invited you to join as a member.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Decline" })).toBeTruthy();
      expect(server.paths().filter((path) => path === "/v1/orgs/invitations").length).toBeGreaterThanOrEqual(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("a read already on its way when the person declines does not undo the answer", async () => {
    let reads = 0;
    let finish: (reply: Reply) => void = () => undefined;
    await openGym({
      "/v1/orgs/invitations": () => {
        reads += 1;
        // Read 1 is the invitations step's, 2 the tab's; 3 leaves before Decline and comes back after it.
        return reads === 3
          ? new Promise<Reply>((resolve) => {
              finish = resolve;
            })
          : waiting(invitation(IRON))(undefined);
      },
      [decline(IRON_ID)]: () => ({ status: 200, body: { state: "declined" } }),
    });
    await screen.findByText("Invited");
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + GYM_READ_AGAIN_MS + 1_000);
    try {
      await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
      await fireEvent.press(await gymTab());
      await waitFor(() => {
        expect(reads).toBe(3);
      });
      await review("Iron House");
      await press("Decline");
      await press("Close");
      expect(await screen.findByText("Declined")).toBeTruthy();
      finish(waiting(invitation(IRON))(undefined) as Reply);
      // Its answer has come back and been read: the person's own answer still stands.
      await waitFor(() => {
        expect(screen.queryByText("Invited")).toBeNull();
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.getByText("Declined")).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  });

  it("with the places read failing and the invitations read working, it says so and Try again reads again", async () => {
    let up = false;
    await openGym({
      "/v1/orgs/mine": () => (up ? { status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } } : refusal(500, "internal", "Something went wrong.")),
    });
    expect(await screen.findByText("Couldn’t load your places.")).toBeTruthy();
    up = true;
    await press("Try again");
    expect(await screen.findByText("Iron House")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load your places.")).toBeNull();
  });

  it("a place that removed the person says so", async () => {
    await openGym({
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: [], formerOrgs: [{ ...org(IRON), removedAt: "2026-10-20T04:41:16.656Z" }] } }),
    });
    expect(await screen.findByText("You’re no longer a member of Iron House")).toBeTruthy();
  });

  it("a sign-in that has not proved the address is asked to sign in again, and Sign in again signs out", async () => {
    await openGym({
      "/v1/orgs/invitations": () => ({ status: 200, body: { address: RAVI.email, addressProved: false, invitations: [] } }),
      "/v1/auth/logout": () => ({ status: 200, body: { ok: true } }),
    });
    expect(await screen.findByText(INVITATION_WORDS.address_not_proved(RAVI.email))).toBeTruthy();
    expect(screen.queryByText("Check for an invitation")).toBeNull();
    await press("Sign in again");
    await waitFor(() => {
      expect(screen.queryAllByRole("tab")).toHaveLength(0);
    });
  });

  it("with no internet it says so, and Try again reads again", async () => {
    let up = false;
    const down: Route = () => {
      if (!up) throw new TypeError("Network request failed");
      return { status: 200, body: { orgs: [org(IRON)], formerOrgs: [] } };
    };
    await openGym({ "/v1/orgs/mine": down, "/v1/orgs/invitations": () => (up ? waiting()(undefined) : lost()) });
    expect(await screen.findByText("Can’t connect. Check your internet and try again.")).toBeTruthy();
    up = true;
    await press("Try again");
    expect(await screen.findByText("Iron House")).toBeTruthy();
    expect(screen.getByRole("header", { name: "My gyms" })).toBeTruthy();
  });
});
