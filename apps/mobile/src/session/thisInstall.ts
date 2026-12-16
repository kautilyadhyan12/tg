import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";

// An iPhone keeps what the key store holds after the app is deleted (Apple's Keychain); Android deletes it with the app.
// A file in the app's own folder goes with the app on both, so its absence is the first open of this install (41k-i).
const MARK = "this-install";

/** True the first time this install of the app opens on an iPhone, and never again: the mark is made at once. A mark that
 *  cannot be read or made is never taken for a new install, so a phone whose folder fails is never signed out by it. */
export async function firstOpenOnThisIphone(os: string = Platform.OS): Promise<boolean> {
  if (os !== "ios") return false;
  try {
    const mark = new File(Paths.document, MARK);
    if (mark.exists) return false;
    mark.create();
    return await Promise.resolve(mark.exists);
  } catch {
    return false;
  }
}
