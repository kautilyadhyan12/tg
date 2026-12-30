import type { Say } from "@app/movement";
import type { SavedSet, WorkoutRun } from "@app/shared";
import { useCameraPermissions } from "expo-camera";
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Linking, Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cameraFor, cameraLocked, coaches, setUpOf, type CameraExercise } from "../../camera/cameraExercises";
import { FOLLOW_TICK_MS, followPress, followSounds, startFollow, type Follow, type FollowPress } from "../../camera/followAlong";
import { LiveSet } from "../../camera/liveSet";
import { PoseCameraView } from "../../camera/poseCameraNative";
import type { TryPress, TrySet } from "../../camera/trySet";
import type { HowTos } from "../../camera/howTos";
import { cameraEndOf, sayHowTo } from "../../camera/workoutCamera";
import { WorkoutCoach } from "../../camera/workoutCoach";
import { keptMedia } from "../../library/media";
import { exercisePicture } from "../../library/pictures";
import { holdWords, type Units } from "../../library/records";
import { cameraWithProWords } from "../../library/words";
import { cameraReached, cameraSetOf, canPlan, following, leftOf, setOf, tracking, type Press } from "../../library/workoutRun";
import { Button } from "../../look/Button";
import { CAMERA_OFF } from "../../look/cameraWords";
import { colours, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { usePageSize, useWholeScreen } from "../../look/Sides";
import { besideClip, followDigits, READABLE_MOST } from "../../look/sizing";
import { fonts, Txt } from "../../look/Txt";
import { soundNative } from "../../sound/soundNative";
import { Led } from "../library/Records";
import { BoxFoot, BoxPills, BoxRows, BoxSheet, CameraBox, Pill, Row, type BoxPlan } from "../camera/CameraBox";
import { CameraPrivacy } from "../camera/CameraPrivacy";
import { QuestionPicture, type Tracked } from "../camera/QuestionPicture";
import { CameraSet, REPS_BOX_WORDS, TIME_BOX_WORDS } from "../camera/CameraSet";
import { CAMERA_OFF_WORDS, FollowAlong, FollowBox, FollowDone } from "../camera/FollowAlong";
import { useReference, useReferenceShape } from "../camera/Reference";
import { useTurnsWithPhone } from "../camera/useCameraWay";
import { useCameraReach } from "../library/useCameraReach";
import { SeeProButton } from "../pro/SeePro";
import { ASK_ONCE, COUNT_MANUALLY, OPEN_SETTINGS, REST_BOX_HOLD_WORDS, REST_BOX_WORDS, START_WITH_CAMERA, askLine, lastSetNumber, restWords } from "./cameraWords";
import { gradeLight } from "./formWords";
import { countdown, mainWords } from "./words";
import type { SoundSwitch } from "./WorkoutLayer";

// The camera in the workout (ROADMAP Stage 5 64b-ii; spec Part 2 §11.8 steps 3 to 6; Kd's drawing of 2026-11-28 and his
// words for its question): as the first exercise the camera counts starts, the question, once a workout (53j); then the camera screen of 53a
// unchanged, its box, Follow along and Count this set myself; the set ends by itself at its target with what the camera
// judged, and the rest after it is read from where the person stands, with the camera off. Every step is the workout's own
// (`workoutRun.ts`); these screens only draw it and hand the camera's answers in.

/** The camera's set kept while the workout's screen is put away and opened again (the screen goes; the set's engine stays),
 *  and Follow along's timer with it: one of each, for the set being done; and the coach of the whole workout (53j). */
export interface CameraKeep {
  coach: (run: WorkoutRun) => WorkoutCoach;
  live: (key: string, make: () => LiveSet) => LiveSet;
  follow: (key: string) => Follow | null;
  setFollow: (key: string, follow: Follow) => void;
}

export function createCameraKeep(howTos: HowTos): CameraKeep {
  let coach: WorkoutCoach | null = null;
  let live: { key: string; set: LiveSet } | null = null;
  let follow: { key: string; follow: Follow } | null = null;
  return {
    coach: (run) => {
      if (coach === null || coach.workoutId !== run.workoutId) coach = new WorkoutCoach(run, howTos, keptMedia);
      return coach;
    },
    live: (key, make) => {
      if (live === null || live.key !== key) live = { key, set: make() };
      return live.set;
    },
    follow: (key) => (follow !== null && follow.key === key ? follow.follow : null),
    setFollow: (key, next) => {
      follow = { key, follow: next };
    },
  };
}

/** Start with camera: on at once where the camera is allowed, else the phone's own question first. Turned off for the app
 *  in the phone's settings, `off` says so, and is looked at again as the person comes back from them. */
function useStartCamera(onGranted: () => void): { off: boolean; go: () => void } {
  const [permission, ask, get] = useCameraPermissions();
  const [refused, setRefused] = useState(false);
  const off = refused || (permission !== null && !permission.granted && !permission.canAskAgain);
  useEffect(() => {
    if (!off) return undefined;
    const heard = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void get().then((p) => {
        if (p.granted) setRefused(false);
      });
    });
    return () => {
      heard.remove();
    };
  }, [off, get]);
  const go = () => {
    if (permission?.granted === true) {
      onGranted();
      return;
    }
    void ask().then((answer) => {
      if (answer.granted) onGranted();
      else setRefused(true);
    });
  };
  return { off: off && permission?.granted !== true, go };
}

