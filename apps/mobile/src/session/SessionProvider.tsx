import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { Server } from "./calls";
import type { AskApple } from "./apple";
import type { AskGoogle } from "./google";
import { phoneDeviceKey, phoneOwedStore } from "./keyStore";
import { createSession, type KeyStore, type Session, type SessionState, type ThisInstall } from "./session";

const SessionContext = createContext<{ session: Session; state: SessionState } | null>(null);

/** Who is signed in on this phone, for every screen under it. */
export function SessionProvider({
  server,
  store,
  owedStore = phoneOwedStore,
  deviceKey = phoneDeviceKey,
  google,
  apple,
  install,
  wait,
  children,
}: {
  server: Server;
  store: KeyStore;
  /** Where a Sign out the server has not heard yet is kept; the phone's own key store unless a test gives one. */
  owedStore?: KeyStore;
  /** The phone's own key (12f); the phone's own key store unless a test gives one. */
  deviceKey?: () => Promise<string | null>;
  google: AskGoogle;
  /** Apple's own box (41k-i); none: Apple's sign-in is broken on this phone. */
  apple?: AskApple | undefined;
  /** Whether this install has been marked as opened (41k-i); none: always. */
  install?: ThisInstall | undefined;
  /** A test's stand-in for the pause between two tries of a refresh. */
  wait?: ((ms: number) => Promise<void>) | undefined;
  children: ReactNode;
}) {
  const [state, setState] = useState<SessionState>({ kind: "starting" });
  const session = useMemo(
    () =>
      createSession({
        server,
        store,
        owedStore,
        google,
        deviceKey,
        onChange: setState,
        ...(apple === undefined ? {} : { apple }),
        ...(install === undefined ? {} : { install }),
        ...(wait === undefined ? {} : { wait }),
      }),
    [server, store, owedStore, google, apple, install, deviceKey, wait],
  );

  useEffect(() => {
    void session.start();
    // Coming back to the app is when an older phone learns it was signed out.
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void session.refreshIfDue();
        void session.tellOwedSignOut();
      }
    });
    return () => {
      heard.remove();
    };
  }, [session]);

  const value = useMemo(() => ({ session, state }), [session, state]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): { session: Session; state: SessionState } {
  const value = useContext(SessionContext);
  if (value === null) throw new Error("useSession needs a SessionProvider above it");
  return value;
}
