// What the phone keeps of a person's health records (ROADMAP Stage 5 items 40 and 41f): whether they set up Google Health
// Connect or Apple Health, which runs, workouts and weighings have been answered, and the days of steps last sent. One file
// a person each, kept as their meals are (`keptFile`), so nobody is handed another's.
//
// On an iPhone they sit in a folder of their own that is kept out of the person's iCloud and computer backups (40f, security
// H2): Apple asks apps never to put health information in iCloud, and the Privacy Policy says KWAZO's is not. An iPhone
// backs up the app's documents folder whole but for what is marked, and a marked folder covers what is written into it
// later. Where it cannot be marked nothing is written: held in memory, and asked for again. Files a copy of the app from
// before left in the documents folder are moved in, everybody's. On Android nothing of the app is backed up
// (`allowBackup: false`), and they stay where they were.
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { HEALTH_FOLDER } from "../session/personFiles";
import { keptFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { keepOutOfBackup } from "./backupNative";

const HEALTH_FILE = /^(?:health-connect|watch-runs|steps|weight|watch-workouts)-([0-9a-f-]{36})(\.unread)?\.json(\.next)?$/i;

const folder = (): Directory => (Platform.OS === "ios" ? new Directory(Paths.document, HEALTH_FOLDER) : Paths.document);

/** Makes the iPhone's folder, marks it, and moves in what lies outside it. Whether it is marked. */
async function prepare(): Promise<boolean> {
  try {
    const into = folder();
    if (!into.exists) into.create();
    if (!keepOutOfBackup(into.uri)) return false;
    for (const one of Paths.document.list()) {
      if (!(one instanceof File) || !HEALTH_FILE.test(one.name)) continue;
      try {
        const to = new File(into, one.name);
        // One written in the folder since is the newer.
        if (to.exists) one.delete();
        else await one.move(to);
      } catch {
        // Left for the next time the app opens.
      }
    }
    return true;
  } catch {
    return false;
  }
}

let ready: Promise<boolean> | null = null;
/** Whether these files may be written: always on Android; on an iPhone once their folder is marked, tried again after a
 *  failure. */
function mayKeep(): Promise<boolean> {
  if (Platform.OS !== "ios") return Promise.resolve(true);
  ready ??= prepare().then((marked) => {
    if (!marked) ready = null;
    return marked;
  });
  return ready;
}

const healthFile = (userId: string, kind: string): TextStore => keptFile(userId, `${kind}-${userId}.json`, `${kind}-${userId}.unread.json`, { emptyRemoves: true, folder, mayKeep });

/** Whether a person set up Google Health Connect (Apple Health on an iPhone) on this phone (40b: one Set up). */
export const healthConnectFile = (userId: string): TextStore => healthFile(userId, "health-connect");
/** The runs from their health records a person already has answered (40a). */
export const watchFile = (userId: string): TextStore => healthFile(userId, "watch-runs");
/** The days of a person's steps the server last took (40b). */
export const stepsFile = (userId: string): TextStore => healthFile(userId, "steps");
/** The weighings from a smart scale's app a person has already sent (40c). */
export const weightFile = (userId: string): TextStore => healthFile(userId, "weight");
/** The gym workouts from their health records a person already has answered (40d). */
export const watchWorkoutsFile = (userId: string): TextStore => healthFile(userId, "watch-workouts");

/** Whether a person's runs file from before one Set up (40a) says they connected Health Connect on this phone, read once
 *  as their set up: a file that cannot be read says no. */
export async function connectedIn(store: TextStore): Promise<boolean> {
  try {
    const text = await store.read();
    if (text === null) return false;
    const kept: unknown = JSON.parse(text);
    return typeof kept === "object" && kept !== null && "connected" in kept && kept.connected === true;
  } catch {
    return false;
  }
}

/** Whether another account has set up Health Connect in this app on this phone (40a, round one H3; 40b): each of these
 *  files of a person is first written once they set it up. The phone's Health Connect holds whatever their watch's app
 *  put in it, and the steps of whoever carried the phone. */
export function othersWatchedHere(userId: string): boolean {
  const theirs = (place: Directory): boolean => {
    try {
      return place.list().some((one) => {
        const found = HEALTH_FILE.exec(one.name);
        return found !== null && found[3] === undefined && found[1] !== userId;
      });
    } catch {
      // A folder that is not there yet holds nobody's.
      return false;
    }
  };
  return theirs(folder()) || (Platform.OS === "ios" && theirs(Paths.document));
}