/** The camera's words for what KWAZO Pro adds to this exercise of the workout (21e-iv-b). */
const proWordsOf = (camera: CameraExercise | null): string => cameraWithProWords(camera !== null && coaches(camera) ? "camera_coaches" : "camera_counts");

/** The question as the first exercise the camera counts starts (Kd's words, board 1): from a box at the foot, over the workout's
 *  own screen; asked once a workout, its answer kept for the exercises after it, which the box says where there are any (53j; Kd,
 *  2026-12-17). On the free plan, for an exercise that is not one of the 20 free
 *  (63h), it is asked as for everybody, and choosing the camera says, in this box, that it comes with KWAZO Pro, with See
 *  KWAZO Pro and Count manually (Kd's click-through: "option should as before when tap camera option shows see kwazo pro").
 *  Since 53m-i, where the exercise's own picture for the question is on the phone, the question is Kd's drawing
 *  (`docs/design/phone/pages/camera-question.webp`): the picture from the top of the phone with the camera's lines on the body,
 *  the same words under it. Whether it is the picture or the box is decided once for each exercise, as the question opens, so
 *  a picture that comes while it is read never changes the screen under the person; `tracked` is "reading" until the Library
 *  kept on the phone has been read. */
export function CameraAsk({ run, press, tracked }: { run: WorkoutRun; press: (p: Press) => void; tracked: Tracked | null | "reading" }) {
  const insets = useSafeAreaInsets();
  // On a wide screen the box keeps a phone's width in the middle, as a box from the bottom does (21h-iii-a).
  const askSide = Math.max(0, (usePageSize().width - READABLE_MOST) / 2);
  const { exercise } = setOf(run);
  const camera = cameraFor(exercise.exercise, exercise.measuredIn);
  const reach = useCameraReach();
  const locked = cameraLocked(reach, exercise.starter);
  // Another exercise after this one that the camera may count, on the person's plan: what the answer is kept for.
  const more = run.exercises.some((e, i) => i > run.ex && e.camera === true && !cameraLocked(reach, e.starter));
  // Which of the workout's exercises the camera was chosen for, and said to come with KWAZO Pro.
  const [proFor, setProFor] = useState<number | null>(null);
  const pro = locked && proFor === run.ex;
  const start = useStartCamera(() => {
    press({ kind: "way", way: "camera" });
  });
  // The camera's own settings matter only where it can start.
  const off = start.off && !locked;
  const picture = useQuestionPicture(tracked);
  // While the Library kept on the phone is read (a moment, longer with 2000 exercises): the box's own dim cover over the workout,
  // seen and taking its presses as the question will, never an invisible one (53m-i's review, D2).
  if (picture === "reading") return <View testID="camera-ask-reading" style={styles.scrim} />;
  const page = picture !== null;
  const words = (
    <>
      {/* The title, what the camera does and what stays private start on one line down the box, each icon in the column beside it
          (Kd, 2026-12-17: "scatered arouund not propel allignment"); the buttons and what the answer holds for are in its middle.
          On the page of Kd's drawing (53m-i) there is no icon beside the title: the picture is the camera's. */}
      <View style={page ? styles.pageHead : styles.askHead}>
        {page ? null : (
          <View style={styles.askIcon}>
            <Icon name={off ? "cameraOff" : "camera"} size={24} colour="orangeLight" />
          </View>
        )}
        <View style={styles.grow}>
          {off ? <Txt kind="eyebrow">{exercise.name.toUpperCase()}</Txt> : null}
          <Txt kind={page ? "h1" : "h2"}>{off ? CAMERA_OFF.title : exercise.name}</Txt>
        </View>
      </View>
      <Txt kind="strong" style={page ? styles.pageLine : styles.askLine}>
        {pro ? proWordsOf(camera) : off ? CAMERA_OFF.line : askLine(exercise.measuredIn, camera !== null && coaches(camera))}
      </Txt>
      {off || pro ? null : (
        <>
          <View style={page ? styles.pageSplit : styles.askSplit} />
          {page ? <CameraPrivacy small gap={ASK_GAP} /> : <CameraPrivacy column={ASK_COLUMN} gap={ASK_GAP} />}
        </>
      )}
      <View style={page ? styles.pageFoot : styles.askFoot}>
        {pro ? (
          <SeeProButton />
        ) : (
          <Button
            label={off ? OPEN_SETTINGS : START_WITH_CAMERA}
            raised
            wide
            onPress={locked ? () => { setProFor(run.ex); } : off ? () => void Linking.openSettings() : start.go}
          />
        )}
        <Button
          label={COUNT_MANUALLY}
          kind="link"
          style={styles.askSecond}
          onPress={() => {
            // The camera wanted, and this exercise's left to KWAZO Pro: the ones the camera may count are still counted by it.
            press(pro ? { kind: "way", way: "hand", choice: "camera" } : { kind: "way", way: "hand" });
          }}
        />
        {off || pro || !more ? null : (
          <Txt kind="small" style={styles.centre}>
            {ASK_ONCE}
          </Txt>
        )}
      </View>
    </>
  );
  if (picture !== null) return <AskPage uri={picture.uri} tracked={picture.tracked}>{words}</AskPage>;
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.scrim} />
      <View testID="camera-ask" accessibilityViewIsModal style={[styles.sheet, { paddingBottom: insets.bottom + 24, left: askSide, right: askSide }]}>
        <View style={styles.grab} />
        {words}
      </View>
    </View>
  );
}

