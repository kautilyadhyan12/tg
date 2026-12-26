import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { phonePicture } from "../../src/screens/share/sharePicture";
import { SharePage, type ShareWhat } from "../../src/screens/share/SharePage";
import type { Ask, AskInit } from "../../src/session/calls";
import { SessionProvider, useSession } from "../../src/session/SessionProvider";
import { RAVI, fakeServer, kept, memoryStore, tokens } from "../kit";
import { IRON, LOTUS, RUNS, camera, cardText, freshPhone, instagram, makeRun, openShare, photoShown, photos, pictureDrawn, place, shareServer, shots, swipeTo } from "./shareKit";

// Share's two extra passes (ROADMAP Stage 5 39e): each fault they made happen, one test each. The worst thing first: what a
// person shared, or the photo on it, left on the phone for the next one, or on a card it was never put on.

const noWait = () => Promise.resolve();
const noGoogle = () => Promise.resolve({ kind: "failed" as const });

freshPhone();
beforeEach(() => {
  for (const name of ["share", "ImagePicker", "Camera", "ImageManipulator"]) {
    const folder = new Directory(Paths.cache, name);
    if (folder.exists) folder.delete();
  }
});
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
/** The Share page's own Close: the run's page under it has one too. */
const closeShare = async () => {
  const bar = screen.getByText("Share your run").parent;
  if (bar === null) throw new Error("no bar on the Share page");
  await fireEvent.press(within(bar).getByRole("button", { name: "Close" }));
};
const moment = (ms = 30) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const art = () => screen.getByTestId("share-card-photo-art").props.source as { uri: string };

/** An answer the phone gives when the test says so. */
function held<T>() {
  let give: (value: T) => void = () => undefined;
  let refuse: (why: Error) => void = () => undefined;
  const answer = new Promise<T>((resolve, reject) => {
    give = resolve;
    refuse = reject;
  });
  return { answer, give: (value: T) => act(async () => { give(value); await Promise.resolve(); }), refuse: () => act(async () => { refuse(new Error("phone")); await Promise.resolve(); }) };
}
type Picked = Awaited<ReturnType<typeof launchImageLibraryAsync>>;
const pickedAs = (uri: string) => ({ canceled: false, assets: [{ uri, width: 3000, height: 4000 }] }) as unknown as Picked;
/** A photo as the phone's list hands it over: a copy of its own in the app's cache. */
function copyOf(name: string): string {
  const folder = new Directory(Paths.cache, "ImagePicker");
  folder.create();
  const file = new File(folder, name);
  file.create();
  return file.uri;
}
/** Choose from your photos, the phone's list answering when the test says. */
async function chooseSlowly(open: "Add a photo" | "Change photo" = "Add a photo") {
  const photo = held<Picked>();
  jest.mocked(launchImageLibraryAsync).mockReturnValueOnce(photo.answer);
  await press(open);
  await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
  return photo;
}
/** While a photo is on its way the card itself opens Add a photo again. */
async function chooseAgain(uri: string, by: "card" | "Change photo" = "card") {
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce(pickedAs(uri));
  if (by === "card") await fireEvent.press(screen.getByLabelText(/^Your photo card: /));
  else await press(by);
  await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
}

