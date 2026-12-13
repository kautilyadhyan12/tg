// One Set up for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04, `rulings/2026-12-03-40b.md`), on the
// phone: the signed-in person's set up (`healthLink.ts`), made again for each person who signs in; the Set up step and
// the Disconnect step that the Steps box, Runs from a watch, Body's smart scale line (40c) and Settings share, so they
// say one thing one way.
// Settings' own line is `HealthConnectRow.tsx`. On an iPhone it is Apple Health's (41f-i), said by its own name
// (`healthStoreName`), with Apple's own names for its switches; and since an iPhone app cannot take Apple's permission back,
// Disconnect there says where the person turns KWAZO off in Apple Health too.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Button } from "../look/Button";
import { Txt } from "../look/Txt";
import { connectedIn, healthConnectFile, watchFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { useSession } from "../session/SessionProvider";
import { createHealthLink, type HealthLink, type HealthLinkView } from "./healthLink";
import { healthStoreName } from "./healthName";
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
/** Whether this phone reads weight: every Android with Health Connect; an iPhone from 41f-ii. */
export const phoneWeight = (): boolean => healthNative?.weightStatus?.() !== "none";
/** "runs, workouts, steps and weight", or "runs, workouts and weight" on a phone that cannot count steps (weight since 40c,
 *  workouts since 40d: they come in with runs, under Android's one Exercise switch), "runs and workouts" on an iPhone until
 *  41f-ii. "Workouts", never "gym workouts": KWAZO is for every kind of fitness business, and a yoga studio's member never
 *  reads "gym" (round one's CI). */
export const kinds = (steps: boolean, weight = true): string => ["runs", "workouts", ...(steps ? ["steps"] : []), ...(weight ? ["weight"] : [])].reduce(listing);
export const Kinds = (steps: boolean, weight = true): string => {
  const said = kinds(steps, weight);
  return said.charAt(0).toUpperCase() + said.slice(1);
};
/** "a, b and c", one name at a time. */
function listing(said: string, next: string, i: number, all: readonly string[]): string {
  return i === all.length - 1 ? `${said} and ${next}` : `${said}, ${next}`;
}
/** The switches in the phone's own box that set up allows, as it names them: Android's Exercise, Steps and Weight;
 *  Apple's Workouts (41f-i), "or" between them. */
function switchNames(steps: boolean, weight: boolean): string {
  const names = [Platform.OS === "ios" ? "Workouts" : "Exercise", ...(steps ? ["Steps"] : []), ...(weight ? ["Weight"] : [])];
  return names.length === 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1) ?? ""}`;
}

/** The Set up step: what KWAZO will read, the watch's own sharing, another account's set up on this phone, and Set up,
 *  which opens Android's one box for everything (`onSetUp`: the Steps box's, the runs' or the link's own). "Not now"
 *  keeps and opens nothing. */
export function SetUpStep({ othersHere, onSetUp, onNotNow }: { othersHere: boolean; onSetUp: () => Promise<"on" | "blocked" | "refused">; onNotNow: () => void }) {
  const { link } = useHealthLink();
  const [busy, setBusy] = useState(false);
  /** Android said no to its box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const steps = phoneSteps();
  const weight = phoneWeight();
  const HC = healthStoreName();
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
          : weight
            ? `Add the runs and workouts from your watch and the weight from your smart scale to KWAZO, starting with the last 30 days. First, turn on sharing with ${HC} in their apps.`
            : `Add the runs and workouts from your watch to KWAZO, starting with the last 30 days. If your watch has its own app, first turn on sharing with ${HC} there.`}
      </Txt>
      {othersHere ? (
        <Txt kind="small" colour="orange">{`Another account on this phone has connected ${HC}, so the ${kinds(steps, weight)} in it may be theirs.`}</Txt>
      ) : null}
      {refused ? (
        <Txt kind="small" colour="badText">{`To set up, allow ${switchNames(steps, weight)} in ${HC}.`}</Txt>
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
 *  takes back every one of the app's permissions at once; then what happened, with Done. On an iPhone (41f-i) it stops for
 *  this person alone, and Apple keeps KWAZO's permission until the person turns it off in Apple Health: the box says so,
 *  with the button that opens it. */
export function DisconnectStep({ othersHere, onKeep, onDone }: { othersHere: boolean; onKeep: () => void; onDone: () => void }) {
  const { link } = useHealthLink();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const steps = phoneSteps();
  const weight = phoneWeight();
  const HC = healthStoreName();
  const iPhone = Platform.OS === "ios";
  if (done) {
    return (
      <View style={styles.step}>
        <Txt kind="body">{`Disconnected. ${Kinds(steps, weight)} already saved stay in your account.`}</Txt>
        {iPhone ? (
          <>
            <Txt kind="small">{`KWAZO stays allowed in ${HC} until you turn it off there.`}</Txt>
            <Button kind="link" label={`Open ${HC}`} style={styles.centred} onPress={() => { healthNative?.openSettings(); }} />
          </>
        ) : null}
        <Button kind="link" label="Done" style={styles.centred} onPress={onDone} />
      </View>
    );
  }
  return (
    <View style={styles.step}>
      <Txt kind="body">
        {othersHere && !iPhone
          ? `KWAZO will stop reading ${HC} for every account on this phone. ${Kinds(steps, weight)} already saved stay in your account.`
          : `KWAZO will stop reading your ${kinds(steps, weight)} from ${HC}. ${Kinds(steps, weight)} already saved stay in your account.`}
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