/** The question's picture, looked for once, as the question opens (it is made again for each exercise): on the phone, or none
 *  (53l's box), and held so: a picture that comes while the question is read changes nothing. "reading" until the Library kept
 *  on the phone has been read. */
function useQuestionPicture(tracked: Tracked | null | "reading"): { uri: string; tracked: Tracked } | null | "reading" {
  const look = (t: Tracked | null) => (t === null ? null : keptMedia(t.file));
  const [held, setHeld] = useState<{ uri: string | null } | null>(() => (tracked === "reading" ? null : { uri: look(tracked) }));
  useEffect(() => {
    if (held === null && tracked !== "reading") setHeld({ uri: look(tracked) });
  }, [held, tracked]);
  if (held === null || tracked === "reading") return "reading";
  return held.uri === null || tracked === null ? null : { uri: held.uri, tracked };
}

/** The room the question's words reach up into the picture, over its darkened foot (Kd's drawing). */
const PAGE_OVERLAP = 28;
/** The picture's band is never shorter than this share of the screen: on a small phone at its largest text the page scrolls. */
const PAGE_BAND_LEAST = 0.38;

/** The question as Kd's drawing has it (53m-i): a page of its own over the workout, the exercise's picture from the top of the
 *  phone and the question's words under it, reaching up into its darkened foot; on a phone too short for both, it scrolls. */
function AskPage({ uri, tracked, children }: { uri: string; tracked: Tracked; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width, height } = usePageSize();
  const [wordsTall, setWordsTall] = useState<number | null>(null);
  const band = Math.round(Math.max(height * PAGE_BAND_LEAST, height - (wordsTall ?? height * (1 - PAGE_BAND_LEAST * 1.5)) + PAGE_OVERLAP));
  return (
    <View testID="camera-ask" accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.page]}>
      <ScrollView bounces={false} overScrollMode="never" contentContainerStyle={styles.pageScroll}>
        <QuestionPicture uri={uri} tracked={tracked} width={width} height={band} clearTop={insets.top + 12} clearFoot={Math.round(band * 0.18)} />
        <View
          testID="camera-ask-words"
          onLayout={(e) => {
            // Measured once, as the page opens: words that change later (KWAZO Pro's line, the camera found off) never move the
            // picture under the person (53m-i's walk: Start with camera on the free plan made it jump larger).
            const tall = Math.round(e.nativeEvent.layout.height);
            setWordsTall((was) => was ?? tall);
          }}
          style={[styles.pageWords, { marginTop: -PAGE_OVERLAP, paddingBottom: insets.bottom + 24 }]}
        >
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/** Start with camera, for a set being counted by hand (board 5), between Reset set and Skip exercise; where the camera is
 *  turned off for the app, the line that says so, with the phone's settings. On the free plan, for an exercise that is not
 *  one of the 20 free (63h), a press calls `onLocked`: the workout says under the links that it comes with KWAZO Pro
 *  (`CameraProSaid`), and the row of links stays as it is. */
export function StartCameraLink({ run, press, onLocked }: { run: WorkoutRun; press: (p: Press) => void; onLocked: () => void }) {
  const { exercise } = setOf(run);
  const locked = cameraLocked(useCameraReach(), exercise.starter);
  const start = useStartCamera(() => {
    press({ kind: "way", way: "camera" });
  });
  if (locked) return <Button label={START_WITH_CAMERA} kind="link" onPress={onLocked} />;
  if (start.off) return <Button label={OPEN_SETTINGS} kind="link" say={`${CAMERA_OFF.title}. ${OPEN_SETTINGS}`} onPress={() => void Linking.openSettings()} />;
  return <Button label={START_WITH_CAMERA} kind="link" onPress={start.go} />;
}

/** Under a set's links, once Start with camera was pressed on the free plan for an exercise that is not one of
 *  the 20 free (63h): that it comes with KWAZO Pro, with See KWAZO Pro. */
export function CameraProSaid({ run }: { run: WorkoutRun }) {
  const { exercise } = setOf(run);
  return (
    <View style={styles.proSaid} testID="camera-pro-said">
      <Txt kind="small" style={styles.centre}>{proWordsOf(cameraFor(exercise.exercise, exercise.measuredIn))}</Txt>
      <SeeProButton />
    </View>
  );
}

