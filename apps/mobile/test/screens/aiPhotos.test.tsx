// AI PHOTO ANALYSIS on the phone (ROADMAP Stage 5 item 41n). First the worst thing: a photo that leaves the phone though its
// person pressed Cancel, or was never asked. The stand-in server refuses a photo without a yes, as the real one does
// (`apps/api/test/aiPhotos.routes.test.ts`), and every photo it is sent is counted.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Directory, Paths } from "expo-file-system";
import { AI_PHOTOS_NOT_AGREED, AI_PHOTOS_PATH, AI_PHOTOS_WORDS, MY_PICTURE_PATH, gymPostsResponseSchema, leaderboardProfileResponseSchema, personGymPostsResponseSchema, personPicturesPath, type AiPhotoUse } from "@app/shared";
import { App } from "../../src/App";
import { knownAiPhotos, mayShareAiPhotos } from "../../src/screens/aiPhotos";
import type { Session } from "../../src/session/session";
import { RAVI, fakeServer, kept, lost, memoryStore, refusal, tokens, type Reply, type Route } from "../kit";

const { camera } = jest.requireMock<{ camera: { permission: object; afterAsk: object; asked: number; pictures: number; fails: boolean; box: Promise<void> | null } }>("expo-camera");
const { picker } = jest.requireMock<{ picker: { next: object; opened: number } }>("expo-image-picker");
const { drawing } = jest.requireMock<{ drawing: { base64: string; fails: boolean; held: Promise<void> | null } }>("expo-image-manipulator");
const realPhoto = (name: string) => readFileSync(join(__dirname, "../../../api/test/fixtures/photos", name)).toString("base64");

configure({ defaultIncludeHiddenElements: true });
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House" };
const POST = "a3333333-3333-4333-8333-333333333333";
const MINE = "d2222222-2222-4222-8222-222222222222";
const SCAN = "/v1/nutrition/analyze-photo";
const LABEL = "/v1/nutrition/labels/read";
const ADD_POST = `/v1/orgs/${IRON.id}/posts/mine`;
const GRANTED = { granted: true, canAskAgain: true, status: "granted", expires: "never" };

const mine = {
  id: POST, author: { name: "Ravi K.", initials: "R" }, body: "Words of Ravi K.", photos: [], pinned: false, createdAt: "2026-12-28T09:05:00.000Z",
  reactions: { like: 0, love: 0, strong: 0, fire: 0 }, mine: null, fromMember: true, authorId: RAVI.id, own: true, wrote: true,
  reported: false, hidden: false, commentCount: 0, challengeResult: null,
};
const feed = gymPostsResponseSchema.parse({ gymId: IRON.id, gymName: IRON.name, pinned: [], posts: [mine], next: null, status: "shown", posting: "on", commenting: "on", blockedCount: 0, supportEmail: null });

