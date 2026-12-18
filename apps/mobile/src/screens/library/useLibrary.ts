import { onboardingResponseSchema, type PhoneLibraryEntry } from "@app/shared";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSession } from "../../session/SessionProvider";
import type { Sex } from "../../library/figure";
import { figureFile, keptLibraries, keptPersonTexts, libraryFile, myWorkoutFile } from "../../library/files";
import { EMPTY, storeFor, type MyWorkout, type MyWorkoutStore } from "../../library/myWorkout";
import { cleanMedia, keepToRoom } from "../../library/media";
import { exercisesInUse } from "../../library/mediaRoom";
import { mediaNames, mediaOfExercises, readKept, refreshLibrary, type LibraryFile, type LibraryState } from "../../library/store";
import { setupPath } from "../setup/useSetupAnswers";
import { namedFrom, type Named } from "../workout/pastWords";

/** The Library kept on the phone: the kept copy at once, then the server asked for a newer one. `again`
 *  asks once more (Try again). A test hands in its own file. */
export function useLibrary(file?: LibraryFile): { state: LibraryState; again: () => void } {
  const { session } = useSession();
  const [state, setState] = useState<LibraryState>({ kind: "loading" });
  const me = session.state();
  const files = useRef(file ?? libraryFile(me.kind === "in" ? me.user.id : ""));
  const live = useRef(true);
  // Read through a function: the page may have closed during each wait.
  const isLive = useCallback(() => live.current, []);
  const load = useCallback(async () => {
    const kept = await readKept(files.current);
    if (!isLive()) return;
    if (kept !== null) setState({ kind: "ready", library: kept, fresh: false });
    const next = await refreshLibrary((request, shape) => session.signedIn(request, shape), files.current, kept);
    if (isLive()) setState(next);
  }, [session, isLive]);
  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);
  // The server has answered, so the phone holds the newest Library: every kept picture and clip that neither it nor any
  // Library copy kept on this phone names is deleted, once for each answer. Never from the kept copy alone: with no
  // internet it may be older than the newest. Then the downloads are kept within their room (53m-ii), never a file of an
  // exercise somebody on this phone uses.
  useEffect(() => {
    if (state.kind !== "ready" || !state.fresh) return;
    const fresh = state.library;
    void keptLibraries().then(async (kept) => {
      const libraries = [fresh, ...kept];
      const named = new Set<string>();
      for (const library of libraries) for (const name of mediaNames(library)) named.add(name);
      await cleanMedia(named);
      await keepToRoom(async () => mediaOfExercises(libraries, exercisesInUse(await keptPersonTexts(), Date.now())));
    });
  }, [state]);
  const again = useCallback(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);
  return { state, again };
}

/** The Library kept on the phone, its exercises read once for the person; null until read, and none where it holds none.
 *  `on` false: not read (a workout's share card reads it only while it is open, 39b). */
export function useKeptEntries(on = true): readonly PhoneLibraryEntry[] | null {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [entries, setEntries] = useState<PhoneLibraryEntry[] | null>(null);
  useEffect(() => {
    if (me === null || !on) return undefined;
    const alive = { now: true };
    void readKept(libraryFile(me)).then((kept) => {
      if (alive.now) setEntries(kept?.exercises ?? []);
    });
    return () => {
      alive.now = false;
    };
  }, [me, on]);
  return entries;
}

/** Exercises named from the Library kept on the phone, so History names them with no internet (64a-v); an exercise it
 *  does not hold, and every one until the copy is read, by its id word made readable. */
export function useNamed(): Named {
  return useNamedRead().named;
}

/** The same, and whether the Library kept on the phone has been read yet: until it has, every exercise is named by its id and
 *  has no picture, which a screen that decides once (the camera's question, 53m-i) must not take for the answer. */
export function useNamedRead(): { named: Named; read: boolean } {
  const entries = useKeptEntries();
  return useMemo(() => ({ named: namedFrom(entries), read: entries !== null }), [entries]);
}

