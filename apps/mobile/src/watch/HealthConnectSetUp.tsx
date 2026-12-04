// One Set up for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04, `rulings/2026-12-03-40b.md`), on the
// phone: the signed-in person's set up (`healthLink.ts`), made again for each person who signs in; the Set up step and
// the Disconnect step that the Steps box, Runs from a watch and Settings share, so the three say one thing one way; and
// Settings' own line.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { HEALTH_CONNECT as HC } from "@app/shared";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { connectedIn, healthConnectFile, othersWatchedHere, watchFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { useSession } from "../session/SessionProvider";
import { createHealthLink, type HealthLink, type HealthLinkView } from "./healthLink";
import { healthNative } from "./healthNative";

const LinkContext = createContext<HealthLink | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's set up is never another's. */
export function HealthLinkProvider({ store = healthConnectFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [link, setLink] = useState<HealthLink | null>(null);

  useEffect(() => {
    if (me === null) return undefined;
    const made = createHealthLink({ userId: me, native: healthNative, store: store(me), before: () => connectedIn(watchFile(me)) });
    setLink(made);
    void made.start();
    return () => {
      made.stop();
      setLink((was) => (was === made ? null : was));
    };
  }, [me, store]);

  return <LinkContext.Provider value={link}>{children}</LinkContext.Provider>;
}

const LOADING: HealthLinkView = { connected: null };
const noListen = () => () => undefined;

/** The signed-in person's Health Connect set up; null while nobody is signed in. */
export function useHealthLink(): { link: HealthLink | null; view: HealthLinkView } {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const made = useContext(LinkContext);
  // Just after somebody else signs in, the last person's link is still here for a moment: never theirs to use.
  const link = made !== null && made.userId === me ? made : null;
  const view = useSyncExternalStore(link?.subscribe ?? noListen, () => link?.view() ?? LOADING);
  return { link, view };
}

/** Whether this phone counts steps through Health Connect (Android 14 and later): what Set up and Disconnect name. */
const phoneSteps = (): boolean => healthNative?.stepsStatus() === "available";
/** "runs and steps", or "runs" on a phone that cannot count steps. */
const kinds = (steps: boolean): string => (steps ? "runs and steps" : "runs");
const Kinds = (steps: boolean): string => (steps ? "Runs and steps" : "Runs");

/** The Set up step: what KWAZO will read, the watch's own sharing, another account's set up on this phone, and Set up,
 *  which opens Android's one box for everything (`onSetUp`: the Steps box's, the runs' or the link's own). "Not now"
 *  keeps and opens nothing. */
export function SetUpStep({ othersHere, onSetUp, onNotNow }: { othersHere: boolean; onSetUp: () => Promise<"on" | "blocked" | "refused">; onNotNow: () => void }) {
  const { link } = useHealthLink();
  const [busy, setBusy] = useState(false);
  /** Android said no to its box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const steps = phoneSteps();
  // Disconnected since KWAZO was opened: Android takes the permissions back when it closes, and would undo a Set up now.
  if (link?.needsRestart() === true) {
    return (
      <View style={styles.step} testID="health-connect-set-up">
        <Txt kind="body">To set up again, close KWAZO and open it again.</Txt>
        <Button kind="link" label="Done" style={styles.centred} onPress={onNotNow} />
      </View>
    );
  }
  return (
    <View style={styles.step} testID="health-connect-set-up">
      <Txt kind="body">
        {steps
          ? `Add your runs and daily steps to KWAZO from ${HC}, starting with the last 30 days. Using a watch? First turn on sharing in your watch's app.`
          : `Add the runs from your watch to KWAZO, starting with the last 30 days. First, turn on sharing with ${HC} in your watch's app.`}
      </Txt>
      {othersHere ? (
        <Txt kind="small" colour="orange">{`Another account on this phone has connected ${HC}, so the ${kinds(steps)} in it may be theirs.`}</Txt>
      ) : null}
      {refused ? (
        <Txt kind="small" colour="badText">{`To set up, allow ${steps ? "Exercise or Steps" : "Exercise"} in ${HC}.`}</Txt>
      ) : null}
      {/* Google asks apps never to offer "Connect" to Health Connect itself, and to say "Set up". */}
      <Button
        label={refused ? "Try again" : "Set up"}
        wide
        busy={busy}
        onPress={() => {
          setBusy(true);
          void onSetUp().then((answer) => {
            setBusy(false);
            setRefused(answer === "refused");
          });
        }}
      />
      {refused ? <Button kind="link" label={`Open ${HC}`} style={styles.centred} onPress={() => { healthNative?.openSettings(); }} /> : null}
      <Button kind="link" label="Not now" style={styles.centred} onPress={onNotNow} />
    </View>
  );
}

