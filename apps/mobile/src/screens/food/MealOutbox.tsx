import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import { useSession } from "../../session/SessionProvider";
import { mealSender } from "./mealSender";
import { createOutbox, type Outbox, type OutboxView, type TextStore } from "./outbox";

/** While something waits, it is sent again this often, besides on opening and coming back to the app. */
export const SEND_AGAIN_MS = 15_000;

const OutboxContext = createContext<Outbox | null>(null);

/** The signed-in person's waiting meals, sent from the moment the tabs open, whichever tab is on
 *  screen. Made again for each person (the tabs are), and stopped when they leave. */
export function MealOutboxProvider({ store, children }: { store: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [outbox, setOutbox] = useState<Outbox | null>(null);

  useEffect(() => {
    if (me === null) return undefined;
    const made = createOutbox(store(me), mealSender(session));
    setOutbox(made);
    const go = () => {
      void made.send();
    };
    // A file that could not be read is read again, never written over.
    let ready = false;
    const begin = () => {
      void made.start().then(() => {
        ready = true;
        go();
      }, () => undefined);
    };
    begin();
    const timer = setInterval(() => {
      if (!ready) begin();
      else if (made.view().waiting.length > 0 || made.view().removing.size > 0 || made.view().changing.size > 0) go();
    }, SEND_AGAIN_MS);
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") go();
    });
    return () => {
      made.stop();
      clearInterval(timer);
      heard.remove();
    };
  }, [me, session, store]);

  return <OutboxContext.Provider value={outbox}>{children}</OutboxContext.Provider>;
}

const EMPTY: OutboxView = { waiting: [], landed: [], removing: new Set(), since: () => ({ landed: [], removing: new Set(), unseen: 0 }), changing: new Map(), refused: [], sent: 0, unsaved: false };
const noListen = () => () => undefined;

/** The outbox and what it holds now; null until the person's file is open. */
export function useMealOutbox(): { outbox: Outbox | null; view: OutboxView } {
  const outbox = useContext(OutboxContext);
  const view = useSyncExternalStore(outbox?.subscribe ?? noListen, () => outbox?.view() ?? EMPTY);
  return { outbox, view };
}