interface HostProps {
  run: WorkoutRun;
  units: Units;
  sound: SoundSwitch;
  press: (p: Press) => void;
  keep: CameraKeep;
  onEnd: () => void;
}

/** What the camera's screens change with: the set, never the workout's clocks, which move four times a second and would draw
 *  the camera screen again each time for nothing (53a: drawing it for every picture took the phone's chip from the model).
 *  The exercise's number of sets too: its title and its box's Sets row show it. */
export function cameraKey(r: WorkoutRun): string {
  return JSON.stringify([r.workoutId, r.ex, r.set, r.phase, r.phaseAt, r.count, r.paused, r.way, r.follow, r.own, r.cam, r.exercises[r.ex]?.sets[r.set], r.exercises[r.ex]?.sets.length]);
}

/** Sets and Rest in a set's box (Kd, 2026-12-01): what the rows show, whether each − and + can do anything, and the press. */
function planOf(run: WorkoutRun, press: (p: Press) => void): BoxPlan {
  const { exercise, restSeconds } = setOf(run);
  return {
    sets: exercise.sets.length,
    restSeconds: restSeconds ?? 0,
    can: (kind, by) => canPlan(run, kind, by),
    press: (kind, by) => {
      press({ kind, by });
    },
  };
}

/** The set being counted by the camera, or followed with its clip (boards 2 and 3, and Follow along's). */
export const WorkoutCameraSet = memo(
  function WorkoutCameraSet(props: HostProps) {
    const { exercise } = setOf(props.run);
    const camera = cameraFor(exercise.exercise, exercise.measuredIn);
    const of = cameraSetOf(props.run) ?? "";
    // The camera starts unasked after the workout's question (53j), so here, where every camera set begins, the phone's own yes is
    // looked at: without it the workout asks again, whose Start with camera asks the phone (round one, H4).
    const [permission] = useCameraPermissions();
    const counting = tracking(props.run);
    const refused = counting && permission !== null && !permission.granted;
    const { press } = props;
    useEffect(() => {
      if (refused) press({ kind: "askAgain" });
    }, [refused, of, press]);
    // Until the phone has said so (a moment), and where it has not: no camera screen, which would open the camera and, taken away
    // again, cut off what the coach is saying (the re-check's N1).
    if (refused) return <View style={styles.page} />;
    if (counting && permission === null) return <PhoneAsked />;
    if (camera === null || PoseCameraView === null) return <CameraGone of={of} press={props.press} />;
    // One screen for one set: the next set, begun with no rest, gets its own, with its box shut and nothing of the set before
    // still on its way. Reset set keeps the screen, and its box open, and changes the set's name (`of`).
    const place = [props.run.workoutId, props.run.ex, props.run.set, props.run.done.length].join("/");
    return following(props.run) ? <FollowHost key={place} {...props} camera={camera} /> : <TrackHost key={place} {...props} of={of} camera={camera} />;
  },
  (a, b) => cameraKey(a.run) === cameraKey(b.run) && a.sound === b.sound && a.units === b.units && a.press === b.press && a.keep === b.keep && a.onEnd === b.onEnd,
);

/** The moment before the phone says whether its camera may be used: an empty page that keeps the screen turned as the rest before it left
 *  it, and the phone's clock off it. */
function PhoneAsked() {
  const { onSide } = useWholeScreen();
  useTurnsWithPhone();
  return <View style={styles.page}>{onSide ? <StatusBar hidden /> : null}</View>;
}

/** No camera for this exercise on this phone (a copy without its module, or an exercise the app no longer counts): the set
 *  goes on by hand, as when the camera stops. */
function CameraGone({ of, press }: { of: string; press: (p: Press) => void }) {
  useEffect(() => {
    press({ kind: "leave", of, why: "camera_stopped", end: { reps: 0, heldMs: 0, summary: null } });
    press({ kind: "handSet" });
  }, [of, press]);
  return null;
}

/** The camera's set as its box shows it (53a's `TrySet`): the camera's count and the person's own changes to it. */
function trySetOf(r: WorkoutRun): TrySet {
  const { exercise, target, weightGrams } = setOf(r);
  const done = r.cam?.done ?? 0;
  return {
    measuredIn: exercise.measuredIn,
    target,
    weightGrams,
    cameraReps: done,
    heldMs: r.cam?.heldMs ?? 0,
    cameraLast: { reps: r.cam?.seenReps ?? 0, heldMs: r.cam?.seenHeldMs ?? 0 },
    byHand: r.count - done,
    paused: r.paused,
    stopped: false,
    done: false,
  };
}