describe("the worst thing: what was shared, or its photo, left on the phone for the next person", () => {
  it("a card's file and its photo's copy are gone once the person is signed out, and the photo's as the page closes", async () => {
    const run = makeRun();
    const s = shareServer(run, []);
    let ended = false;
    const ask: Ask = async (url: string, init: AskInit) => (ended ? { ok: false, status: 401, json: () => Promise.resolve({ error: "unauthorized", message: "Sign in again." }) } : s.ask(url, init));
    await openShare({ ...s, ask });
    const copy = copyOf("home.jpg");
    const photo = await chooseSlowly();
    await photo.give(pickedAs(copy));
    await photoShown();
    await press("Save to phone");
    await pictureDrawn("photo");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    const card = photos.saved[0] ?? "";
    expect(card).toMatch(/^cache\/share\/\d+\/KWAZO Morning Run\.jpg$/);
    expect(new File(card).exists).toBe(true);
    expect(new File(copy).exists).toBe(true);
    // The page closed: the photo's copy goes; the card stays, as an app it was sent to may still be reading it.
    await closeShare();
    await waitFor(() => {
      expect(new File(copy).exists).toBe(false);
    });
    expect(new File(card).exists).toBe(true);
    // The sign-in ended at the server: the next thing sent signs the phone out.
    ended = true;
    await fireEvent.press(await screen.findByRole("button", { name: "Rename Morning Run" }));
    await fireEvent.changeText(screen.getByLabelText("Run name"), "Evening Run");
    await press("Save changes");
    expect(await screen.findByLabelText("Email", {}, { timeout: 4000 })).toBeTruthy();
    expect(new File(card).exists).toBe(false);
    expect(new Directory(Paths.cache, "share").exists).toBe(false);
  });

  it("a photo's copy left by an app closed with the page open goes as the app next starts", async () => {
    const left = copyOf("left.jpg");
    const s = shareServer(makeRun(), []);
    await openShare(s);
    expect(new File(left).exists).toBe(false);
  });
});

describe("a photo goes only on the card it was asked for, and never over one chosen since (H1)", () => {
  it("the page closed and opened again before the photo came: it is on no card, and its copy is gone", async () => {
    await openShare(shareServer(makeRun(), []));
    const copy = copyOf("dinner.jpg");
    const photo = await chooseSlowly();
    expect(await screen.findByText("Adding your photo…")).toBeTruthy();
    await closeShare();
    await press("Share Morning Run");
    await photo.give(pickedAs(copy));
    await moment();
    expect(screen.queryByTestId("share-card-photo-art")).toBeNull();
    expect(screen.queryByText("Adding your photo…")).toBeNull();
    expect(new File(copy).exists).toBe(false);
  });

  it("a slow photo given up on for a second one: the second stays, and is the one in the picture shared", async () => {
    await openShare(shareServer(makeRun(), []));
    const slow = await chooseSlowly();
    await chooseAgain("file:///photos/second.jpg");
    await photoShown();
    expect(art().uri).toBe("file:///photos/second.jpg");
    // The slow one is waited for no longer: the second can be shared now.
    expect(screen.queryByText("Adding your photo…")).toBeNull();
    await press("Share");
    const late = copyOf("slow.jpg");
    await slow.give(pickedAs(late));
    expect(screen.getByTestId("share-picture-art").props.source).toEqual({ uri: "file:///photos/second.jpg" });
    expect(art().uri).toBe("file:///photos/second.jpg");
    expect(new File(late).exists).toBe(false);
  });

  it("a slow photo from the list, then one taken with the camera: the one taken stays", async () => {
    await openShare(shareServer(makeRun(), []));
    const slow = await chooseSlowly();
    await fireEvent.press(screen.getByLabelText(/^Your photo card: /));
    await fireEvent.press(await screen.findByRole("button", { name: "Take a photo" }));
    await press("Take photo");
    await waitFor(() => {
      expect(art().uri).toBe("file:///camera/photo.jpg");
    });
    await slow.give(pickedAs("file:///photos/slow.jpg"));
    expect(art().uri).toBe("file:///camera/photo.jpg");
  });

  it("a second try closed with nothing chosen: the first photo still comes", async () => {
    await openShare(shareServer(makeRun(), []));
    const slow = await chooseSlowly();
    await fireEvent.press(screen.getByLabelText(/^Your photo card: /));
    await fireEvent.press(await screen.findByRole("button", { name: "Choose from your photos" }));
    expect(screen.getByText("Adding your photo…")).toBeTruthy();
    await slow.give(pickedAs("file:///photos/slow.jpg"));
    expect(art().uri).toBe("file:///photos/slow.jpg");
  });

  it("a photo that could not be drawn, given up on for a good one: its failure takes nothing off the card", async () => {
    await openShare(shareServer(makeRun(), []));
    const odd = await chooseSlowly();
    const remade = held<never>();
    const drawnAgain = jest.spyOn(ImageManipulator, "manipulate").mockReturnValueOnce({ renderAsync: () => remade.answer } as unknown as ReturnType<typeof ImageManipulator.manipulate>);
    await odd.give(pickedAs("file:///photos/odd.heic"));
    await act(async () => {
      await fireEvent(screen.getByTestId("share-card-photo-art"), "error");
    });
    drawnAgain.mockRestore();
    await chooseAgain("file:///photos/good.jpg", "Change photo");
    await photoShown();
    await remade.refuse();
    expect(art().uri).toBe("file:///photos/good.jpg");
    expect(screen.queryByText("Couldn't add that photo. Choose another.")).toBeNull();
  });
});