/** The server: the person's two answers, and each photo refused without its own. `also`: more routes, or others in their place. */
function serverOf(allowed: boolean, also: Record<string, Route> = {}) {
  const held: { food: boolean; community: boolean; lost: boolean; saving: Promise<void> | null } = { food: allowed, community: allowed, lost: false, saving: null };
  const needsYes = (use: AiPhotoUse, answer: Route): Route => (body, search) => (held[use] ? answer(body, search) : refusal(403, AI_PHOTOS_NOT_AGREED, AI_PHOTOS_WORDS.updateApp));
  const server = fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/orgs/mine": ok({ orgs: [{ ...IRON, city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "UTC", locale: "en", currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }], formerOrgs: [] }),
    [AI_PHOTOS_PATH]: async (body) => {
      if (held.lost) return lost();
      if (body !== undefined && held.saving !== null) await held.saving;
      if (body !== undefined) {
        const { use, allowed: said } = body as { use: AiPhotoUse; allowed: boolean };
        held[use] = said;
      }
      return { status: 200, body: { food: held.food, community: held.community } };
    },
    // What comes back is not what is tested here: a photo that could not be read brings the camera back with its words.
    [SCAN]: needsYes("food", () => refusal(422, "photo_unreadable", "Please retake the photo.")),
    [LABEL]: needsYes("food", () => refusal(422, "photo_unreadable", "Please retake the photo.")),
    "/v1/nutrition/foods/recent": ok({ items: [] }),
    "/v1/nutrition/dishware": ok({ items: [], nextCursor: null }),
    [`/v1/orgs/${IRON.id}/posts`]: ok(feed),
    [`/v1/orgs/${IRON.id}/posts/people/${RAVI.id}`]: ok(personGymPostsResponseSchema.parse({ posts: [mine], next: null, total: 1, blocked: false, commenting: "on", blockedCount: 0 })),
    [`/v1/orgs/${IRON.id}/leaderboard/people/${RAVI.id}`]: ok(leaderboardProfileResponseSchema.parse({ userId: RAVI.id, name: "Ravi K.", initials: "R", boards: [] })),
    [personPicturesPath(IRON.id)]: ok({ pictures: [] }),
    [MY_PICTURE_PATH]: (body, search) => (body === undefined ? { status: 200, body: { pictureId: null, mayAdd: true } } : needsYes("community", ok({ pictureId: MINE, mayAdd: true }))(body, search)),
    [ADD_POST]: (body) => {
      const done: Route = () => ({ status: 201, body: { post: { ...mine, body: (body as { body: string }).body }, firstKept: true } });
      return (body as { photos: unknown[] }).photos.length === 0 ? done(body) : needsYes("community", done)(body);
    },
    ...also,
  });
  /** Every photo that left the phone, whatever for. */
  const photos = () =>
    server.asked.filter((a) => a.path === SCAN || a.path === LABEL || (a.path === MY_PICTURE_PATH && a.method === "PUT") || (a.path === ADD_POST && (a.body as { photos: unknown[] }).photos.length > 0));
  const answers = () => server.asked.filter((a) => a.path === AI_PHOTOS_PATH && a.method === "PUT").map((a) => a.body);
  return { ...server, held, photos, answers };
}
type Server = ReturnType<typeof serverOf>;
const YES = { allowed: true, wordingVersion: "v1", appVersion: expect.stringMatching(/^phone /) as string };
const FOOD_YES = { use: "food", ...YES };
const COMMUNITY_YES = { use: "community", ...YES };
const FOOD_ASK = "Photos are shared with OpenAI for food recognition.";
const COMMUNITY_ASK = "Photos are shared with OpenAI for content moderation. Nudity and offensive content are not allowed.";