function TrackHost({ run, units, sound, press, keep, onEnd, camera, of }: HostProps & { camera: CameraExercise; of: string }) {
  const { exercise, target } = setOf(run);
  const timed = exercise.measuredIn === "time";
  // This camera set's own engine, kept by the set's name (`cameraSetOf`): Reset set, and the next set, each get a new one.
  // The exercise's how-to is said on the first set of it the camera counts in every workout (Kd, 2026-12-22), whatever its number,
  // and never in the middle of a set the app was closed in (`sayHowTo`); nor where the rest before has said it (`howTos.ts`, 53j).
  // Where the phone goes is said on the same sets, in the first three workouts, and counted by itself (53l).
  const coach = keep.coach(run);
  const live = keep.live(
    `${run.workoutId}/${of}`,
    () => {
      const first = sayHowTo(run, exercise.exercise);
      const now = Date.now();
      return new LiveSet(camera.counts, camera.camera, run.set + 1, first && coach.howToAtStart(exercise.exercise), coach.said, {
        ...setUpOf(camera),
        sayPlace: first && coach.placeDue(exercise.exercise, now),
      });
    },
  );
  const say = useCallback(
    (said: Say) => {
      const clip = coach.clip(said, exercise);
      if (clip === null) return;
      soundNative?.speak(clip, "now", (one, heard) => {
        coach.told(one, heard, Date.now());
      });
    },
    [coach, exercise],
  );
  const [box, setBox] = useState(false);
  const ended = useRef(false);
  // The set's end, or its leaving, is said once: a second press of Set done, or one made as the camera counts the last rep,
  // says nothing more.
  const said = useRef(false);
  // The camera screen closed (put away, Follow along, the set left): nothing of the coach is said on another screen. A set
  // that ended says "Set complete." over its rest.
  useEffect(
    () => () => {
      if (!ended.current) soundNative?.hush();
    },
    [],
  );
  // The count is not the camera's alone once the person changed it: no "Great form." then (the camera hunt's B7).
  const byHand = run.count !== (run.cam?.done ?? 0);
  const endSet = useCallback(() => {
    if (said.current) return;
    said.current = true;
    ended.current = true;
    const end = live.end(byHand);
    // The workout's coach says it, with the rest's own lines (`WorkoutCoach.hear`).
    press({ kind: "cameraDone", of, end: cameraEndOf(end), say: end.say });
  }, [live, press, of, byHand]);
  // At its target the set ends by itself, with what the camera judged of it.
  const reached = cameraReached(run);
  useEffect(() => {
    if (reached) endSet();
  }, [reached, endSet]);
  const leave = useCallback(
    (why: "chosen" | "camera_stopped") => {
      if (said.current) return;
      said.current = true;
      soundNative?.hush();
      press({ kind: "leave", of, why, end: cameraEndOf(live.end()) });
    },
    [live, press, of],
  );
  const onCamera = useCallback(
    (reps: number, heldMs: number) => {
      press({ kind: "camera", of, reps, heldMs });
    },
    [press, of],
  );
  const onProblem = useCallback(() => {
    leave("camera_stopped");
  }, [leave]);
  const boxPress = (p: TryPress) => {
    switch (p.kind) {
      case "count":
      case "target":
      case "weight":
      case "resume":
        press(p);
        return;
      // Paused, or the set thrown away: the coach falls silent at once (the engine hunt's A4).
      case "reset":
      case "pause":
        soundNative?.hush();
        press(p);
        return;
      case "done":
        setBox(false);
        endSet();
        return;
      case "camera":
      case "stopped":
        return;
    }
  };
  const reference = useReference(camera);
  const shape = useReferenceShape(camera);
  const heldMs = run.cam?.heldMs ?? 0;
  const digits = timed ? holdWords(heldMs / 1000).replace(" s", "") : String(run.count).padStart(2, "0");
  return (
    <CameraSet
      live={live}
      title={`${exercise.name} · Set ${String(run.set + 1)} of ${String(exercise.sets.length)}`}
      sets={{ at: run.set + 1, of: exercise.sets.length }}
      digits={digits}
      of={timed ? `/ ${holdWords(target)}` : `/ ${String(target)}`}
      done={timed ? Math.floor(heldMs / 1000) : run.count}
      timed={timed}
      paused={run.paused}
      sound={sound.on}
      say={say}
      now={{ byHand: run.count - (run.cam?.seenReps ?? 0), target }}
      stopped={null}
      reference={reference("tile", !run.paused)}
      shape={shape}
      onCamera={onCamera}
      onProblem={onProblem}
      onTap={() => {
        setBox(true);
      }}
      boxWords={timed ? TIME_BOX_WORDS : REPS_BOX_WORDS}
      onFollow={() => {
        soundNative?.hush();
        setBox(false);
        press({ kind: "follow" });
      }}
      onEnd={onEnd}
      onResume={() => {
        press({ kind: "resume" });
      }}
    >
      {box ? (
        <CameraBox
          set={trySetOf(run)}
          units={units}
          sound={sound}
          press={boxPress}
          plan={planOf(run, press)}
          byHand={false}
          onClose={() => {
            setBox(false);
          }}
          onByHand={() => {
            setBox(false);
            leave("chosen");
          }}
          onEnd={onEnd}
          onSkip={() => {
            press({ kind: "skipExercise" });
          }}
        />
      ) : undefined}
    </CameraSet>
  );
}

