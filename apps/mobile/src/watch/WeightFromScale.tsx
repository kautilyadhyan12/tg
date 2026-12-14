// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 item 40c), on the phone: the signed-in person's
// weighings read whenever the app comes back and when Progress opens; and Body's one line about it, at the foot of Body
// Measurements: Set up where the person has not set up Google Health Connect (the one Set up box shared with the Steps
// box, Runs from a watch and Settings), Allow where weight is not allowed (its own place, Kd's ruling of 2026-12-04), and
// nothing once weight comes in: each weigh-in then says the app it came from. On an iPhone, through Apple Health (41f-ii),
// said by its own name; Apple never says whether KWAZO may read Weight, so its Set up or Allow says where to check.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { othersWatchedHere, weightFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { useSession } from "../session/SessionProvider";
import { SetUpStep, useHealthLink } from "./HealthConnectSetUp";
import { healthStoreName } from "./healthName";
import { healthNative } from "./healthNative";
import { BODY_LOOK_AGAIN_MS, createWeighIns, weighInsSender, type WeighIns, type WeightView } from "./weightSync";

const WeighInsContext = createContext<WeighIns | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's weighings are never read for
 *  another. */
export function WeighInsProvider({ store = weightFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link } = useHealthLink();
  const [weighIns, setWeighIns] = useState<WeighIns | null>(null);

  useEffect(() => {
    if (me === null || link === null) return undefined;
    const made = createWeighIns({
      userId: me,
      native: healthNative,
      store: store(me),
      send: weighInsSender(session, me),
      link,
      othersHere: () => othersWatchedHere(me),
    });
    setWeighIns(made);
    void made.start();
    // Back from Health Connect, Google Play or the scale: where weight stands now, then the weighings.
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void made.recheck().then(() => made.read(false));
    });
    return () => {
      made.stop();
      heard.remove();
      setWeighIns((was) => (was === made ? null : was));
    };
  }, [me, session, store, link]);

  return <WeighInsContext.Provider value={weighIns}>{children}</WeighInsContext.Provider>;
}

const LOADING: WeightView = { phase: "loading", added: 0, othersHere: false, unsure: false };
const noListen = () => () => undefined;

/** The person's weighings from a smart scale and where they stand now. */
export function useWeighIns(): { weighIns: WeighIns | null; view: WeightView } {
  const weighIns = useContext(WeighInsContext);
  const view = useSyncExternalStore(weighIns?.subscribe ?? noListen, () => weighIns?.view() ?? LOADING);
  return { weighIns, view };
}

/** Body's line about a smart scale. Shown, it reads the weighings again (at most every minute): somebody who has just
 *  stepped off the scale opens Progress to see it. */
export function ScaleLine() {
  const { weighIns, view } = useWeighIns();
  const { link } = useHealthLink();
  const [setUp, setSetUp] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Android said no to Allow's box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  /** Set up or allowed here: said in this same place, once weight comes in. */
  const [done, setDone] = useState(false);
  const HC = healthStoreName();

  useEffect(() => {
    void weighIns?.read(false, BODY_LOOK_AGAIN_MS);
  }, [weighIns]);

  const allow = () => {
    if (weighIns === null) return;
    setBusy(true);
    void weighIns.allow().then((answer) => {
      setBusy(false);
      setRefused(answer === "refused");
      setDone(answer === "on");
    });
  };
  const close = () => {
    setSetUp(false);
  };

  let line: ReactNode = null;
  if (view.phase === "on" && done) {
    line = (
      <>
        <Txt kind="small" colour="goodText" style={styles.grow}>Weigh-ins from your smart scale now come in each time you open KWAZO.</Txt>
        {Platform.OS === "ios" ? (
          // Apple never says whether Weight was switched on in its box: where to check, in the same place (as runs, 41f-i).
          <>
            <Txt kind="small" colour="textSoft" style={styles.whole}>{`None coming in? Check that KWAZO is allowed to read Weight in ${HC}.`}</Txt>
            <Button kind="link" label={`Open ${HC}`} onPress={() => { healthNative?.openSettings(); }} />
          </>
        ) : null}
      </>
    );
  } else if (view.phase === "update") {
    line = (
      <>
        <Txt kind="small" style={styles.grow}>{`To add weigh-ins from a smart scale, update ${HC}.`}</Txt>
        <Button kind="link" label="Update" say={`Update ${HC}`} onPress={() => { healthNative?.openStore(); }} />
      </>
    );
  } else if (view.phase === "off") {
    line = (
      <>
        <Txt kind="small" style={styles.grow}>Add weigh-ins from your smart scale.</Txt>
        {/* Google asks apps never to offer "Connect" to Health Connect itself, and to say "Set up". */}
        <Button label="Set up" say="Set up weigh-ins from a smart scale" small onPress={() => { setSetUp(true); }} />
      </>
    );
  } else if ((view.phase === "blocked" || view.phase === "ask") && view.unsure) {
    // The phone could not say whether KWAZO may read weight: never said as not allowed (41f-ii's re-check).
    line = (
      <>
        <Txt kind="small" style={styles.grow}>{"Weigh-ins from your smart scale couldn't be checked."}</Txt>
        <Button kind="link" label="Try again" say="Check weigh-ins from a smart scale again" onPress={() => {
            if (weighIns !== null) void weighIns.recheck().then(() => weighIns.read(true));
          }}
        />
      </>
    );
  } else if (view.phase === "blocked" || view.phase === "ask") {
    line =
      link?.needsRestart() === true ? (
        // A Disconnect waits for KWAZO to close (Android takes the permissions back then): Allow would be undone.
        <Txt kind="small" style={styles.grow}>To allow weight, close KWAZO and open it again.</Txt>
      ) : view.phase === "ask" ? (
        // This person has not allowed weight themselves: never asked (set up before Set up covered weight), or Android
        // allows the app only through another account's yes on this phone. Asked here; where another account set it up,
        // the weight in Google Health Connect may be theirs, and Allow says so first, as Set up does.
        <>
          {view.othersHere ? (
            <Txt kind="small" colour="orange" style={styles.whole}>{`Another account on this phone has connected ${HC}, so the weight in it may be theirs.`}</Txt>
          ) : null}
          <Txt kind="small" style={styles.grow}>Add weigh-ins from your smart scale.</Txt>
          <Button label="Allow" say="Allow weigh-ins from a smart scale" small busy={busy} onPress={allow} />
        </>
      ) : (
        <>
          <Txt kind="small" colour="badText" style={styles.grow}>{`KWAZO isn't allowed to read your weight in ${HC}.`}</Txt>
          {refused ? (
            <Button kind="link" label="Open" say={`Open ${HC}`} onPress={() => { healthNative?.openSettings(); }} />
          ) : (
            <Button label="Allow" say="Allow weigh-ins from a smart scale" small busy={busy} onPress={allow} />
          )}
        </>
      );
  }

  return (
    <>
      {line === null ? null : (
        <View style={styles.line} testID="scale-line">
          {line}
        </View>
      )}
      <Sheet open={setUp} title={HC} onClose={close}>
        <SetUpStep
          othersHere={view.othersHere}
          onSetUp={async () => {
            const answer = weighIns === null ? "refused" : await weighIns.connect();
            if (answer !== "refused") close();
            setDone(answer === "on");
            return answer;
          }}
          onNotNow={close}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  grow: { flex: 1, minWidth: 160 },
  whole: { width: "100%" },
});
