// A share card made into a picture, and sent or kept (ROADMAP Stage 5 39a): made on the phone from the card drawn off
// the screen at the picture's own size, sent through the phone's own share list, or put in the phone's Photos. Nothing
// goes to KWAZO's server, and nothing is kept by the app: the picture is the phone's cache's until the phone clears it.
// The phone's packages are known here alone.
import type { RefObject } from "react";
import { Platform, type View } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from "expo-image-picker";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { PICTURE, type CardKind } from "./ShareCard";

export interface SharePicture {
  /** A photo from the phone's photos; "closed" when the person closed the list. */
  choose: () => Promise<{ uri: string } | "closed">;
  /** A photo taken with the phone's camera; "closed" when closed, "refused" when the camera is not allowed. */
  take: () => Promise<{ uri: string } | "closed" | "refused">;
  /** The photo turned the way up the camera said and made no bigger than the card needs, so the phone holds it lightly. */
  fit: (uri: string) => Promise<string>;
  /** The card drawn off the screen, made into a picture file: a PNG for the see-through sticker, else a JPEG. */
  make: (card: RefObject<View | null>, kind: CardKind, name: string) => Promise<string>;
  /** The phone's own share list. Resolves once it closes, whether or not the person sent it. */
  share: (uri: string, kind: CardKind, title: string) => Promise<void>;
  /** Into the phone's Photos. "refused": the person said no to the phone's question (Android 10 and older only). */
  save: (uri: string) => Promise<"saved" | "refused">;
}

const mime = (kind: CardKind): string => (kind === "sticker" ? "image/png" : "image/jpeg");

/** "KWAZO Morning Run.jpg": the name the picture has in Photos and in an app it is sent to; only letters, numbers and
 *  spaces of the title, so no file name the phone refuses. */
export function pictureName(title: string, kind: CardKind): string {
  const words = title.replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  return `KWAZO ${words === "" ? "run" : words}${kind === "sticker" ? " sticker" : ""}.${kind === "sticker" ? "png" : "jpg"}`;
}

export const phonePicture: SharePicture = {
  choose: async () => {
    const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    const first = picked.canceled ? undefined : picked.assets[0];
    return first === undefined ? "closed" : { uri: first.uri };
  },
  take: async () => {
    const allowed = await requestCameraPermissionsAsync();
    if (!allowed.granted) return "refused";
    const taken = await launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    const first = taken.canceled ? undefined : taken.assets[0];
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
  make: async (card, kind, name) => {
    const made = await captureRef(card, { format: kind === "sticker" ? "png" : "jpg", quality: 0.92, result: "tmpfile", width: PICTURE.w, height: PICTURE.h });
    // Under its own name, so Photos and the app it is sent to show "KWAZO Morning Run", never the package's own; in a
    // folder of its own, so two pictures of one title never meet.
    const folder = new Directory(Paths.cache, `share-${String(Date.now())}`);
    folder.create();
    const named = new File(folder, name);
    await new File(made).move(named);
    return named.uri;
  },
  share: async (uri, kind, title) => {
    await Sharing.shareAsync(uri, { mimeType: mime(kind), dialogTitle: title });
  },
  save: async (uri) => {
    // Android 11 and newer keep an app's own picture in Photos with no question; 10 and older ask once.
    if (Platform.OS === "android" && Platform.Version < 30) {
      const asked = await requestPermissionsAsync(true);
      if (!asked.granted) return "refused";
    }
    await Asset.create(uri);
    return "saved";
  },
};

