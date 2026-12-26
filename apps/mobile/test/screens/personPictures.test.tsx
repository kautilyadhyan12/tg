// PEOPLE'S OWN PHOTOS on the phone (44d). First the worst thing: a photo drawn for somebody after the server has stopped
// showing it to this member, or one person's drawn for another.
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { launchImageLibraryAsync } from "expo-image-picker";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MY_PICTURE_PATH, PERSON_PICTURE_WORDS, PICTURE_CHANGED, gymPostsResponseSchema, leaderboardProfileResponseSchema, leaderboardResponseSchema, personGymPostsResponseSchema, personPicturesPath, type PersonPicture } from "@app/shared";
import { App } from "../../src/App";
import { forgetPersonPictures } from "../../src/screens/gym/personPictures";
import type { Ask } from "../../src/session/calls";
import { RAVI, fakeServer, kept, lost, memoryStore, never, refusal, tokens, type Reply, type Route } from "../kit";

const { picker } = jest.requireMock<{ picker: { next: unknown } }>("expo-image-picker");
const { drawing } = jest.requireMock<{ drawing: { base64: string; sizes: { width: number; height: number }[]; crops: unknown[] } }>("expo-image-manipulator");
/** A real phone's photo, small. */
drawing.base64 = readFileSync(join(__dirname, "../../../api/test/fixtures/photos/iphone16-exif.webp")).toString("base64");

// A writer's circle is hidden from a screen reader, since the name beside it opens the same page; these tests look at it.
configure({ defaultIncludeHiddenElements: true });
const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const TOM = "11111111-1111-4111-8111-111111111111";
const PRIYA = "22222222-2222-4222-8222-222222222222";
const P1 = "a1111111-1111-4111-8111-111111111111";
const P2 = "a2222222-2222-4222-8222-222222222222";
const P3 = "a3333333-3333-4333-8333-333333333333";
const PIC = "d1111111-1111-4111-8111-111111111111";
const MINE = "d2222222-2222-4222-8222-222222222222";
const FEED = `/v1/orgs/${IRON.id}/posts`;
const ASK = personPicturesPath(IRON.id);

const post = (id: string, authorId: string | null, name: string, over: Record<string, unknown> = {}) => ({
  id, author: { name, initials: name.slice(0, 1) }, body: `Words of ${name}`, photos: [], pinned: false, createdAt: "2026-10-28T09:05:00.000Z",
  reactions: { like: 0, love: 0, strong: 0, fire: 0 }, mine: null, fromMember: authorId !== null, authorId, own: authorId === RAVI.id, wrote: authorId === RAVI.id,
  reported: false, hidden: false, commentCount: 0, challengeResult: null, ...over,
});
const feed = gymPostsResponseSchema.parse({
  gymId: IRON.id, gymName: IRON.name, pinned: [], posts: [post(P1, TOM, "Tom B."), post(P2, PRIYA, "Priya S."), post(P3, RAVI.id, "Ravi K.")],
  next: null, status: "shown", posting: "on", commenting: "on", blockedCount: 0, supportEmail: null,
});
const picture = (userId: string, pictureId: string, over: Partial<PersonPicture> = {}): PersonPicture => ({ userId, pictureId, reported: false, hidden: null, ...over });
const postsOf = (id: string) => `${FEED}/people/${id}`;
const theirs = (id: string, name: string) => personGymPostsResponseSchema.parse({ posts: [post(id === RAVI.id ? P3 : P1, id, name)], next: null, total: 1, blocked: false, commenting: "on", blockedCount: 0 });
const places = (userId: string, name: string) => leaderboardProfileResponseSchema.parse({ userId, name, initials: "X", boards: [] });
const routes = (over: Record<string, Route> = {}): Record<string, Route> => ({
  "/v1/auth/refresh": ok({ tokens: tokens(2) }),
  "/v1/orgs/mine": ok({ orgs: [{ ...IRON, city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "UTC", locale: "en", currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }], formerOrgs: [] }),
  [FEED]: ok(feed),
  [ASK]: ok({ pictures: [picture(TOM, PIC)] }),
  [MY_PICTURE_PATH]: ok({ pictureId: null, mayAdd: true }),
  [postsOf(TOM)]: ok(theirs(TOM, "Tom B.")),
  [postsOf(RAVI.id)]: ok(theirs(RAVI.id, "Ravi K.")),
  [`/v1/orgs/${IRON.id}/leaderboard/people/${TOM}`]: ok(places(TOM, "Tom B.")),
  [`/v1/orgs/${IRON.id}/leaderboard/people/${RAVI.id}`]: ok(places(RAVI.id, "Ravi K.")),
  ...over,
});

