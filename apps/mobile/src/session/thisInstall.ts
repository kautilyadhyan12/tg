import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { MARKED_INSTALL, type ThisInstall } from "./session";

// An iPhone keeps what the key store holds after the app is deleted (Apple's Keychain); Android deletes it with the app.
// A file in the app's own folder goes with the app on both, so without it whatever the key store holds may be an earlier
// install's (41k-i).
const MARK = "this-install";

/** An iPhone's. A folder that cannot be read counts as new: the worst that brings is a sign-in asked for again, where
 *  the other way round it is somebody else's account on the screen. */
export function thisInstall(os: string = Platform.OS): ThisInstall {
  if (os !== "ios") return MARKED_INSTALL;
  const made = () => {
    try {
      return new File(Paths.document, MARK).exists;
    } catch {
      return false;
    }
  };
  return {
    isNew: () => Promise.resolve(!made()),
    mark: () => {
      try {
        if (!made()) new File(Paths.document, MARK).create();
      } catch {
        // Tried again at the next sign-in or open.
      }
      return Promise.resolve();
    },
  };
}