/** Follow along in the workout (53b-ii's screen): the camera off, the clip's timer runs the set, and the set is the person's
 *  own count, or a hold's time followed. Its Pause is the workout's. */
function FollowHost({ run, units, sound, press, keep, onEnd, camera }: HostProps & { camera: CameraExercise }) {
  const { exercise, target, weightGrams } = setOf(run);
  const key = `${run.workoutId}/${String(run.ex)}/${String(run.set)}/${String(run.phaseAt)}`;
  const [made] = useState(() => {
    const kept = keep.follow(key);
    return kept === null ? { follow: startFollow(exercise.measuredIn, target, Date.now()), fresh: true } : { follow: kept, fresh: false };
  });
  const [follow, setFollow] = useState(made.follow);
  const current = useRef(made.follow);
  const [box, setBox] = useState(false);
  const soundNow = useRef(sound.on);
  soundNow.current = sound.on;
  const coach = keep.coach(run);
  useEffect(() => {
    keep.setFollow(key, made.follow);
    if (!made.fresh || !soundNow.current) return;
    const clip = coach.line("get ready");
    if (clip !== null) soundNative?.speak(clip);
  }, [keep, key, made, coach]);
  // Gone, the clip's coach falls silent; a set that ended has its rest's lines said over the rest (53j).
  const ended = useRef(false);
  useEffect(
    () => () => {
      if (!ended.current) soundNative?.hush();
    },
    [],
  );
  const pressFollow = useCallback(
    (p: FollowPress) => {
      const before = current.current;
      const now = Date.now();
      const after = followPress(before, p, now);
      current.current = after;
      keep.setFollow(key, after);
      setFollow(after);
      if (p.kind === "pause") {
        soundNative?.hush();
        press({ kind: "pause" });
      }
      if (p.kind === "resume") press({ kind: "resume" });
      if (!soundNow.current) return;
      const heard = followSounds(before, after, p, now);
      for (const beep of heard.beeps) soundNative?.play(beep);
      const clip = heard.say === null ? null : coach.line(heard.say);
      if (clip !== null) soundNative?.speak(clip, heard.say === "set complete" ? "lasting" : "now");
    },
    [keep, key, press, coach],
  );
  // The workout paused by itself (away from the app too long): the clip's timer with it.
  useEffect(() => {
    if (run.paused && !current.current.paused && current.current.phase !== "done") pressFollow({ kind: "pause" });
  }, [run.paused, pressFollow]);
  const ticking = !follow.paused && follow.phase !== "done";
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => {
      if (AppState.currentState !== "active") return;
      pressFollow({ kind: "tick" });
    }, FOLLOW_TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [ticking, pressFollow]);
  const reference = useReference(camera);
  return (
    <FollowAlong
      follow={follow}
      name={exercise.name}
      setWords={`Set ${String(run.set + 1)} of ${String(exercise.sets.length)}`}
      reference={reference("follow", follow.phase !== "done" && !follow.paused)}
      press={pressFollow}
      onTap={() => {
        setBox(true);
      }}
      onCamera={() => {
        press({ kind: "way", way: "camera" });
      }}
      onEnd={onEnd}
    >
      {follow.phase === "done" ? (
        <FollowDone
          follow={follow}
          press={pressFollow}
          onDone={() => {
            ended.current = true;
            press({ kind: "followed", done: exercise.measuredIn === "time" ? Math.floor(follow.doneMs / 1000) : follow.reps });
          }}
        />
      ) : box ? (
        <FollowBox
          follow={follow}
          weightGrams={weightGrams}
          units={units}
          sound={sound}
          press={pressFollow}
          onWeight={(by) => {
            press({ kind: "weight", by, units });
          }}
          plan={planOf(run, press)}
          onClose={() => {
            setBox(false);
          }}
          onByHand={() => {
            press({ kind: "handSet" });
          }}
          onEnd={onEnd}
          onSkip={() => {
            press({ kind: "skipExercise" });
          }}
        />
      ) : undefined}
    </FollowAlong>
  );
}

/** The rest after a set the camera counted (board 4), and, with the phone on its side, before one it is to count or that is followed:
 *  read from where the person stands, 2 to 3 metres away. The countdown in big lit digits, the camera off and saying so, the set's reps
 *  and its form score, what comes next. Its box: the rest longer or shorter, the set just done put right, Pause, Sound and End. It turns
 *  with the phone (53q-ii, as drawn): on its side the time and the set stand at the left, the clip, whole, what comes next and the
 *  buttons at the right. */
