import type { Say } from "@app/movement";
import { useCameraPermissions } from "expo-camera";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { CAMERA_EXERCISES, type CameraExercise } from "../../camera/cameraExercises";
import { FOLLOW_TICK_MS, followPress, followSounds, startFollow, targetAfterFollow, type Follow, type FollowPress } from "../../camera/followAlong";
import { LiveSet } from "../../camera/liveSet";
import { PoseCameraView } from "../../camera/poseCameraNative";
import { loadTryHowTos, tryClipOf } from "../../camera/tryHowTos";
import { clipFor, clipOf } from "../../camera/voice";
import { ended, pressTry, shownOffset, shownReps, startTry, type TryPress, type TrySet } from "../../camera/trySet";
import { cameraToldFile } from "../../library/files";
import { holdWords } from "../../library/records";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Modal } from "../../look/Modal";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { soundNative } from "../../sound/soundNative";
import { accountUnits } from "../setup/Setup";
import { CopyContext } from "../ThisCopy";
import { CameraBox, repsWords } from "./CameraBox";
import { CameraFirst } from "./CameraFirst";
import { useWorkoutLayer } from "../workout/WorkoutLayer";
import { CameraSet, REPS_BOX_WORDS, TIME_BOX_WORDS } from "./CameraSet";
import { FollowAlong, FollowBox, FollowDone } from "./FollowAlong";
import { useReference, useReferenceShape } from "./Reference";

export { FOLLOW_TICK_MS };

// "Try the camera" (ROADMAP Stage 5 53a): a folder's copy's door to the camera screen, before the workout carries it
// (job 64b: Camera or Count myself, picked every time). One set of an exercise the camera counts today, from the box
// that lists them, through the screen that says what stays private (the first time only), to the camera and the set's
// end. Never in the store's app, and nothing of it is saved: the set is shown and gone.

const AWAKE_TAG = "camera";

/** Says what the camera's coach says, an exercise's how-to from this copy's own clips (53k). */
const sayHere = (say: Say): void => {
  const clip = tryClipOf(say);
  if (clip !== null) soundNative?.speak(clip);
};

/** A set's own engine, which says where the phone goes (53l) and the exercise's how-to where they are still to be said. */
const liveOf = (e: CameraExercise, sayPlace: boolean, howTo: boolean): LiveSet => new LiveSet(e.counts, e.camera, 1, howTo, undefined, { needs: e.needs, spot: e.spot, ...(e.side === undefined ? {} : { side: e.side }), sayPlace });

type Step = { kind: "first"; exercise: CameraExercise } | { kind: "set"; exercise: CameraExercise };