async function openTab(ask: Ask, thing: string) {
  await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={() => Promise.resolve()} />);
  const tab = (await screen.findAllByRole("tab"))[3];
  if (tab === undefined) throw new Error("no fourth tab");
  await fireEvent.press(tab);
  await fireEvent.press(await screen.findByLabelText(`${thing} at ${IRON.name}`));
}
const updates = () => within(screen.getByTestId("updates-page"));
const card = (id: string) => within(updates().getByTestId(`post-${id}`));
const profile = () => within(screen.getByTestId("person-profile"));
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
function listenForComeBack(): () => Promise<void> {
  const listeners = new Set<(state: string) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    const heard = handler as (state: string) => void;
    listeners.add(heard);
    return { remove: () => void listeners.delete(heard) };
  });
  return async () => {
    await act(() => {
      for (const listener of listeners) listener("active");
    });
    await settle();
  };
}
const download = jest.mocked(File.downloadFileAsync);
const lands = download.getMockImplementation();
beforeEach(() => {
  forgetPersonPictures();
  download.mockClear();
});
afterEach(() => {
  jest.restoreAllMocks();
  download.mockImplementation(lands);
  jest.mocked(launchImageLibraryAsync).mockClear();
});

describe("the worst thing: a photo drawn that this member may not be shown", () => {
  it("each circle holds its own person's photo, and letters where the server names none", async () => {
    const server = fakeServer(routes());
    await openTab(server.ask, "Updates");
    const photo = await updates().findByTestId(`person-picture-${TOM}`);
    expect(card(P1).getByTestId(`person-picture-${TOM}`)).toBeTruthy();
    expect((photo.props.source as { uri: string }).uri).toContain(PIC);
    expect(card(P2).queryByTestId(`person-picture-${PRIYA}`)).toBeNull();
    expect(card(P2).getByText("P")).toBeTruthy();
    // Everybody on the page in one question.
    const asked = server.asked.filter((a) => a.path === ASK);
    expect(asked).toHaveLength(1);
    expect([...(asked[0]?.body as { people: string[] }).people].sort()).toEqual([TOM, PRIYA, RAVI.id].sort());
  });

  it("one taken away while the page is open is gone from the circle at the next answer, and its file with it", async () => {
    const come = listenForComeBack();
    let shown: PersonPicture[] = [picture(TOM, PIC)];
    const server = fakeServer(routes({ [ASK]: () => ({ status: 200, body: { pictures: shown } }) }));
    await openTab(server.ask, "Updates");
    const photo = await updates().findByTestId(`person-picture-${TOM}`);
    const { uri } = photo.props.source as { uri: string };
    expect(new File(uri).exists).toBe(true);
    shown = [];
    await come();
    await waitFor(() => {
      expect(updates().queryByTestId(`person-picture-${TOM}`)).toBeNull();
    });
    expect(card(P1).getByText("T")).toBeTruthy();
    expect(new File(uri).exists).toBe(false);
  });

  it("one taken away while its file is still on its way leaves no file behind", async () => {
    const come = listenForComeBack();
    let land: () => void = () => undefined;
    download.mockImplementation(async (url, to, options) => {
      await new Promise<void>((resolve) => { land = resolve; });
      if (lands === undefined) throw new Error("no download to stand in for");
      return await lands(url, to, options);
    });
    let shown: PersonPicture[] = [picture(TOM, PIC)];
    const server = fakeServer(routes({ [ASK]: () => ({ status: 200, body: { pictures: shown } }) }));
    await openTab(server.ask, "Updates");
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    shown = [];
    await come();
    await act(async () => {
      land();
      await Promise.resolve();
    });
    await settle();
    expect(new Directory(Paths.cache, "person-pictures").list()).toEqual([]);
  });

  it("blocking somebody asks again, and their photo goes from the comments and the page behind", async () => {
    let shown: PersonPicture[] = [picture(TOM, PIC), picture(PRIYA, MINE)];
    const server = fakeServer(routes({ [ASK]: () => ({ status: 200, body: { pictures: shown } }), [`${FEED}/${P1}/block`]: ok({ blocked: true }) }));
    await openTab(server.ask, "Updates");
    await updates().findByTestId(`person-picture-${TOM}`);
    const before = server.asked.filter((a) => a.path === ASK).length;
    await fireEvent.press(card(P1).getByLabelText("Post options"));
    await fireEvent.press(await screen.findByLabelText("Block Tom B."));
    shown = [picture(PRIYA, MINE)];
    await fireEvent.press(within(await screen.findByTestId("ask-box")).getByLabelText("Block Tom B."));
    await screen.findByTestId("ask-done");
    await waitFor(() => {
      expect(server.asked.filter((a) => a.path === ASK).length).toBeGreaterThan(before);
    });
    await waitFor(() => {
      expect(updates().queryByTestId(`person-picture-${TOM}`)).toBeNull();
    });
  });

  it("an older answer never brings back a photo a newer one took away", async () => {
    const come = listenForComeBack();
    const replies: ((reply: Reply) => void)[] = [];
    const server = fakeServer(routes({ [ASK]: () => new Promise<Reply>((resolve) => { replies.push(resolve); }) }));
    await openTab(server.ask, "Updates");
    await waitFor(() => {
      expect(replies).toHaveLength(1);
    });
    await come();
    await waitFor(() => {
      expect(replies).toHaveLength(2);
    });
    await act(async () => {
      replies[1]?.({ status: 200, body: { pictures: [] } });
      await Promise.resolve();
    });
    await act(async () => {
      replies[0]?.({ status: 200, body: { pictures: [picture(TOM, PIC)] } });
      await Promise.resolve();
    });
    await settle();
    expect(updates().queryByTestId(`person-picture-${TOM}`)).toBeNull();
  });

  it("no answer, or a place that says no, leaves letters", async () => {
    for (const reply of [lost, () => refusal(404, "org_not_found", "Organisation not found.")]) {
      forgetPersonPictures();
      const server = fakeServer(routes({ [ASK]: reply }));
      await openTab(server.ask, "Updates");
      await updates().findByText("Words of Tom B.");
      await settle();
      expect(updates().queryByTestId(`person-picture-${TOM}`)).toBeNull();
      expect(card(P1).getByText("T")).toBeTruthy();
      await screen.unmount();
    }
  });
});

