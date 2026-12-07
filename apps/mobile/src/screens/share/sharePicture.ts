// A share card made into a picture, and sent or kept (ROADMAP Stage 5 39a): made on the phone from the card drawn off
// the screen at the picture's own size, sent through the phone's own share list, put in the phone's Photos, or handed to
// Instagram's own story screen (39d). Nothing goes to KWAZO's server, and nothing is kept by the app: the picture is the
// phone's cache's until the phone clears it. The phone's packages are known here alone.
import type { RefObject } from "react";
import { Platform, type View } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { colours } from "../../look/colours";
import { PICTURE, type CardKind, type PictureKind } from "./cardParts";
import { instagramStoryNative } from "./instagramNative";

/** KWAZO's Meta App ID (Kd's, made 2026-12-07 for 39d), which Instagram asks for with every story an app sends it since
 *  January 2023. Not a secret: every app that sends stories carries its own. */
export const INSTAGRAM_APP_ID = "1690536559400514";

export interface SharePicture {
  /** A photo from the phone's photos; "closed" when the person closed the list. */
  choose: () => Promise<{ uri: string } | "closed">;
  /** A photo the phone could not draw as it is, made a JPEG turned the way up the camera said, no bigger than the card
   *  needs. */
  fit: (uri: string) => Promise<string>;
  /** The card drawn off the screen, made into a picture file: a PNG for the see-through sticker, else a JPEG; `press` the
   *  press it is made for (its time), whose pictures share one folder. */
  make: (card: RefObject<View | null>, kind: PictureKind, name: string, press: number) => Promise<string>;
  /** The phone's own share list. Resolves once it closes, whether or not the person sent it. */
  share: (uri: string, kind: CardKind, title: string) => Promise<void>;
  /** Into the phone's Photos. "refused": the person said no to the phone's question (an iPhone, or Android 10 and older). */
  save: (uri: string) => Promise<"saved" | "refused">;
  /** Instagram is on the phone and takes a story from KWAZO: an Android phone with Instagram, never an iPhone yet. */
  storyOffered: () => boolean;
  /** Instagram's own story screen, the sticker over the photo or, with none, the app's dark colour: false when Instagram
   *  did not open. */
  story: (sticker: string, backdrop: string | null) => Promise<boolean>;
}

const mime = (kind: CardKind): string => (kind === "sticker" ? "image/png" : "image/jpeg");

/** "KWAZO Morning Run.jpg": the name the picture has in Photos and in an app it is sent to; only letters, numbers and
 *  spaces of the title, so no file name the phone refuses; what was shared ("run", "workout") for a title of neither. */
export function pictureName(title: string, kind: PictureKind, noun: string): string {
  const words = title.replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  return `KWAZO ${words === "" ? noun : words}${kind === "sticker" ? " sticker" : kind === "backdrop" ? " photo" : ""}.${kind === "sticker" ? "png" : "jpg"}`;
}

export const phonePicture: SharePicture = {
  choose: async () => {
    const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    const first = picked.canceled ? undefined : picked.assets[0];
    return first === undefined ? "closed" : { uri: first.uri };
  },
  fit: async (uri) => {
    const upright = await ImageManipulator.manipulate(uri).renderAsync();
    // Enough to cover the 1080 by 1920 picture whole, and no more.
    const scale = Math.min(1, Math.max(PICTURE.w / upright.width, PICTURE.h / upright.height));
    const context = ImageManipulator.manipulate(upright);
    if (scale < 1) context.resize({ width: Math.round(upright.width * scale), height: Math.round(upright.height * scale) });
    const small = await context.renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
    return saved.uri;
  },
  make: async (card, kind, name, press) => {
    // The pictures made before are let go first, but the newest press's: each press makes new ones (round one, L4), and an
    // app still reading what was sent last (a slow upload, an Instagram story still open) keeps them (the re-check's Low b;
    // 39d's round one, L2: a story's two pictures are one press's folder). One that will not go is left for the phone to
    // clear with the rest of the cache.
    try {
      const made = new Directory(Paths.cache).list().filter((old): old is Directory => old instanceof Directory && old.name.startsWith("share-"));
      // `share-<time>`: the newest is the one with the biggest time.
      made.sort((a, b) => Number(a.name.slice(6)) - Number(b.name.slice(6)));
      for (const old of made.slice(0, -1)) old.delete();
    } catch {
      // Nothing is lost: it is the phone's cache.
    }
    const made = await captureRef(card, { format: kind === "sticker" ? "png" : "jpg", quality: 0.92, result: "tmpfile", width: PICTURE.w, height: PICTURE.h });
    // Under its own name, so Photos and the app it is sent to show "KWAZO Morning Run", never the package's own; in its
    // press's folder, so two pictures of one title never meet.
    const folder = new Directory(Paths.cache, `share-${String(press)}`);
    if (!folder.exists) folder.create();
    const named = new File(folder, name);
    await new File(made).move(named);
    return named.uri;
  },
  share: async (uri, kind, title) => {
    await Sharing.shareAsync(uri, { mimeType: mime(kind), dialogTitle: title });
  },
  save: async (uri) => {
    // Android 11 and newer keep an app's own picture in Photos with no question; Android 10 and older ask once, and so does
    // an iPhone, whose save only checks and never asks by itself (round one, H1), in app.config.ts's words.
    if (Platform.OS === "ios" || (Platform.OS === "android" && Platform.Version < 30)) {
      const asked = await requestPermissionsAsync(true);
      if (!asked.granted) return "refused";
    }
    await Asset.create(uri);
    return "saved";
  },
  storyOffered: () => instagramStoryNative !== null && instagramStoryNative.available(),
  story: async (sticker, backdrop) => {
    if (instagramStoryNative === null) return false;
    return instagramStoryNative.open({ appId: INSTAGRAM_APP_ID, sticker, backdrop, top: colours.page, bottom: colours.page });
  },
};

