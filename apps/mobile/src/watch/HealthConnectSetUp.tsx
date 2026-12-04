// One Set up for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04, `rulings/2026-12-03-40b.md`), on the
// phone: the signed-in person's set up (`healthLink.ts`), made again for each person who signs in; the Set up step and
// the Disconnect step that the Steps box, Runs from a watch, Body's smart scale line (40c) and Settings share, so they
// say one thing one way.
// Settings' own line is `HealthConnectRow.tsx`.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { HEALTH_CONNECT as HC } from "@app/shared";
import { Button } from "../look/Button";
import { Txt } from "../look/Txt";
import { connectedIn, healthConnectFile, watchFile } from "../screens/food/fileStore";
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

const LOADING: HealthLinkView = { connected: null, stepsAsked: true, weightAsked: true, weightAllowed: false };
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
export const phoneSteps = (): boolean => healthNative?.stepsStatus() === "available";
/** "runs, workouts, steps and weight", or "runs, workouts and weight" on a phone that cannot count steps (weight since 40c,
 *  workouts since 40d: they come in with runs, under Android's one Exercise switch). "Workouts", never "gym workouts":
 *  KWAZO is for every kind of fitness business, and a yoga studio's member never reads "gym" (round one's CI). */
export const kinds = (steps: boolean): string => (steps ? "runs, workouts, steps and weight" : "runs, workouts and weight");
export const Kinds = (steps: boolean): string => (steps ? "Runs, workouts, steps and weight" : "Runs, workouts and weight");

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
          ? `Add your runs, workouts, daily steps and weight to KWAZO from ${HC}, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.`
          : `Add the runs and workouts from your watch and the weight from your smart scale to KWAZO, starting with the last 30 days. First, turn on sharing with ${HC} in their apps.`}
      </Txt>
      {othersHere ? (
        <Txt kind="small" colour="orange">{`Another account on this phone has connected ${HC}, so the ${kinds(steps)} in it may be theirs.`}</Txt>
      ) : null}
      {refused ? (
        <Txt kind="small" colour="badText">{`To set up, allow ${steps ? "Exercise, Steps or Weight" : "Exercise or Weight"} in ${HC}.`}</Txt>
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

/** Disconnect, which asks first: KWAZO stops reading Health Connect for this person, runs, steps and weight alike, since Android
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

const styles = StyleSheet.create({
  step: { gap: 14 },
  centred: { alignSelf: "center" },
});