export function CameraRest({ run, last, units, sound, press, onEnd, onPutAway }: { run: WorkoutRun; last: SavedSet; units: Units; sound: SoundSwitch; press: (p: Press) => void; onEnd: () => void; onPutAway: () => void }) {
  const insets = useSafeAreaInsets();
  const whole = useWholeScreen();
  const side = whole.onSide;
  useTurnsWithPhone();
  const [box, setBox] = useState(false);
  const words = restWords(run, last, units);
  // The clip is the exercise that comes next (Kd, 2026-12-30): the one just done while sets of it are left, the next one once they are
  // done; one the camera does not count, by its Library page's clip or the workout's own picture of it.
  const { exercise: comes } = setOf(run);
  const reference = useReference(cameraFor(comes.exercise, comes.measuredIn) ?? { key: comes.exercise, libraryId: comes.exercise, picture: exercisePicture(comes.exercise, comes.kind) });
  const left = countdown(leftOf(run)?.leftMs ?? 0);
  const label = run.paused ? "PAUSED" : "REST";
  const reps = last.measuredIn === "reps";
  const sizes = besideClip(whole);
  const timer = (
    <View style={styles.restTimer} accessible accessibilityLabel={`${label.toLowerCase()} ${left}`}>
      <Txt kind="tiny" colour={run.paused ? "ledAmber" : "text"} style={styles.label}>
        {label}
      </Txt>
      <Led text={left} colour={run.paused ? "ledAmber" : "ledGreen"} height={side ? sizes.digits : followDigits(whole.height)} bare />
    </View>
  );
  const cameraOff = (
    <View style={[styles.cameraOff, side ? styles.cameraOffSide : null]}>
      <Icon name="cameraOff" size={18} colour="text" />
      <Txt kind="strong">{CAMERA_OFF_WORDS}</Txt>
    </View>
  );
  const set = (
    <>
      <Txt kind="eyebrow">{words.eyebrow}</Txt>
      <View style={styles.stats}>
        <View style={[styles.stat, side ? styles.statSide : null]} accessible accessibilityLabel={`${words.doneLabel} ${words.done}`}>
          <Txt kind="tiny" colour="timerWords" style={styles.label}>
            {words.doneLabel.toUpperCase()}
          </Txt>
          <Led text={words.done} colour="ledRed" height={36} />
        </View>
        {words.form === null ? null : (
          <>
            <View style={styles.statSplit} />
            <View style={[styles.stat, side ? styles.statSide : null]} accessible accessibilityLabel={`Form score ${String(words.form)}`}>
              <Txt kind="tiny" colour="timerWords" style={styles.label}>
                FORM SCORE
              </Txt>
              <Led text={String(words.form)} colour={gradeLight(words.form)} height={36} />
            </View>
          </>
        )}
      </View>
    </>
  );
  const next = (
    <View style={styles.next}>
      <Txt kind="eyebrow">Next up</Txt>
      <Txt kind="body" colour="text" style={styles.grow}>
        {words.next}
      </Txt>
    </View>
  );
  const resumes = words.resumes === null ? null : <Txt kind="small">{words.resumes}</Txt>;
  const main = (
    <Button
      label={mainWords(run)}
      wide={!side}
      raised
      onPress={() => {
        press({ kind: "main" });
      }}
      {...(side ? { style: styles.restMain } : {})}
    />
  );
  const foot = box ? null : (
    <BoxFoot
      words={reps ? REST_BOX_WORDS : REST_BOX_HOLD_WORDS}
      onPress={() => {
        setBox(true);
      }}
      onEnd={onEnd}
    />
  );
  return (
    <View testID="camera-rest" style={styles.page}>
      {side ? (
        <View testID="camera-rest-side" style={[styles.restSide, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 14 }]}>
          {/* As on the camera's own screen, whose place this takes: the phone's clock would come and go with each set. */}
          <StatusBar hidden />
          <View style={[styles.restPanel, { width: sizes.panel }]}>
            <View style={styles.restClock}>
              {timer}
              {/* As on the workout's own page, which this is in the place of after a set followed or counted by hand. */}
              <Pressable accessibilityRole="button" accessibilityLabel="Put workout away" onPress={onPutAway} style={styles.putAway} hitSlop={4}>
                <Icon name="down" size={24} colour="text" />
              </Pressable>
            </View>
            {set}
            <View style={styles.grow} />
            {cameraOff}
            {resumes}
          </View>
          <View style={styles.restBeside}>
            <View testID="camera-rest-clip" style={styles.clipBox} pointerEvents="none">
              {reference("follow", !run.paused)}
            </View>
            {next}
            <View style={styles.restButtons}>
              {main}
              {foot}
            </View>
          </View>
        </View>
      ) : (
        <>
          <View style={[styles.restTop, { paddingTop: insets.top + 12 }]}>
            {timer}
            {cameraOff}
          </View>
          <View testID="camera-rest-clip" style={styles.clip} pointerEvents="none">
            {reference("follow", !run.paused)}
            <View style={[styles.melt, styles.meltTop]} />
            <View style={[styles.melt, styles.meltFoot]} />
          </View>
          <View style={[styles.restFoot, { paddingBottom: insets.bottom + 18 }]}>
            {set}
            {next}
            {resumes}
            {main}
            {foot}
          </View>
        </>
      )}
      {box ? (
        <BoxSheet
          testID="rest-box"
          closeID="rest-box-close"
          onClose={() => {
            setBox(false);
          }}
        >
          {/* While paused nothing in the rest moves but Resume: its rows wait for it. */}
          {run.paused ? null : (
            <BoxRows>
              <Row label="REST" less="15 seconds less rest" more="15 seconds more rest" onPress={(by) => { press({ kind: "rest", by }); }}>
                <Led text={left} colour="ledGreen" height={30} />
              </Row>
              {reps ? (
                <Row label={`SET ${String(lastSetNumber(run))}`} less="One rep less on the set just done" more="One rep more on the set just done" onPress={(by) => { press({ kind: "last", by }); }} line>
                  <Led text={String(last.done)} colour="ledRed" height={30} />
                  <Txt kind="small" colour="timerWords">
                    {last.done === 1 ? "rep" : "reps"}
                  </Txt>
                </Row>
              ) : null}
            </BoxRows>
          )}
          <BoxPills>
            <Pill icon={run.paused ? "play" : "pause"} words={run.paused ? "Resume" : "Pause"} onPress={() => { press({ kind: run.paused ? "resume" : "pause" }); }} />
            <Pill icon={sound.on ? "volume" : "volumeOff"} words={sound.on ? "Sound on" : "Sound off"} onPress={sound.flip} />
            <Pill words="End" danger onPress={onEnd} />
          </BoxPills>
        </BoxSheet>
      ) : null}
    </View>
  );
}