describe("the person's own page", () => {
  /** Edit profile, a photo from the phone's own, and Save: nothing goes to the server before Save. */
  const choosePhoto = async () => {
    await fireEvent.press(await profile().findByLabelText("Edit profile"));
    await fireEvent.press(await screen.findByLabelText("Add a photo"));
    await fireEvent.press(await screen.findByLabelText("Choose a photo"));
    await screen.findByTestId("edit-picture");
  };
  const save = () => within(screen.getByTestId("edit-profile")).getByLabelText("Save");
  const chooseAndSave = async () => {
    await choosePhoto();
    await fireEvent.press(save());
  };

  const openMine = async (over: Record<string, Route>) => {
    const server = fakeServer(routes(over));
    await openTab(server.ask, "Updates");
    await fireEvent.press(await screen.findByLabelText("See Ravi K.'s profile"));
    await profile().findByText("Words of Ravi K.");
    return server;
  };

  it("adds a photo they choose and save, and it fills their circle; Change photo then has Remove", async () => {
    let held: string | null = null;
    const server = await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body !== undefined && body !== null) held = MINE;
        return { status: 200, body: { pictureId: held, mayAdd: true } };
      },
      [ASK]: () => ({ status: 200, body: { pictures: held === null ? [] : [picture(RAVI.id, held)] } }),
      "/v1/users/me/leaderboard": ok({ hidden: false, hideMe: false, under18: false }),
    });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    drawing.sizes = [];
    drawing.crops = [];
    await fireEvent.press(await profile().findByLabelText("Edit profile"));
    // Who sees what, in two true sentences: members and staff are not shown the same.
    const who = within(await screen.findByTestId("edit-who-sees"));
    expect(who.getByText("Other members of the places you belong to see your photo, your first name and the first letter of your last name, and can see your training numbers and badges. They never see your email address.")).toBeTruthy();
    expect(who.getByText("The staff there see your full name and email address.")).toBeTruthy();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(await screen.findByLabelText("Add a photo"));
    expect(screen.queryByText("Remove photo")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Choose a photo"));
    // Shown in the box's own circle, and not sent before Save.
    await screen.findByTestId("edit-picture");
    expect(server.asked.filter((a) => a.method === "PUT" && a.path === MY_PICTURE_PATH)).toHaveLength(0);
    await fireEvent.press(save());
    expect((await profile().findAllByTestId(`person-picture-${RAVI.id}`)).length).toBeGreaterThan(0);
    expect(jest.mocked(launchImageLibraryAsync).mock.calls[0]?.[0]).toMatchObject({ allowsEditing: true, aspect: [1, 1], exif: false });
    const sent = server.asked.filter((a) => a.method === "PUT" && a.path === MY_PICTURE_PATH);
    expect(sent).toHaveLength(1);
    // The middle square of it, small, with nothing of where or when it was taken.
    expect(drawing.crops).toEqual([{ originX: 0, originY: 500, width: 3000, height: 3000 }]);
    expect(drawing.sizes).toEqual([{ width: 384, height: 384 }]);
    const { contentBase64 } = sent[0]?.body as { contentBase64: string };
    expect(Buffer.from(drawing.base64, "base64").includes("EXIF")).toBe(true);
    expect(Buffer.from(contentBase64, "base64").includes("EXIF")).toBe(false);
    await fireEvent.press(await profile().findByLabelText("Edit profile"));
    await fireEvent.press(await screen.findByLabelText("Change photo"));
    expect(await screen.findByLabelText("Remove photo")).toBeTruthy();
  });

  it("a photo that did not reach the server is kept and sent again as the same one", async () => {
    let tries = 0;
    const server = await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body === undefined || body === null) return { status: 200, body: { pictureId: null, mayAdd: true } };
        tries += 1;
        if (tries === 1) return lost();
        return { status: 200, body: { pictureId: MINE, mayAdd: true } };
      },
    });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    expect(await screen.findByText("Can't connect. Check your internet and try again.")).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    const keys = server.asked.filter((a) => a.method === "PUT" && a.path === MY_PICTURE_PATH).map((a) => (a.body as { pictureKey: string }).pictureKey);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
  });

  it("one sent after theirs was removed or changed is sent again as a new photo, when they press to", async () => {
    const keys: string[] = [];
    await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body === undefined || body === null) return { status: 200, body: { pictureId: null, mayAdd: true } };
        keys.push((body as { pictureKey: string }).pictureKey);
        return keys.length === 1 ? refusal(409, PICTURE_CHANGED, PERSON_PICTURE_WORDS.changed_meanwhile) : { status: 200, body: { pictureId: MINE, mayAdd: true } };
      },
    });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    expect(await screen.findByText(PERSON_PICTURE_WORDS.changed_meanwhile)).toBeTruthy();
    expect(keys).toHaveLength(1);
    await fireEvent.press(save());
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    // The server never brings back a photo it has kept before; pressed for, this one is another.
    expect(new Set(keys).size).toBe(2);
  });

  // The worst thing for the check (44e): a photo it refused said to be up, or sent to the staff with no press.
  it("one the check refuses is not theirs to show: it goes to the staff only when they press to ask, as the same photo", async () => {
    let held: string | null = null;
    const bodies: { pictureKey: string; askStaff?: boolean }[] = [];
    const server = await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body === undefined || body === null) return { status: 200, body: { pictureId: held, mayAdd: true, waiting: held === null ? null : "all" } };
        const sent = body as { pictureKey: string; askStaff?: boolean };
        bodies.push(sent);
        if (sent.askStaff !== true) return refusal(400, "photo_refused", "This photo can't be shown here. It looks like it shows nudity.");
        held = MINE;
        return { status: 200, body: { pictureId: held, mayAdd: true, waiting: "all" } };
      },
      [ASK]: () => ({ status: 200, body: { pictures: held === null ? [] : [picture(RAVI.id, held, { hidden: "checking" })] } }),
    });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    expect(await screen.findByText("This photo can't be shown here. It looks like it shows nudity.")).toBeTruthy();
    expect(screen.getByText("The staff at the places you belong to will see it. Other members see your initials until they allow it.")).toBeTruthy();
    // Sending it again would only be refused again, and another can be chosen.
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByLabelText("Change photo")).toBeTruthy();
    expect(bodies.map((b) => b.askStaff)).toEqual([undefined]);
    expect(profile().queryByTestId(`person-picture-${RAVI.id}`)).toBeNull();

    await fireEvent.press(screen.getByLabelText("Ask the staff to check it"));
    expect(await screen.findByText("Sent to the staff. Other members see your initials until they allow it.")).toBeTruthy();
    expect(bodies.map((b) => b.askStaff)).toEqual([undefined, true]);
    expect(new Set(bodies.map((b) => b.pictureKey)).size).toBe(1);
    await fireEvent.press(screen.getByLabelText("Done"));
    expect(await profile().findByText("Your photo is hidden from other members while the staff at Iron House check it.")).toBeTruthy();
    expect(server.asked.filter((a) => a.method === "PUT")).toHaveLength(2);
  });

  // Round one, H3 and L1: the reason and the way to the staff stay while the name is typed, and Save never sends it again.
  it("a refused photo keeps its reason and Ask the staff while the name is typed, and a new name is saved without sending the photo again", async () => {
    const puts: unknown[] = [];
    const server = await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body === undefined || body === null) return { status: 200, body: { pictureId: null, mayAdd: true } };
        puts.push(body);
        return refusal(400, "photo_refused", "This photo can't be shown here. It looks like it shows nudity.");
      },
    });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    const box = within(screen.getByTestId("edit-profile"));
    await box.findByText("This photo can't be shown here. It looks like it shows nudity.");
    const name = box.getByDisplayValue(RAVI.displayName);
    await fireEvent.changeText(name, `${RAVI.displayName} K`);
    await fireEvent.changeText(name, RAVI.displayName);
    expect(box.getByText("This photo can't be shown here. It looks like it shows nudity.")).toBeTruthy();
    expect(box.getByLabelText("Ask the staff to check it")).toBeTruthy();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    // Closing asks, and its Save is off too: there is nothing it could save.
    await fireEvent.press(screen.getByLabelText("Close"));
    expect(within(await box.findByTestId("edit-leaving")).getByLabelText("Save").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(box.getByLabelText("Cancel"));
    // A new name is saved, and the photo is not sent to the check a second time.
    await fireEvent.changeText(box.getByDisplayValue(RAVI.displayName), "Ravi Kumar");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(server.asked.filter((a) => a.method === "PATCH" && a.path === "/v1/users/me").map((a) => a.body)).toEqual([{ displayName: "Ravi Kumar" }]);
    });
    await settle();
    expect(puts).toHaveLength(1);
    expect(box.getByLabelText("Ask the staff to check it")).toBeTruthy();
    // The name went, and is said to have gone, though the box stays open for the photo.
    expect(box.getByText("Your name is saved.")).toBeTruthy();

    // Another photo that will not open: the refused one is still in the circle and still refused, so Save does not send
    // it again, and the way to the staff is still there (the re-check's N1).
    const good = drawing.base64;
    drawing.base64 = Buffer.from("not a photo").toString("base64");
    try {
      await fireEvent.press(box.getByLabelText("Change photo"));
      await fireEvent.press(box.getByLabelText("Choose a photo"));
      await box.findByText("This photo couldn't be opened. Choose another one.");
    } finally {
      drawing.base64 = good;
    }
    expect(box.getByText("This photo can't be shown here. It looks like it shows nudity.")).toBeTruthy();
    expect(box.getByLabelText("Ask the staff to check it")).toBeTruthy();
    expect(save().props.accessibilityState).toMatchObject({ disabled: true });
    expect(puts).toHaveLength(1);
    // With no name there is nobody to ask for: the button waits, and says nothing was sent (N2).
    await fireEvent.changeText(box.getByDisplayValue(RAVI.displayName), "  ");
    expect(box.getByLabelText("Ask the staff to check it").props.accessibilityState).toMatchObject({ disabled: true });
    expect(puts).toHaveLength(1);
  });

  it.each([
    ["photo_not_checked", 503, "Your photo couldn't be checked, so it wasn't added. Try again in a minute.", true],
    ["photo_refused_no_staff", 400, "This photo can't be shown here. It looks like it shows nudity.", false],
    ["photos_day_full", 429, "Several of your photos couldn't be shown here today. You can add photos again tomorrow.", false],
  ] as const)("%s: never offers staff to ask, and Save again only where it may work", async (error, status, words, again) => {
    await openMine({ [MY_PICTURE_PATH]: (body) => (body === undefined || body === null ? { status: 200, body: { pictureId: null, mayAdd: true } } : refusal(status, error, words)) });
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByLabelText("Ask the staff to check it")).toBeNull();
    expect(save().props.accessibilityState).toMatchObject({ disabled: !again });
  });

  it("a photo just added is not undone by an older answer that arrives after it", async () => {
    let answerOld: (reply: Reply) => void = () => undefined;
    const old = new Promise<Reply>((resolve) => {
      answerOld = resolve;
    });
    const none = { status: 200, body: { pictureId: null, mayAdd: true } };
    let reads = 0;
    await openMine({
      [MY_PICTURE_PATH]: (body) => {
        if (body !== undefined && body !== null) return { status: 200, body: { pictureId: MINE, mayAdd: true } };
        reads += 1;
        return reads === 1 ? none : reads === 2 ? old : never();
      },
    });
    // The box opened, closed and opened again asks again, and a slow connection has not answered yet when the photo is saved.
    await fireEvent.press(await profile().findByLabelText("Edit profile"));
    await screen.findByLabelText("Add a photo");
    await fireEvent.press(screen.getByLabelText("Close"));
    picker.next = { canceled: false, assets: [{ uri: "file:///gallery/me.jpg", width: 3000, height: 4000 }] };
    await chooseAndSave();
    expect(reads).toBe(2);
    await waitFor(() => {
      expect(screen.queryByTestId("edit-profile")).toBeNull();
    });
    answerOld(none);
    await settle();
    // What the phone holds is still the new photo: the box says Change photo before its next read answers.
    await fireEvent.press(profile().getByLabelText("Edit profile"));
    expect(await screen.findByLabelText("Change photo")).toBeTruthy();
  });

  it("under 18 Edit profile has their name and no photo, and nobody else's page has the button", async () => {
    await openMine({ [MY_PICTURE_PATH]: ok({ pictureId: null, mayAdd: false }) });
    await fireEvent.press(await profile().findByLabelText("Edit profile"));
    await screen.findByTestId("edit-profile");
    await settle();
    expect(screen.queryByLabelText(/Add a photo|Change photo/)).toBeNull();
    expect(screen.queryByTestId("edit-face")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(profile().getByLabelText("Back"));
    await fireEvent.press(await screen.findByLabelText("See Tom B.'s profile"));
    await profile().findByText("Words of Tom B.");
    expect(profile().queryByText(/Edit profile|Add a photo|Change photo/)).toBeNull();
  });

  it.each([
    ["checking", "Your photo is hidden from other members while the staff at Iron House check it."],
    ["stopped", "The staff at Iron House have stopped you posting, so your photo isn't shown here."],
  ] as const)("says why the others are not shown it: %s", async (hidden, words) => {
    await openMine({ [MY_PICTURE_PATH]: ok({ pictureId: MINE, mayAdd: true }), [ASK]: ok({ pictures: [picture(RAVI.id, MINE, { hidden })] }) });
    expect(await profile().findByText(words)).toBeTruthy();
  });
});

