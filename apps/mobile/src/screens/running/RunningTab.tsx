// The Workout tab's Running page (ROADMAP Stage 5 item 37a): Outdoor or Indoor (37q-ii-a), the GPS light, Your runs
// (37c-i: the last run, and See all), Start, Auto-pause, the voice (37a-ii) and the units. The run itself opens over
// the app (RunLayer).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from "react-native";
import * as Location from "expo-location";
import { useIsFocused } from "@react-navigation/native";
import { runPageSchema, runRecordsSchema, type KeptRunGuide, type MapColours, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { Options } from "../../look/Choice";
import { Sheet } from "../../look/Sheet";
import { colours, dockShade, orangeGradient, shadows, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { Page } from "../../look/Page";
import { PictureTop } from "../../look/PictureTop";
import { fonts, Txt } from "../../look/Txt";
import { useRead } from "../dashboard/useRead";
import { SettingsPage } from "../Settings";
import { autoPauseChoice, chooseAutoPause, chooseIndoor, chooseMapColours, chooseVoice, indoorChoice, mapColoursChoice, readRunChoices, subscribeRun, voiceChoice } from "./recorder";
import { RefusedRuns } from "./RefusedRuns";
import { RUN_BAR_ROOM, gpsLight, useRunLayer, type StartProblem } from "./RunLayer";
import { StartProblemBox } from "./StartProblem";
import { BATTERY_ON_WORDS, batteryLimited } from "./BatteryLimit";
import { useRunOutbox } from "./RunOutbox";
import { useLookOpen } from "../setupFirst";
import { useAskFirstContext } from "../askFirst";
import { RunPage } from "./RunPage";
import { RunPlanAsk } from "./RunPlanAsk";
import { useRunPlan } from "./RunChoice";
import { RunPlanBox } from "./RunPlanBox";
import { RunPlanPage } from "./RunPlanPage";
import { RecordsCard } from "./RecordParts";
import { RECORDS_PATH } from "./runRecords";
import { RunRow } from "./RunRow";
import { RunsPage } from "./RunsPage";
import { runVoiceNative, speakState, type SpeakState } from "./runVoiceNative";
import { HeartMonitorRow, HeartMonitorSheet } from "../../heart/HeartMonitor";
import { useMonitor } from "../../heart/monitor";
import { StepsBox } from "../../watch/StepsBox";
import { WatchRunsRow, WatchRunsSheet, useWatchRuns, watchRunsChanged } from "../../watch/WatchRuns";
import { SharePage } from "../share/SharePage";
import { SharePill } from "../share/SharePill";

/** The map's colours (37b-i): by the sun where the person is, as Google Maps and Waze switch, or fixed. */
export const MAP_COLOUR_CHOICES: readonly { value: MapColours; label: string; desc?: string }[] = [
  { value: "auto", label: "Automatic", desc: "Light by day, dark at night" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** The GPS light before a run: only while the page is on screen and the person already allowed it. */
function useGpsBefore(watching: boolean, asked: number): ReturnType<typeof gpsLight> | null {
  const [fix, setFix] = useState<{ at: number; accuracyM: number | null } | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!watching) return undefined;
    let stop: (() => void) | null = null;
    const page = { gone: false };
    // Read through a function: the page may be gone by the time the watch has begun.
    const isGone = () => page.gone;
    void Location.getForegroundPermissionsAsync().then(async (answer) => {
      if (page.gone || !answer.granted) return;
      setAllowed(true);
      const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (where) => {
        // Dated by when it came, on the phone's own clock the light reads it by: a point's own time is the GPS's, and on
        // a phone whose clock is more than 8 s fast the light stayed on Finding GPS for ever (the second running hunt, A7).
        setFix({ at: Date.now(), accuracyM: where.coords.accuracy ?? null });
      });
      if (isGone()) sub.remove();
      else stop = () => {
        sub.remove();
      };
      // Refused when the person said No, thanks to Android's location accuracy: the light stays
      // on Finding GPS, and Start asks again.
    }).catch(() => undefined);
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 2000);
    return () => {
      page.gone = true;
      stop?.();
      clearInterval(timer);
    };
    // Asked again after each Start, so a location allowed at Start lights it at once.
  }, [watching, asked]);
  return allowed ? gpsLight(fix, now) : null;
}

