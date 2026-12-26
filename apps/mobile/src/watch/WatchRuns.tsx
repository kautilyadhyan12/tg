// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a), on the phone: the signed-in person's runs from
// their watch's app brought in whenever the app opens or comes back, whichever page is on screen; the row on the
// Running page; and its box, which connects, says what came in and what did not, and disconnects. On an iPhone, from Apple
// Health (41f-i), said by its name; Apple never tells an app what it may read, so the box says where to check when a run
// does not come.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform, ScrollView, StyleSheet, View } from "react-native";
import { HEALTH_CONNECT } from "@app/shared";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { legalUrl } from "../screens/legalLinks";
import { othersWatchedHere, watchFile } from "./healthFiles";
import type { TextStore } from "../screens/food/outbox";
import { runTimeZone } from "../screens/running/recorder";
import { runName, runWhen } from "../screens/running/runWords";
import { CopyContext } from "../screens/ThisCopy";
import { phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import { DisconnectStep, SetUpStep, useHealthLink } from "./HealthConnectSetUp";
import { healthStoreName } from "./healthName";
import { healthNative } from "./healthNative";
import { appRunSender, createWatchRuns, distanceOff, mapSender, type WatchRuns, type WatchView } from "./watchSync";

const WatchContext = createContext<WatchRuns | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's runs are never read for another. */
export function WatchRunsProvider({ store = watchFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const { link } = useHealthLink();
  const [watch, setWatch] = useState<WatchRuns | null>(null);

  useEffect(() => {
    if (me === null || link === null) return undefined;
    const made = createWatchRuns({
      userId: me,
      native: healthNative,
      store: store(me),
      send: appRunSender(session, me),
      sendMap: mapSender(session, me),
      nameByHour: runName,
      timeZone: () => runTimeZone(phoneTimeZone()),
      link,
      othersHere: () => othersWatchedHere(me),
      storeName: healthStoreName(),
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
  }, [me, session, store, link]);

  // Health Connect's "Read privacy policy" link opens this copy's Privacy Policy.
  useEffect(() => {
    const url = legalUrl(webUrl, "privacy");
    if (url !== null && healthNative !== null) healthNative.setPrivacyUrl(url);
  }, [webUrl]);

  return <WatchContext.Provider value={watch}>{children}</WatchContext.Provider>;
}

const LOADING: WatchView = { phase: "loading", bringing: false, added: 0, last: null, notBrought: [], stopped: false, othersHere: false, mapped: 0, maps: [] };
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

/** "3 runs added."; with none, "No runs added." where the box lists some that weren't: new runs there were. */
export const addedWords = (added: number, notAdded = 0): string => (added === 0 ? (notAdded > 0 ? "No runs added." : "No new runs.") : added === 1 ? "1 run added." : `${String(added)} runs added.`);

/** Whether a run waits because KWAZO may not read distances (Android alone says so: `distanceOff`). */
const needsDistance = (view: WatchView): boolean => view.notBrought.some((run) => run.message === distanceOff(HEALTH_CONNECT));

/** What the row says under its name. */
function rowWords(view: WatchView): string {
  const HC = healthStoreName();
  switch (view.phase) {
    case "loading":
      return HC;
    case "none":
      return Platform.OS === "ios" ? "Not on this device" : "Not on this phone";
    case "update":
      return `Needs ${HC}`;
    case "off":
      return "Not set up";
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
        <Button kind="link" label={connected ? "Manage" : "Set up"} say={connected ? "Manage runs from a watch" : "Set up runs from a watch"} onPress={onOpen} />
      )}
    </>
  );
}

type Step = { kind: "main" } | { kind: "disconnect" };

/** The box: set up (one Set up for runs and steps), see what came in and what did not, check now, or disconnect. */
export function WatchRunsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { watch, view } = useWatchRuns();
  const { link } = useHealthLink();
  const [step, setStep] = useState<Step>({ kind: "main" });
  /** What the last press came to, said where it was pressed. */
  const [said, setSaid] = useState<string | null>(null);
  /** Android said no to the box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const HC = healthStoreName();
  const iPhone = Platform.OS === "ios";

  useEffect(() => {
    if (!open) return;
    setStep({ kind: "main" });
    setSaid(null);
    setRefused(false);
  }, [open]);

  /** Set up, from this box: Android's one box for runs and steps; set up with runs allowed, what came in is said here. */
  const setUp = async (): Promise<"on" | "blocked" | "refused"> => {
    if (watch === null) return "refused";
    setSaid(null);
    const answer = await watch.connect();
    if (answer === "on") {
      const last = watch.view().last;
      setSaid(watch.view().stopped ? "Connected. Some runs couldn't be added yet. KWAZO will try again next time you open the app." : `Connected. ${addedWords(last?.added ?? 0, watch.view().notBrought.length)}`);
    }
    return answer;
  };
  /** Allow, where runs or their distance were left off: Android's box for what runs need, showing only what is not allowed. */
  const allow = () => {
    if (watch === null) return;
    setBusy(true);
    setSaid(null);
    void watch.allow().then((answer) => {
      setBusy(false);
      setRefused(answer === "refused" || needsDistance(watch.view()));
      if (answer === "on") setSaid(addedWords(watch.view().last?.added ?? 0, watch.view().notBrought.length));
    });
  };
  const checkNow = () => {
    if (watch === null) return;
    setSaid(null);
    void watch.bring(true).then((added) => {
      if (added === null) return;
      setSaid(watch.view().stopped ? "Couldn't check every run. KWAZO will try again next time you open the app." : addedWords(added, watch.view().notBrought.length));
    });
  };
  const openSettings = () => {
    healthNative?.openSettings();
  };

  return (
    <Sheet open={open} title="Runs from a watch" onClose={onClose}>
      {step.kind === "disconnect" ? (
        <DisconnectStep othersHere={view.othersHere} onKeep={() => { setStep({ kind: "main" }); }} onDone={onClose} />
      ) : view.phase === "loading" ? (
        <Txt kind="small">Loading…</Txt>
      ) : view.phase === "none" ? (
        <Txt kind="body">{iPhone ? `This device can't use ${HC}.` : `This phone can't use ${HC}. It needs Android 9 or later.`}</Txt>
      ) : view.phase === "update" ? (
        <View style={styles.step}>
          <Txt kind="body">{`Runs from your watch reach KWAZO through ${HC}. Get it from Google Play, then come back here.`}</Txt>
          <Button label={`Get ${HC}`} wide onPress={() => { healthNative?.openStore(); }} />
        </View>
      ) : view.phase === "off" ? (
        <SetUpStep othersHere={view.othersHere} onSetUp={setUp} onNotNow={onClose} />
      ) : view.phase === "blocked" ? (
        <View style={styles.step}>
          <Txt kind="body" colour="badText">
            {`KWAZO isn't allowed to read your runs in ${HC}.`}
          </Txt>
          {/* A Disconnect waits for KWAZO to close (Android takes the permissions back then): Allow would be undone. */}
          {link?.needsRestart() === true ? (
            <Txt kind="body">To allow runs, close KWAZO and open it again.</Txt>
          ) : (
            <Button label="Allow" say="Allow runs" wide busy={busy} onPress={allow} />
          )}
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
            <Txt kind="small" colour={view.last?.added === 0 && view.notBrought.length > 0 ? "textSoft" : "goodText"}>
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
          {/* The runs that wait for it are named just above: Android's own box asks for it here (40f's walk). */}
          {needsDistance(view) ? <Button label="Allow Distance" wide busy={busy} onPress={allow} /> : null}
          {needsDistance(view) && refused ? (
            <Txt kind="small" colour="badText">{`Distance is still off. Turn it on for KWAZO in ${HC} settings.`}</Txt>
          ) : null}
          {/* Apple never says what it lets KWAZO read: a run that does not come is checked there (41f-i). */}
          {iPhone ? <Txt kind="small" colour="textSoft">{`Missing a run? Check that KWAZO is allowed to read Workouts in ${HC}.`}</Txt> : null}
          <Button kind="link" label={iPhone ? `Open ${HC}` : `${HC} settings`} say={iPhone ? `Open ${HC}` : `Open ${HC} settings`} style={styles.centred} onPress={openSettings} />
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