describe("somebody else's photo", () => {
  it("a press on their circle opens their photo the whole screen, and Close photo closes it; letters open nothing", async () => {
    const server = fakeServer(routes({ [ASK]: () => ({ status: 200, body: { pictures: [picture(TOM, PIC)] } }) }));
    await openTab(server.ask, "Updates");
    await fireEvent.press(await screen.findByLabelText("See Tom B.'s profile"));
    await fireEvent.press(await profile().findByLabelText("See Tom B.'s photo"));
    expect(await screen.findByTestId("photo-viewer")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Close photo"));
    await waitFor(() => {
      expect(screen.queryByTestId("photo-viewer")).toBeNull();
    });
    // Ravi has no photo: his circle is his letters, and is no button.
    await fireEvent.press(profile().getByLabelText("Back"));
    await fireEvent.press(await screen.findByLabelText("See Ravi K.'s profile"));
    await profile().findByText("Words of Ravi K.");
    expect(profile().queryByLabelText(/See your photo|'s photo$/)).toBeNull();
  });

  it("is reported from their page with a reason, and then reads as reported; with none there is nothing to report", async () => {
    let reported = false;
    const server = fakeServer(
      routes({
        [ASK]: () => ({ status: 200, body: { pictures: [picture(TOM, PIC, { reported })] } }),
        [`${ASK}/${PIC}/report`]: () => {
          reported = true;
          return { status: 200, body: { reported: true } };
        },
      }),
    );
    await openTab(server.ask, "Updates");
    await fireEvent.press(await screen.findByLabelText("See Tom B.'s profile"));
    await fireEvent.press(await profile().findByLabelText("More about Tom B."));
    await fireEvent.press(await screen.findByLabelText("Report Tom B.'s photo"));
    expect(await screen.findByText("The staff at Iron House will look at it. Tom B. isn't told who reported it.")).toBeTruthy();
    expect(screen.getByLabelText("Send report").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByLabelText("Nudity or sexual"));
    await fireEvent.press(screen.getByLabelText("Send report"));
    expect(await screen.findByText("Reported. The staff at Iron House will look at it.")).toBeTruthy();
    expect(server.asked.filter((a) => a.path.endsWith("/report")).map((a) => a.body)).toEqual([{ reason: "nudity" }]);
    await fireEvent.press(screen.getByLabelText("Done"));
    await settle();
    await fireEvent.press(await profile().findByLabelText("More about Tom B."));
    expect(await screen.findByText("Photo reported")).toBeTruthy();
  });
});

describe("yourself on a board opens your own page, as anybody else opens theirs (Kd, 2026-12-24)", () => {
  const board = (meOn: boolean) =>
    leaderboardResponseSchema.parse({
      gymId: IRON.id, gymName: IRON.name, timezone: "UTC", board: "gym_days", period: "this_week", from: "2026-10-26", to: "2026-11-01", circleDays: null, status: "shown", ranked: 4,
      rows: [TOM, PRIYA, P1, ...(meOn ? [RAVI.id] : [])].map((userId, i) => ({ userId, name: userId === RAVI.id ? "Ravi K." : `Person ${String(i)}`, initials: "P", place: i + 1, value: 9 - i, circles: null, isMe: userId === RAVI.id })),
      me: { value: 6, place: meOn ? 4 : null, hidden: meOn ? null : "hide_me", toNextPlace: null, nextPlace: null, circles: null }, boardsOff: [], asOf: "2026-11-01T10:00:00.000Z",
    });
  const openBoard = async (meOn: boolean) => {
    const server = fakeServer(routes({ [`/v1/orgs/${IRON.id}/leaderboard`]: ok(board(meOn)), "/v1/users/me/leaderboard": ok({ hidden: !meOn, hideMe: !meOn, under18: false }) }));
    await openTab(server.ask, "Leaderboard");
    await screen.findByTestId("leaderboard-me");
    return server;
  };

  it("my row in the lanes opens my page, with Edit profile, and not the box of what counted", async () => {
    const server = await openBoard(true);
    await fireEvent.press(await screen.findByLabelText("4th, you, see your profile"));
    expect(await profile().findByText("Words of Ravi K.")).toBeTruthy();
    expect(await profile().findByLabelText("Edit profile")).toBeTruthy();
    expect(server.asked.some((a) => a.path.endsWith("/leaderboard/mine"))).toBe(false);
  });

  it("my circle at the foot opens it too, on a board I am hidden from as well; the words beside it still open what counted", async () => {
    const server = await openBoard(false);
    await fireEvent.press(within(screen.getByTestId("leaderboard-me")).getByLabelText("See your profile"));
    expect(await profile().findByText("Words of Ravi K.")).toBeTruthy();
    expect(server.asked.some((a) => a.path.endsWith("/leaderboard/mine"))).toBe(false);
    await fireEvent.press(profile().getByLabelText("Back"));
    await fireEvent.press(screen.getByLabelText(/^You: .*See what counted\.$/));
    await waitFor(() => {
      expect(server.asked.some((a) => a.path.endsWith("/leaderboard/mine"))).toBe(true);
    });
  });
});

describe("the boards", () => {
  it("a person's photo stands in their place on the podium, with a hundred people asked about in one question", async () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({
      userId: i === 0 ? TOM : `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`,
      name: `Person ${String(i)}`, initials: "P", place: i + 1, value: 200 - i, circles: null, isMe: false,
    }));
    const board = leaderboardResponseSchema.parse({
      gymId: IRON.id, gymName: IRON.name, timezone: "UTC", board: "gym_days", period: "this_week", from: "2026-10-26", to: "2026-11-01", circleDays: null, status: "shown", ranked: 100, rows,
      me: { value: 1, place: null, hidden: "hide_me", toNextPlace: null, nextPlace: null, circles: null }, boardsOff: [], asOf: "2026-11-01T10:00:00.000Z",
    });
    const server = fakeServer(routes({ [`/v1/orgs/${IRON.id}/leaderboard`]: ok(board), "/v1/users/me/leaderboard": ok({ hidden: false, hideMe: false, under18: false }) }));
    await openTab(server.ask, "Leaderboard");
    expect(await within(await screen.findByTestId("podium")).findByTestId(`person-picture-${TOM}`)).toBeTruthy();
    const asked = server.asked.filter((a) => a.path === ASK).map((a) => (a.body as { people: string[] }).people.length);
    expect(Math.max(...asked)).toBeLessThanOrEqual(100);
  });
});