describe("a photo given up on, after the fixes (the re-check's N1, N2)", () => {
  async function openCamera() {
    await fireEvent.press(screen.getByLabelText(/^Your photo card: /));
    await fireEvent.press(await screen.findByRole("button", { name: "Take a photo" }));
    expect(await screen.findByTestId("post-camera")).toBeTruthy();
  }

  it("taken as the camera was closed, and the camera opened again: it is on no card, and the camera stays open", async () => {
    await openShare(shareServer(makeRun(), []));
    const late = held<{ uri: string }>();
    camera.held = late.answer;
    await openCamera();
    await press("Take photo");
    await press("Close camera");
    await openCamera();
    const copy = copyOf("late.jpg");
    await late.give({ uri: copy });
    await moment();
    expect(screen.getByTestId("post-camera")).toBeTruthy();
    expect(screen.queryByTestId("share-card-photo-art")).toBeNull();
    expect(new File(copy).exists).toBe(false);
    // The one taken now is the card's.
    await press("Take photo");
    await waitFor(() => {
      expect(art().uri).toBe("file:///camera/photo.jpg");
    });
  });

  it("drawn again as the page closes: its new copy does not stay on the phone", async () => {
    await openShare(shareServer(makeRun(), []));
    const odd = await chooseSlowly();
    const again = held<string>();
    const fit = jest.spyOn(phonePicture, "fit").mockReturnValueOnce(again.answer);
    await odd.give(pickedAs("file:///photos/odd.heic"));
    await act(async () => {
      await fireEvent(screen.getByTestId("share-card-photo-art"), "error");
    });
    await closeShare();
    const copy = copyOf("again.jpg");
    await again.give(copy);
    await moment();
    fit.mockRestore();
    expect(new File(copy).exists).toBe(false);
  });
});

describe("what is said is true of the card on the screen (H2)", () => {
  async function savedSticker() {
    await openShare(shareServer(makeRun(), []));
    await swipeTo(1);
    await press("Save to phone");
    await pictureDrawn("sticker");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
  }

  it("a title changed after Save: the card on the screen was never saved, and nothing says it was", async () => {
    await savedSticker();
    await press("Edit card");
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Sunrise 5K");
    await press("Done");
    expect(cardText("sticker").getByText(/^Sunrise 5K · /)).toBeTruthy();
    expect(screen.queryByText("Saved to your photos.")).toBeNull();
  });

  it("a number turned off after Save: the same", async () => {
    await savedSticker();
    await press("Edit card");
    await fireEvent(await screen.findByLabelText("Calories"), "valueChange", false);
    await press("Done");
    expect(screen.queryByText("Saved to your photos.")).toBeNull();
  });

  it("the other card swiped to: it was never saved", async () => {
    await savedSticker();
    await swipeTo(0);
    expect(screen.queryByText("Saved to your photos.")).toBeNull();
  });
});

