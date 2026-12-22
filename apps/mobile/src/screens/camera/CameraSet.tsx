import type { Say } from "@app/movement";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, processColor, useWindowDimensions, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ASIDE_WORDS, FACE_WORDS, NO_VIEW, SETTLE_WORDS, STILL_WORDS, type LineTone, type LiveSet, type LiveView, type SetNow } from "../../camera/liveSet";
import { PoseCameraView, type BodyDrawing } from "../../camera/poseCameraNative";
import type { PoseEvent } from "../../camera/poseFrame";
import { BODY_RULES } from "../../camera/skeleton";
import { clipOf } from "../../camera/voice";
import { Button } from "../../look/Button";
import { colours, shadows } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { MOST_TEXT_GROWTH, cameraSizes } from "../../look/sizing";
import { EYEBROW, Txt, fonts } from "../../look/Txt";
import { soundNative } from "../../sound/soundNative";
import { Led } from "../library/Records";
import { BoxFoot } from "./CameraBox";

// The camera screen (ROADMAP Stage 5 53a; Kd's drawing of 2026-11-26, "The camera screen", boards 2 to 5): the selfie
// camera's picture across the whole phone, seen by somebody 2 to 3 metres from it who can press nothing. Over it only
// what they can read from there: the count in the top left in big lit digits, the exercise's reference clip in the top
// right, the person's own body lines and the corners round whom the camera follows, and one line at the foot, only
// while there is something to say. A tap anywhere opens the box of everything else (`children`, the host's own).

export const STOPPED_WORDS = "The camera stopped. Count this set yourself.";
/** The set-up's words until the camera sees something to say more of (`LiveView.advice`, 53l); an exercise whose phone has a
 *  place of its own says that instead (`LiveSet.placeWords`, 54n-ii). */
export const SET_UP_WORDS = "Place your phone like the picture, then get into position.";
/** For an exercise with no picture of its own yet: nothing is said of a picture. */
export const SET_UP_WORDS_ALONE = "Place your phone where it can see you, then get into position.";
export const SET_UP_LINE = "Stand the phone on the floor, a bench or a shelf, 2 to 3 m away. From another angle the count may be wrong.";
export const TAP_WORDS = "Tap the screen to change reps, weight or pause";
/** The button at the foot that opens the set's box: what is in it, for a set of reps and for a hold. */
export const REPS_BOX_WORDS = "Reps, weight, pause";
export const TIME_BOX_WORDS = "Time, weight, pause";
/** Under the reference clip: the other way to do the set, for a room where the camera may not follow the person (53b-ii). */
export const FOLLOW_WORDS = "Follow along";
/** Said before every camera set, whatever the room, as an instruction beside the way to it (RULINGS 2026-08-17: the app
 *  cannot know a room is crowded, so it never says it only then). */
export const FOLLOW_LINE = "In a busy room? Tap the clip to follow along.";
/** Over the corners round the person the camera follows. */
export const TRACKING_WORDS = "Tracking you";
/** Where the line at the foot goes, while the set is paused with its box shut: the by-hand screen's own word. */
export const PAUSED_WORDS = "Paused";

const argb = (colour: string): number => {
  const n = processColor(colour);
  return typeof n === "number" ? n : 0;
};

/** The person the camera follows, as the phone draws them on their own picture (Kd's drawing): white lines with a gold
 *  glow, a dark ring with a gold dot on each joint, gold corners round them, "Tracking you" over the corners. */
export const BODY_DRAWING: BodyDrawing = {
  ...BODY_RULES,
  words: TRACKING_WORDS.toUpperCase(),
  font: fonts.bold,
  wordsSize: EYEBROW.size,
  wordsLine: EYEBROW.line,
  wordsSpacing: EYEBROW.spacing,
  wordsGrowth: MOST_TEXT_GROWTH,
  line: argb(colours.bodyLine),
  glow: argb(colours.bodyGlow),
  halo: argb(colours.bodyHalo),
  joint: argb(colours.bodyJoint),
  gold: argb(colours.gold),
  shadow: argb(colours.wordShadow),
};

