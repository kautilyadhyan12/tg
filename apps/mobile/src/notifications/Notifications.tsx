import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { pushTokenResponseSchema } from "@app/shared";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { useSetupComing } from "../screens/setupFirst";
import { Txt } from "../look/Txt";
import { payAwayPlace } from "../screens/gym/payAway";
import { CopyContext } from "../screens/ThisCopy";
import { useSession } from "../session/SessionProvider";
import {
  ASK_AGAIN_MS,
  askNotifications,
  keepNotNow,
  notificationsAllowed,
  onTapped as onNotificationTapped,
  onNewAddress,
  phoneAddress,
  saidNotNowAt,
  startNotifications,
  type GymTapped,
  type NotificationsAllowed,
  type PhoneAddress,
  type Tapped,
} from "./phone";

// A gym's messages as phone notifications (ROADMAP Stage 5 item 18b-i). Once the tabs show, the app
// says why before the phone asks, and once allowed it gives the server this phone's address for the
// person signed in, each time the app opens and whenever Firebase or Apple changes it (an iPhone's, 41j-ii). Drawn under
// the sign-in's own key, so somebody else signing in starts it again and the address moves to them.
// A tap on a gym's notification asks for that gym's Inbox, or for the class or event it is about
// (`useTapAsked`); a training reminder's tap opens Workout or Food (19e-i). Settings reads whether Android lets the app show them, and turns them on (19d:
// `usePhoneAllows`).

interface Asked {
  /** What a tapped notification asked for, until the Gym tab has opened it. */
  tapAsked: GymTapped | null;
  tapOpened: () => void;
}

const AskedContext = createContext<Asked>({ tapAsked: null, tapOpened: () => undefined });
export const useTapAsked = () => useContext(AskedContext);

interface PhoneAllows {
  /** Whether the phone lets the app show notifications; null until read. */
  allowed: NotificationsAllowed | null;
  /** Reads it again (back from the phone's settings); allowed, the server is given this phone's address. */
  readAgain: () => Promise<void>;
  /** The phone's own question, then reads it again. */
  turnOn: () => Promise<void>;
}

const AllowsContext = createContext<PhoneAllows>({ allowed: null, readAgain: () => Promise.resolve(), turnOn: () => Promise.resolve() });
export const usePhoneAllows = () => useContext(AllowsContext);

export const NOTIFICATIONS_ASK = {
  title: "Turn on notifications?",
  line: "Get your reminders and messages, even when the app is closed.",
} as const;

export function NotificationsProvider({ children, onTapped }: { children: ReactNode; onTapped?: (tapped: Tapped | GymTapped) => void }) {
  const { session, state } = useSession();
  const { extra } = useContext(CopyContext);
  const userId = state.kind === "in" ? state.user.id : null;
  const [asking, setAsking] = useState(false);
  const [tapAsked, setTapAsked] = useState<GymTapped | null>(null);
  const [allowed, setAllowed] = useState<NotificationsAllowed | null>(null);
  // Not over the look or setup (14d): asked once setup is finished.
  const setupComing = useSetupComing();
  // The last answer read, so the address is given only when notifications have just been allowed.
  const lastAllowed = useRef<NotificationsAllowed | null>(null);

  const give = useCallback(
    async (known?: PhoneAddress) => {
      const address = known ?? (await phoneAddress(extra));
      if (address === null) return;
      await session.signedIn({ method: "PUT", path: "/v1/push-tokens", body: { token: address.token, platform: address.platform } }, pushTokenResponseSchema);
    },
    [session, extra],
  );

  useEffect(() => {
    startNotifications(userId);
    const run = { live: true };
    // Read through a call: the tabs may have closed during a wait.
    const live = () => run.live;
    void (async () => {
      const allowed = await notificationsAllowed();
      if (!live()) return;
      lastAllowed.current = allowed;
      setAllowed(allowed);
      if (allowed === "yes") {
        await give();
        return;
      }
      if (allowed !== "ask") return;
      const notNow = await saidNotNowAt();
      if (live() && (notNow === null || Date.now() - notNow >= ASK_AGAIN_MS)) setAsking(true);
    })();
    const offAddress = onNewAddress(extra, (address) => void give(address));
    const offTap = onNotificationTapped(userId, (tapped) => {
      if (!live()) return;
      // Payment received opens that place's My membership, where its receipt is; a line bought, its Buy on that purchase,
      // where Show my pass is (20h).
      if (tapped.kind === "payment") setTapAsked(tapped.bought ? { kind: "buy", gymId: tapped.gymId, purchaseId: tapped.paymentId } : { kind: "membership", gymId: tapped.gymId });
      else if (tapped.kind !== "training" && tapped.kind !== "progress") setTapAsked(tapped);
      onTapped?.(tapped);
    });
    return () => {
      run.live = false;
      offAddress();
      offTap();
    };
  }, [give, onTapped, extra, userId]);

  const notNow = () => {
    setAsking(false);
    void keepNotNow(Date.now());
  };
  const readAgain = useCallback(async () => {
    const now = await notificationsAllowed();
    const was = lastAllowed.current;
    lastAllowed.current = now;
    setAllowed(now);
    if (now === "yes" && was !== "yes") await give();
  }, [give]);
  const allow = async () => {
    setAsking(false);
    await askNotifications();
    await readAgain();
  };
  const turnOn = useCallback(async () => {
    await askNotifications();
    await readAgain();
  }, [readAgain]);
  // Android closed the app behind Square's payment page (20f): it opens that place's My membership, where the page is ended;
  // or its Buy, where a line was being bought (20g).
  useEffect(() => {
    if (userId === null) return;
    const run = { live: true };
    void (async () => {
      const kept = await payAwayPlace(userId);
      if (!run.live || kept === null) return;
      const ask: GymTapped = kept.purchaseId === null ? { kind: "membership", gymId: kept.gymId } : { kind: "buy", gymId: kept.gymId, purchaseId: kept.purchaseId };
      setTapAsked(ask);
      onTapped?.(ask);
    })();
    return () => {
      run.live = false;
    };
  }, [userId, onTapped]);

  const tapOpened = useCallback(() => {
    setTapAsked(null);
  }, []);

  return (
    <AskedContext.Provider value={{ tapAsked, tapOpened }}>
      <AllowsContext.Provider value={{ allowed, readAgain, turnOn }}>{children}</AllowsContext.Provider>
      <Sheet open={asking && !setupComing} title={NOTIFICATIONS_ASK.title} onClose={notNow}>
        <Txt kind="body">{NOTIFICATIONS_ASK.line}</Txt>
        <View style={styles.two}>
          <Button label="Not now" kind="plain" style={styles.half} onPress={notNow} />
          <Button label="Continue" icon="bell" style={styles.half} onPress={() => void allow()} />
        </View>
      </Sheet>
    </AskedContext.Provider>
  );
}

const styles = StyleSheet.create({
  two: { flexDirection: "row", gap: 10, marginTop: 16 },
  half: { flex: 1 },
});