/** The question's column of icons, the round picture of its title the widest, and the room between it and the words. */
const ASK_COLUMN = 48;
const ASK_GAP = 12;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  scrim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colours.scrim },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colours.box,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: sizes.edge,
    paddingTop: 10,
    gap: 10,
    boxShadow: shadows.sheet,
  },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: sizes.round, backgroundColor: colours.grab },
  askHead: { flexDirection: "row", alignItems: "center", gap: ASK_GAP, paddingTop: 10 },
  askIcon: { width: ASK_COLUMN, height: ASK_COLUMN, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colours.orangeFill, borderWidth: 1, borderColor: colours.orangeLine },
  askLine: { fontFamily: fonts.medium, marginLeft: ASK_COLUMN + ASK_GAP, marginTop: -2 },
  askSplit: { height: 1, backgroundColor: colours.lineStrong, marginLeft: ASK_COLUMN + ASK_GAP, marginVertical: 6 },
  // The main button as wide as the box on every phone, Count manually under it: one shape, whatever the phone's width or text.
  askFoot: { alignItems: "center", gap: 2, marginTop: 14 },
  // The page of Kd's drawing (53m-i): its words in one column from the page's edge, the title alone on its line.
  pageScroll: { flexGrow: 1 },
  pageWords: { paddingHorizontal: sizes.edge + 4, gap: 10 },
  pageHead: { flexDirection: "row" },
  pageLine: { fontFamily: fonts.medium, marginTop: -2 },
  pageSplit: { height: 1, backgroundColor: colours.lineStrong, marginVertical: 8 },
  pageFoot: { alignItems: "center", gap: 2, marginTop: 14 },
  // A button of words stands at its own left unless told otherwise.
  askSecond: { alignSelf: "center" },
  centre: { textAlign: "center" },
  // What a press of Start with camera says in its place on the free plan (21e-iv-b).
  proSaid: { alignItems: "center", gap: 6 },
  label: { fontFamily: fonts.bold, letterSpacing: 1.54 },
  restTop: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  restTimer: { gap: 8 },
  restClock: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  putAway: { width: sizes.press, height: sizes.press, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.raised, borderWidth: 1, borderColor: colours.lineStrong },
  cameraOff: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  clip: { flex: 1, overflow: "hidden" },
  melt: { position: "absolute", left: 0, right: 0, height: 32 },
  meltTop: { top: 0, experimental_backgroundImage: `linear-gradient(to bottom, ${colours.page}, ${colours.cameraShadeClear})` },
  meltFoot: { bottom: 0, experimental_backgroundImage: `linear-gradient(to top, ${colours.page}, ${colours.cameraShadeClear})` },
  restFoot: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  stats: { flexDirection: "row", borderRadius: 22, borderWidth: 1, borderColor: colours.timerEdge, backgroundColor: colours.timerFace },
  stat: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 14 },
  statSplit: { width: 1, backgroundColor: colours.timerSplit },
  next: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  // The rest with the phone on its side (53q-ii): the clip in a box of its own, whole in it, with what comes next and the buttons under
  // it; on a small phone at its largest text the buttons take a second line and the clip gives them the room.
  restSide: { flex: 1, flexDirection: "row", gap: 22, paddingHorizontal: 16 },
  restPanel: { gap: 10 },
  cameraOffSide: { minHeight: 0 },
  statSide: { paddingVertical: 10 },
  restBeside: { flex: 1, gap: 10 },
  clipBox: { flex: 1, borderRadius: 18, overflow: "hidden", backgroundColor: colours.raised },
  restButtons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  restMain: { flexGrow: 1 },
});