const inOrder = (say: Say): void => {
  const clip = clipOf(say);
  if (clip !== null) soundNative?.speak(clip);
};

export interface CameraSetProps {
  /** The host's own set, which it asks for the set's end. */
  live: LiveSet;
  /** "Squat · Set 2 of 3". */
  title: string;
  /** The count as the wall timer lights it ("07", "00:12"), and its target ("/ 10"). */
  digits: string;
  of: string;
  paused: boolean;
  /** A short sound for each counted rep, and the coach's voice. */
  sound: boolean;
  /** Says what the coach says; by default each line's wordings in the file's own order. */
  say?: (say: Say) => void;
  /** The set as the screen shows it apart from the camera: the person's own changes to the count, and its target. */
  now: SetNow;
  /** The camera is off for the rest of the set: it stopped, or the person counts it themselves. */
  stopped: "failed" | "byHand" | null;
  /** The exercise's reference picture or clip in its tile; null where it has none (the tile is not drawn). */
  reference: ReactNode;
  /** The camera's own count and a hold's time held, each time either changes. */
  onCamera: (reps: number, heldMs: number) => void;
  onProblem: () => void;
  onTap: () => void;
  /** The words of the button that opens the box (`REPS_BOX_WORDS`, `TIME_BOX_WORDS`). */
  boxWords: string;
  /** Follow along (53b-ii): the clip in the corner, and the button under it, open it. Not offered once the set is over. */
  onFollow?: (() => void) | undefined;
  /** A workout's End, beside the box's button (64b-ii-b); none in Try the camera. */
  onEnd?: (() => void) | undefined;
  /** Resume, on the screen itself while the set is paused with its box shut. */
  onResume?: (() => void) | undefined;
  /** The box over the camera, while open. */
  children?: ReactNode;
}

