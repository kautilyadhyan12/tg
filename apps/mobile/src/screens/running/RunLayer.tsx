// A run on the phone (ROADMAP Stage 5 item 37a): Start, 3 2 1, the run with its big numbers, Pause
// and Auto-pause, Finish, and the summary to Save or Discard. It lies over every tab while a run goes
// on, so the person can look at the app and come back; the run itself is the recorder's.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Linking, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, TextInput, Vibration, View } from "react-native";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GPS_WORST_ACCURACY_M,
  heartLineOf,
  heartSums,
  heartZoneSeconds,
  runRecordsSchema,
  stepLengthResponseSchema,
  userProfileResponseSchema,
  type KeptRunGuide,
  type RunClimbRequest,
  type RunRecords,
  type RunSums,
  type Units,
} from "@app/shared";
import { BottomRoom } from "../../look/BottomRoom";
import { Button } from "../../look/Button";
import { colours, orangeGradient, shadows, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { PictureTop } from "../../look/PictureTop";
import { Sheet } from "../../look/Sheet";
import { useAcross } from "../../look/Across";
import { useColumnSide, useFreedSides } from "../../look/Sides";
import { PAGE_COLUMN, PAGE_MOST, READABLE, READABLE_MOST } from "../../look/sizing";
import { STRIP_THROTTLE, StripPicture, useTopStrip } from "../../look/TopStrip";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { useHeartMax } from "../../heart/heartMax";
import { HeartMonitorSheet } from "../../heart/HeartMonitor";
import { HeartPill, noSignalWords } from "../../heart/HeartPill";
import { HeartCard, HeartMaxSheet } from "../../heart/HeartZones";
import { loadMonitor, useHeartNow } from "../../heart/monitor";
import { newWorkoutId } from "../../library/workoutId";
import { accountUnits } from "../setup/Setup";
import { batteryLimited } from "./BatteryLimit";
import {
  RUN_TASK,
  closedPauses,
  elapsedMs,
  finishRun,
  forgetRun,
  loadRun,
  pauseRun,
  resumeRun,
  skipStep,
  runIsFull,
  chooseAutoPause,
  dropOtherHeartMax,
  keepRunWeight,
  readRunChoices,
  runWeightFor,
  indoorChoice,
  keepRunStepBasis,
  runStepBasisFor,
  runStepBasisKept,
  runStepsOf,
  keepRunHeartMax,
  keepRunUnits,
  runHeartMaxFor,
  movingMsOf,
  runNow,
  startRun,
  subscribeRun,
  type LiveRun,
} from "./recorder";
import { useMapSource } from "./mapSource";
import { useRunClimb } from "./runClimb";
import { RunGuideCard } from "./RunGuideCard";
import { RouteLine } from "./RunDrawings";
import { NewRecordBox } from "./RecordParts";
import { FeelCard, NoteCard, PaceCard, RouteCard, RunFigures, SplitsCard } from "./RunParts";
import { newRecords, RECORDS_PATH } from "./runRecords";
import { RunMap, useMapScheme } from "./RunMap";
import { useRunOutbox } from "./RunOutbox";
import { currentPace, indoorSumsAt, marksOf, pacing, saveRequestOf, sentOf, sumsAt, sumsInSlices, trueStart } from "./runLive";
import { indoorPace, stepsAMinute } from "./indoorSteps";
import { runMotionNative } from "./runMotionNative";
import { TreadmillCard } from "./IndoorParts";
import { clock, distance, pace, paceWord, runName, runPicture, runWhen, unitWord, METRES_PER_MILE } from "./runWords";
import { useProNow } from "../pro/ProTeaser";
import { SharePage } from "../share/SharePage";

/** What stood in the way of Start, said under it with its button. */
/** "battery": the phone limits this app in the background, so a run stops recording with the screen off (37l).
 *  Indoors (37q-ii-a): "activity", Physical activity not allowed; "activitySettings", not allowed and Android will not ask
 *  again; "noCounter", a phone with no step counter. Each can be passed with Start without steps. */
export type StartProblem = "denied" | "settings" | "approximate" | "off" | "failed" | "battery" | "activity" | "activitySettings" | "noCounter";

export const START_PROBLEM_WORDS: Record<StartProblem, string> = {
  denied: "Allow location to record your run.",
  settings: "Location is off for this app. Turn it on in Settings.",
  approximate: "Turn on Precise location to measure your run.",
  off: "Turn on your phone's location to record your run.",
  failed: "Your run couldn't start. Try again.",
  battery: "Your phone's battery setting stops run recording when the screen is off.",
  activity: "Allow physical activity to count your steps.",
  activitySettings: "Physical activity is off for this app. Turn it on in Settings to count your steps.",
  noCounter: "This phone can't count steps. Type the treadmill's distance after Finish.",
};

/** Where an iPhone's words differ (41c): it names what Android calls Physical activity "Motion & Fitness", in its own
 *  question and on the app's page in Settings. It asks once, so after a no only Settings is left (never "activity").
 *  41d: Precise Location and Location Services are an iPhone's names. Precise Location is turned on in the app's own page
 *  in Settings; Location Services under Privacy & Security, where no app can open it, so the words name the way. */
const IPHONE_PROBLEM_WORDS: Partial<Record<StartProblem, string>> = {
  activitySettings: "Motion & Fitness is off for this app. Turn it on in Settings to count your steps.",
  approximate: "Precise Location is off for this app. Turn it on in Settings to measure your run.",
  off: "Location Services is off on this iPhone. Turn it on in Settings > Privacy & Security > Location Services to record your run.",
};

/** A Start problem's words on this phone. */
export const startProblemWords = (problem: StartProblem, os: string = Platform.OS): string =>
  (os === "ios" ? IPHONE_PROBLEM_WORDS[problem] : undefined) ?? START_PROBLEM_WORDS[problem];

/** The run just saved, for the Running tab to say whether it is on the server yet or waiting to be sent. */
export type RunDone = { name: string; runId: string } | null;

interface RunLayerValue {
  /** Start: asks for the location if it must, then counts down. null when the count has begun. With
   *  a guide, today's planned run, step by step (37d-ii). `anyway`: the person chose Start anyway on a phone that
   *  limits the app (37l). Indoor picked on the Running page (37q-ii-a): Physical activity asked instead of the location;
   *  `withoutSteps`, the person chose Start without steps. */
  start: (autoPause: boolean, guide?: KeptRunGuide | null, anyway?: boolean, withoutSteps?: boolean) => Promise<StartProblem | null>;
  /** Back to the run that is going on. */
  open: () => void;
  run: LiveRun | null;
  units: Units;
  done: RunDone;
  /** The run just saved is still on its own page over the tabs, until Done (21o). */
  savedOpen: boolean;
  clearDone: () => void;
  /** Android refused to start the run after 3, 2, 1: the Running page says so. Cleared at the next Start,
   *  when somebody else signs in, and when the Running page is left. */
  startFailed: boolean;
  clearStartFailed: () => void;
}

const RunLayerContext = createContext<RunLayerValue | null>(null);

export function useRunLayer(): RunLayerValue {
  const value = useContext(RunLayerContext);
  if (value === null) throw new Error("useRunLayer outside RunLayerProvider");
  return value;
}

const COUNT_FROM = 3;
/** How long an indoor Start waits for the person's step length when it was never read (round one, L2). */
const STEP_LENGTH_WAIT_MS = 4000;
/** The oldest place Android kept that the map opens on before a run's first point (A9). */
export const LAST_KNOWN_MS = 2 * 60_000;

/** The person's own run: shown only to them. */
function useMyRun(me: string | null): LiveRun | null {
  const run = useSyncExternalStore(subscribeRun, runNow);
  return run !== null && run.userId === me ? run : null;
}

/** Asks for Physical activity (Android) or Motion & Fitness (an iPhone, 41c), for an indoor run's steps (37q-ii-a), and
 *  says what stands in the way. Android 9 and earlier count steps with no permission. An iPhone asks once: after a no,
 *  only Settings turns it on. */
export async function askActivity(): Promise<StartProblem | null> {
  // No step counter code of this app's (a copy built before 37q-ii-a): said before Start (round one, L3).
  if (runMotionNative?.stepsStart === undefined) return "noCounter";
  if (runMotionNative.stepsCan?.() === false) return "noCounter";
  if (Platform.OS === "ios") {
    let answer = "ok";
    try {
      answer = (await runMotionNative.stepsAsk?.()) ?? "ok";
    } catch {
      // Not asked: Start reads the steps, and says so if they are not allowed.
    }
    return answer === "none" ? "noCounter" : answer === "settings" ? "activitySettings" : null;
  }
  if (Platform.OS !== "android") return null;
  if (Platform.Version < 29) return null;
  const permission = PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION;
  if (await PermissionsAndroid.check(permission)) return null;
  const answer = await PermissionsAndroid.request(permission);
  if (answer === PermissionsAndroid.RESULTS.GRANTED) return null;
  return answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? "activitySettings" : "activity";
}

/** Asks for the location, and says what stands in the way. Only "While Using the App" on an iPhone, never "Always" (41d):
 *  a run started on screen goes on with the screen locked with it. An iPhone with Precise Location off would record the run
 *  from a rough position, so it is said, as Android's approximate is. */
export async function askLocation(): Promise<StartProblem | null> {
  if (!(await Location.hasServicesEnabledAsync())) return "off";
  let answer = await Location.getForegroundPermissionsAsync();
  if (!answer.granted) {
    if (!answer.canAskAgain) return "settings";
    answer = await Location.requestForegroundPermissionsAsync();
    if (!answer.granted) return answer.canAskAgain ? "denied" : "settings";
  } else if (answer.android?.accuracy === "coarse") {
    // Approximate given before this press: Android asks once more, with its own Precise button.
    answer = await Location.requestForegroundPermissionsAsync();
  }
  if (answer.android?.accuracy === "coarse" || answer.ios?.accuracy === "reduced") return "approximate";
  return null;
}

export function RunLayerProvider({ children }: { children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const units: Units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  const run = useMyRun(me);
  const [shown, setShown] = useState(true);
  const [counting, setCounting] = useState<{ autoPause: boolean; guide: KeptRunGuide | null; indoor: { stepsOff: boolean } | null } | null>(null);
  const [done, setDone] = useState<RunDone>(null);
  // The run just saved keeps its page until Done (21o; Kd, 2026-12-29: "in that page there is no share button only after it
  // is saved and i went back"): Share is where Save was pressed. Only its own person's, whoever signs in next.
  const [savedRun, setSavedRun] = useState<LiveRun | null>(null);
  const keptOpen = savedRun !== null && savedRun.userId === me ? savedRun : null;
  // The saved run's id, from Save on: the recorder waits for Android's location to stop before it lets the run go, and Done
  // pressed meanwhile never brings its Save and Discard back (21o's review, L2).
  const [letGo, setLetGo] = useState<string | null>(null);
  const letting = useRef<Promise<void>>(Promise.resolve());
  const [startFailed, setStartFailed] = useState(false);
  const [kg, setKg] = useState(0);
  // A start that failed is the person's own: never said to whoever signs in next on this phone.
  useEffect(() => {
    setStartFailed(false);
  }, [me]);

  // The person's heart rate monitor (37f-i), kept on this phone for them.
  useEffect(() => {
    if (me !== null) void loadMonitor(me);
  }, [me]);

  // The account's units, kept with the run's choices: the voice speaks in them with the app closed.
  const signedIn = state.kind === "in";
  useEffect(() => {
    if (signedIn) void keepRunUnits(units);
  }, [signedIn, units]);
  // Another person's kept maximum heart rate is never kept on for this one (round one, H2).
  useEffect(() => {
    if (me !== null) void dropOtherHeartMax(me);
  }, [me]);

  // A finished run read back as the app opens whose Save had already put it in the outbox (the app closed between the
  // two steps of Save): forgotten at once, never shown as a summary to save twice (the second running hunt, E3).
  // Sent already counts too, and the summary is not drawn until the outbox has looked at its file: never shown, then
  // gone (round one, L4).
  const [openedFinished, setOpenedFinished] = useState<string | null>(null);
  const { outbox, view: outboxView } = useRunOutbox();
  const held =
    openedFinished !== null &&
    (outboxView.waiting.some((r) => r.runId === openedFinished) ||
      outboxView.refused.some((r) => r.runId === openedFinished) ||
      outboxView.saved.some((r) => r.id === openedFinished));
  useEffect(() => {
    if (!held || run?.runId !== openedFinished) return;
    setOpenedFinished(null);
    void forgetRun();
  }, [held, run, openedFinished]);
  // Decided once, when the outbox has looked at its file: a reopened summary it does not hold is the person's to save,
  // and their own Save, putting the run in the outbox, is never taken for this (round one's re-check, N1: the run's
  // files went before its write, and a full phone lost it).
  const decided = openedFinished !== null && outboxView.ready && !held;
  useEffect(() => {
    if (decided) setOpenedFinished(null);
  }, [decided]);
  const hidden = openedFinished !== null && run?.runId === openedFinished && (held || outbox === null || !outboxView.ready);
  const shownRun = hidden || (run !== null && run.runId === letGo) ? null : run;

  // The run kept on the phone, once: after the app was closed, it is there to carry on or finish. A
  // run whose service Android stopped (the phone restarted) is paused where its last point was.
  useEffect(() => {
    if (me === null) return;
    void loadRun().then(async (kept) => {
      if (kept !== null && kept.userId === me && kept.phase === "finished") setOpenedFinished(kept.runId);
      // An indoor run has no location service (37q-ii-a): its steps go on from where the phone's counter is.
      if (kept === null || kept.userId !== me || kept.phase !== "running" || kept.indoor != null) return;
      if (await Location.hasStartedLocationUpdatesAsync(RUN_TASK)) return;
      await pauseRun(kept.lastFix?.at ?? kept.startedAt);
    });
  }, [me]);

  // The recorder lets the saved run go once its page holds it, never before: the page is not drawn again from nothing.
  useEffect(() => {
    if (letGo !== null && run?.runId === letGo) letting.current = forgetRun().catch(() => undefined);
  }, [letGo, run]);

  // The person's weight, for the calories as the run goes (the server works them out again): read
  // when a run is there, never at every opening of the app.
  const hasRun = run !== null;
  const finished = run?.phase === "finished";
  useEffect(() => {
    if (me === null || !hasRun) return;
    // With no signal, the weight last read for this person: the summary's calories are the saved run's, never 70 kg's
    // (the second running hunt, E7).
    let answered = false;
    void readRunChoices().then(() => {
      const kept = runWeightFor(me);
      if (kept !== null && !answered) setKg(kept);
    });
    void session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema).then((answer) => {
      if (answer.kind !== "ok") return;
      answered = true;
      const weight = answer.data.user.weightKg ?? 0;
      setKg(weight);
      void keepRunWeight(me, weight);
    });
  }, [me, session, hasRun, finished]);

  // The person's step length as the server measures indoor runs with (37q-ii-a), kept for a Start with no signal: read
  // once Indoor is picked, and again after each run finished (a treadmill's distance may have taught it); never for
  // somebody who runs outdoors.
  const indoorPicked = useSyncExternalStore(subscribeRun, indoorChoice);
  const readStepLength = useCallback(async (who: string): Promise<void> => {
    const answer = await session.signedIn({ method: "GET", path: "/v1/geo/runs/step-length" }, stepLengthResponseSchema);
    if (answer.kind === "ok") await keepRunStepBasis(who, { heightCm: answer.data.stepLength.heightCm, factor: answer.data.stepLength.factor });
  }, [session]);
  useEffect(() => {
    if (me === null || !indoorPicked) return;
    void readStepLength(me);
  }, [me, readStepLength, finished, indoorPicked]);

  const start = useCallback(async (autoPause: boolean, guide: KeptRunGuide | null = null, anyway = false, withoutSteps = false): Promise<StartProblem | null> => {
    setStartFailed(false);
    if (indoorChoice()) {
      // Indoors (37q-ii-a): no location, and Physical activity asked for the steps, unless the person starts without.
      const asked = withoutSteps ? null : await askActivity();
      if (asked !== null) return asked;
      // The step length not yet read for this person: asked now, for a few seconds at most, so the run is measured as the
      // server will measure it (round one, L2); with no answer, the shared guess, which the server puts right at Save.
      if (me !== null && !runStepBasisKept(me)) {
        await Promise.race([readStepLength(me).catch(() => undefined), new Promise<void>((done) => setTimeout(done, STEP_LENGTH_WAIT_MS))]);
      }
      // Physical activity first, as Android asks it; then, only on a phone that limits this app, the battery, which takes the
      // run's service off with the screen off indoors too (37q-ii-b, as 37l outdoors).
      if (!anyway && batteryLimited()) return "battery";
      setDone(null);
      setSavedRun(null);
      setShown(true);
      setCounting({ autoPause, guide, indoor: { stepsOff: withoutSteps } });
      return null;
    }
    const problem = await askLocation();
    if (problem !== null) return problem;
    // The location first, as Android asks it; then, only on a phone that limits this app, the battery (37l).
    if (!anyway && batteryLimited()) return "battery";
    setDone(null);
    setSavedRun(null);
    setShown(true);
    setCounting({ autoPause, guide, indoor: null });
    return null;
  }, [me, readStepLength]);

  const go = useCallback(async () => {
    const count = counting;
    setCounting(null);
    if (count === null || me === null) return;
    // The run before it is let go first, or what clears that one would clear this one.
    await letting.current;
    Vibration.vibrate(300);
    try {
      // The phone's proper random source, as a workout's id (the two extra passes over running, security L3): the id is
      // the run's key on the server, and whoever saves an id first owns it.
      await startRun(me, newWorkoutId(), count.autoPause, Date.now(), count.guide, count.indoor === null ? null : { basis: runStepBasisFor(me), stepsOff: count.indoor.stepsOff });
    } catch {
      // The phone locked, or the app left, during the count: Android refuses the location service.
      await forgetRun();
      setDone(null);
      setStartFailed(true);
    }
  }, [counting, me]);

  const value = useMemo<RunLayerValue>(
    () => ({
      start,
      open: () => {
        setShown(true);
      },
      run: shownRun,
      units,
      done,
      savedOpen: keptOpen !== null,
      clearDone: () => {
        setDone(null);
      },
      startFailed,
      clearStartFailed: () => {
        setStartFailed(false);
      },
    }),
    [start, shownRun, units, done, keptOpen, startFailed],
  );

  const barUp = shownRun !== null && counting === null && !shown;
  const finishedRun = keptOpen ?? (shownRun?.phase === "finished" ? shownRun : null);
  const closeSaved = () => {
    setSavedRun(null);
  };
  return (
    <RunLayerContext.Provider value={value}>
      {/* Every tab's page keeps room at its foot for the bar while it is up. */}
      <BottomRoom.Provider value={barUp ? RUN_BAR_ROOM : 0}>{children}</BottomRoom.Provider>
      {barUp ? (
        <RunBar
          run={shownRun}
          units={units}
          kg={kg}
          onOpen={() => {
            setShown(true);
          }}
        />
      ) : null}
      <Modal
        visible={counting !== null || keptOpen !== null || (shownRun !== null && shown)}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          if (keptOpen !== null) closeSaved();
          else setShown(false);
        }}
      >
        {counting !== null ? (
          <Countdown onGo={() => void go()} />
        ) : finishedRun !== null ? (
          <Summary
            key={finishedRun.runId}
            run={finishedRun}
            units={units}
            kg={kg}
            saved={keptOpen !== null}
            onSaved={(name) => {
              setDone({ name, runId: finishedRun.runId });
              setSavedRun(finishedRun);
              setLetGo(finishedRun.runId);
            }}
            onDone={closeSaved}
          />
        ) : shownRun === null ? null : (
          <Live run={shownRun} units={units} kg={kg} onHide={() => { setShown(false); }} />
        )}
      </Modal>
    </RunLayerContext.Provider>
  );
}