/** What the Library reads of the person's setup answers, asked once for both. `sex`: whose body the figures show, the
 *  person's own (Kd: a man sees the male figure, a woman the female one, never the other); null until it is known, as
 *  no figure is drawn rather than a wrong one. The answer the server last gave is kept on the phone for that person, so
 *  it is known with no internet; "other", "prefer not to say" or no answer show the male figure. `weightKg`: their
 *  newest weight, the one a saved workout's calories are reckoned at; null when they have none, and undefined until
 *  the server has said, so a page never says "at 70 kg" of somebody whose weight it has not heard yet. */
export interface SetupFacts {
  sex: Sex | null;
  weightKg: number | null | undefined;
  /** The server has answered, or could not be asked: false while the question is out. A workout's share card waits for it
   *  when no answer is kept on the phone, so no picture goes out before its figure (39b round one, L2). */
  settled: boolean;
  /** Asks again, such as after the person added their weight. */
  again: () => void;
}

/** `on` false: nothing is read (a workout's share card asks only while it is open, 39b). */
export function useSetupFacts(on = true): SetupFacts {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [facts, setFacts] = useState<Omit<SetupFacts, "again" | "settled">>({ sex: null, weightKg: undefined });
  const [settled, setSettled] = useState(false);
  const [asked, setAsked] = useState(0);
  const again = useCallback(() => {
    setAsked((n) => n + 1);
  }, []);
  // A new person starts from nothing; asking again keeps what is shown until the answer comes.
  useEffect(() => {
    setFacts({ sex: null, weightKg: undefined });
  }, [me]);
  useEffect(() => {
    if (me === null || !on) return;
    setSettled(false);
    const alive = { now: true, heard: false };
    // Read through functions: the person may have left, or the server answered, during each wait.
    const here = () => alive.now;
    const heard = () => alive.heard;
    void (async () => {
      const kept = await figureFile.read(me);
      if (here() && !heard() && kept !== null) setFacts((f) => ({ ...f, sex: kept }));
    })();
    void (async () => {
      const answer = await session.signedIn({ method: "GET", path: setupPath() }, onboardingResponseSchema);
      if (!here()) return;
      setSettled(true);
      if (answer.kind !== "ok") return;
      const sex: Sex = answer.data.answers.gender === "female" ? "female" : "male";
      alive.heard = true;
      setFacts({ sex, weightKg: answer.data.answers.weightKg });
      figureFile.write(me, sex);
    })();
    return () => {
      alive.now = false;
    };
  }, [me, session, asked, on]);
  return useMemo(() => ({ ...facts, settled, again }), [facts, settled, again]);
}

/** The person's My Workout (63c, 64a-i): the same workout on every page that shows it; null with nobody signed in.
 *  `list` is its exercises' ids, `workout` the whole of it, with its name and each exercise's sets. */
export type MyWorkoutHook = Omit<MyWorkoutStore, "ready" | "workout" | "list" | "watch"> & { list: readonly string[]; workout: MyWorkout };

export function useMyWorkout(): MyWorkoutHook | null {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const store = useMemo(() => (me === null ? null : storeFor(me, myWorkoutFile(me))), [me]);
  const subscribe = useCallback((told: () => void) => (store === null ? () => undefined : store.watch(told)), [store]);
  const list = useSyncExternalStore(subscribe, () => store?.list() ?? NONE);
  const workout = useSyncExternalStore(subscribe, () => store?.workout() ?? EMPTY);
  return useMemo(
    () =>
      store === null
        ? null
        : { list, workout, add: store.add, remove: store.remove, move: store.move, plan: store.plan, rename: store.rename, clear: store.clear, load: store.load, link: store.link, forget: store.forget, epoch: store.epoch },
    [store, list, workout],
  );
}

const NONE: readonly string[] = [];