const openApp = (server: Server) => render(<App extra={{ copyName: "Feature 2", apiUrl: "http://localhost:3000" }} ask={server.ask} store={memoryStore(kept(1))} wait={() => Promise.resolve()} />);
const tabAt = async (at: number) => {
  const tab = (await screen.findAllByRole("tab"))[at];
  if (tab === undefined) throw new Error("no such tab");
  await fireEvent.press(tab);
};
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const openScanner = async (server: Server) => {
  await openApp(server);
  await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
  await press("Scan food");
};
const asked = () => screen.findByTestId("ai-photos-ask");
const notAsked = () => {
  expect(screen.queryByTestId("ai-photos-ask")).toBeNull();
};
/** A thing under way, and what lets it end. */
function waiting(): { until: Promise<void>; go: () => Promise<void> } {
  let end = (): void => undefined;
  const until = new Promise<void>((resolve) => {
    end = resolve;
  });
  return {
    until,
    go: async () => {
      await act(async () => {
        end();
        await until;
      });
    },
  };
}
/** Everything the phone had under way has settled. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

beforeEach(() => {
  new Directory(Paths.document, `post-draft-${RAVI.id}-${IRON.id}`).delete();
  camera.permission = GRANTED;
  camera.afterAsk = GRANTED;
  camera.asked = 0;
  camera.pictures = 0;
  camera.fails = false;
  camera.box = null;
  drawing.held = null;
  picker.next = { canceled: false, assets: [{ uri: "file:///gallery/one.jpg", width: 3000, height: 4000 }] };
  picker.opened = 0;
  drawing.fails = false;
  drawing.base64 = realPhoto("pixel7-meta.jpg");
});

describe("the worst thing: a photo leaves the phone without its person's yes", () => {
  it("a meal: asked under the photo, Cancel sends nothing and brings the camera back, and Agree reads that photo, once", async () => {
    const server = serverOf(false);
    await openScanner(server);
    await press("Take photo");
    const box = within(await asked());
    expect(box.getByText(FOOD_ASK)).toBeTruthy();
    expect(screen.getByTestId("photo-agree")).toBeTruthy();
    await settle();
    expect(server.photos()).toEqual([]);

    await press("Cancel");
    notAsked();
    expect(await screen.findByRole("button", { name: "Take photo" })).toBeTruthy();
    await settle();
    expect(server.photos()).toEqual([]);
    expect(server.answers()).toEqual([]);

    // The next photo asks again, since Cancel was not a yes.
    await press("Take photo");
    await asked();
    await press("Agree & Analyse");
    expect(await screen.findByText(/Couldn’t read that photo/)).toBeTruthy();
    expect(server.answers()).toEqual([FOOD_YES]);
    expect(server.photos().map((a) => a.path)).toEqual([SCAN]);

    // And never again.
    await press("Take photo");
    await waitFor(() => {
      expect(server.photos()).toHaveLength(2);
    });
    notAsked();
    expect(server.answers()).toHaveLength(1);
  });

  it("a label picked from the gallery is asked about too; a barcode, which sends no photo, is not", async () => {
    const server = serverOf(false);
    await openScanner(server);
    await fireEvent.press(await screen.findByRole("radio", { name: "Barcode" }));
    await settle();
    notAsked();
    await fireEvent.press(await screen.findByRole("radio", { name: "Label" }));
    await press("Choose from gallery");
    await asked();
    await settle();
    expect(server.photos()).toEqual([]);
    await press("Agree & Analyse");
    await waitFor(() => {
      expect(server.photos().map((a) => a.path)).toEqual([LABEL]);
    });
  });

  it("the scanner closed on the question is a no: the photo is gone when it opens again", async () => {
    const server = serverOf(false);
    await openScanner(server);
    await press("Take photo");
    await asked();
    await fireEvent.press(within(screen.getByTestId("photo-agree")).getByRole("button", { name: "Close" }));
    await press("Scan food");
    expect(await screen.findByRole("button", { name: "Take photo" })).toBeTruthy();
    notAsked();
    await settle();
    expect(server.photos()).toEqual([]);
  });

  it("their own photo: asked before Save sends anything, Cancel leaves the letters and the name typed, Agree saves both", async () => {
    const server = serverOf(false, { "/v1/users/me/leaderboard": ok({ hidden: false, hideMe: false, under18: false }) });
    await openApp(server);
    await tabAt(3);
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    await fireEvent.press(await screen.findByLabelText("See Ravi K.'s profile"));
    await fireEvent.press(await within(await screen.findByTestId("person-profile")).findByLabelText("Edit profile"));
    const choose = async () => {
      await fireEvent.press(await screen.findByLabelText("Add a photo"));
      await fireEvent.press(await screen.findByLabelText("Choose a photo"));
      await screen.findByTestId("edit-picture");
    };
    const save = () => within(screen.getByTestId("edit-profile")).getByLabelText("Save");
    await choose();
    // Chosen, and nothing asked yet: nothing goes before Save.
    notAsked();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Ravi Kumar");
    await fireEvent.press(save());
    // What this photo is shared for, and nothing about food (Kd, 2026-12-31).
    expect(within(await asked()).getByText(COMMUNITY_ASK)).toBeTruthy();
    expect(within(await asked()).queryByText(/food/)).toBeNull();
    await settle();
    expect(server.photos()).toEqual([]);
    expect(server.asked.filter((a) => a.method === "PATCH")).toEqual([]);

    await press("Cancel");
    notAsked();
    expect(screen.queryByTestId("edit-picture")).toBeNull();
    expect(screen.getByLabelText("Name").props.value).toBe("Ravi Kumar");
    expect(save().props.accessibilityState).toMatchObject({ disabled: false });

    await choose();
    await fireEvent.press(save());
    await asked();
    await press("Agree & Save");
    await waitFor(() => {
      expect(server.photos().map((a) => a.path)).toEqual([MY_PICTURE_PATH]);
    });
    expect(server.answers()).toEqual([COMMUNITY_YES]);
    expect(server.asked.filter((a) => a.method === "PATCH").map((a) => a.body)).toEqual([{ displayName: "Ravi Kumar" }]);

    // One yes for their own photo and for a post's: the post goes up with nothing asked.
    await fireEvent.press(await within(screen.getByTestId("person-profile")).findByLabelText("Back"));
    await press("Write a post");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    await press("Post");
    await waitFor(() => {
      expect(server.photos().map((a) => a.path)).toEqual([MY_PICTURE_PATH, ADD_POST]);
    });
    notAsked();
    expect(server.answers()).toHaveLength(1);
  });

  it("a yes for food is not a yes for a photo others see: each is asked about in its own words, once", async () => {
    const server = serverOf(false);
    server.held.food = true;
    await openApp(server);
    await tabAt(3);
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    await press("Write a post");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    await press("Post");
    expect(within(await asked()).getByText(COMMUNITY_ASK)).toBeTruthy();
    await settle();
    expect(server.photos()).toEqual([]);
  });

  it("a post: its photos wait for Agree, Cancel keeps the post, and a post of words alone is never asked about", async () => {
    const server = serverOf(false);
    await openApp(server);
    await tabAt(3);
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    await press("Write a post");
    await fireEvent.changeText(await screen.findByLabelText("Your post"), "Leg day");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    notAsked();
    await press("Post");
    await asked();
    await settle();
    expect(server.asked.filter((a) => a.path === ADD_POST)).toEqual([]);
    await press("Cancel");
    notAsked();
    expect(screen.getByTestId("draft-photo-1")).toBeTruthy();
    expect(screen.getByLabelText("Your post").props.value).toBe("Leg day");

    // Its photo taken off, the words go up with nothing asked.
    await press("Post");
    await asked();
    await press("Take photo 1 off this post");
    notAsked();
    await press("Post");
    expect(await screen.findByText("Your post is up.")).toBeTruthy();
    expect(server.photos()).toEqual([]);
    expect(server.answers()).toEqual([]);

    await press("Write a post");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    await press("Post");
    expect(within(await asked()).getByText(COMMUNITY_ASK)).toBeTruthy();
    await press("Agree & Post");
    await waitFor(() => {
      expect(server.photos().map((a) => a.path)).toEqual([ADD_POST]);
    });
    expect(server.answers()).toEqual([COMMUNITY_YES]);
  });
});

describe("the answer the phone does not have, or no longer has", () => {
  it("turned off on another phone: the server refuses the photo, the person is asked under it, and Agree sends the same one", async () => {
    const server = serverOf(true);
    await openScanner(server);
    await settle();
    server.held.food = false;
    await press("Take photo");
    await asked();
    const [refused] = server.photos();
    await press("Agree & Analyse");
    await waitFor(() => {
      expect(server.photos()).toHaveLength(2);
    });
    expect(server.photos()[1]?.body).toEqual(refused?.body);
    expect(camera.pictures).toBe(1);
  });

  it("turned off on another phone, a label, a post and their own photo are asked about again, each under itself; nobody is told to update the app", async () => {
    const server = serverOf(true, { "/v1/users/me/leaderboard": ok({ hidden: false, hideMe: false, under18: false }) });
    await openScanner(server);
    await settle();
    server.held.food = false;
    await fireEvent.press(await screen.findByRole("radio", { name: "Label" }));
    await press("Take photo");
    expect(within(await asked()).getByText(FOOD_ASK)).toBeTruthy();
    await press("Cancel");
    await press("Close");

    // The Food page has tabs of its own, so this one is found by its name.
    await fireEvent.press(await screen.findByRole("tab", { name: "Gym" }));
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    const writeAndPost = async () => {
      await press("Write a post");
      await press("Add photos");
      await screen.findByTestId("draft-photo-1");
      await press("Post");
    };
    // Up at once, on the yes this phone then knows.
    await writeAndPost();
    expect(await screen.findByText("Your post is up.")).toBeTruthy();
    server.held.community = false;
    await writeAndPost();
    expect(within(await asked()).getByText(COMMUNITY_ASK)).toBeTruthy();
    expect(screen.queryByText(AI_PHOTOS_WORDS.updateApp)).toBeNull();
    await press("Agree & Post");
    await waitFor(() => {
      expect(server.photos().filter((a) => a.path === ADD_POST)).toHaveLength(3);
    });
    notAsked();

    server.held.community = false;
    await fireEvent.press(await screen.findByLabelText("See Ravi K.'s profile"));
    await fireEvent.press(await within(await screen.findByTestId("person-profile")).findByLabelText("Edit profile"));
    await fireEvent.press(await screen.findByLabelText("Add a photo"));
    await fireEvent.press(await screen.findByLabelText("Choose a photo"));
    await screen.findByTestId("edit-picture");
    await fireEvent.press(within(screen.getByTestId("edit-profile")).getByLabelText("Save"));
    expect(within(await asked()).getByText(COMMUNITY_ASK)).toBeTruthy();
    expect(screen.queryByText(AI_PHOTOS_WORDS.updateApp)).toBeNull();
    await press("Agree & Save");
    await waitFor(() => {
      expect(server.photos().filter((a) => a.path === MY_PICTURE_PATH)).toHaveLength(2);
    });
  });

  it("turned off as a photo rode a free try: the new free try the server gives back is the one sent after Agree (the re-check, N1)", async () => {
    let scans = 0;
    const server = serverOf(true, {
      [SCAN]: () => {
        scans += 1;
        if (scans === 1) return refusal(422, "retake_required", "Please retake the photo.", { retakeToken: "first" });
        if (scans === 2) return refusal(403, AI_PHOTOS_NOT_AGREED, AI_PHOTOS_WORDS.updateApp, { retakeToken: "second" });
        return refusal(422, "retake_required", "Please retake the photo.");
      },
    });
    await openScanner(server);
    await press("Take photo");
    await screen.findByText(/Couldn’t read that photo/);
    await press("Take photo");
    await asked();
    await press("Agree & Analyse");
    await waitFor(() => {
      expect(server.photos()).toHaveLength(3);
    });
    expect(server.photos().map((a) => (a.body as { retakeToken?: string }).retakeToken)).toEqual([undefined, "first", "second"]);
  });

  it("agreed on another phone since this one last heard: nothing is asked again (round one, L4)", async () => {
    const server = serverOf(false);
    await openScanner(server);
    await settle();
    server.held.food = true;
    await press("Take photo");
    await waitFor(() => {
      expect(server.photos()).toHaveLength(1);
    });
    notAsked();
  });

  it("is one person's alone on a shared phone, and an older answer that arrives late never replaces a newer one", async () => {
    const replies: ((now: { food: boolean; community: boolean }) => void)[] = [];
    const session = { signedIn: () => new Promise((resolve) => { replies.push((data) => { resolve({ kind: "ok", data }); }); }) } as unknown as Session;
    const ravi = mayShareAiPhotos(session, "ravi", "food");
    replies[0]?.({ food: true, community: true });
    expect(await ravi).toBe("yes");
    expect(knownAiPhotos(session, "ravi", "food")).toBe(true);
    // Whoever signs in next on it: not known, and the server is asked.
    expect(knownAiPhotos(session, "maya", "food")).toBeNull();
    const maya = mayShareAiPhotos(session, "maya", "food");
    expect(replies).toHaveLength(2);
    const newer = mayShareAiPhotos(session, "maya", "food");
    replies[2]?.({ food: true, community: false });
    expect(await newer).toBe("yes");
    replies[1]?.({ food: false, community: false });
    expect(await maya).toBe("yes");
    expect(knownAiPhotos(session, "maya", "food")).toBe(true);
  });

  it("while a yes is saved the page is held still: what is on it is what goes, and nothing typed is lost (round one, H3)", async () => {
    const server = serverOf(false, { "/v1/users/me/leaderboard": ok({ hidden: false, hideMe: false, under18: false }) });
    await openApp(server);
    await tabAt(3);
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    await press("Write a post");
    await fireEvent.changeText(await screen.findByLabelText("Your post"), "Leg day, new best of 140 kg");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    await press("Post");
    await asked();
    // Words can still be changed while it is only asked.
    await fireEvent.changeText(screen.getByLabelText("Your post"), "Leg day, new best of 142 kg");
    const save = waiting();
    server.held.saving = save.until;
    await press("Agree & Post");
    expect(screen.getByLabelText("Your post").props.editable).toBe(false);
    await fireEvent.changeText(screen.getByLabelText("Your post"), "typed too late");
    await press("Close");
    expect(screen.getByLabelText("Your post").props.value).toBe("Leg day, new best of 142 kg");
    await save.go();
    server.held.saving = null;
    await waitFor(() => {
      expect(server.photos()).toHaveLength(1);
    });
    expect((server.photos()[0]?.body as { body: string }).body).toBe("Leg day, new best of 142 kg");

    // The profile's name and photo, the same.
    server.held.community = false;
    await fireEvent.press(await screen.findByLabelText("See Ravi K.'s profile"));
    await fireEvent.press(await within(await screen.findByTestId("person-profile")).findByLabelText("Edit profile"));
    await fireEvent.press(await screen.findByLabelText("Add a photo"));
    await fireEvent.press(await screen.findByLabelText("Choose a photo"));
    await screen.findByTestId("edit-picture");
    await fireEvent.press(within(screen.getByTestId("edit-profile")).getByLabelText("Save"));
    await asked();
    const again = waiting();
    server.held.saving = again.until;
    await press("Agree & Save");
    expect(screen.getByLabelText("Name").props.editable).toBe(false);
    expect(screen.getByLabelText("Change photo").props.accessibilityState).toMatchObject({ disabled: true });
    await again.go();
    await waitFor(() => {
      expect(server.asked.filter((a) => a.path === MY_PICTURE_PATH && a.method === "PUT").length).toBeGreaterThan(1);
    });
  });

  it("a post waits for a photo still being added before it can be agreed to (round one, L6)", async () => {
    const server = serverOf(false);
    await openApp(server);
    await tabAt(3);
    await fireEvent.press(await screen.findByLabelText(`Updates at ${IRON.name}`));
    await press("Write a post");
    await press("Add photos");
    await screen.findByTestId("draft-photo-1");
    await press("Post");
    await asked();
    const draws = waiting();
    drawing.held = draws.until;
    await press("Add photos");
    expect(await screen.findByRole("button", { name: "Adding…" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Agree & Post" })).toBeDisabled();
    await draws.go();
    await screen.findByTestId("draft-photo-2");
    expect(screen.getByRole("button", { name: "Agree & Post" })).toBeEnabled();
    await press("Agree & Post");
    await waitFor(() => {
      expect((server.photos()[0]?.body as { photos: unknown[] } | undefined)?.photos).toHaveLength(2);
    });
  });

  it("no connection: Agree says so under the photo and sends nothing; pressed again when it is back, it goes on", async () => {
    const server = serverOf(false);
    await openScanner(server);
    await press("Take photo");
    await asked();
    server.held.lost = true;
    await press("Agree & Analyse");
    expect(await within(screen.getByTestId("ai-photos-ask")).findByText("Can’t connect. Check your internet and try again.")).toBeTruthy();
    expect(server.photos()).toEqual([]);
    server.held.lost = false;
    await press("Agree & Analyse");
    await waitFor(() => {
      expect(server.photos()).toHaveLength(1);
    });
  });

  it("not known, with no connection: the photo is not sent, and the camera says why", async () => {
    const server = serverOf(true);
    server.held.lost = true;
    await openScanner(server);
    await press("Take photo");
    expect(await screen.findByText("No connection. Try again.")).toBeTruthy();
    expect(server.photos()).toEqual([]);
  });
});

describe("Settings", () => {
  const openSettings = async (server: Server) => {
    await openApp(server);
    await tabAt(4);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    return await screen.findByTestId("switch-ai-food");
  };
  const flip = async (use: AiPhotoUse, value: boolean) => {
    await act(() => fireEvent(screen.getByTestId(`switch-ai-${use}`), "valueChange", value));
  };

  it("has a switch for each use: food turned off, the next meal photo is asked about, and the other stays on", async () => {
    const server = serverOf(true);
    expect((await openSettings(server)).props.value).toBe(true);
    expect(screen.getByText("AI Photo Analysis")).toBeTruthy();
    for (const use of ["food", "community"] as const) {
      expect(screen.getByText(AI_PHOTOS_WORDS.setting[use].label)).toBeTruthy();
      expect(screen.getByText(AI_PHOTOS_WORDS.setting[use].on)).toBeTruthy();
    }
    await flip("food", false);
    // What turning it on would agree to is there to read before it is pressed (round one, H2).
    expect(await screen.findByText("Off. When on, photos are shared with OpenAI for food recognition.")).toBeTruthy();
    expect(screen.getByTestId("switch-ai-food").props.value).toBe(false);
    expect(screen.getByTestId("switch-ai-community").props.value).toBe(true);
    expect(server.answers()).toEqual([{ use: "food", allowed: false, appVersion: YES.appVersion }]);

    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await press("Scan food");
    await press("Take photo");
    await asked();
    await settle();
    expect(server.photos()).toEqual([]);
  });

  it("a yes given here is kept in the words that stood beside the switch, not those under a photo", async () => {
    const server = serverOf(false);
    await openSettings(server);
    expect(screen.getByText("Off. When on, photos are shared with OpenAI for content moderation. Nudity and offensive content are not allowed.")).toBeTruthy();
    await flip("community", true);
    expect(await screen.findByText(AI_PHOTOS_WORDS.setting.community.on)).toBeTruthy();
    expect(server.answers()).toEqual([{ ...COMMUNITY_YES, wordingVersion: "v2" }]);
  });

  it("a change that did not reach the server is not shown as made", async () => {
    const server = serverOf(true);
    await openSettings(server);
    server.held.lost = true;
    await flip("community", false);
    expect(await screen.findByText("Can’t connect. Check your internet and try again.")).toBeTruthy();
    expect(screen.getByTestId("switch-ai-community").props.value).toBe(true);
  });
});

describe("the phone's own camera question (Kd, 2026-12-30)", () => {
  it("is asked as the camera opens, with no page of ours before it, and the first photo is then asked about once", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    const box = waiting();
    camera.box = box.until;
    const server = serverOf(false);
    await openScanner(server);
    await waitFor(() => {
      expect(camera.asked).toBe(1);
    });
    // While the phone's box is up nothing of ours is behind it.
    expect(screen.queryByText("Allow camera access")).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow camera" })).toBeNull();
    await box.go();
    expect(await screen.findByTestId("camera-view")).toBeTruthy();
    await press("Take photo");
    await asked();
  });

  it("after a no it is not asked again by itself in the same opening, whatever photo is picked meanwhile; the next opening asks (round one, L3)", async () => {
    camera.permission = { granted: false, canAskAgain: true, status: "undetermined", expires: "never" };
    camera.afterAsk = { granted: false, canAskAgain: true, status: "denied", expires: "never" };
    const server = serverOf(false);
    await openScanner(server);
    expect(await screen.findByText("Allow camera access")).toBeTruthy();
    await press("Choose from gallery");
    await asked();
    await press("Cancel");
    expect(await screen.findByText("Allow camera access")).toBeTruthy();
    await settle();
    expect(camera.asked).toBe(1);
    await press("Close");
    await press("Scan food");
    await waitFor(() => {
      expect(camera.asked).toBe(2);
    });
  });
});