/** How much of the page's foot START keeps for itself, over the page (37b-i). */
const DOCK_ROOM = 190;

/** The Running page, under its picture and the Workout tab's three `parts`. START stays over the
 *  page's foot, just above the tab bar, on any phone (Kd, 37b-i: "the start button is almost hidden
 *  behind the bottom bar"); while a run is on, the run's own bar stands there instead (RunLayer).
 *  What Start says, and a run just saved, are said at the page's end, which it scrolls to. */
export function RunningTab({ units, parts }: { units: Units; parts: ReactNode }) {
  const scroller = useRef<ScrollView>(null);
  const showEnd = useCallback(() => {
    requestAnimationFrame(() => {
      scroller.current?.scrollToEnd({ animated: true });
    });
  }, []);
  const focused = useIsFocused();
  const layer = useRunLayer();
  // While the person looks at the app before setup (14d), a run waits for setup.
  const look = useLookOpen();
  const ask = useAskFirstContext();
  const { view: outboxView } = useRunOutbox();
  // Runs from a watch (40a), and a map added to one (40a-ii), land as a sent run does: the lists read again.
  const { view: watchView } = useWatchRuns();
  const view = { ...outboxView, sent: outboxView.sent + watchRunsChanged(watchView) };
  const autoPause = useSyncExternalStore(subscribeRun, autoPauseChoice);
  const voiceOn = useSyncExternalStore(subscribeRun, voiceChoice);
  const mapColours = useSyncExternalStore(subscribeRun, mapColoursChoice);
  // Outdoor or Indoor for the next Start (37q-ii-a), kept on the phone.
  const indoor = useSyncExternalStore(subscribeRun, indoorChoice);
  const [pickingColours, setPickingColours] = useState(false);
  const [heartOpen, setHeartOpen] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const monitor = useMonitor();
  useEffect(() => {
    void readRunChoices();
  }, []);
  const canSpeak = useCanSpeak(focused && voiceOn);
  // No voice code of this app's on this phone (a copy built before it): the row stays, Coming soon.
  const noVoiceYet = runVoiceNative === null;
  const [problem, setProblem] = useState<StartProblem | null>(null);
  // Back from the phone's battery settings with the limit lifted (37l): said where the box was, until the next Start.
  const [batteryOn, setBatteryOn] = useState(false);
  // Start without steps pressed for this Start (37q-ii-a): kept through the battery box's Start anyway (37q-ii-b), so the
  // person is not asked for Physical activity again.
  const [noSteps, setNoSteps] = useState(false);
  // Start, or Start today's run (37d-ii): what stood in the way is said under the button that was
  // pressed. The plan box's is said under the box, and the page is moved to show it; START's, and
  // Today's run beside it, at the page's end above them.
  const [from, setFrom] = useState<KeptRunGuide | null>(null);
  const [pressedBox, setPressedBox] = useState(false);
  const scrolled = useRef(0);
  const underBox = useRef<View>(null);
  const { height } = useWindowDimensions();
  const [settings, setSettings] = useState(false);
  const [runsOpen, setRunsOpen] = useState(false);
  const [openRun, setOpenRun] = useState<string | null>(null);
  // The run just saved, its Share page open (39a).
  const [sharingRun, setSharingRun] = useState<string | null>(null);
  const [changed, setChanged] = useState(0);
  // A run deleted from its page opened here, said where its box was (37c-i, round one).
  const [deleted, setDeleted] = useState<string | null>(null);
  const going = layer.run !== null;
  // A run going on shows its own Auto-pause, and the switch changes it at once (Kd, 37a's click-through).
  const shownAuto = layer.run !== null && layer.run.phase !== "finished" ? layer.run.autoPause : autoPause;
  const [asked, setAsked] = useState(0);
  // Indoors there is no GPS: no light, and the location is not watched.
  const gps = useGpsBefore(focused && !going && !indoor, asked);
  const last = useRead("/v1/geo/runs?limit=1", runPageSchema, view.sent + changed);
  const lastRun = last.read.kind === "ok" ? (last.read.data.items[0] ?? null) : null;
  const recordsRead = useRead(RECORDS_PATH, runRecordsSchema, view.sent + changed);
  const records = recordsRead.read.kind === "ok" ? recordsRead.read.data : null;
  const anyRecord = records !== null && Object.values(records).some((r) => r !== null);
  // The run plan (37d-i): read again when a run lands, and when its answers change.
  const [planChanged, setPlanChanged] = useState(0);
  const [asking, setAsking] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const { read: plan, took } = useRunPlan(view.sent + changed + planChanged);
  const shownPlan = plan.kind === "ok" && plan.data.plan !== null && plan.data.plan.kind !== "none" ? plan.data.plan : null;

  // A run just finished takes the place of what was said of the one deleted before it.
  useEffect(() => {
    if (layer.done !== null) setDeleted(null);
  }, [layer.done]);
  // What stood in the way: found before 3, 2, 1, or Android refusing the run after it. A refused start
  // is said until the page is left.
  const said: StartProblem | null = problem ?? (layer.startFailed ? "failed" : null);
  const { clearStartFailed } = layer;
  useEffect(() => {
    if (!focused) clearStartFailed();
  }, [focused, clearStartFailed]);
  useEffect(() => {
    if (!focused) setBatteryOn(false);
  }, [focused]);
  // The box asked to change the battery setting: when the person comes back with it changed, the box goes and says so.
  useEffect(() => {
    if (problem !== "battery") return;
    const heard = AppState.addEventListener("change", (next) => {
      if (next !== "active" || batteryLimited()) return;
      setProblem(null);
      setBatteryOn(true);
    });
    return () => {
      heard.remove();
    };
  }, [problem]);
  // The run just saved, as the outbox has it now: waiting to be sent, refused (its own box says so), or on the server.
  const justSaved = layer.done;
  const doneWaiting = justSaved !== null && view.waiting.some((r) => r.runId === justSaved.runId);
  const doneRefused = justSaved !== null && view.refused.some((r) => r.runId === justSaved.runId);
  const doneDeleted = justSaved !== null && view.deleted.includes(justSaved.runId);
  // The server answered and could not take it: the words Your runs gives it, never "when you're online".
  const doneFailing = justSaved !== null && view.failing.includes(justSaved.runId);
  // Runs waiting to be sent but the one said under START, unless the box would hold nothing else (a first run saved with
  // no signal, round one L3).
  const waitingHere = lastRun === null ? view.waiting.length : view.waiting.filter((r) => r.runId !== justSaved?.runId).length;
  // With no run to show and none waiting, the runs that couldn't be saved are counted: never an empty box (L3).
  const refusedHere = lastRun === null && waitingHere === 0 ? view.refused.length : 0;
  const saidUnderStart = ((said !== null || batteryOn) && !pressedBox) || layer.done !== null || view.refused.length > 0;
  // Not while the saved run's own page lies over this one (21o): moved then, the page grew under it (the records came), and
  // Done landed with the line half under START.
  useEffect(() => {
    if (saidUnderStart && !layer.savedOpen) showEnd();
  }, [saidUnderStart, said, layer.done, layer.savedOpen, showEnd]);

  // The page moved up by what of it lies below six tenths of the screen, under START.
  const showUnderBox = useCallback(() => {
    underBox.current?.measureInWindow((_x, y, _w, h) => {
      const hidden = y + h - height * 0.6;
      if (hidden > 0) scroller.current?.scrollTo({ y: scrolled.current + hidden, animated: true });
    });
  }, [height]);

  const start = async (guide: KeptRunGuide | null = null, inBox = false, anyway = false, withoutSteps = false) => {
    if (look !== null) {
      look();
      return;
    }
    // START asks the training questions first while they are not given (14f), then starts this same run.
    if (ask?.asks("training", "Start run", () => void start(guide, inBox, anyway, withoutSteps)) === true) return;
    setProblem(null);
    setBatteryOn(false);
    setFrom(guide);
    setPressedBox(inBox);
    setNoSteps(withoutSteps);
    const said = await layer.start(autoPause, guide, anyway, withoutSteps);
    setProblem(said);
    setAsked((n) => n + 1);
  };
  const problemBox =
    said !== null ? (
      <StartProblemBox
        problem={said}
        onAgain={() => void start(from, pressedBox)}
        onAnyway={() => void start(from, pressedBox, true, noSteps)}
        onWithoutSteps={() => void start(from, pressedBox, false, true)}
      />
    ) : batteryOn ? (
      <View style={styles.problem}>
        <Txt kind="small" colour="goodText">
          {BATTERY_ON_WORDS}
        </Txt>
      </View>
    ) : null;

  return (
    <View style={styles.grow}>
      <Page
        scroller={scroller}
        onScrolled={(y) => {
          scrolled.current = y;
        }}
        room={going ? RUN_BAR_ROOM : DOCK_ROOM}
        top={
          <PictureTop
            picture="track"
            tall={0.8}
            // Run a little nearer the runner, clear of him (Kd, 2026-11-11).
            band={0.76}
            foot={
              <View style={styles.runTitle}>
                <Icon name="footprints" size={26} colour="orange" />
                <Txt kind="h1">Run</Txt>
              </View>
            }
          />
        }
      >
        {parts}
        <View style={styles.page}>
          {/* Picked before Start (37q-ii-a): two words, the picked one underlined, never a box (Kd, the walk: "everything is
              looking like filled with boxes"); just under the Workout tab's own three (Kd, 63e's click-through: "should appear
              below the three options"). A run going on is what it is, so they wait for the next. */}
          {going ? null : (
            <WhereTabs
              indoor={indoor}
              onPick={(on) => {
                setProblem(null);
                void chooseIndoor(on);
              }}
            />
          )}
          {gps === null || going || indoor ? null : (
            <View style={styles.pill} accessible accessibilityLabel={gps.word === "GPS" ? "GPS ready" : gps.word}>
              <View style={[styles.dot, gps.tone === "good" ? styles.dotGood : gps.tone === "weak" ? styles.dotWeak : styles.dotNone]} />
              <Txt kind="small">{gps.word === "GPS" ? "GPS ready" : gps.word}</Txt>
            </View>
          )}
          {deleted === null ? null : (
            <Txt kind="small" colour="goodText">
              {deleted}
            </Txt>
          )}
          <RunPlanBox
            read={plan}
            took={took}
            units={units}
            onMake={() => {
              if (look !== null) look();
              else setAsking(true);
            }}
            onOpen={() => {
              setPlanOpen(true);
            }}
            onCleared={() => {
              setPlanChanged((n) => n + 1);
            }}
            onStartToday={going ? null : (guide) => void start(guide, true)}
          />
          {problemBox !== null && pressedBox ? (
            <View ref={underBox} testID="problem-under-plan" onLayout={showUnderBox}>
              {problemBox}
            </View>
          ) : null}
          {/* Steps through Health Connect (40b), under the plan (Kd, 2026-12-04: on the Running page, not the Dashboard):
              read again each time this page is shown. */}
          <StepsBox focused={focused} />
          {lastRun === null && view.waiting.length === 0 && view.refused.length === 0 ? null : (
            <View style={styles.yours} testID="your-runs">
              <View style={styles.yoursHead}>
                <Txt kind="h3">Your runs</Txt>
                <Button
                  kind="link"
                  label="See all"
                  say="See all your runs"
                  onPress={() => {
                    setDeleted(null);
                    setRunsOpen(true);
                  }}
                />
              </View>
              {/* Runs kept on this phone are said here too, with no signal and after the app was closed (the second
                  running hunt, E1): the one just saved is said under START. */}
              {waitingHere === 0 ? null : (
                <Txt kind="small" colour="textSoft">
                  {waitingHere === 1 ? "1 run is saved on this phone, waiting to be sent." : `${String(waitingHere)} runs are saved on this phone, waiting to be sent.`}
                </Txt>
              )}
              {refusedHere === 0 ? null : (
                <Txt kind="small" colour="textSoft">
                  {refusedHere === 1 ? "1 run couldn't be saved." : `${String(refusedHere)} runs couldn't be saved.`}
                </Txt>
              )}
              {lastRun === null ? null : (
                <RunRow
                  run={lastRun}
                  units={units}
                  line={false}
                  onOpen={(id) => {
                    setDeleted(null);
                    setOpenRun(id);
                  }}
                />
              )}
            </View>
          )}
          {records === null || !anyRecord ? null : (
            <RecordsCard
              records={records}
              units={units}
              onOpen={(id) => {
                setDeleted(null);
                setOpenRun(id);
              }}
            />
          )}
          <View style={styles.rows}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Txt kind="body">Auto-pause</Txt>
                <Txt kind="small" colour="textFaint">
                  Stops the clock when you stop
                </Txt>
              </View>
              <Switch
                accessibilityLabel="Auto-pause"
                value={shownAuto}
                onValueChange={(on) => {
                  void chooseAutoPause(on);
                }}
                trackColor={{ false: colours.lineStrong, true: colours.orange }}
                thumbColor={colours.text}
              />
            </View>
            <View style={[styles.row, styles.rowLine]}>
              <View style={styles.grow}>
                <Txt kind="body">Voice</Txt>
                <Txt kind="small" colour="textFaint">
                  {noVoiceYet ? "Coming soon" : units === "imperial" ? "Your time and pace each mile, and your plan's steps" : "Your time and pace each kilometre, and your plan's steps"}
                </Txt>
                {voiceOn && canSpeak !== "ok" ? (
                  <View style={styles.problem}>
                    <Txt kind="small" colour="badText">
                      {canSpeak === "off" ? "Text-to-speech is off on this phone." : "Your phone has no English voice for text-to-speech."}
                    </Txt>
                    <Button
                      kind="link"
                      label={canSpeak === "off" ? "Turn it on" : "Add a voice"}
                      say="Open text-to-speech settings"
                      onPress={openSpeechSettings}
                    />
                  </View>
                ) : null}
              </View>
              <Switch
                accessibilityLabel="Voice"
                disabled={noVoiceYet}
                value={voiceOn && !noVoiceYet}
                onValueChange={(on) => {
                  void chooseVoice(on);
                }}
                trackColor={{ false: colours.lineStrong, true: colours.orange }}
                thumbColor={colours.text}
              />
            </View>
            <View style={[styles.row, styles.rowLine]}>
              <HeartMonitorRow
                active={focused && !going}
                onOpen={() => {
                  setHeartOpen(true);
                }}
              />
            </View>
            <View style={[styles.row, styles.rowLine]}>
              <WatchRunsRow
                onOpen={() => {
                  setWatchOpen(true);
                }}
              />
            </View>
            <View style={[styles.row, styles.rowLine]}>
              <View style={styles.grow}>
                <Txt kind="body">Units</Txt>
                <Txt kind="small" colour="textFaint">
                  {units === "imperial" ? "Miles" : "Kilometres"}
                </Txt>
              </View>
              <Button
                kind="link"
                label="Change"
                say="Change units"
                onPress={() => {
                  setSettings(true);
                }}
              />
            </View>
            <View style={[styles.row, styles.rowLine]}>
              <View style={styles.grow}>
                <Txt kind="body">Map colours</Txt>
                <Txt kind="small" colour="textFaint">
                  {mapColours === "auto" ? "Automatic: light by day, dark at night" : mapColours === "light" ? "Light" : "Dark"}
                </Txt>
              </View>
              <Button
                kind="link"
                label="Change"
                say="Change map colours"
                onPress={() => {
                  setPickingColours(true);
                }}
              />
            </View>
          </View>
          {!pressedBox ? problemBox : null}
          {layer.done === null || doneRefused ? null : doneDeleted ? (
            <Txt kind="small" colour="textSoft" style={styles.said}>
              {`${layer.done.name} was deleted.`}
            </Txt>
          ) : doneFailing || doneWaiting ? (
            <Txt kind="small" colour={doneWaiting ? "textSoft" : "goodText"} style={styles.said}>
              {doneFailing
                ? `${layer.done.name} is saved on this phone. Not sent yet. Trying again soon.`
                : `${layer.done.name} is saved on this phone. It will be sent when you're online.`}
            </Txt>
          ) : (
            // On the server: the line ends with Share (39a), opening the Share page on this run.
            <View style={styles.savedRow}>
              <Txt kind="small" colour="goodText" style={styles.grow}>
                {`${layer.done.name} is saved.`}
              </Txt>
              <SharePill compact say={`Share ${layer.done.name}`} onPress={() => { setSharingRun(layer.done?.runId ?? null); }} />
            </View>
          )}
          <RefusedRuns units={units} />
          <HeartMonitorSheet
            open={heartOpen}
            monitor={monitor}
            onClose={() => {
              setHeartOpen(false);
            }}
          />
          <WatchRunsSheet
            open={watchOpen}
            onClose={() => {
              setWatchOpen(false);
            }}
          />
          <Sheet
            open={pickingColours}
            title="Map colours"
            onClose={() => {
              setPickingColours(false);
            }}
          >
            <Options
              options={MAP_COLOUR_CHOICES}
              selected={mapColours}
              solid
              onPick={(choice) => {
                setPickingColours(false);
                void chooseMapColours(choice);
              }}
            />
          </Sheet>
          <SettingsPage
            open={settings}
            onClose={() => {
              setSettings(false);
            }}
          />
          <RunsPage
            open={runsOpen}
            units={units}
            onClose={() => {
              setRunsOpen(false);
              setChanged((n) => n + 1);
            }}
            onStart={() => {
              setRunsOpen(false);
            }}
          />
          <RunPlanAsk
            open={asking}
            units={units}
            before={plan.kind === "ok" ? plan.data.answers : null}
            onClose={() => {
              setAsking(false);
            }}
            onSaved={(reply) => {
              setAsking(false);
              // The plan the server just made is shown at once, and stays if the read after it fails.
              took(reply);
              setPlanChanged((n) => n + 1);
              setPlanOpen(false);
            }}
          />
          <RunPlanPage
            plan={planOpen ? shownPlan : null}
            today={plan.kind === "ok" ? plan.data.today : ""}
            units={units}
            onClose={() => {
              setPlanOpen(false);
            }}
            onChange={() => {
              setPlanOpen(false);
              setAsking(true);
            }}
          />
          <SharePage what={sharingRun === null ? null : { kind: "run", id: sharingRun }} units={units} onClose={() => { setSharingRun(null); }} />
          <RunPage
            runId={openRun}
            units={units}
            onClose={() => {
              setOpenRun(null);
            }}
            onChanged={() => {
              setChanged((n) => n + 1);
            }}
            onDeleted={(gone) => {
              setDeleted(`${gone.name} was deleted.`);
              setChanged((n) => n + 1);
            }}
          />
        </View>
      </Page>
      {going ? null : (
        <View pointerEvents="box-none" style={styles.dock}>
          {/* START alone, with the running footprints (Kd, 2026-11-11): today's planned run is started
              from the plan box, under the run's steps. */}
          <Pressable accessibilityRole="button" accessibilityLabel="Start run" onPress={() => void start()} style={({ pressed }) => [styles.go, pressed ? styles.pressed : null]}>
            <Icon name="footprints" size={30} colour="onOrange" />
            <Txt style={styles.goWord}>START</Txt>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Outdoor or Indoor (37q-ii-a): two words under the Workout tab's three (63e), each with its picture, the picked one white and
 *  underlined, the other soft; read aloud as a choice of two. */
function WhereTabs({ indoor, onPick }: { indoor: boolean; onPick: (indoor: boolean) => void }) {
  const tabs: { key: string; label: string; icon: IconName; on: boolean; pick: boolean }[] = [
    { key: "outdoor", label: "Outdoor", icon: "pin", on: !indoor, pick: false },
    { key: "indoor", label: "Indoor", icon: "house", on: indoor, pick: true },
  ];
  return (
    <View style={styles.where} accessibilityRole="radiogroup" accessibilityLabel="Where you run">
      {tabs.map((t) => (
        <Pressable
          key={t.key}
          accessibilityRole="radio"
          accessibilityLabel={t.label}
          accessibilityState={{ selected: t.on }}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          onPress={() => {
            if (!t.on) onPick(t.pick);
          }}
          style={({ pressed }) => [styles.whereTab, pressed ? styles.pressed : null]}
        >
          <View style={styles.whereWord}>
            <Icon name={t.icon} size={16} colour={t.on ? "text" : "textSoft"} />
            <Txt kind="strong" colour={t.on ? "text" : "textSoft"}>
              {t.label}
            </Txt>
          </View>
          <View style={[styles.whereBar, t.on ? styles.whereBarOn : null]} />
        </Pressable>
      ))}
    </View>
  );
}

/** Whether the phone can speak, asked while the Voice switch is on and the page shown, and again
 *  when the person comes back from the phone's settings. A phone with no voice code of this app's
 *  (none on an iPhone yet) is not told its text-to-speech is off. */
function useCanSpeak(asking: boolean): SpeakState {
  const [can, setCan] = useState<SpeakState>("ok");
  const [back, setBack] = useState(0);
  useEffect(() => {
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") setBack((n) => n + 1);
    });
    return () => {
      heard.remove();
    };
  }, []);
  useEffect(() => {
    if (!asking || runVoiceNative === null) return;
    let live = true;
    void runVoiceNative.check().then(
      (answer) => {
        if (live) setCan(speakState(answer));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [asking, back]);
  return can;
}

/** Android's own Text-to-speech page; the app's settings where a phone has none by that name. */
const openSpeechSettings = (): void => {
  void Linking.sendIntent("com.android.settings.TTS_SETTINGS").catch(() => Linking.openSettings());
};

const styles = StyleSheet.create({
  page: { gap: 16 },
  runTitle: { flexDirection: "row", alignItems: "center", gap: 10 },
  // Outdoor · Indoor, the first thing under the Workout tab's three.
  where: { flexDirection: "row", alignItems: "flex-end", gap: 22, paddingBottom: 2 },
  whereTab: { alignItems: "stretch", gap: 6, minHeight: 32, justifyContent: "flex-end" },
  whereWord: { flexDirection: "row", alignItems: "center", gap: 6 },
  whereBar: { height: 3, borderRadius: 2 },
  whereBarOn: { backgroundColor: colours.orange },
  // START over the page's foot, the page fading out under it.
  dock: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 16, paddingTop: 18, experimental_backgroundImage: dockShade },
  grow: { flex: 1 },
  pressed: { opacity: 0.88 },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: sizes.round, backgroundColor: colours.veil, borderWidth: 1, borderColor: colours.lineStrong },
  dot: { width: 8, height: 8, borderRadius: sizes.round },
  dotGood: { backgroundColor: colours.good, boxShadow: `0 0 10px ${colours.good}` },
  dotWeak: { backgroundColor: colours.gold },
  dotNone: { backgroundColor: colours.textFaint },
  centre: { alignItems: "center", gap: 12, paddingVertical: 18 },
  middle: { alignSelf: "center" },
  go: {
    alignSelf: "center",
    width: 132,
    height: 132,
    marginVertical: 18,
    borderRadius: sizes.round,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    experimental_backgroundImage: orangeGradient,
    boxShadow: shadows.roundButton,
  },
  // The width of the round, not the word's own: Android cut the T of START on a small phone (37b-i).
  goWord: { alignSelf: "stretch", textAlign: "center", fontFamily: fonts.bold, fontSize: 21, letterSpacing: 0.5, color: colours.onOrange },
  problem: { gap: 4, alignItems: "flex-start" },
  said: { textAlign: "center" },
  savedRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  rows: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 64 },
  rowLine: { borderTopWidth: 1, borderTopColor: colours.line },
  yours: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  yoursHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
});