export function CameraSet({ live, title, digits, of, paused, sound, say = inOrder, now, stopped, reference, onCamera, onProblem, onTap, boxWords, onFollow, onEnd, onResume, children }: CameraSetProps) {
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const sizes = cameraSizes(screen.height);
  const [view, setView] = useState<LiveView>(NO_VIEW);
  const shown = useRef<LiveView>(NO_VIEW);
  const Camera = PoseCameraView;
  // Read at each answer without making a new handler for every change of the count or the target.
  const set = useRef(now);
  set.current = { ...now, picture: reference !== null };
  // Gone, the screen does nothing with an answer still on its way from the camera: no count, no sound, no word (53b-ii:
  // Follow along takes this screen and the camera away, and nothing the camera saw is the set's).
  const gone = useRef(false);
  // Paused, the set over or counted by hand: an answer already on its way when the press was made is nobody's, and is not
  // heard (the camera's integrity pass, L1: it beeped "rep" for a rep the set did not take).
  const resting = useRef(paused || stopped !== null);
  resting.current = paused || stopped !== null;
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  // The phone draws the body with each picture itself (`BODY_DRAWING`); the screen is drawn again only when what it says
  // changes. Drawing the whole screen for every picture took the phone's chip from the model (53a's 20-minute run).
  const pose = useCallback(
    (e: NativeSyntheticEvent<PoseEvent>) => {
      if (gone.current || resting.current) return;
      const next = live.next(e.nativeEvent, { ...set.current, speaking: soundNative?.speaking() ?? false });
      const last = shown.current;
      // The coach speaks what the camera has just seen (53b-i), whether or not the screen changes with it.
      if (next.say !== null && sound) {
        say(next.say);
      }
      // The camera can count now (first ready, back in their place after a Pause, still again after a turn): start now.
      if (next.back && sound) soundNative?.play("go");
      if (saysOtherwise(last, next)) {
        shown.current = next;
        setView(next);
        // A hold's time goes to the set in whole seconds: its target is a number of seconds.
        if (next.reps !== last.reps || second(next.heldMs) !== second(last.heldMs)) onCamera(next.reps, second(next.heldMs) * 1000);
        // A tick for each rep counted, even two close enough that their green runs together (the camera hunt's B10).
        if (next.reps > last.reps && sound) soundNative?.play("rep");
      }
    },
    [live, onCamera, sound, say],
  );

  const on = Camera !== null && stopped === null;
  const line: FootLine | null = stopped === "failed" ? { words: STOPPED_WORDS, tone: "stopped" } : on ? view.line : null;
  // Paused with the box shut, the screen says so (the camera hunt's B9: a still or black picture said nothing). With a box open
  // its own Resume is there; a set over in Try the camera has its result box.
  const pausedNow = paused && stopped === null && children === undefined;
  const setUp = on && view.stage === "setUp" && !pausedNow;
  // Follow along follows the reference: no tile, nothing to follow.
  const follow = reference === null ? undefined : onFollow;
  return (
    <View testID="camera-screen" style={styles.page}>
      {on ? (
        <Camera
          active={!paused}
          drawing={BODY_DRAWING}
          onPose={pose}
          onProblem={() => {
            onProblem();
          }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {pausedNow ? <View testID="camera-paused-scrim" pointerEvents="none" style={[StyleSheet.absoluteFill, styles.scrim]} /> : null}
      <Pressable testID="camera-tap" style={StyleSheet.absoluteFill} onPress={onTap} accessibilityRole="button" accessibilityLabel={TAP_WORDS}>
        <View pointerEvents="none" style={[styles.foot, styles.shade]} />
        <View style={[styles.corners, { top: insets.top + 10 }]} pointerEvents="box-none">
          <View style={styles.count} accessible accessibilityLabel={`${digits} ${of}`} pointerEvents="none">
            <Led text={digits} colour={view.flash && !paused ? "ledGreen" : "ledRed"} height={sizes.digits} bare />
            <Txt kind="h1" style={styles.of}>
              {of}
            </Txt>
          </View>
          {reference === null ? null : (
            <View style={styles.side} pointerEvents="box-none">
              {/* A press on the clip itself is the same as its button: the button is the one a screen reader finds. */}
              <Pressable testID="camera-tile" accessible={false} disabled={follow === undefined} onPress={follow} style={[styles.tile, { width: sizes.tile.width, height: sizes.tile.height }, setUp ? styles.tileSetUp : null]}>
                {reference}
              </Pressable>
              {follow === undefined ? null : (
                <Pressable accessibilityRole="button" accessibilityLabel={FOLLOW_WORDS} onPress={follow} style={[styles.follow, { minWidth: sizes.tile.width }]}>
                  <Icon name="expand" size={15} colour="orangeLight" />
                  <Txt kind="small" colour="text" style={styles.followWords}>
                    {FOLLOW_WORDS}
                  </Txt>
                </Pressable>
              )}
            </View>
          )}
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 20 }]} pointerEvents="box-none">
          {setUp ? (
            <View style={styles.setUp}>
              {/* A phone held in a hand never counts: the set-up says so, above the line that says where the phone stands. */}
              <Txt kind="h2" style={[styles.shadow, styles.whole]}>
                {view.still ? STILL_WORDS : view.facing ? FACE_WORDS : view.aside ? ASIDE_WORDS : view.settling ? SETTLE_WORDS : (view.advice ?? live.placeWords(reference !== null) ?? (reference === null ? SET_UP_WORDS_ALONE : SET_UP_WORDS))}
              </Txt>
              <Txt kind="body" colour="text" style={styles.shadow}>
                {SET_UP_LINE}
              </Txt>
              {follow === undefined ? null : (
                <View style={styles.busy}>
                  <Icon name="users" size={18} colour="orangeLight" />
                  <Txt kind="strong" style={[styles.grow, styles.shadow]}>
                    {FOLLOW_LINE}
                  </Txt>
                </View>
              )}
              {/* The target can be set before the first rep. */}
              {children === undefined ? <BoxFoot words={boxWords} onPress={onTap} onEnd={onEnd} /> : null}
            </View>
          ) : (
            <>
              {pausedNow ? (
                <>
                  <View testID="camera-paused" style={[styles.line, styles.lineDark]} accessibilityLiveRegion="polite">
                    <Txt kind="big" colour="text" style={styles.centre}>
                      {PAUSED_WORDS}
                    </Txt>
                  </View>
                  {onResume === undefined ? null : <Button label="Resume" raised wide onPress={onResume} style={styles.resume} />}
                </>
              ) : line === null ? null : (
                <Foot line={line} />
              )}
              <Txt kind="strong" style={[styles.centre, styles.shadow]}>
                {title}
              </Txt>
              {children === undefined ? <BoxFoot words={boxWords} onPress={onTap} onEnd={onEnd} /> : null}
            </>
          )}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

/** The line at the foot, or the camera's own end: "stopped", in the page's own dark. */
interface FootLine {
  readonly words: string;
  readonly tone: LineTone | "stopped";
}

/** The one line at the foot: amber for a rep that did not count, red for what the camera cannot see, dark for the coach's
 *  correction or praise and once the camera has stopped. */
function Foot({ line }: { line: FootLine }) {
  const amber = line.tone === "short";
  return (
    <View testID="camera-line" style={[styles.line, line.tone === "unseen" ? styles.lineRed : amber ? styles.lineAmber : styles.lineDark]} accessibilityLiveRegion="polite">
      <Txt kind={line.tone === "stopped" ? "big" : "h1"} colour={amber ? "onFootAmber" : "text"} style={[styles.centre, styles.whole]}>
        {line.words}
      </Txt>
    </View>
  );
}

const second = (ms: number): number => Math.floor(ms / 1000);

/** Whether the screen, apart from the body's lines, says anything else after this picture. */
function saysOtherwise(a: LiveView, b: LiveView): boolean {
  return a.stage !== b.stage || a.reps !== b.reps || second(a.heldMs) !== second(b.heldMs) || a.flash !== b.flash || a.line?.words !== b.line?.words || a.line?.tone !== b.line?.tone || a.still !== b.still || a.settling !== b.settling || a.facing !== b.facing || a.aside !== b.aside || a.advice !== b.advice;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page, overflow: "hidden" },
  corners: { position: "absolute", left: 16, right: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  count: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingTop: 6 },
  of: { color: colours.text, textShadowColor: colours.wordShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  tile: { borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised, boxShadow: shadows.cameraTile },
  tileSetUp: { borderWidth: 2, borderColor: colours.orange },
  // The button lines up with the clip on the right and grows to its left with its words, kept on one line.
  side: { alignItems: "flex-end", gap: 8 },
  follow: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colours.orange, backgroundColor: colours.raised, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 8, paddingVertical: 6 },
  followWords: { fontFamily: fonts.semibold, textAlign: "center" },
  busy: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.lineStrong },
  grow: { flex: 1 },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, height: "22%" },
  shade: { experimental_backgroundImage: `linear-gradient(to bottom, ${colours.cameraShadeClear}, ${colours.cameraShade})` },
  bottom: { position: "absolute", left: 16, right: 16, bottom: 0, gap: 6 },
  setUp: { gap: 8, paddingBottom: 14 },
  line: { minHeight: 68, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 14, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  lineAmber: { backgroundColor: colours.footAmber },
  lineRed: { backgroundColor: colours.footRed },
  lineDark: { backgroundColor: colours.raised, borderWidth: 1, borderColor: colours.lineStrong },
  centre: { textAlign: "center" },
  // Lines as tall as their letters, whatever the phone's text size: at a height of their own the last line's "g" was cut, how to do an
  // exercise running to several lines (53n). Android grows a large number less than a small one, so no fixed height keeps up.
  whole: { lineHeight: undefined },
  scrim: { backgroundColor: colours.scrim },
  resume: { marginBottom: 8 },
  shadow: { textShadowColor: colours.wordShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
});
