// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a), on the phone: the signed-in person's runs from
// their watch's app brought in whenever the app opens or comes back, whichever page is on screen; the row on the
// Running page; and its box, which connects, says what came in and what did not, and disconnects.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform, ScrollView, StyleSheet, View } from "react-native";
import { HEALTH_CONNECT as HC } from "@app/shared";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { legalUrl } from "../screens/legalLinks";
import { connectedIn, othersWatchedHere, stepsFile, watchFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { runTimeZone } from "../screens/running/recorder";
import { runName, runWhen } from "../screens/running/runWords";
import { CopyContext } from "../screens/ThisCopy";
import { phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import { healthNative } from "./healthNative";
import { appRunSender, createWatchRuns, mapSender, type WatchRuns, type WatchView } from "./watchSync";

const WatchContext = createContext<WatchRuns | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's runs are never read for another. */
export function WatchRunsProvider({ store = watchFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const [watch, setWatch] = useState<WatchRuns | null>(null);

  useEffect(() => {
    if (me === null) return undefined;
    const made = createWatchRuns({
      userId: me,
      native: healthNative,
      store: store(me),
      send: appRunSender(session, me),
      sendMap: mapSender(session, me),
      nameByHour: runName,
      timeZone: () => runTimeZone(phoneTimeZone()),
      othersHere: () => othersWatchedHere(me),
      alsoUsed: () => connectedIn(stepsFile(me)),
    });
    setWatch(made);
    void made.start().then(() => made.bring(false));
    // Back from Health Connect, Google Play or the watch's own app: where it stands now, then any new runs.
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void made.recheck().then(() => made.bring(false));
    });
    return () => {
      made.stop();
      heard.remove();
      setWatch((was) => (was === made ? null : was));
    };
  }, [me, session, store]);

  // Health Connect's "Read privacy policy" link opens this copy's Privacy Policy.
  useEffect(() => {
    const url = legalUrl(webUrl, "privacy");
    if (url !== null && healthNative !== null) healthNative.setPrivacyUrl(url);
  }, [webUrl]);

  return <WatchContext.Provider value={watch}>{children}</WatchContext.Provider>;
}

const LOADING: WatchView = { phase: "loading", bringing: false, added: 0, last: null, notBrought: [], stopped: false, othersHere: false, mapped: 0, maps: [], alsoUsed: false };
const noListen = () => () => undefined;

/** The person's runs from a watch and where they stand now; `view.added` grows each time runs came in. */
export function useWatchRuns(): { watch: WatchRuns | null; view: WatchView } {
  const watch = useContext(WatchContext);
  const view = useSyncExternalStore(watch?.subscribe ?? noListen, () => watch?.view() ?? LOADING);
  return { watch, view };
}

/** Grows each time runs from a watch came in, or one of them got its map (40a-ii: the route's distance, pace and calories
 *  take the place of its app's): everything read from the person's runs is read again. */
export const watchRunsChanged = (view: WatchView): number => view.added + view.mapped;

/** "3 runs added." */
export const addedWords = (added: number): string => (added === 0 ? "No new runs." : added === 1 ? "1 run added." : `${String(added)} runs added.`);

/** What the row says under its name. */
function rowWords(view: WatchView): string {
  switch (view.phase) {
    case "loading":
      return HC;
    case "none":
      return Platform.OS === "ios" ? "Coming soon" : "Not on this phone";
    case "update":
      return `Needs ${HC}`;
    case "off":
      return "Not connected";
    case "blocked":
      return `Not allowed in ${HC}`;
    case "on":
      return view.bringing ? "Checking for runs…" : "Connected";
  }
}

/** The row on the Running page: where the person's runs from a watch stand, and the button to their box. */
export function WatchRunsRow({ onOpen }: { onOpen: () => void }) {
  const { view } = useWatchRuns();
  const connected = view.phase === "on" || view.phase === "blocked";
  return (
    <>
      <View style={styles.rowWords}>
        <Txt kind="body">Runs from a watch</Txt>
        <Txt kind="small" colour={view.phase === "blocked" ? "badText" : "textFaint"} numberOfLines={2}>
          {rowWords(view)}
        </Txt>
      </View>
      {view.phase === "none" || view.phase === "loading" ? null : (
        <Button kind="link" label={connected ? "Manage" : "Connect"} say={connected ? "Manage runs from a watch" : "Connect a watch"} onPress={onOpen} />
      )}
    </>
  );
}

type Step = { kind: "main" } | { kind: "disconnect" } | { kind: "disconnected" };

/** The box: connect, see what came in and what did not, check now, or disconnect. */
export function WatchRunsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { watch, view } = useWatchRuns();
  const [step, setStep] = useState<Step>({ kind: "main" });
  /** What the last press came to, said where it was pressed. */
  const [said, setSaid] = useState<string | null>(null);
  /** Android said no to the box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep({ kind: "main" });
    setSaid(null);
    setRefused(false);
  }, [open]);

  const connect = () => {
    if (watch === null) return;
    setBusy(true);
    setSaid(null);
    void watch.connect().then((answer) => {
      setBusy(false);
      if (answer === "refused") {
        setRefused(true);
        return;
      }
      setRefused(false);
      const last = watch.view().last;
      setSaid(watch.view().stopped ? "Connected. Some runs couldn't be added yet. KWAZO will try again next time you open the app." : `Connected. ${addedWords(last?.added ?? 0)}`);
    });
  };
  const checkNow = () => {
    if (watch === null) return;
    setSaid(null);
    void watch.bring(true).then((added) => {
      if (added === null) return;
      setSaid(watch.view().stopped ? "Couldn't check every run. KWAZO will try again next time you open the app." : addedWords(added));
    });
  };
  const openSettings = () => {
    healthNative?.openSettings();
  };

  return (
    <Sheet open={open} title="Runs from a watch" onClose={onClose}>
      {step.kind === "disconnect" ? (
        <View style={styles.step}>
          <Txt kind="body">
            {view.othersHere && !view.alsoUsed
              ? `KWAZO will stop adding runs from ${HC} for every account on this phone. Runs already added stay in Your runs.`
              : `KWAZO will stop adding runs from ${HC}. Runs already added stay in Your runs.`}
          </Txt>
          <Button
            kind="danger"
            label="Disconnect"
            wide
            busy={busy}
            onPress={() => {
              if (watch === null) return;
              setBusy(true);
              void watch.disconnect().then(() => {
                setBusy(false);
                setStep({ kind: "disconnected" });
              });
            }}
          />
          <Button kind="link" label="Keep connected" style={styles.centred} onPress={() => { setStep({ kind: "main" }); }} />
        </View>
      ) : step.kind === "disconnected" ? (
        <View style={styles.step}>
          <Txt kind="body">Disconnected. Runs already added stay in Your runs.</Txt>
          <Button kind="link" label="Done" style={styles.centred} onPress={onClose} />
        </View>
      ) : view.phase === "loading" ? (
        <Txt kind="small">Loading…</Txt>
      ) : view.phase === "none" ? (
        <Txt kind="body">{Platform.OS === "ios" ? "Coming soon." : `This phone can't use ${HC}. It needs Android 9 or later.`}</Txt>
      ) : view.phase === "update" ? (
        <View style={styles.step}>
          <Txt kind="body">{`Runs from your watch reach KWAZO through ${HC}. Get it from Google Play, then come back here.`}</Txt>
          <Button label={`Get ${HC}`} wide onPress={() => { healthNative?.openStore(); }} />
        </View>
      ) : view.phase === "off" ? (
        <View style={styles.step}>
          <Txt kind="body">{`Add the runs from your watch to KWAZO, starting with the last 30 days. First, turn on sharing with ${HC} in your watch's app.`}</Txt>
          {view.othersHere ? (
            <Txt kind="small" colour="orange">
              {`Another account on this phone has connected ${HC}, so the runs in it may be theirs.`}
            </Txt>
          ) : null}
          {refused ? (
            <Txt kind="small" colour="badText">
              To add your runs, allow Exercise in Google Health Connect.
            </Txt>
          ) : null}
          {/* Google asks apps never to offer "Connect" to Health Connect itself, and to say "Set up". */}
          <Button label={refused ? "Try again" : "Set up"} wide busy={busy} onPress={connect} />
          {refused ? <Button kind="link" label={`Open ${HC}`} style={styles.centred} onPress={openSettings} /> : null}
        </View>
      ) : view.phase === "blocked" ? (
        <View style={styles.step}>
          <Txt kind="body" colour="badText">
            {`KWAZO isn't allowed to read your runs in ${HC}.`}
          </Txt>
          <Button label="Allow" wide busy={busy} onPress={connect} />
          {refused ? <Button kind="link" label={`Open ${HC}`} style={styles.centred} onPress={openSettings} /> : null}
          <Button kind="dangerLink" label="Disconnect" style={styles.centred} onPress={() => { setStep({ kind: "disconnect" }); }} />
        </View>
      ) : (
        <View style={styles.step}>
          <Txt kind="body">{"New runs from your watch are added each time you open KWAZO. You'll find them in Your runs."}</Txt>
          {view.bringing ? (
            <Txt kind="small" colour="textSoft">
              Checking for runs…
            </Txt>
          ) : said !== null ? (
            <Txt kind="small" colour="goodText">
              {said}
            </Txt>
          ) : view.stopped ? (
            <Txt kind="small" colour="textSoft">
              Some runs couldn't be added yet. KWAZO will try again next time you open the app.
            </Txt>
          ) : view.last !== null ? (
            <Txt kind="small" colour="textFaint">{`Last checked ${runWhen(new Date(view.last.at))}`}</Txt>
          ) : null}
          <Button kind="plain" label="Check now" wide disabled={view.bringing} onPress={checkNow} />
          <NotBroughtList view={view} />
          <Button kind="link" label={`${HC} settings`} say={`Open ${HC} settings`} style={styles.centred} onPress={openSettings} />
          <Button kind="dangerLink" label="Disconnect" style={styles.centred} onPress={() => { setStep({ kind: "disconnect" }); }} />
        </View>
      )}
    </Sheet>
  );
}

