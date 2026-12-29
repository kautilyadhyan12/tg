import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import { useSession } from "../../session/SessionProvider";
import type { TextStore } from "../food/outbox";
import type { SaveRunRequest } from "@app/shared";
import { createRunOutbox, runSender, type RunOutbox, type RunOutboxView } from "./runQueue";

/** While a run waits, it is sent again this often, besides on opening and coming back to the app. */
export const RUN_SEND_AGAIN_MS = 15_000;

const RunOutboxContext = createContext<RunOutbox | null>(null);

/** Each person's outbox while it is open, so a run kept for them is added to it, never written beside it. */
const openOutboxes = new Map<string, RunOutbox>();

/** Adds a run to `userId`'s saved runs on this phone: to their open outbox, or, with them not signed in, to their file
 *  (37o, round one H3: a run must reach its own person, whoever is signed in now). True once it is written. A run their own
 *  Save has already put there stays as they saved it, with how it felt and the note (21o's review, L6): it is only written
 *  again, so that it is known to be kept. */
export function keepRunFor(userId: string, store: (userId: string) => TextStore): (run: SaveRunRequest) => Promise<boolean> {
  return async (run) => {
    const outbox = openOutboxes.get(userId) ?? createRunOutbox(store(userId), () => Promise.resolve({ kind: "later" }));
    await outbox.start();
    const { waiting, saved } = outbox.view();
    if (saved.some((r) => r.id === run.runId)) return true;
    return outbox.add(waiting.find((r) => r.runId === run.runId) ?? run);
  };
}

/** The signed-in person's saved runs not yet on the server, sent from the moment the tabs open,
 *  whichever page is on screen. Made again for each person, and stopped when they leave. */
export function RunOutboxProvider({ store, children }: { store: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [outbox, setOutbox] = useState<RunOutbox | null>(null);

  useEffect(() => {
    if (me === null) return undefined;
    const made = createRunOutbox(store(me), runSender(session, me));
    openOutboxes.set(me, made);
    setOutbox(made);
    const go = () => {
      void made.start().then(() => made.send(), () => undefined);
    };
    go();
    const timer = setInterval(() => {
      if (made.view().waiting.length > 0 || made.view().unsaved) go();
    }, RUN_SEND_AGAIN_MS);
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") go();
    });
    return () => {
      if (openOutboxes.get(me) === made) openOutboxes.delete(me);
      made.stop();
      clearInterval(timer);
      heard.remove();
    };
  }, [me, session, store]);

  return <RunOutboxContext.Provider value={outbox}>{children}</RunOutboxContext.Provider>;
}

const EMPTY: RunOutboxView = { waiting: [], failing: [], saved: [], deleted: [], refused: [], sent: 0, unsaved: false, ready: false };
const noListen = () => () => undefined;

/** The outbox and what it holds now; null until the person's file is open. */
export function useRunOutbox(): { outbox: RunOutbox | null; view: RunOutboxView } {
  const outbox = useContext(RunOutboxContext);
  const view = useSyncExternalStore(outbox?.subscribe ?? noListen, () => outbox?.view() ?? EMPTY);
  return { outbox, view };
}
