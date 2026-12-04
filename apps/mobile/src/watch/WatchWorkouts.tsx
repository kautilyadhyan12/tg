// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d), on the phone: the signed-in
// person's gym workouts read whenever the app opens or comes back, whichever page is on screen. Today's Recent Activity
// and Progress's Calendar read again each time one is added or deleted (`view.changed`).
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import { watchWorkoutsFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { runTimeZone } from "../screens/running/recorder";
import { phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import { useHealthLink } from "./HealthConnectSetUp";
import { healthNative } from "./healthNative";
import { createWatchWorkouts, workoutSender, type WatchWorkouts, type WorkoutsView } from "./workoutSync";

const WorkoutsContext = createContext<WatchWorkouts | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's workouts are never read for
 *  another. */
export function WatchWorkoutsProvider({ store = watchWorkoutsFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link } = useHealthLink();
  const [workouts, setWorkouts] = useState<WatchWorkouts | null>(null);

  useEffect(() => {
    if (me === null || link === null) return undefined;
    const made = createWatchWorkouts({
      userId: me,
      native: healthNative,
      store: store(me),
      send: workoutSender(session, me),
      timeZone: () => runTimeZone(phoneTimeZone()),
      link,
    });
    setWorkouts(made);
    void made.start();
    // Back from Health Connect or the watch's own app: any new gym workouts.
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void made.read(false);
    });
    return () => {
      made.stop();
      heard.remove();
      setWorkouts((was) => (was === made ? null : was));
    };
  }, [me, session, store, link]);

  return <WorkoutsContext.Provider value={workouts}>{children}</WorkoutsContext.Provider>;
}

const LOADING: WorkoutsView = { changed: 0 };
const noListen = () => () => undefined;

/** The person's gym workouts from a watch; `view.changed` grows each time one came in or was deleted here. */
export function useWatchWorkouts(): { workouts: WatchWorkouts | null; view: WorkoutsView } {
  const workouts = useContext(WorkoutsContext);
  const view = useSyncExternalStore(workouts?.subscribe ?? noListen, () => workouts?.view() ?? LOADING);
  return { workouts, view };
}