export function TryCameraLink() {
  const { extra } = useContext(CopyContext);
  const [picking, setPicking] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [permission, ask, read] = useCameraPermissions();
  const shown = extra?.copyName !== undefined && PoseCameraView !== null && me !== null;
  // The camera allowed in the phone's settings, or taken away there, is read again as the person comes back: the hook reads
  // it once, when first shown (the engine hunt's A3).
  useEffect(() => {
    if (!shown) return undefined;
    loadTryHowTos();
    const heard = AppState.addEventListener("change", (state) => {
      if (state === "active") void read().catch(() => undefined);
    });
    return () => {
      heard.remove();
    };
  }, [shown, read]);
  // A folder's copy only, with the camera built in.
  if (extra?.copyName === undefined || PoseCameraView === null || me === null) return null;

  const open = async (exercise: CameraExercise) => {
    setPicking(false);
    const told = await cameraToldFile(me).read().catch(() => null);
    const now = await read().catch(() => permission);
    setStep(told !== null && now?.granted === true ? { kind: "set", exercise } : { kind: "first", exercise });
  };

  return (
    <>
      <Button label="Try the camera" kind="link" onPress={() => { setPicking(true); }} style={styles.link} />
      <Sheet open={picking} title="Try the camera" onClose={() => { setPicking(false); }}>
        {/* The rows scroll inside the box: thirteen exercises run past an opened folding phone's edge (54c). */}
        <ScrollView testID="try-camera-list" style={styles.list} contentContainerStyle={styles.listInner}>
          {CAMERA_EXERCISES.map((e) => (
            <Pressable key={e.key} accessibilityRole="button" accessibilityLabel={`${e.name}, ${e.measuredIn === "time" ? holdWords(e.target) : repsWords(e.target)}`} onPress={() => void open(e)} style={styles.choice}>
              <Txt kind="strong" style={styles.grow}>
                {e.name}
              </Txt>
              <Txt kind="small">{e.measuredIn === "time" ? holdWords(e.target) : repsWords(e.target)}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
      <Modal visible={step !== null} animationType="fade" statusBarTranslucent onRequestClose={() => { setStep(null); }}>
        {step?.kind === "first" ? (
          <CameraFirst
            off={permission?.granted === false && !permission.canAskAgain}
            onBack={() => { setStep(null); }}
            onByHand={() => { setStep(null); }}
            onTurnOn={() => {
              void cameraToldFile(me).write(JSON.stringify({ told: true })).catch(() => undefined);
              void ask().then((answer) => {
                if (answer.granted) setStep({ kind: "set", exercise: step.exercise });
              });
            }}
          />
        ) : step?.kind === "set" ? (
          <TrySetScreen key={step.exercise.key} exercise={step.exercise} onClose={() => { setStep(null); }} />
        ) : null}
      </Modal>
    </>
  );
}

function TrySetScreen({ exercise, onClose }: { exercise: CameraExercise; onClose: () => void }) {
  const { state } = useSession();
  const units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  // A new one when the set starts again (Reset set): its count and its form score are the new set's alone.
  const [live, setLive] = useState(() => liveOf(exercise, true, true));
  const [set, setSet] = useState<TrySet>(() => startTry(exercise.measuredIn, exercise.target));
  const [box, setBox] = useState(false);
  const [stopped, setStopped] = useState<"failed" | "byHand" | null>(null);
  const [result, setResult] = useState<{ reps: number; heldMs: number; form: number | null } | null>(null);
  // Sound on or off is the workout's own choice, one for every screen (the camera's integrity pass, H1); a screen test of
  // this page alone, outside the tabs, keeps its own.
  const layerSound = useWorkoutLayer()?.sound ?? null;
  const [aloneOn, setAloneOn] = useState(true);
  const soundOn = layerSound?.on ?? aloneOn;
  const soundNow = useRef(soundOn);
  soundNow.current = soundOn;
  // Follow along (53b-ii): while it is on, the camera is off and its screen is gone; the set is the timer's.
  const [follow, setFollow] = useState<Follow | null>(null);
  const following = useRef<Follow | null>(null);
  const [followBox, setFollowBox] = useState(false);
  // The screen stays awake while the camera is up: the person is metres from it.
  useEffect(() => {
    void activateKeepAwakeAsync(AWAKE_TAG).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(AWAKE_TAG).catch(() => undefined);
      // The screen closed: nothing of the coach is said on another screen.
      soundNative?.hush();
    };
  }, []);

  const press = useCallback(
    (p: TryPress) => {
      // Paused, counted by hand from here, or the set thrown away: the coach falls silent at once (round one, L1; the
      // engine hunt's A4).
      if (p.kind === "pause" || p.kind === "stopped" || p.kind === "reset") soundNative?.hush();
      // The set started again: the how-to is said only if the set before had not yet said it (the camera hunt's B9).
      if (p.kind === "reset") setLive((old) => liveOf(exercise, old.placeOwed, old.howToOwed));
      setSet((s) => pressTry(s, p));
    },
    [exercise],
  );

  // Follow along's own presses: the timer's steps (followAlong.ts), then what they sound.
  const pressFollow = useCallback((p: FollowPress) => {
    const before = following.current;
    if (before === null) return;
    const now = Date.now();
    const after = followPress(before, p, now);
    following.current = after;
    setFollow(after);
    if (p.kind === "pause") soundNative?.hush();
    if (!soundNow.current) return;
    const heard = followSounds(before, after, p, now);
    for (const beep of heard.beeps) soundNative?.play(beep);
    const clip = heard.say === null ? null : clipFor(heard.say);
    if (clip !== null) soundNative?.speak(clip, heard.say === "set complete" ? "lasting" : "now");
  }, []);
  // The clip made the set: the camera's set is put aside and the set starts again, its target made a time, its weight
  // kept. A set is counted one way: the camera's reps and the person's own count of the clip are never added together.
  const startFollowing = () => {
    soundNative?.hush();
    const next = startFollow(exercise.measuredIn, set.target, Date.now());
    following.current = next;
    setFollow(next);
    setFollowBox(false);
    setBox(false);
    if (soundNow.current) {
      const clip = clipFor("get ready");
      if (clip !== null) soundNative?.speak(clip);
    }
  };
  // Leaving Follow along: the set starts again, with the camera on (or counted by hand), its target and weight kept.
  const stopFollowing = (byHand: boolean) => {
    soundNative?.hush();
    const followed = following.current;
    const target = followed === null ? set.target : targetAfterFollow(followed, set.target);
    following.current = null;
    setFollow(null);
    setFollowBox(false);
    setBox(false);
    setLive((old) => liveOf(exercise, old.placeOwed, old.howToOwed));
    const again = { ...startTry(set.measuredIn, target), weightGrams: set.weightGrams };
    setSet(byHand ? pressTry(again, { kind: "stopped" }) : again);
    setStopped(byHand ? "byHand" : null);
  };
  // The timer moves while it runs, read only while the app is in front, as the workout's own is: back from away, the next
  // reading takes in the whole time away, and sounds none of it.
  const ticking = follow !== null && !follow.paused && follow.phase !== "done";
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
  // The set reached its end, by its target or by Set done: the camera's last rep judged, and its summary read once.
  useEffect(() => {
    if (!set.done || result !== null) return;
    // A score, and "Great form.", only for a count that is the camera's alone: none beside reps counted or changed by hand
    // (the engine hunt's A2, the camera hunt's B7).
    const byHand = stopped !== null || set.stopped || set.byHand !== 0;
    const end = live.end(byHand);
    const last = ended(set, end.reps);
    setResult({ reps: shownReps(last), heldMs: last.heldMs, form: byHand ? null : (end.summary?.avgFormScore ?? null) });
    setBox(false);
    // "Set complete.", by the coach (53b-i).
    const clip = end.say === null ? null : clipOf(end.say);
    if (clip !== null && soundOn) soundNative?.speak(clip, "lasting");
  }, [set, live, result, soundOn, stopped]);

  const referenceOf = useReference(exercise);
  const shape = useReferenceShape(exercise);
  const timed = exercise.measuredIn === "time";
  const digits = timed ? holdWords(set.heldMs / 1000).replace(" s", "") : String(shownReps(set)).padStart(2, "0");
  const sound = {
    on: soundOn,
    flip: () => {
      const next = !soundNow.current;
      soundNow.current = next;
      // Sound off silences the coach at once; the workout's own switch does so itself (the camera hunt's B3).
      if (layerSound !== null) {
        layerSound.flip();
        return;
      }
      setAloneOn(next);
      if (!next) soundNative?.hush();
    },
  };
  if (follow !== null) {
    return (
      <FollowAlong
        follow={follow}
        name={exercise.name}
        setWords="Set 1 of 1"
        reference={referenceOf("follow", follow.phase !== "done" && !follow.paused)}
        press={pressFollow}
        onTap={() => { setFollowBox(true); }}
        onCamera={() => { stopFollowing(false); }}
      >
        {follow.phase === "done" ? (
          <FollowDone follow={follow} press={pressFollow} onDone={onClose} />
        ) : followBox ? (
          <FollowBox
            follow={follow}
            weightGrams={set.weightGrams}
            units={units}
            sound={sound}
            press={pressFollow}
            onWeight={(by) => { press({ kind: "weight", by, units }); }}
            onClose={() => { setFollowBox(false); }}
            onByHand={() => { stopFollowing(true); }}
            onEnd={onClose}
            onSkip={onClose}
          />
        ) : undefined}
      </FollowAlong>
    );
  }
  return (
    <CameraSet
      live={live}
      title={`${exercise.name} · Set 1 of 1`}
      sets={{ at: 1, of: 1 }}
      digits={digits}
      of={timed ? `/ ${holdWords(set.target)}` : `/ ${String(set.target)}`}
      done={timed ? Math.floor(set.heldMs / 1000) : shownReps(set)}
      timed={timed}
      paused={set.paused || result !== null}
      sound={soundOn}
      say={sayHere}
      now={{ byHand: shownOffset(set), target: set.target }}
      stopped={stopped}
      reference={referenceOf("tile", !set.paused && result === null)}
      shape={shape}
      onCamera={(reps, heldMs) => { press({ kind: "camera", reps, heldMs }); }}
      onProblem={() => { setStopped("failed"); press({ kind: "stopped" }); }}
      onTap={() => { setBox(true); }}
      boxWords={timed ? TIME_BOX_WORDS : REPS_BOX_WORDS}
      onFollow={result === null ? startFollowing : undefined}
      onResume={result === null ? () => { press({ kind: "resume" }); } : undefined}
    >
      {result !== null ? (
        <Done result={result} timed={timed} onDone={onClose} />
      ) : box || stopped !== null ? (
        <CameraBox
          set={set}
          units={units}
          sound={sound}
          press={press}
          byHand={stopped !== null}
          onClose={() => { setBox(false); }}
          onByHand={() => { setStopped("byHand"); press({ kind: "stopped" }); }}
          onEnd={onClose}
          onSkip={onClose}
        />
      ) : undefined}
    </CameraSet>
  );
}

/** What the set came to, said where the box was. */
function Done({ result, timed, onDone }: { result: { reps: number; heldMs: number; form: number | null }; timed: boolean; onDone: () => void }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={styles.above} />
      <View testID="camera-done" style={styles.done}>
        <Txt kind="h2">Set done</Txt>
        <Txt kind="strong">{timed ? `Held ${holdWords(result.heldMs / 1000)}` : repsWords(result.reps)}</Txt>
        {result.form === null ? null : <Txt kind="body">{`Form score ${String(Math.round(result.form))}`}</Txt>}
        <Button label="Done" raised wide onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: "center" },
  list: { flexGrow: 0, flexShrink: 1 },
  // The box's own gap between rows (look/Sheet.tsx), which a list inside it does not carry.
  listInner: { gap: 14 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.button, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colours.line },
  grow: { flex: 1 },
  above: { flex: 1 },
  done: { backgroundColor: colours.box, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: sizes.edge, paddingBottom: 32, gap: 8 },
});