describe("the picture is the card as it was at the press (L1)", () => {
  it("a title, a number and the photo changed while it is being made: none of it is in the picture, nor its name", async () => {
    await openShare(shareServer(makeRun(), []));
    const first = await chooseSlowly();
    await first.give(pickedAs("file:///photos/a.jpg"));
    await photoShown();
    await press("Share");
    expect(await screen.findByTestId("share-picture")).toBeTruthy();
    await press("Edit card");
    await fireEvent(await screen.findByLabelText("Calories"), "valueChange", false);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Mo");
    await press("Done");
    const second = await chooseSlowly("Change photo");
    await second.give(pickedAs("file:///photos/b.jpg"));
    const made = within(screen.getByTestId("share-picture"));
    expect(made.getByText(/^Morning Run · /)).toBeTruthy();
    expect(made.getByText("338")).toBeTruthy();
    expect(screen.getByTestId("share-picture-art").props.source).toEqual({ uri: "file:///photos/a.jpg" });
    // The page shows the change at once.
    expect(cardText("photo").getByText(/^Mo · /)).toBeTruthy();
    expect(art().uri).toBe("file:///photos/b.jpg");
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(jest.mocked(Sharing.shareAsync).mock.calls[0]?.[0]).toMatch(/\/KWAZO Morning Run\.jpg$/);
  });

  it("an Instagram story from Your photo: its words and its photo are from one moment", async () => {
    await openShare(shareServer(makeRun(), []));
    const first = await chooseSlowly();
    await first.give(pickedAs("file:///photos/a.jpg"));
    await photoShown();
    await press("Add to Instagram story");
    await pictureDrawn("sticker");
    await press("Edit card");
    await fireEvent.changeText(await screen.findByLabelText("Title"), "New title");
    await press("Done");
    const second = await chooseSlowly("Change photo");
    await second.give(pickedAs("file:///photos/b.jpg"));
    expect(screen.getByTestId("share-picture-art").props.source).toEqual({ uri: "file:///photos/a.jpg" });
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(instagram.opened[0]?.sticker).toMatch(/\/KWAZO Morning Run sticker\.png$/);
    expect(instagram.opened[0]?.backdrop).toMatch(/\/KWAZO Morning Run photo\.jpg$/);
  });
});

describe("each press's own files (L2, L3)", () => {
  it("the phone's clock put back since the last card: a story from Your photo still has both its pictures", async () => {
    await openShare(shareServer(makeRun(), []));
    const photo = await chooseSlowly();
    await photo.give(pickedAs("file:///photos/a.jpg"));
    await photoShown();
    const now = Date.now();
    const clock = jest.spyOn(Date, "now").mockReturnValue(now + 86_400_000);
    await press("Save to phone");
    await pictureDrawn("photo");
    expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
    clock.mockRestore();
    for (let i = 1; i <= 2; i++) {
      await press("Add to Instagram story");
      await pictureDrawn("sticker");
      await pictureDrawn("photo");
      await waitFor(() => {
        expect(instagram.opened).toHaveLength(i);
      });
      const story = instagram.opened[i - 1];
      expect(new File(story?.sticker ?? "").exists).toBe(true);
      expect(new File(story?.backdrop ?? "").exists).toBe(true);
    }
  });

  it("a picture just shared, then a story of two pictures: the one shared is still there to be read", async () => {
    await openShare(shareServer(makeRun(), []));
    const photo = await chooseSlowly();
    await photo.give(pickedAs("file:///photos/a.jpg"));
    await photoShown();
    await press("Share");
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    await press("Add to Instagram story");
    await pictureDrawn("sticker");
    await pictureDrawn("photo");
    await waitFor(() => {
      expect(instagram.opened).toHaveLength(1);
    });
    expect(new File(jest.mocked(Sharing.shareAsync).mock.calls[0]?.[0] ?? "").exists).toBe(true);
    expect(new Directory(Paths.cache, "share").list()).toHaveLength(2);
  });
});

it("a press that failed is not one of the two kept: the picture shared before it is still there after the next (N3)", async () => {
  await openShare(shareServer(makeRun(), []));
  await swipeTo(1);
  await press("Share");
  await pictureDrawn("sticker");
  await waitFor(() => {
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
  });
  for (let i = 0; i < 2; i++) {
    shots.fails = true;
    await press("Save to phone");
    await pictureDrawn("sticker");
    expect(await screen.findByText("Couldn't save the card. Try again.")).toBeTruthy();
  }
  shots.fails = false;
  await press("Save to phone");
  await pictureDrawn("sticker");
  expect(await screen.findByText("Saved to your photos.")).toBeTruthy();
  expect(new File(jest.mocked(Sharing.shareAsync).mock.calls[0]?.[0] ?? "").exists).toBe(true);
  expect(new Directory(Paths.cache, "share").list()).toHaveLength(2);
});