/** The runs that did not come in, newest first, each with its reason in one line. */
function NotBroughtList({ view }: { view: WatchView }) {
  if (view.notBrought.length === 0) return null;
  const newest = [...view.notBrought].sort((a, b) => b.startMs - a.startMs);
  return (
    <View style={styles.notBrought}>
      <Txt kind="strong">{newest.length === 1 ? "1 run wasn't added" : `${String(newest.length)} runs weren't added`}</Txt>
      <ScrollView style={styles.list} contentContainerStyle={styles.listInside}>
        {newest.map((run) => (
          <View key={run.id} style={styles.notRow} accessible accessibilityLabel={`${run.name}, ${runWhen(new Date(run.startMs))}, from ${run.app}. ${run.message}`}>
            <Txt kind="body" colour="text" numberOfLines={1}>
              {run.name}
            </Txt>
            <Txt kind="small" colour="textFaint" numberOfLines={1}>{`${runWhen(new Date(run.startMs))} · ${run.app}`}</Txt>
            <Txt kind="small" colour="textSoft">
              {run.message}
            </Txt>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rowWords: { flex: 1 },
  step: { gap: 14 },
  centred: { alignSelf: "center" },
  notBrought: { gap: 8 },
  list: { maxHeight: 240 },
  listInside: { gap: 10 },
  notRow: { gap: 2 },
});
