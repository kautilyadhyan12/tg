import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import type { Shape } from "../../session/calls";
import { useSession } from "../../session/SessionProvider";
import { isProRefusal, proRefused } from "../pro/ProState";

/** One read of the person's own numbers. `failed` only when nothing was ever read: a read again that
 *  fails keeps what the screen already shows. */
export type Read<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "failed" };

/** A signed-in GET, read when the page opens, each time its tab is opened again, when the app comes
 *  back to the front while the page is on screen, and when `fresh` moves (the person's time zone was
 *  saved). Its answer is drawn only for the person who asked, and only while the page is there: a
 *  reply that comes after a sign-out, or after somebody else signs in, is dropped. A read asked for
 *  while one is away goes once that one is back, so a later change is never missed. */
export function useRead<T>(
  path: string,
  shape: Shape<T>,
  fresh = 0,
  /** True: not read at all, and the read stays loading (what only KWAZO Pro has, for a free person: 21e-iii). */
  off = false,
): { read: Read<T>; again: () => void; begun: () => number; shownFrom: number; failedFrom: number; shownRead: number } {
  const { session, state } = useSession();
  // The tab the page lies in; none for a page opened over the workout's own screen, which lies over the tabs (Progress from Add your
  // weight, an exercise's page from its form report: 65i-c). Such a page is in front while it is there. The package's own
  // `useNavigation` and `useFocusEffect` stop the app where there is no tab.
  const tab = useContext(NavigationContext) ?? null;
  const me = state.kind === "in" ? state.user.id : null;
  const [read, setRead] = useState<Read<T>>({ kind: "loading" });
  const alive = useRef(true);
  const away = useRef(false);
  const wanted = useRef(false);
  // Each read sent is numbered; `shownFrom` is the number of the read the page shows, so a page can
  // tell a read begun after something it did from one already on its way.
  const sent = useRef(0);
  const [shownFrom, setShownFrom] = useState(0);
  // The same read's number among every page's (`session.readNumber`), for what the phone keeps of it.
  const [shownRead, setShownRead] = useState(0);
  // The number of the newest read that failed: a page waiting on a read begun after something it did
  // can tell that read came back with nothing, and say so, rather than wait for good.
  const [failedFrom, setFailedFrom] = useState(0);

  const again = useCallback(() => {
    if (me === null || off) return;
    if (away.current) {
      wanted.current = true;
      return;
    }
    away.current = true;
    sent.current += 1;
    const mine = sent.current;
    const number = session.readNumber();
    void session.signedIn({ method: "GET", path }, shape).then((answer) => {
      away.current = false;
      if (!alive.current) return;
      const now = session.state();
      if (now.kind !== "in" || now.user.id !== me) return;
      if (answer.kind === "ok") {
        setRead({ kind: "ok", data: answer.data });
        setShownFrom(mine);
        setShownRead(number);
      }
      else {
        setRead((before) => (before.kind === "ok" ? before : { kind: "failed" }));
        setFailedFrom(mine);
        // KWAZO Pro's, and the person no longer has it: the page's lock comes from reading their plan again.
        if (isProRefusal(answer)) proRefused();
      }
      if (wanted.current) {
        wanted.current = false;
        again();
      }
    });
  }, [session, me, path, shape, off]);

  useEffect(() => {
    if (fresh > 0) again();
  }, [fresh, again]);

  useEffect(() => {
    alive.current = true;
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active" && (tab === null || tab.isFocused())) again();
    });
    return () => {
      alive.current = false;
      heard.remove();
    };
  }, [again, tab]);

  // Once as the page opens in front, and once each time its tab is opened again.
  useEffect(() => {
    if (tab === null) {
      again();
      return undefined;
    }
    let front = tab.isFocused();
    if (front) again();
    const opened = tab.addListener("focus", () => {
      if (!front) again();
      front = true;
    });
    const left = tab.addListener("blur", () => {
      front = false;
    });
    return () => {
      opened();
      left();
    };
  }, [again, tab]);

  const begun = useCallback(() => sent.current, []);
  return { read, again, begun, shownFrom, failedFrom, shownRead };
}