describe("the page and the picture being made (L4, L6)", () => {
  it("the run found gone while its picture is made: the page closes, and the share list never opens", async () => {
    const run = makeRun();
    const s = shareServer(run, []);
    const renamed = held<Awaited<ReturnType<Ask>>>();
    const ask: Ask = (url: string, init: AskInit) => (init.method === "PATCH" && new URL(url).pathname === `${RUNS}/${run.id}` ? renamed.answer : s.ask(url, init));
    // The run's page first, its new name on its way, then Share over it.
    await openShare({ ...s, ask });
    await closeShare();
    await fireEvent.press(await screen.findByRole("button", { name: "Rename Morning Run" }));
    await fireEvent.changeText(screen.getByLabelText("Run name"), "Evening Run");
    await press("Save changes");
    await press("Share Evening Run");
    await swipeTo(1);
    const file = held<string>();
    jest.mocked(captureRef).mockReturnValueOnce(file.answer);
    await press("Share");
    await pictureDrawn("sticker");
    await renamed.give({ ok: false, status: 404, json: () => Promise.resolve({ error: "not_found", message: "This run was deleted.", requestId: "r" }) });
    await waitFor(() => {
      expect(screen.queryByText("Share your run")).toBeNull();
    });
    await file.give("file:///cache/late.png");
    await moment();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("a picture the phone never gives back is given up after 8 seconds, said in one line, and the page can be left", async () => {
    await openShare(shareServer(makeRun(), []));
    await swipeTo(1);
    jest.mocked(captureRef).mockReturnValueOnce(new Promise<string>(() => undefined));
    await press("Share");
    await pictureDrawn("sticker");
    expect(await screen.findByText("Couldn't share the card. Try again.", {}, { timeout: 12_000 })).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    // The next press works.
    await press("Share");
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
  }, 20_000);

  it("the phone's share list never says it closed: the page can still be left, and shares again when it is next opened", async () => {
    await openShare(shareServer(makeRun(), []));
    await swipeTo(1);
    jest.mocked(Sharing.shareAsync).mockReturnValueOnce(new Promise<void>(() => undefined));
    await press("Share");
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    await closeShare();
    await waitFor(() => {
      expect(screen.queryByText("Share your run")).toBeNull();
    });
    await press("Share Morning Run");
    await swipeTo(1);
    await press("Share");
    await pictureDrawn("sticker");
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(2);
    });
  });

  it("Share and Save to phone pressed at once: one picture, one of the two", async () => {
    await openShare(shareServer(makeRun(), []));
    await swipeTo(1);
    const [share, save] = [screen.getByRole("button", { name: "Share" }), screen.getByRole("button", { name: "Save to phone" })];
    // Both before the page is drawn again, as two fingers can: neither button knows of the other's press.
    await act(async () => {
      for (const button of [share, save]) (button.props as { onClick: (e: unknown) => void }).onClick({ nativeEvent: {}, persist: () => undefined });
      await Promise.resolve();
    });
    await pictureDrawn("sticker");
    await moment();
    expect(shots.made).toHaveLength(1);
    expect(jest.mocked(Sharing.shareAsync).mock.calls.length + photos.saved.length).toBe(1);
  });
});

it("a run renamed on its page and not saved: its card says the name the page shows (L7)", async () => {
  await openShare(shareServer(makeRun(), []));
  await closeShare();
  await fireEvent.press(await screen.findByRole("button", { name: "Rename Morning Run" }));
  await fireEvent.changeText(screen.getByLabelText("Run name"), "Riverside 5K");
  await press("Share Riverside 5K");
  expect(await screen.findByText("Share your run")).toBeTruthy();
  expect(cardText("sticker").getByText(/^Riverside 5K · /)).toBeTruthy();
});

