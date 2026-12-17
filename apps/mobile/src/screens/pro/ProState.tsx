// What only KWAZO Pro has (ROADMAP Stage 5 21e-iii; Kd, rulings/2026-12-05-21e-plan.md): whether the person signed in
// has it, as the server says (`GET /v1/entitlements/me`), read as the app opens, when it comes back to the front, after a
// purchase or a restore, and whenever the server refuses something as KWAZO Pro's. A lock opens the KWAZO Pro page from
// here; a payment on its way is shared with Settings' Subscription part, so both say it until the server holds it. The same
// answer says how many of their last days a person's past is shown (21e-iv-a: the free plan's 7), for the lists to say so.
import { PRO_ONLY, proFeaturesMeSchema, shownHistoryDays, subscriptionViewSchema, type SubscriptionView } from "@app/shared";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { useSession } from "../../session/SessionProvider";
import { ProPage } from "./ProPage";

/** `unknown`: the server's answer could not be read. The page is then drawn as it always was, and the server's own
 *  refusal, if it comes, reads the answer again. */
export type ProNow = "loading" | "pro" | "free" | "unknown";

interface ProState {
  now: ProNow;
  /** How many of their last days the person's past is shown, as the server says (`history_days`, 21e-iv-a); null for
   *  every day, and while it is not known: nobody who pays is told of a limit. */
  pastDays: number | null;
  /** When those days begin, as the server counts them (`history_from`); null while not known or from a server that does
   *  not say, and for every day. */
  pastFrom: Date | null;
  /** When the phone last heard `pastFrom`: the days move on from there at each of the phone's midnights. */
  pastHeard: Date | null;
  /** Read again: after a purchase, a restore or a check. */
  again: () => void;
  /** Opens the KWAZO Pro page, over whatever is on screen. */
  open: () => void;
  /** Paid on this phone, and the server does not hold it yet. */
  waiting: boolean;
  setWaiting: (waiting: boolean) => void;
}

const NOBODY: ProState = { now: "unknown", pastDays: null, pastFrom: null, pastHeard: null, again: () => undefined, open: () => undefined, waiting: false, setWaiting: () => undefined };
const ProContext = createContext<ProState>(NOBODY);

export const useProState = (): ProState => useContext(ProContext);

/** The server refused something as KWAZO Pro's: every ProState reads the person's plan again. */
const refusedListeners = new Set<() => void>();
export function proRefused(): void {
  for (const listener of refusedListeners) listener();
}
export const isProRefusal = (answer: { kind: string; status?: number; error?: string }): boolean =>
  answer.kind === "refused" && answer.status === 403 && answer.error === PRO_ONLY.error;

export function ProStateProvider({ children }: { children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [now, setNow] = useState<ProNow>("loading");
  const [pastDays, setPastDays] = useState<number | null>(null);
  const [pastFrom, setPastFrom] = useState<Date | null>(null);
  const [pastHeard, setPastHeard] = useState<Date | null>(null);
  const [tries, setTries] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [page, setPage] = useState(false);
  const [view, setView] = useState<SubscriptionView | null>(null);
  // Each read is numbered: an answer older than one already drawn is dropped.
  const sent = useRef(0);
  const shown = useRef(0);

  useEffect(() => {
    if (me === null) return;
    const run = { live: true };
    const read = () => {
      sent.current += 1;
      const mine = sent.current;
      void session.signedIn({ method: "GET", path: "/v1/entitlements/me" }, proFeaturesMeSchema).then((answer) => {
        const signedIn = session.state();
        if (!run.live || mine < shown.current || signedIn.kind !== "in" || signedIn.user.id !== me) return;
        shown.current = mine;
        // A server from before 21e-iii does not say: not known, never "free" (its review, H2).
        const says = answer.kind === "ok" ? answer.data.entitlements.pro_features : undefined;
        if (says !== undefined) setNow(says ? "pro" : "free");
        else setNow((was) => (was === "loading" ? "unknown" : was));
        const days = answer.kind === "ok" ? answer.data.entitlements.history_days : undefined;
        if (days !== undefined) {
          setPastDays(shownHistoryDays(days));
          const from = answer.kind === "ok" ? answer.data.history_from : undefined;
          setPastFrom(typeof from === "string" ? new Date(from) : null);
          setPastHeard(new Date());
        }
      });
    };
    read();
    const back = AppState.addEventListener("change", (appState) => {
      if (appState === "active") read();
    });
    refusedListeners.add(read);
    return () => {
      run.live = false;
      back.remove();
      refusedListeners.delete(read);
    };
  }, [session, me, tries]);

  useEffect(() => {
    if (now === "pro") setWaiting(false);
  }, [now]);

  // Somebody else signed in: not known until the server says, never the last person's limit.
  useEffect(() => {
    setPastDays(null);
    setPastFrom(null);
    setPastHeard(null);
  }, [me]);

  const again = useCallback(() => {
    setTries((n) => n + 1);
  }, []);
  const open = useCallback(() => {
    setView(null);
    setPage(true);
    void session.signedIn({ method: "GET", path: "/v1/subscription" }, subscriptionViewSchema).then((answer) => {
      if (answer.kind === "ok") setView(answer.data);
    });
  }, [session]);
  const value = useMemo(
    () => ({ now, pastDays, pastFrom, pastHeard, again, open, waiting, setWaiting }),
    [now, pastDays, pastFrom, pastHeard, again, open, waiting],
  );
  return (
    <ProContext.Provider value={value}>
      {children}
      <ProPage
        open={page}
        view={view}
        onClose={() => { setPage(false); }}
        onChanged={(changed) => {
          setView(changed);
          again();
        }}
        waiting={waiting}
        onWaiting={setWaiting}
      />
    </ProContext.Provider>
  );
}