/** Disconnect, which asks first: KWAZO stops reading Health Connect for this person, runs and steps alike, since Android
 *  takes back every one of the app's permissions at once; then what happened, with Done. */
export function DisconnectStep({ othersHere, onKeep, onDone }: { othersHere: boolean; onKeep: () => void; onDone: () => void }) {
  const { link } = useHealthLink();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const steps = phoneSteps();
  if (done) {
    return (
      <View style={styles.step}>
        <Txt kind="body">{`Disconnected. ${Kinds(steps)} already saved stay in your account.`}</Txt>
        <Button kind="link" label="Done" style={styles.centred} onPress={onDone} />
      </View>
    );
  }
  return (
    <View style={styles.step}>
      <Txt kind="body">
        {othersHere
          ? `KWAZO will stop reading ${HC} for every account on this phone. ${Kinds(steps)} already saved stay in your account.`
          : `KWAZO will stop reading your ${kinds(steps)} from ${HC}. ${Kinds(steps)} already saved stay in your account.`}
      </Txt>
      <Button
        kind="danger"
        label="Disconnect"
        wide
        busy={busy}
        onPress={() => {
          if (link === null) return;
          setBusy(true);
          void link.disconnect().then(() => {
            setBusy(false);
            setDone(true);
          });
        }}
      />
      <Button kind="link" label="Keep connected" style={styles.centred} onPress={onKeep} />
    </View>
  );
}

/** Settings' line for Google Health Connect (Kd, 2026-12-04): where the person's set up stands, and Set up or Disconnect,
 *  each in a box from the bottom; the same set up as the Steps box's and Runs from a watch's. */
export function HealthConnectRow() {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link, view } = useHealthLink();
  const [open, setOpen] = useState<"setUp" | "disconnect" | "setUpDone" | null>(null);
  const [othersHere, setOthersHere] = useState(false);
  const status = healthNative?.status() ?? "none";
  const steps = phoneSteps();

  useEffect(() => {
    if (open !== null && me !== null) setOthersHere(othersWatchedHere(me));
  }, [open, me]);

  const words =
    healthNative === null || status === "none"
      ? Platform.OS === "ios"
        ? "Coming soon"
        : "Not on this phone"
      : status !== "available"
        ? `Needs ${HC}`
        : view.connected === null
          ? HC
          : view.connected
            ? "Connected"
            : "Not set up";
  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <View style={styles.row}>
        <View style={styles.rowWords}>
          <Txt kind="body">{Kinds(steps)}</Txt>
          <Txt kind="small" colour="textFaint" numberOfLines={2}>
            {words}
          </Txt>
        </View>
        {healthNative === null || status === "none" || view.connected === null ? null : status !== "available" ? (
          <Button kind="link" label="Update" say={`Update ${HC}`} onPress={() => { healthNative?.openStore(); }} />
        ) : view.connected ? (
          <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} onPress={() => { setOpen("disconnect"); }} />
        ) : (
          <Button kind="link" label="Set up" say={`Set up ${HC}`} onPress={() => { setOpen("setUp"); }} />
        )}
      </View>
      <Sheet open={open !== null} title={HC} onClose={close}>
        {open === "disconnect" ? (
          <DisconnectStep othersHere={othersHere} onKeep={close} onDone={close} />
        ) : open === "setUpDone" ? (
          <View style={styles.step}>
            <Txt kind="body">{`Set up. KWAZO adds your ${kinds(steps)} each time you open it.`}</Txt>
            <Button kind="link" label="Done" style={styles.centred} onPress={close} />
          </View>
        ) : (
          <SetUpStep
            othersHere={othersHere}
            onSetUp={async () => {
              const answer = link === null ? "refused" : await link.setUp();
              if (answer === "on") setOpen("setUpDone");
              return answer;
            }}
            onNotNow={close}
          />
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  step: { gap: 14 },
  centred: { alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowWords: { flex: 1 },
});