// ── 3, 2, 1 ───────────────────────────────────────────────────────────────────────────────────

function Countdown({ onGo }: { onGo: () => void }) {
  const [left, setLeft] = useState(COUNT_FROM);
  const went = useRef(false);
  useEffect(() => {
    if (left <= 0) {
      if (!went.current) {
        went.current = true;
        onGo();
      }
      return undefined;
    }
    const timer = setTimeout(() => {
      setLeft((n) => n - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [left, onGo]);
  return (
    <View style={styles.countPage}>
      <View style={styles.countRing} accessible accessibilityLabel={`Starting in ${String(Math.max(left, 1))}`}>
        <Txt style={styles.countNumber}>{String(Math.max(left, 1))}</Txt>
      </View>
      <Txt kind="body" colour="textSoft" style={styles.countWord}>
        Get ready
      </Txt>
      <Button
        kind="link"
        label="Start now"
        style={styles.startNow}
        onPress={() => {
          if (went.current) return;
          went.current = true;
          onGo();
        }}
      />
    </View>
  );
}

// ── The run ───────────────────────────────────────────────────────────────────────────────────

/** Seconds a second ticks, and the run's numbers worked out again: often on a short run, less often
 *  on a long one, so the phone never labours. Only while the screen is on and the app in front. */
function useLiveNumbers(run: LiveRun, kg: number): { now: number; sums: RunSums | null } {
  const [now, setNow] = useState(Date.now());
  const [sums, setSums] = useState<RunSums | null>(null);
  const lastWork = useRef(0);
  useEffect(() => {
    let active = AppState.currentState !== "background";
    const heard = AppState.addEventListener("change", (next) => {
      active = next !== "background";
    });
    const timer = setInterval(() => {
      if (!active) return;
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
      heard.remove();
    };
  }, []);
  const count = marksOf(run);
  useEffect(() => {
    if (runIsFull(run, now)) void finishRun();
  }, [run, now]);
  // Paused, nothing the numbers are worked out from changes until a point, a pause or a still stretch comes: they
  // are not worked out again (37o, A11: a day's run took the phone 1.4 s each time, paused or not).
  const lastPaused = useRef<string | null>(null);
  /** The stop of the count going on; null when none is. */
  const working = useRef<(() => void) | null>(null);
  useEffect(() => {
    // Indoors the steps' distance is little work: worked out again each second, so it keeps up with the steps (37q-ii-a).
    const every = run.indoor != null ? 500 + count * 0.05 : 2000 + count * 0.1;
    if (sums !== null && now - lastWork.current < every) return;
    const open = run.pauses[run.pauses.length - 1];
    const from = run.phase === "paused" ? `${String(count)} ${String(run.pauses.length)} ${String(open?.[0])} ${String(run.still.length)} ${String(run.datedBack.length)} ${String(kg)}` : null;
    if (sums !== null && from !== null && from === lastPaused.current) return;
    // One count at a time: the next starts once this one is on screen.
    if (working.current !== null) return;
    lastPaused.current = from;
    lastWork.current = now;
    working.current = sumsInSlices(run, elapsedMs(run, now), kg, (made) => {
      working.current = null;
      setSums(made);
    });
  }, [now, count, run, kg, sums]);
  useEffect(
    () => () => {
      working.current?.();
      working.current = null;
    },
    [],
  );
  return { now, sums };
}

type Gps = { word: string; tone: "good" | "weak" | "none" };
export function gpsLight(lastFix: LiveRun["lastFix"], now: number): Gps {
  if (lastFix === null || now - lastFix.at > 8000) return { word: "Finding GPS", tone: "none" };
  if (lastFix.accuracyM !== null && lastFix.accuracyM > 20) return { word: "Weak GPS", tone: "weak" };
  return { word: "GPS", tone: "good" };
}

function GpsPill({ gps }: { gps: Gps }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={gps.word}>
      <View style={[styles.dot, gps.tone === "good" ? styles.dotGood : gps.tone === "weak" ? styles.dotWeak : styles.dotNone]} />
      <Txt kind="small" colour="text">
        {gps.word}
      </Txt>
    </View>
  );
}

/** Room the run's own bar keeps over a page's foot, above the tab bar (37b-i). */
export const RUN_BAR_ROOM = 92;

/** The run that is on, seen from every tab once its own screen is put away (Kd, 37b-i: "when I am out
 *  of running page mid a run there is no pop up or button of run that is still on"): what it is doing,
 *  its time and distance, and a tap opens it again. */
function RunBar({ run, units, kg, onOpen }: { run: LiveRun; units: Units; kg: number; onOpen: () => void }) {
  const insets = useSafeAreaInsets();
  const { now, sums } = useLiveNumbers(run, kg);
  const word = run.phase === "finished" ? "Run finished" : run.phase === "paused" ? "Run paused" : "Run in progress";
  const line = run.phase === "finished" ? "Not saved yet · Open to save" : `${clock(movingMsOf(run, now) / 1000)} · ${distance(sums?.distanceM ?? 0, units)} ${unitWord(units)}`;
  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom: sizes.tabBar + insets.bottom + 10 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open run" onPress={onOpen} style={({ pressed }) => [styles.bar, pressed ? styles.pressed : null]}>
        <View style={[styles.barDot, run.phase === "running" ? styles.barDotOn : styles.barDotOff]} />
        <View style={styles.grow}>
          <Txt kind="strong" numberOfLines={1}>
            {word}
          </Txt>
          <Txt kind="small" colour="textSoft" numberOfLines={1}>
            {line}
          </Txt>
        </View>
        <Txt kind="small" colour="orange" style={styles.barOpen}>
          Open
        </Txt>
      </Pressable>
    </View>
  );
}

function Live({ run, units, kg, onHide }: { run: LiveRun; units: Units; kg: number; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  // On a wide screen the map's panel is a column in the middle, as wide as the page's (21h-iii-a); a phone's runs across.
  const panelSide = useColumnSide() - sizes.edge;
  // The map's top row stays clear of a camera's hole at the screen's edge (round one, L1).
  const freed = useFreedSides();
  // The numbers in two halves on a tablet: one box each way of what a phone shows one under another.
  const wide = useAcross(1, 400, 2) === 2;
  const { session } = useSession();
  const { now, sums } = useLiveNumbers(run, kg);
  // The time since Go less the pauses, which never goes back; the summary's Moving time leaves out
  // standing with no pause too.
  const moving = movingMsOf(run, now) / 1000;
  const metres = sums?.distanceM ?? 0;
  // Indoors (37q-ii-a): the steps a minute now, from the counts the phone has kept.
  const perMinute = run.indoor == null || run.indoor.stepsOff ? null : run.phase === "paused" ? 0 : stepsAMinute(run.indoor.counts, now - run.startedAt, run.pauses[run.pauses.length - 1]?.[1] ?? 0);
  const per = units === "imperial" ? METRES_PER_MILE : 1000;
  const isPaused = run.phase === "paused";
  const [busy, setBusy] = useState(false);
  // The map first (Kd, 37b-i: "when run start it should be by default map"), Numbers beside Pause.
  const [view, setView] = useState<"map" | "numbers">("map");
  const [panel, setPanel] = useState(0);
  // Whether the map under the run drew its streets (no data signal, or the map's company down): said over it, as the
  // summary's map says it (the second running hunt, F1).
  const [mapDrawn, setMapDrawn] = useState<boolean | null>(null);
  const source = useMapSource(session);
  const lastPoint = run.points[run.points.length - 1];
  // Before the run's first point, the map opens where Android last knew the phone was, in the last two minutes
  // and sure to GPS_WORST_ACCURACY_M, never a dark space (the hunt's A9); the GPS light still says Finding GPS.
  const indoor = run.indoor ?? null;
  const noPlace = indoor === null && run.here === null && lastPoint === undefined;
  const [before, setBefore] = useState<readonly [number, number] | null>(null);
  useEffect(() => {
    if (!noPlace) return undefined;
    let live = true;
    Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MS, requiredAccuracy: GPS_WORST_ACCURACY_M }).then(
      (where) => {
        if (live && where !== null) setBefore([where.coords.latitude, where.coords.longitude]);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [noPlace]);
  // The dot is where the phone last said the person is, which a pause or a stop never holds back; the
  // route ends where the run last counted a point.
  const here: readonly [number, number] | null = run.here ?? (lastPoint === undefined ? (noPlace ? before : null) : [lastPoint[1], lastPoint[2]]);
  const scheme = useMapScheme(here);
  const track = sums !== null && sums.track.length > 0 ? sums.track : here === null ? [] : [here];
  const press = (work: () => Promise<unknown>) => () => {
    if (busy) return;
    setBusy(true);
    void work().finally(() => {
      setBusy(false);
    });
  };
  // Indoors (37q-ii-a) there is no map: the big numbers.
  const onMap = view === "map" && indoor === null;
  // The heart rate now from the person's monitor (37f-i); none shown without one.
  const heartNowShown = useHeartNow(true);
  // With no heart rate, the pill opens the monitor box, where what stands in the way is said with its button (37n).
  const [monitorOpen, setMonitorOpen] = useState(false);
  // The maximum the zones are worked from (37f-ii-a): read once as the run opens, kept if the signal goes.
  const heartMaxRead = useHeartMax().read;
  // Kept with the run's choices for this person, so the voice says the zone with the app closed (37f-ii-b);
  // before the read answers (no signal at Go), the pill shows the zone from what is kept, as the voice says it.
  const heartMaxKnown = heartMaxRead.kind === "ok";
  const readMax = heartMaxRead.kind === "ok" ? heartMaxRead.data.max : null;
  useEffect(() => {
    if (heartMaxKnown) void keepRunHeartMax(run.userId, readMax);
  }, [heartMaxKnown, readMax, run.userId]);
  const heartMaxNow = heartMaxKnown ? readMax : runHeartMaxFor(run.userId);
  // Today's planned run (37d-ii): the step, what is left of it, and the next.
  const guide = run.guide === null ? null : <RunGuideCard guide={run.guide} movingMs={movingMsOf(run, now)} metres={metres} units={units} paused={isPaused} onSkip={press(() => skipStep())} />;
  const top = (
    <View style={styles.liveTop}>
      {isPaused ? (
        <View style={styles.pausedRow}>
          <View style={styles.pausedTag}>
            <Txt kind="small" colour="orange">
              {run.pausedByPerson ? "Paused" : "Auto-paused"}
            </Txt>
          </View>
          {run.pausedByPerson ? null : <Button kind="link" label="Turn off Auto-pause" onPress={press(() => chooseAutoPause(false))} />}
        </View>
      ) : (
        <View style={styles.pills}>
          {indoor === null ? (
            <GpsPill gps={gpsLight(run.lastFix, now)} />
          ) : (
            <View style={styles.pill} accessible accessibilityLabel="Indoor run">
              <Icon name="house" size={16} colour="orange" />
              <Txt kind="small" colour="text">
                Indoor
              </Txt>
            </View>
          )}
          {heartNowShown.monitor === null ? null : (
            <HeartPill
              bpm={heartNowShown.bpm}
              max={heartMaxNow}
              bluetooth={heartNowShown.bluetooth}
              {...(heartNowShown.bpm === null
                ? {
                    onPress: () => {
                      setMonitorOpen(true);
                    },
                  }
                : {})}
            />
          )}
        </View>
      )}
      <HeartMonitorSheet
        open={monitorOpen}
        monitor={heartNowShown.monitor}
        onClose={() => {
          setMonitorOpen(false);
        }}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="Back to the app" onPress={onHide} hitSlop={10} style={[styles.hide, onMap ? styles.hideOnMap : null]}>
        <Icon name="down" size={22} colour={onMap ? "text" : "textSoft"} />
      </Pressable>
    </View>
  );
  const controls = (
    <View style={styles.controls}>
      {indoor !== null ? (
        // No map to change to indoors: while running, the width of the side button, so Pause stays in the middle; paused,
        // nothing, so Finish and Resume stand in the middle together (as the drawing).
        isPaused ? null : <View style={styles.sideSpace} />
      ) : (
        <SideButton
          icon={onMap ? "timer" : "map"}
          label={onMap ? "Numbers" : "Map"}
          onPress={() => {
            setView(onMap ? "numbers" : "map");
          }}
        />
      )}
      {isPaused ? (
        <>
          <RoundButton key="finish" label="Finish" kind="ghost" busy={busy} onPress={press(() => finishRun())} />
          <RoundButton key="resume" label="Resume" kind="main" busy={busy} onPress={press(() => resumeRun())} />
        </>
      ) : (
        <>
          <RoundButton key="pause" label="Pause" kind="main" busy={busy} onPress={press(() => pauseRun())} />
          {/* Keeps Pause in the middle, the side button's width on the other side. */}
          <View style={styles.sideSpace} />
        </>
      )}
    </View>
  );

  if (onMap) {
    return (
      <View style={styles.mapPage}>
        {track.length === 0 ? null : (
          <View style={StyleSheet.absoluteFill}>
            <RunMap track={track} starts={sums?.trackStarts ?? [0]} here={here} units={units} mode="live" scheme={scheme} source={source} under={panel} over={insets.top + 64} onDrawn={setMapDrawn} testID="live-map" />
          </View>
        )}
        {isPaused ? <View style={styles.pausedBar} /> : null}
        <View pointerEvents="box-none" style={[styles.mapTop, { paddingTop: insets.top + 12, paddingLeft: 18 + freed.left, paddingRight: 18 + freed.right }]}>
          {top}
          {mapDrawn === false && track.length > 0 ? (
            <View style={[styles.pill, styles.mapNote]}>
              <Txt kind="small" colour="text">
                The map can't load right now.
              </Txt>
            </View>
          ) : null}
        </View>
        <View
          style={[styles.panel, { paddingBottom: insets.bottom + 20, left: panelSide, right: panelSide }]}
          onLayout={(e) => {
            setPanel(Math.round(e.nativeEvent.layout.height));
          }}
        >
          {guide}
          <View style={styles.panelFigures}>
            <Figure label="Time" value={clock(moving)} dim={isPaused} />
            <Figure label="Distance" value={distance(metres, units)} unit={unitWord(units)} dim={isPaused} />
            <Figure label="Current pace" value={currentPace(run.points, pacing(run), units, now - run.startedAt)} unit={paceWord(units)} dim={isPaused} />
          </View>
          {controls}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.livePage, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      {isPaused ? <View style={styles.pausedBar} /> : null}
      {/* On a wide screen the run's numbers and its buttons stay a column in the middle (21h-iii-a). */}
      <View testID="live-column" style={styles.liveColumn}>
        {top}
        <ScrollView style={styles.grow} contentContainerStyle={styles.liveNumbers}>
          {guide === null ? null : <View style={styles.guideOnNumbers}>{guide}</View>}
          {/* On a tablet the time and distance stand on the left, the rest on the right (21h-iii-a); one under another on a
              phone. */}
          <View style={wide ? styles.liveHalves : null}>
            <View style={wide ? styles.liveHalf : null}>
              <Txt kind="eyebrow" colour="textFaint">
                Time
              </Txt>
              <Txt style={[styles.bigTime, isPaused ? styles.dim : null]} fit numberOfLines={1}>
                {clock(moving)}
              </Txt>
              <View style={styles.distanceRow}>
                <View style={styles.grow}>
                  <Txt kind="eyebrow" colour="textFaint">
                    Distance
                  </Txt>
                  <Txt style={[styles.bigDistance, isPaused ? styles.dim : null]} fit numberOfLines={1}>
                    {distance(metres, units)}
                    <Txt style={styles.unit}> {unitWord(units)}</Txt>
                  </Txt>
                </View>
                {indoor !== null ? (
                  <View style={[styles.stepsArt, isPaused ? styles.stepsArtDim : null]} accessible={false}>
                    <Icon name="footprints" size={44} colour="orange" />
                  </View>
                ) : sums !== null && sums.track.length > 1 ? (
                  <View style={styles.trace}>
                    <RouteLine track={sums.track} starts={sums.trackStarts} units={units} height={110} marks={false} live={run.phase === "running"} testID="live-route" />
                  </View>
                ) : null}
              </View>
            </View>
            <View style={wide ? styles.liveHalf : null}>
              <View style={[styles.pairs, wide ? styles.pairsFirst : null]}>
                <Figure
                  label="Current pace"
                  value={indoor !== null ? indoorPace(perMinute, run.phase === "running", indoor.basis, units) : currentPace(run.points, pacing(run), units, now - run.startedAt)}
                  unit={paceWord(units)}
                  dim={isPaused}
                />
                {/* No average until there is ground to average: a standing start reads as no pace. */}
                <Figure label="Average pace" value={pace(moving, metres < 50 ? 0 : metres, units)} unit={paceWord(units)} dim={isPaused} />
              </View>
              {/* Indoors the steps are the run's own number: under the pace, before the heart rate (seen without a scroll). */}
              {indoor === null ? null : (
                <View style={styles.pairs}>
                  <Figure label="Steps" value={indoor.stepsOff && indoor.steps <= 0 ? "Off" : runStepsOf(indoor).toLocaleString("en-US")} dim={isPaused} />
                  <Figure label="Steps a minute" value={indoor.stepsOff || perMinute === null ? "--" : String(perMinute)} dim={isPaused} />
                </View>
              )}
              {heartNowShown.monitor === null ? null : (
                <View style={styles.pairs}>
                  <Figure label="Heart rate" value={heartNowShown.bpm === null ? noSignalWords(heartNowShown.bluetooth) : String(heartNowShown.bpm)} {...(heartNowShown.bpm === null ? {} : { unit: "bpm" })} dim={isPaused} />
                </View>
              )}
              <View style={styles.pairs}>
                <Figure label="Calories" value={String(sums?.kcal ?? 0)} dim={isPaused} />
                <Figure label={units === "imperial" ? "This mile" : "This km"} value={distance(metres % per, units)} unit={unitWord(units)} dim={isPaused} />
              </View>
            </View>
          </View>
        </ScrollView>
        {controls}
      </View>
    </View>
  );
}

/** The run's second thing to do, beside its main button: the map or the big numbers. */
/** A round button beside the main one, its word under it: Numbers beside Pause, Today's run beside START. */
export function SideButton({ icon, label, say, onPress }: { icon: IconName; label: string; say?: string; onPress: () => void }) {
  return (
    <View style={styles.sideWrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={say ?? label} onPress={onPress} style={({ pressed }) => [styles.side, pressed ? styles.pressed : null]}>
        <Icon name={icon} size={22} />
      </Pressable>
      <Txt kind="small" colour="textSoft" numberOfLines={1} fit style={styles.roundLabel}>
        {label}
      </Txt>
    </View>
  );
}

function Figure({ label, value, unit, dim }: { label: string; value: string; unit?: string; dim: boolean }) {
  return (
    <View style={styles.figure}>
      {/* One line, so the three numbers under the map stand level on a small phone (37b-i). */}
      <Txt kind="eyebrow" colour="textFaint" numberOfLines={1} fit>
        {label}
      </Txt>
      <Txt style={[styles.figureValue, dim ? styles.dim : null]} fit numberOfLines={1}>
        {value}
        {unit === undefined ? null : <Txt style={styles.figureUnit}> {unit}</Txt>}
      </Txt>
    </View>
  );
}

function RoundButton({ label, kind, onPress, busy }: { label: "Pause" | "Resume" | "Finish"; kind: "main" | "ghost"; onPress: () => void; busy: boolean }) {
  return (
    <View style={styles.roundWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy }}
        onPress={onPress}
        style={({ pressed }) => [styles.round, kind === "main" ? styles.roundMain : styles.roundGhost, pressed ? styles.pressed : null]}
      >
        {label === "Pause" ? (
          <View style={styles.pauseMark}>
            <View style={styles.pauseBar} />
            <View style={styles.pauseBar} />
          </View>
        ) : label === "Finish" ? (
          <View style={styles.stopMark} />
        ) : (
          <Icon name="play" size={34} colour="onOrange" />
        )}
      </Pressable>
      <Txt kind="small" colour="textSoft" style={styles.roundLabel}>
        {label}
      </Txt>
    </View>
  );
}

// ── After Finish ──────────────────────────────────────────────────────────────────────────────

/** The finished run: Save or Discard; once `saved`, the same page with where the run is now, Share and Done in their place (21o),
 *  and nothing left to change on it: what is changed after Save is changed on the run's own page. */
function Summary({ run, units, kg, saved, onSaved, onDone }: { run: LiveRun; units: Units; kg: number; saved: boolean; onSaved: (name: string) => void; onDone: () => void }) {
  // The pace chart is KWAZO Pro's (21e-iii).
  const free = useProNow() === "free";
  const { outbox, view } = useRunOutbox();
  const insets = useSafeAreaInsets();
  const clockStrip = useTopStrip();
  const finished = run.finishedMs ?? 0;
  const indoor = run.indoor ?? null;
  // The treadmill's distance typed after Finish (37q-ii-a), in metres; null with none.
  const [treadmillM, setTreadmillM] = useState<number | null>(null);
  const indoorNow = useMemo(() => (indoor === null ? null : indoorSumsAt(run, finished, kg, treadmillM)), [run, indoor, finished, kg, treadmillM]);
  const sums = useMemo(() => indoorNow ?? sumsAt(run, finished, kg), [indoorNow, run, finished, kg]);
  // The heart rate as the server will work it out (37f-i): the same rule, the same readings.
  const heart = useMemo(() => heartSums(run.heart, closedPauses(run, finished), finished), [run, finished]);
  // The heart rate chart and zones (37f-ii-a), as the server will work them out at Save, from the maximum
  // known now: one set here gives this run its zones.
  const heartMaxRead = useHeartMax().read;
  const maxNow = heartMaxRead.kind === "ok" ? heartMaxRead.data.max : null;
  const heartLine = useMemo(() => heartLineOf(run.heart, closedPauses(run, finished), finished, sums.paceSpans), [run, finished, sums]);
  const zoneSeconds = useMemo(() => heartZoneSeconds(run.heart, closedPauses(run, finished), finished, maxNow), [run, finished, maxNow]);
  const [settingMax, setSettingMax] = useState(false);
  const { session } = useSession();
  const startedAt = trueStart(run);
  const [name, setName] = useState(runName(startedAt));
  const [naming, setNaming] = useState(false);
  const [effort, setEffort] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notKept, setNotKept] = useState(false);
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const scroller = useRef<ScrollView>(null);
  // What the server is sent: asked for the climb now (37b-ii), and saved with the same points at Save.
  const sent = useMemo((): RunClimbRequest => sentOf(run), [run]);
  // Indoors no climb is asked: there is no route (37q-ii-a).
  const climb = useRunClimb(indoor === null ? session : null, sent);
  // The person's records as the server last gave them (37c-ii): the boxes wait for them, and a read that
  // fails (no signal) shows none, never a record the run may not have set. Read again each time the server
  // takes a run; while another run still waits on the phone, the server's records may not hold it, so no
  // box is shown (round one, H3).
  const [records, setRecords] = useState<RunRecords | null>(null);
  const otherWaiting = view.waiting.some((r) => r.runId !== run.runId);
  useEffect(() => {
    let live = true;
    // No box from the read before: it may not hold the run the server has just taken (the re-check's Low).
    setRecords(null);
    void session.signedIn({ method: "GET", path: RECORDS_PATH }, runRecordsSchema).then((answer) => {
      if (live && answer.kind === "ok") setRecords(answer.data);
    });
    return () => {
      live = false;
    };
  }, [session, view.sent]);
  // An indoor run never sets a record (Kd, 2026-11-28, `rulings/2026-11-28-37q-i.md`).
  const beatenNow = records === null || otherWaiting || indoor !== null ? [] : newRecords(sums.bests, sums.distanceM, records, units);
  const zonesNow = zoneSeconds === null || maxNow === null ? null : { max: maxNow, seconds: zoneSeconds };
  // As it stood at Save: the server's records hold this run from then on, and would take its new record away.
  const [atSave, setAtSave] = useState<typeof beatenNow | null>(null);
  const beaten = saved && atSave !== null ? atSave : beatenNow;

  const save = async () => {
    if (outbox === null || busy) return;
    setBusy(true);
    const kept = name.trim() === "" ? runName(startedAt) : name.trim().slice(0, 60);
    const body = saveRequestOf(run, sent, kept, effort, note.trim() === "" ? null : note.trim().slice(0, 1000), indoor === null ? null : treadmillM);
    // The recorder's own files go only once the outbox holds the run on the phone (round one, L1): `onSaved` lets them go.
    if (!(await outbox.add(body))) {
      setBusy(false);
      setNotKept(true);
      return;
    }
    // Said at once; the send goes on behind, and this page and the Running page say when the server has it.
    setBusy(false);
    setNotKept(false);
    setNaming(false);
    setName(kept);
    setAtSave(beatenNow);
    setSending(true);
    onSaved(kept);
    scroller.current?.scrollTo({ y: 0, animated: true });
    await outbox.send();
    setSending(false);
  };
  const refused = saved ? view.refused.find((r) => r.runId === run.runId) : undefined;
  const waits = saved && refused === undefined && view.waiting.some((r) => r.runId === run.runId);
  const deleted = saved && view.deleted.includes(run.runId);
  const onServer = saved && refused === undefined && !waits && !deleted;
  // The zones as the server worked them out, once it has the run; until then as it will, from the maximum known now (21o's
  // review, H1: "No heart rate zones for this run" was said while the server was adding them).
  const asSaved = saved ? view.saved.find((r) => r.id === run.runId) : undefined;
  const zones = asSaved === undefined ? zonesNow : asSaved.heartZones;
  const zonesKnown = asSaved !== undefined || (onServer && heartMaxRead.kind === "ok");

  return (
    <View style={styles.summaryPage}>
      <ScrollView ref={scroller} contentContainerStyle={[styles.summaryBody, { paddingBottom: 24 }]} keyboardShouldPersistTaps="handled" scrollEventThrottle={STRIP_THROTTLE} onScroll={clockStrip.onScroll}>
        <StripPicture strip={clockStrip} style={styles.bleed}>
          <PictureTop
            picture={runPicture(startedAt)}
            tall={0.7}
            eyebrow={runWhen(startedAt)}
            foot={
              saved ? (
                <Txt kind="hero" numberOfLines={2}>
                  {name}
                </Txt>
              ) : naming ? (
                <View style={styles.nameBox}>
                  <TextInput
                    accessibilityLabel="Run name"
                    value={name}
                    onChangeText={setName}
                    maxLength={60}
                    autoFocus
                    onSubmitEditing={() => {
                      setNaming(false);
                    }}
                    onBlur={() => {
                      setNaming(false);
                    }}
                    style={styles.nameInput}
                    selectionColor={colours.orange}
                  />
                </View>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${name}`} onPress={() => { setNaming(true); }} style={styles.nameRow}>
                  <Txt kind="hero" numberOfLines={2} style={styles.nameText}>
                    {name}
                  </Txt>
                  <View style={styles.pen}>
                    <Icon name="pen" size={14} />
                  </View>
                </Pressable>
              )
            }
          />
        </StripPicture>
        {/* On a wide screen the run's figures stay a column in the middle (21h-iii-a); its picture runs across. */}
        <View testID="summary-column" style={styles.summaryColumn}>
          {beaten.map((rec) => (
            <NewRecordBox key={rec.kind} rec={rec} units={units} />
          ))}
          <RunFigures
            distanceM={sums.distanceM}
            movingS={sums.movingS}
            elapsedS={sums.elapsedS}
            leftOutM={sums.leftOutM}
            leftOutS={sums.leftOutS}
            kcal={sums.kcal}
            climb={climb}
            units={units}
            heart={heart}
            {...(indoorNow === null ? {} : { indoor: { steps: indoorNow.steps, from: indoorNow.distanceFrom } })}
          />
          {indoorNow === null ? (
            <RouteCard track={sums.track} starts={sums.trackStarts} units={units} name={name} distanceM={sums.distanceM} movingS={sums.movingS} />
          ) : saved ? null : (
            <TreadmillCard units={units} stepsM={indoorNow.stepsM} movingS={indoorNow.movingS} taken={indoorNow.distanceFrom === "treadmill"} onTyped={setTreadmillM} />
          )}
          <PaceCard paceLine={sums.paceLine} hillLine={climb.kind === "done" ? climb.hills : []} distanceM={sums.distanceM} movingS={sums.movingS} units={units} locked={free && sums.paceLine.length >= 2} />
          <HeartCard
            heartAvg={heart?.avg ?? null}
            heartMax={heart?.max ?? null}
            line={heartLine}
            zones={zones}
            maxRead={heartMaxRead}
            distanceM={sums.distanceM}
            units={units}
            when={!saved ? "summary" : refused !== undefined || deleted ? "lost" : zonesKnown ? "saved" : "sending"}
            onSetMax={() => {
              setSettingMax(true);
            }}
          />
          <HeartMaxSheet
            open={settingMax}
            onClose={() => {
              setSettingMax(false);
            }}
          />
          <SplitsCard splits={units === "imperial" ? sums.splitsMi : sums.splitsKm} units={units} />
          {saved ? null : (
            <>
              <FeelCard effort={effort} onPick={setEffort} />
              <NoteCard note={note} onChange={setNote} />
            </>
          )}
        </View>
      </ScrollView>
      {clockStrip.strip}
      {/* Save and Discard always on screen, under the run however long its page: a finished run is
          never left unsaved because its buttons were out of sight (Kd, 2026-11-26). */}
      <View style={[styles.summaryFoot, { paddingBottom: insets.bottom + 12 }]}>
        {saved ? (
          <View testID="run-saved" style={styles.summaryFootLines}>
            <View style={styles.savedLine} accessibilityLiveRegion="polite">
              <Icon name={onServer ? "check" : refused !== undefined ? "warn" : deleted ? "trash" : "phone"} size={20} colour={onServer ? "goodText" : refused !== undefined ? "badText" : deleted ? "textSoft" : "orangeLight"} />
              <View style={styles.grow}>
                <Txt kind="strong" colour={refused !== undefined ? "badText" : "text"}>
                  {onServer ? "Saved to your account" : refused !== undefined ? refused.message : deleted ? "This run was deleted." : "Saved on this phone"}
                </Txt>
                {onServer || refused !== undefined || deleted ? null : (
                  <Txt kind="small">{view.failing.includes(run.runId) ? "Not sent yet. Trying again soon." : sending ? "Sending…" : "It will be sent when you're online."}</Txt>
                )}
              </View>
            </View>
            <View style={styles.summaryActions}>
              {/* Each in a half of its own: a button that came beside another, the phone drew narrower than it. */}
              <View style={styles.grow}>
                <Button wide kind={waits || deleted ? "main" : "plain"} label="Done" onPress={onDone} />
              </View>
              {refused === undefined ? null : (
                <View style={styles.grow}>
                  <Button
                    wide
                    label="Try again"
                    say={`Send ${name} again`}
                    busy={sending}
                    onPress={() => {
                      setSending(true);
                      void outbox?.retryRefused(run.runId).then(() => outbox.send()).then(() => { setSending(false); });
                    }}
                  />
                </View>
              )}
              {onServer ? (
                <View style={styles.grow}>
                  <Button wide icon="shareUp" label="Share" say={`Share ${name}`} onPress={() => { setSharing(true); }} />
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View testID="summary-foot" style={styles.summaryFootLines}>
            {notKept ? (
              <Txt kind="small" colour="badText" style={styles.centredWords}>
                Your run couldn't be kept on this phone. Press Save run again.
              </Txt>
            ) : null}
            <View style={styles.summaryActions}>
              <Button
                kind="dangerLink"
                label="Discard run"
                onPress={() => {
                  setAsking(true);
                }}
              />
              <Button label="Save run" onPress={() => void save()} busy={busy} style={styles.grow} />
            </View>
          </View>
        )}
      </View>
      <SharePage what={sharing && onServer ? { kind: "run", id: run.runId } : null} units={units} onClose={() => { setSharing(false); }} />
      <Sheet
        open={asking}
        title="Discard this run?"
        onClose={() => {
          setAsking(false);
        }}
      >
        <Txt kind="body" colour="textSoft">
          {`${distance(sums.distanceM, units)} ${unitWord(units)} in ${clock(sums.movingS)} won't be saved.`}
        </Txt>
        <Button
          kind="danger"
          label="Discard run"
          wide
          onPress={() => {
            setAsking(false);
            void forgetRun();
          }}
        />
        <Button
          kind="link"
          label="Keep run"
          style={styles.centred}
          onPress={() => {
            setAsking(false);
          }}
        />
      </Sheet>
    </View>
  );
}

/** Opens Android's settings for this app, where location is turned on. */
export const openAppSettings = (): void => {
  void Linking.openSettings();
};

/** The live page's own edge. */
const LIVE_SIDE = 22;

const styles = StyleSheet.create({
  grow: { flex: 1 },
  creditButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: sizes.round,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.veil,
    borderWidth: 1,
    borderColor: colours.grab,
  },
  // Room on the right for the (i), so a long number never runs under it.
  climbTile: { paddingRight: 56 },
  creditList: { gap: 12 },
  shrink: { flexShrink: 1 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dim: { color: colours.textDim },
  pressed: { opacity: 0.85 },
  // 3, 2, 1
  countPage: { flex: 1, backgroundColor: colours.page, alignItems: "center", justifyContent: "center", gap: 18 },
  countRing: {
    width: 240,
    height: 240,
    borderRadius: sizes.round,
    borderWidth: 3,
    borderColor: colours.orange,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: shadows.roundButton,
  },
  countNumber: { fontFamily: fonts.bold, fontSize: 140, lineHeight: 160, color: colours.text },
  countWord: { marginTop: 18 },
  startNow: { alignSelf: "center" },
  // The run
  livePage: { flex: 1, backgroundColor: colours.page, paddingHorizontal: LIVE_SIDE },
  liveColumn: { ...PAGE_COLUMN, maxWidth: PAGE_MOST - LIVE_SIDE * 2, flex: 1 },
  liveHalves: { flexDirection: "row", gap: 40 },
  liveHalf: { flex: 1, minWidth: 0 },
  pairsFirst: { borderTopWidth: 0, marginTop: 0, paddingTop: 0 },
  pausedBar: { position: "absolute", top: 0, left: 0, right: 0, height: 5, backgroundColor: colours.orange, boxShadow: shadows.dotGlow },
  liveTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: sizes.press },
  hide: { width: sizes.press, height: sizes.press, alignItems: "center", justifyContent: "center" },
  // The run's own bar, over every tab while its screen is put away (37b-i).
  barWrap: { position: "absolute", left: 12, right: 12 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: sizes.boxRadius,
    backgroundColor: colours.raised,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    boxShadow: shadows.sheet,
  },
  barDot: { width: 10, height: 10, borderRadius: sizes.round },
  barDotOn: { backgroundColor: colours.orange, boxShadow: shadows.dotGlow },
  barDotOff: { backgroundColor: colours.textFaint },
  barOpen: { fontFamily: fonts.bold },
  // Over the map: a round of the page's own dark, so the arrow reads on a light map too.
  hideOnMap: { borderRadius: sizes.round, backgroundColor: colours.veil, borderWidth: 1, borderColor: colours.lineStrong },
  // The run on the map (37b-i): the map under everything, the top over it, the numbers at the foot.
  mapPage: { flex: 1, backgroundColor: colours.page },
  mapTop: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 18 },
  mapNote: { alignSelf: "flex-start", marginTop: 10 },
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colours.page,
    borderTopLeftRadius: sizes.boxRadius,
    borderTopRightRadius: sizes.boxRadius,
    paddingTop: 22,
    paddingHorizontal: 22,
    boxShadow: shadows.sheet,
  },
  panelFigures: { flexDirection: "row", gap: 12 },
  guideOnNumbers: { marginBottom: 14 },
  sideWrap: { alignItems: "center", width: 84, paddingTop: 20 },
  side: { width: 56, height: 56, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colours.grab, backgroundColor: colours.fill },
  sideSpace: { width: 84 },
  // After Finish, the map of the run and its full size.
  mapBox: { height: 250, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: colours.line, backgroundColor: colours.tabBar },
  bigTop: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  bigTitle: { flexShrink: 1, borderRadius: 14, backgroundColor: colours.veil, borderWidth: 1, borderColor: colours.lineStrong, paddingHorizontal: 12, paddingVertical: 6 },
  bigName: { fontFamily: fonts.bold },
  pill: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: sizes.round, backgroundColor: colours.veil, borderWidth: 1, borderColor: colours.lineStrong },
  pills: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, flexWrap: "wrap" },
  dot: { width: 8, height: 8, borderRadius: sizes.round },
  dotGood: { backgroundColor: colours.good, boxShadow: `0 0 10px ${colours.good}` },
  dotWeak: { backgroundColor: colours.gold },
  dotNone: { backgroundColor: colours.textFaint },
  pausedRow: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  pausedTag: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: sizes.round, backgroundColor: colours.orangeFill, borderWidth: 1, borderColor: colours.orangeLine },
  liveNumbers: { paddingTop: 22, gap: 6, paddingBottom: 24 },
  bigTime: { fontFamily: fonts.bold, fontSize: 92, lineHeight: 100, letterSpacing: -3, color: colours.text },
  distanceRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 18 },
  bigDistance: { fontFamily: fonts.bold, fontSize: 62, lineHeight: 70, letterSpacing: -2, color: colours.text },
  unit: { fontFamily: fonts.semibold, fontSize: 22, color: colours.textSoft, letterSpacing: 0 },
  trace: { width: 120 },
  // Indoors, where the route's line would be (37q-ii-a): the footprints in a ring.
  stepsArt: { width: 104, height: 104, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, alignItems: "center", justifyContent: "center", backgroundColor: colours.orangeFill },
  stepsArtDim: { opacity: 0.55 },
  pairs: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colours.line, marginTop: 22, paddingTop: 18 },
  figure: { flex: 1, gap: 6 },
  figureValue: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1, color: colours.text },
  figureUnit: { fontFamily: fonts.semibold, fontSize: 15, color: colours.textSoft, letterSpacing: 0 },
  controls: { flexDirection: "row", justifyContent: "center", gap: 16, paddingTop: 12 },
  roundWrap: { alignItems: "center" },
  round: { width: 96, height: 96, borderRadius: sizes.round, alignItems: "center", justifyContent: "center" },
  // Both keep a border of one width: Android stops the app when a view gains a gradient as its
  // border goes (React Native's BackgroundImageDrawable, seen on the moto g35).
  roundMain: { experimental_backgroundImage: orangeGradient, borderWidth: 2, borderColor: "transparent", boxShadow: shadows.roundButton },
  roundGhost: { borderWidth: 2, borderColor: colours.grab, backgroundColor: colours.fill },
  roundLabel: { marginTop: 10, fontFamily: fonts.bold },
  pauseMark: { flexDirection: "row", gap: 9 },
  pauseBar: { width: 9, height: 30, borderRadius: 3, backgroundColor: colours.onOrange },
  stopMark: { width: 26, height: 26, borderRadius: 5, backgroundColor: colours.text },
  // After Finish
  summaryPage: { flex: 1, backgroundColor: colours.page },
  summaryBody: { paddingHorizontal: sizes.edge, gap: 14 },
  bleed: { marginHorizontal: -sizes.edge },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  nameText: { flexShrink: 1 },
  pen: { width: 32, height: 32, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.veil, borderWidth: 1, borderColor: colours.grab },
  nameBox: { borderRadius: 14, backgroundColor: colours.overWords, borderWidth: 1, borderColor: colours.fieldOnLine, paddingHorizontal: 12, minHeight: 48, justifyContent: "center" },
  nameInput: { fontFamily: fonts.bold, fontSize: 24, color: colours.text, paddingVertical: 8 },
  km: { fontFamily: fonts.bold, fontSize: 72, lineHeight: 80, letterSpacing: -3, color: colours.text },
  kmUnit: { fontFamily: fonts.semibold, fontSize: 26, color: colours.textSoft, letterSpacing: 0 },
  three: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, borderRadius: 16, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 12, gap: 2, minHeight: 72 },
  tileValue: { fontFamily: fonts.bold, fontSize: 22, ...WHOLE_LETTERS, color: colours.text },
  leftOut: { flexDirection: "row", gap: 10, alignItems: "flex-start", borderRadius: 16, padding: 13, backgroundColor: colours.goldFill, borderWidth: 1, borderColor: colours.goldLine },
  card: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 12 },
  feel: { flexDirection: "row", gap: 5 },
  feelDot: { flex: 1, minHeight: sizes.press, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.fill, borderWidth: 1, borderColor: colours.line },
  feelPicked: { experimental_backgroundImage: orangeGradient, borderColor: "transparent", boxShadow: shadows.chip },
  feelNumber: { fontFamily: fonts.bold },
  ends: { flexDirection: "row", justifyContent: "space-between" },
  note: { minHeight: 74, borderRadius: 14, backgroundColor: colours.field, borderWidth: 1, borderColor: colours.fieldLine, padding: 14, fontFamily: fonts.regular, fontSize: 15, color: colours.text, textAlignVertical: "top" },
  summaryFoot: { paddingTop: 12, paddingHorizontal: sizes.edge, borderTopWidth: 1, borderTopColor: colours.line, backgroundColor: colours.page },
  // On a wide screen, Save and Discard stay as wide as the figures above them (21h-iii-a).
  summaryFootLines: { ...READABLE, maxWidth: READABLE_MOST - sizes.edge * 2, gap: 8 },
  summaryColumn: { ...PAGE_COLUMN, maxWidth: PAGE_MOST - sizes.edge * 2, gap: 14 },
  summaryActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  savedLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  centred: { alignSelf: "center" },
  centredWords: { textAlign: "center" },
});
