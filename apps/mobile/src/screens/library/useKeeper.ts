import type { PhoneLibrary, PhoneLibraryEntry } from "@app/shared";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useSession } from "../../session/SessionProvider";
import { myWorkoutFile } from "../../library/files";
import { keeperFor, type KeepLine, type KeeperParts } from "../../library/keeper";
import { EMPTY, storeFor } from "../../library/myWorkout";
import { toPlanned } from "../../library/savedWorkouts";
import { planOf } from "../../library/workoutSetup";
import { useWorkoutLayer } from "../workout/WorkoutLayer";

/** My Workout saving itself (64c), from the part of the Workout tab that is open: the line under Start workout, and the
 *  way to keep at once what waits for its pause. The Library and My Workout each hold one; they share the person's one
 *  keeper. Whatever waits is kept at once when the part closes or the app goes to the background. */
export interface KeeperHook {
  line: KeepLine;
  flush: () => Promise<KeepLine>;
  retry: () => Promise<KeepLine>;
}

const NONE: KeepLine = { kind: "none" };
const nothing = () => undefined;

export function useKeeper(library: PhoneLibrary | null): KeeperHook {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const store = useMemo(() => (me === null ? null : storeFor(me, myWorkoutFile(me))), [me]);
  const keeper = useMemo(() => (me === null || store === null ? null : keeperFor(me, store)), [me, store]);
  const saved = useWorkoutLayer()?.saved ?? null;
  const savedStore = saved?.store ?? null;
  const view = saved?.view ?? null;
  const listen = useCallback((told: () => void) => store?.watch(told) ?? nothing, [store]);
  const workout = useSyncExternalStore(listen, () => store?.workout() ?? EMPTY);
  const listenKeeper = useCallback((told: () => void) => keeper?.watch(told) ?? nothing, [keeper]);
  useSyncExternalStore(listenKeeper, () => keeper?.version() ?? 0);
  const exercises = library?.exercises ?? null;
  const parts = useMemo<KeeperParts | null>(() => {
    if (store === null || savedStore === null) return null;
    const entryOf = (id: string): PhoneLibraryEntry | null => exercises?.find((e) => e.id === id) ?? null;
    const liveOf = (id: string): PhoneLibraryEntry | null => {
      const e = entryOf(id);
      return e !== null && e.status === "live" ? e : null;
    };
    return {
      mine: store,
      saved: savedStore,
      plannedOf: (w) => toPlanned(w, liveOf),
      startOf: (id) => planOf({ id, plan: null }, entryOf(id)),
      libraryReady: exercises !== null,
    };
  }, [store, savedStore, exercises]);
  useEffect(() => {
    if (keeper !== null && parts !== null) keeper.see(parts);
  }, [keeper, parts, workout, view]);
  useEffect(() => {
    if (keeper === null) return undefined;
    const heard = AppState.addEventListener("change", (next) => {
      if (next !== "active") void keeper.flush();
    });
    return () => {
      heard.remove();
      void keeper.flush();
    };
  }, [keeper]);
  const flush = useCallback(() => keeper?.flush() ?? Promise.resolve(NONE), [keeper]);
  const retry = useCallback(() => keeper?.retry() ?? Promise.resolve(NONE), [keeper]);
  return { line: keeper === null || parts === null ? NONE : keeper.lineFor(parts), flush, retry };
}