// The Share page alone, opened on one thing, closed, and opened on another while the first's answers are still on their way
// (the security pass's T1).
describe("an answer that comes after another card was opened lands on nothing", () => {
  function OnceSignedIn({ what }: { what: ShareWhat | null }) {
    const { state } = useSession();
    return state.kind === "in" ? <SharePage what={what} units="metric" onClose={() => undefined} /> : null;
  }
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";

  /** Each GET of a run, a workout or the businesses waits for the test; everything else is answered at once. */
  function slowServer() {
    const waiting: { path: string; give: (body: unknown) => Promise<void> }[] = [];
    const base = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) });
    const ask: Ask = (url: string, init: AskInit) => {
      const { pathname } = new URL(url);
      if (!pathname.startsWith(RUNS) && !pathname.startsWith("/v1/training/workouts/") && pathname !== "/v1/orgs/mine") return base.ask(url, init);
      const answer = held<Awaited<ReturnType<Ask>>>();
      waiting.push({ path: pathname, give: (body) => answer.give({ ok: true, status: 200, json: () => Promise.resolve(body) }) });
      return answer.answer;
    };
    return { ask, waiting };
  }
  async function openOn(server: ReturnType<typeof slowServer>, first: ShareWhat, second: ShareWhat) {
    const store = memoryStore(kept(1, RAVI));
    const at = { apiUrl: "http://localhost:3000", ask: server.ask };
    const page = (what: ShareWhat | null) => (
      <SafeAreaProvider>
        <SessionProvider server={at} store={store} google={noGoogle} wait={noWait}>
          <OnceSignedIn what={what} />
        </SessionProvider>
      </SafeAreaProvider>
    );
    const view = await render(page(first));
    await waitFor(() => {
      expect(server.waiting.length).toBeGreaterThan(0);
    });
    await moment();
    const early = [...server.waiting];
    await view.rerender(page(null));
    await view.rerender(page(second));
    await waitFor(() => {
      expect(server.waiting.length).toBeGreaterThan(early.length);
    });
    await moment();
    return { early, late: server.waiting.slice(early.length) };
  }
  const layOut = () =>
    act(async () => {
      await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
      await Promise.resolve();
    });

  it("a run", async () => {
    const server = slowServer();
    const { early, late } = await openOn(server, { kind: "run", id: A }, { kind: "run", id: B });
    await layOut();
    await late[0]?.give({ run: makeRun({ id: B, name: "Second run" }) });
    expect(await screen.findByTestId("share-card-sticker")).toBeTruthy();
    await early[0]?.give({ run: makeRun({ id: A, name: "First run" }) });
    await moment();
    expect(cardText("sticker").getByText(/^Second run · /)).toBeTruthy();
    expect(screen.queryByText(/First run/)).toBeNull();
  });

  it("a workout, and the businesses the person belonged to when the first was opened", async () => {
    const server = slowServer();
    const { early, late } = await openOn(server, { kind: "workout", id: A }, { kind: "workout", id: B });
    await layOut();
    const mine = (all: { path: string; give: (body: unknown) => Promise<void> }[], path: string) => all.find((one) => one.path === path);
    const workout = (id: string, name: string) => ({
      workoutId: id, name, startedAt: "2026-12-20T01:00:00.000Z", endedAt: null, timeZone: "Asia/Kolkata", startedFrom: "none", effort: null, heartAvg: null, heartMax: null,
      durationMs: 1_800_000, kcalPoint: 200, kcalCalcVersion: 4, kcalWeightKg: 82, platform: "android", formScore: null, sets: [], newRecords: [],
    });
    await mine(late, `/v1/training/workouts/${B}`)?.give(workout(B, "Second session"));
    await mine(late, "/v1/orgs/mine")?.give({ orgs: [place(IRON, "Iron House Fitness", true)], formerOrgs: [] });
    await mine(early, `/v1/training/workouts/${A}`)?.give(workout(A, "First session"));
    await mine(early, "/v1/orgs/mine")?.give({ orgs: [place(LOTUS, "Lotus Yoga", true)], formerOrgs: [] });
    await moment();
    expect(await screen.findByTestId("share-card-sticker", {}, { timeout: 4000 })).toBeTruthy();
    expect(cardText("sticker").getByText(/^Second session · /)).toBeTruthy();
    expect(cardText("sticker").getByText("Iron House Fitness")).toBeTruthy();
    expect(screen.queryByText(/First session/)).toBeNull();
    expect(screen.queryByText("Lotus Yoga")).toBeNull();
  });
});
