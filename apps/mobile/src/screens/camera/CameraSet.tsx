import type { Say } from "@app/movement";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, StatusBar, StyleSheet, View, processColor, type NativeSyntheticEvent, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ASIDE_WORDS, FACE_WORDS, NO_VIEW, SETTLE_WORDS, STILL_WORDS, type LineTone, type LiveSet, type LiveView, type SetNow } from "../../camera/liveSet";
import { PoseCameraView, type BodyDrawing } from "../../camera/poseCameraNative";
import type { PoseEvent } from "../../camera/poseFrame";
import { BODY_RULES, TAG_LEFT, TAG_WORDS } from "../../camera/skeleton";
import { clipOf } from "../../camera/voice";
import { Button } from "../../look/Button";
import { colours, shadows } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { usePageSize, useWholeScreen } from "../../look/Sides";
import { MOST_TEXT_GROWTH, cameraSideSizes, cameraSizes, followTabWide } from "../../look/sizing";
import { Txt, WHOLE_LETTERS, fonts } from "../../look/Txt";
import { soundNative } from "../../sound/soundNative";
import { BoxBar } from "./CameraBox";
import { CarvedCount, KEPT, Mark, OutlinedWords, SetTitle, TorchLane } from "./CameraLook";
import { useCameraWay } from "./useCameraWay";

// The camera screen (ROADMAP Stage 5 53a; its look 53p, Kd's drawing of 2026-12-24): the selfie camera's picture across the
// whole phone, seen by somebody 2 to 3 metres from it who can press nothing. Over it only what they can read from there: the
// count in the top left in carved numerals, the torch climbing the lane under it to the wreath at the target, the
// exercise's reference clip in the corner at the top right, the person's own body lines and the corners round whom the camera
// follows, and one line at the foot, only while there is something to say. A tap anywhere opens the box of everything else
// (`children`, the host's own).
//
// The screen turns with the phone (53q-i, `useCameraWay`). Laid on its side, the picture fills the phone the wide way, and the same
// things stand in other places (Kd's drawing of 2026-12-30): the count, its target under it and the lane at the left, the clip and
// the set's name at the right, the line and the bar at the foot between them, the words smaller ("it looks to be covering
// everything"). Stood upright it is as it was.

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
/** Over the corners round the person the camera follows: whose box it is, among everybody in the room. Never "Tracking you", which it
 *  said until 53q-i (Kd, 2026-12-30: "tracking you sound like privacy violation"). */
export const BOX_WORDS = "You";
/** Where the line at the foot goes, while the set is paused with its box shut: the by-hand screen's own word. */
export const PAUSED_WORDS = "Paused";

const argb = (colour: string): number => {
  const n = processColor(colour);
  return typeof n === "number" ? n : 0;
};

/** The person the camera follows, as the phone draws them on their own picture (Kd's drawings): white lines with a gold
 *  glow, a dark ring with a gold dot on each joint, green corners round them on a dark line, "You" on a green tag
 *  over the corners. */
export const BODY_DRAWING: BodyDrawing = {
  ...BODY_RULES,
  words: BOX_WORDS.toUpperCase(),
  font: fonts.bold,
  wordsSize: TAG_WORDS.size,
  wordsLine: TAG_WORDS.line,
  wordsSpacing: TAG_WORDS.spacing,
  wordsGrowth: MOST_TEXT_GROWTH,
  line: argb(colours.bodyLine),
  glow: argb(colours.bodyGlow),
  halo: argb(colours.bodyHalo),
  joint: argb(colours.bodyJoint),
  gold: argb(colours.gold),
  box: argb(colours.trackBox),
  boxEdge: argb(colours.trackBoxEdge),
  onBox: argb(colours.onTrackBox),
  tagTop: 0,
  tagLeft: TAG_LEFT,
};

const inOrder = (say: Say): void => {
  const clip = clipOf(say);
  if (clip !== null) soundNative?.speak(clip);
};

export interface CameraSetProps {
  /** The host's own set, which it asks for the set's end. */
  live: LiveSet;
  /** "Squat · Set 2 of 3", and which set of how many, for the dots beside it. */
  title: string;
  sets: { at: number; of: number };
  /** The count as it is shown ("07"; a hold's seconds, "18", "1:05"), and its target ("/ 10", "/ 30 s"). */
  digits: string;
  of: string;
  /** The same count as a number, for the torch's lane: the reps shown, or a hold's whole seconds (`timed`). Its target is
   *  `now.target`. */
  done: number;
  timed: boolean;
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
  /** The shape of that picture or clip, for its tile with the phone on its side (upright, every tile is a tall one). */
  shape?: { width: number; height: number } | null;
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

export function CameraSet({ live, title, sets, digits, of, done, timed, paused, sound, say = inOrder, now, stopped, reference, shape = null, onCamera, onProblem, onTap, boxWords, onFollow, onEnd, onResume, children }: CameraSetProps) {
  const insets = useSafeAreaInsets();
  const screen = usePageSize();
  const whole = useWholeScreen();
  const side = whole.onSide;
  const sideSizes = cameraSideSizes(whole, shape);
  const upright = cameraSizes(screen.height);
  const sizes = side ? sideSizes : upright;
  // Clear of the phone's own hole and bars at each side, which the picture runs under.
  const leftEdge = Math.max(insets.left, SIDE_EDGE) + 8;
  const rightEdge = Math.max(insets.right, SIDE_EDGE);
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
      // The coach was still asking them to hold still, and they are found: silent before "go", or anything new, is heard.
      if (next.hush) soundNative?.hush();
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

  // Turned with the phone while the person sets up, and in a set only once the phone has been moved, or while the set rests.
  const mayTurn = useCallback(() => resting.current || live.mayTurn, [live]);
  const placed = useCameraWay(mayTurn);
  const on = Camera !== null && stopped === null;
  const line: FootLine | null = stopped === "failed" ? { words: STOPPED_WORDS, tone: "stopped" } : on ? view.line : null;
  // Paused with the box shut, the screen says so (the camera hunt's B9: a still or black picture said nothing). With a box open
  // its own Resume is there; a set over in Try the camera has its result box.
  const pausedNow = paused && stopped === null && children === undefined;
  const setUp = on && view.stage === "setUp" && !pausedNow;
  // Follow along follows the reference: no tile, nothing to follow.
  const follow = reference === null ? undefined : onFollow;
  // The count has the room the clip's corner leaves it, less its target's own words.
  const ofWide = of.length * OF_LETTER * Math.min(screen.fontScale, MOST_TEXT_GROWTH);
  const countRoom = side ? sideSizes.beside - leftEdge - OF_GAP : screen.width - COUNT_LEFT - OF_GAP - ofWide - (reference === null ? COUNT_LEFT : sizes.tile.width + TILE_EDGE + OF_GAP);
  const ofTall = Math.ceil(OF_SIDE_TALL * Math.min(screen.fontScale, MOST_TEXT_GROWTH));
  const laneTop = insets.top + COUNT_TOP + sizes.digits + (side ? ofTall + OF_GAP * 2 : LANE_UNDER_COUNT);
  // The lane ends clear of the line at the foot, always in the same place; where more is said there than that (the set-up's
  // words, how to do the exercise at the largest text on a small phone), it ends over them, never behind their letters.
  const footUsual = insets.bottom + FOOT_EDGE + upright.laneFoot;
  const [footTall, setFootTall] = useState(footUsual);
  // With the phone on its side the lane has the left edge to itself, down to the phone's foot.
  const laneTall = screen.height - laneTop - (side ? insets.bottom + FOOT_EDGE : Math.max(footUsual, footTall));
  // The box's tag stays under the count, whose target's words were hard to read over it; beside it with the phone on its side.
  const tagTop = side ? insets.top + OF_GAP : insets.top + COUNT_TOP + sizes.digits + OF_GAP;
  const tagLeft = side ? sideSizes.beside : TAG_LEFT;
  const drawing = useMemo(() => ({ ...BODY_DRAWING, tagTop, tagLeft }), [tagTop, tagLeft]);
  const tabWide = followTabWide(sizes.tile.width, screen.fontScale);
  const name = <SetTitle title={title} sets={sets} narrow={side} />;
  return (
    <View testID="camera-screen" style={[styles.page, side ? { marginLeft: -whole.kept.left, marginRight: -whole.kept.right } : null]}>
      {/* The phone's clock would lie over a picture that is all the height there is. */}
      {side ? <StatusBar hidden /> : null}
      {on ? (
        <Camera
          active={!paused && placed}
          drawing={drawing}
          onPose={pose}
          onProblem={() => {
            onProblem();
          }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {pausedNow ? <View testID="camera-paused-scrim" pointerEvents="none" style={[StyleSheet.absoluteFill, styles.scrim]} /> : null}
      <Pressable testID="camera-tap" style={StyleSheet.absoluteFill} onPress={onTap} accessibilityRole="button" accessibilityLabel={TAP_WORDS}>
        <View pointerEvents="none" style={[styles.top, styles.topShade]} />
        <View pointerEvents="none" style={[styles.foot, side ? styles.footSide : null, setUp ? (side ? styles.footSideSetUp : styles.footSetUp) : null, styles.footShade]} />
        <View style={[styles.lane, { top: laneTop }, side ? { left: leftEdge - 4 } : null]} pointerEvents="none">
          <TorchLane done={done} target={now.target ?? 0} timed={timed} tall={laneTall} />
        </View>
        <View testID="camera-count-row" {...KEPT} style={[styles.count, { top: insets.top + COUNT_TOP - COUNT_ROOM.top }, side ? [styles.countSide, { left: leftEdge - COUNT_ROOM.left }] : null]} accessible accessibilityLabel={`${digits} ${of}`} pointerEvents="none">
          <CarvedCount text={digits} counted={view.flash && !paused} tall={sizes.digits} room={countRoom} />
          <Txt kind="h1" style={[styles.of, side ? styles.ofSide : null]}>
            {of}
          </Txt>
        </View>
        {reference === null ? null : (
          <View style={[styles.side, { top: insets.top + TILE_TOP, width: tabWide }, side ? { top: insets.top + SIDE_TOP, right: rightEdge + (nameWide(sideSizes.tile.width, tabWide) - tabWide) / 2 } : null]} pointerEvents="box-none">
            {/* A press on the clip itself is the same as its button: the button is the one a screen reader finds. */}
            <Pressable testID="camera-tile" accessible={false} disabled={follow === undefined} onPress={follow} style={[styles.tile, sizes.tile, follow === undefined ? styles.tileAlone : null]}>
              {reference}
            </Pressable>
            {follow === undefined ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel={FOLLOW_WORDS} onPress={follow} hitSlop={{ bottom: 8 }} style={[styles.follow, tabWide > sizes.tile.width ? styles.followWider : null, side ? styles.followSide : null]}>
                <Icon name="expand" size={13} colour="text" />
                <Txt kind="small" colour="text" numberOfLines={1} fit style={styles.followWords}>
                  {FOLLOW_WORDS}
                </Txt>
              </Pressable>
            )}
            {setUp ? <View testID="camera-tile-ring" pointerEvents="none" style={[styles.ring, { width: sizes.tile.width + RING * 2, height: sizes.tile.height + RING * 2 }, follow === undefined ? styles.ringAlone : null]} /> : null}
          </View>
        )}
        {side ? (
          <View testID="camera-name-side" pointerEvents="none" style={[styles.nameSide, { top: insets.top + SIDE_TOP + (reference === null ? 0 : sizes.tile.height + (follow === undefined ? 0 : FOLLOW_SIDE) + 10), right: rightEdge, width: nameWide(sideSizes.tile.width, tabWide) }]}>
            {name}
          </View>
        ) : null}
        <View
          testID="camera-foot"
          style={[styles.bottom, { paddingBottom: insets.bottom + FOOT_EDGE }, side ? { left: sideSizes.beside, right: sideSizes.beside } : null]}
          pointerEvents="box-none"
          onLayout={(e) => {
            const tall = Math.max(footUsual, Math.ceil(e.nativeEvent.layout.height) + LANE_CLEAR);
            // Nothing is drawn again for what is no taller than usual.
            if (tall !== footTall) setFootTall(tall);
          }}
        >
          {setUp ? (
            <>
              <View testID="camera-set-up" style={[styles.setUp, side ? styles.setUpSide : null]}>
                {/* A phone held in a hand never counts: the set-up says so, above the line that says where the phone stands. */}
                <OutlinedWords
                  kind="h2"
                  style={side ? styles.setUpWordsSide : styles.setUpWords}
                  edge={side ? 2 : 3}
                  words={view.still ? STILL_WORDS : view.facing ? FACE_WORDS : view.aside ? ASIDE_WORDS : view.settling ? SETTLE_WORDS : (view.advice ?? live.placeWords(reference !== null) ?? (reference === null ? SET_UP_WORDS_ALONE : SET_UP_WORDS))}
                />
                <OutlinedWords kind="strong" style={side ? styles.setUpLineSide : styles.setUpLine} edge={2} words={SET_UP_LINE} />
                {follow === undefined ? null : (
                  <View style={styles.busy}>
                    <Icon name="users" size={18} colour="orangeLight" />
                    <View style={styles.grow}>
                      <OutlinedWords kind="strong" style={side ? styles.setUpLineSide : styles.setUpLine} edge={2} words={FOLLOW_LINE} />
                    </View>
                  </View>
                )}
              </View>
              {/* The target can be set before the first rep. */}
              {children === undefined ? <View style={side ? styles.barSide : null}><BoxBar words={boxWords} onPress={onTap} onEnd={onEnd} /></View> : null}
            </>
          ) : (
            <>
              {pausedNow ? (
                <>
                  <View testID="camera-paused" style={styles.said} accessibilityLiveRegion="polite">
                    <OutlinedWords words={PAUSED_WORDS} style={side ? styles.coachSide : styles.coach} edge={side ? 2 : 3} />
                  </View>
                  {onResume === undefined ? null : <View style={side ? styles.barSide : null}><Button label="Resume" raised wide onPress={onResume} style={side ? null : styles.resume} /></View>}
                </>
              ) : line === null ? null : (
                <Foot line={line} side={side} />
              )}
              {side ? null : name}
              {children === undefined ? <View style={side ? styles.barSide : null}><BoxBar words={boxWords} onPress={onTap} onEnd={onEnd} /></View> : null}
            </>
          )}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

/** The line at the foot, or the camera's own end: "stopped". */
interface FootLine {
  readonly words: string;
  readonly tone: LineTone | "stopped";
}

/** The one line at the foot: amber for a rep that did not count, red for what the camera cannot see, each with its mark; the
 *  coach's correction or praise, and the camera's own end, in white words with a dark outline straight on the picture. Smaller with
 *  the phone on its side, where there is less height for the person above it. */
function Foot({ line, side }: { line: FootLine; side: boolean }) {
  const long = line.words.length > LONG_LINE;
  if (line.tone === "coach" || line.tone === "stopped") {
    return (
      <View testID="camera-line" style={styles.said} accessibilityLiveRegion="polite">
        <OutlinedWords words={line.words} style={side ? (long ? styles.longWordsSide : styles.coachSide) : long ? styles.longWords : styles.coach} edge={side ? 2 : 3} />
      </View>
    );
  }
  const amber = line.tone === "short";
  return (
    <View testID="camera-line" style={[styles.line, side ? styles.lineSide : null, amber ? styles.lineAmber : styles.lineRed]} accessibilityLiveRegion="polite">
      <Mark amber={amber} small={side} />
      <Txt kind="h1" colour={amber ? "onFootAmber" : "text"} style={[styles.grow, side ? (long ? styles.toldLongSide : styles.toldSide) : long ? null : styles.told]}>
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

/** How far the count stands from the phone's side and from under its status bar, and the room between it and its target. */
const COUNT_LEFT = 16;
const COUNT_TOP = 12;
/** Room round the count inside what is kept drawn: its soft edge, and a carved 3, 5 or 9, whose foot hangs under the line. */
const COUNT_ROOM = { left: 10, top: 12, right: 10, bottom: 24 } as const;
const OF_GAP = 8;
/** About how wide a letter of the target's words is, at the phone's own text size. */
const OF_LETTER = 15;
/** The clip sits in the corner itself: against the side and straight under the status bar (Kd, 2026-12-24). */
const TILE_EDGE = 5;
const TILE_TOP = 4;
const RING = 3;
/** The torch's lane starts this far under the count, its middle in line with the count's first numeral. */
const LANE_UNDER_COUNT = 28;
/** How far over the words at the foot the lane ends. */
const LANE_CLEAR = 10;
/** The bar's own distance from the phone's foot. */
const FOOT_EDGE = 12;
/** With the phone on its side (53q-i): the least the count and the clip stand from the phone's sides, and from its top; how tall the
 *  target's line under the count and Follow along under the clip are; and how wide the set's name may be under the clip, a tall one
 *  being narrower than most names. */
const SIDE_EDGE = 14;
const SIDE_TOP = 10;
/** The target's line under the count (`ofSide`'s own). */
const OF_SIDE_TALL = 30;
const FOLLOW_SIDE = 36;
const nameWide = (tile: number, tab: number): number => Math.max(tile, tab, 150);
/** A line longer than this (how to do the exercise, 53n) keeps the size it had, so it takes no more of the picture. */
const LONG_LINE = 45;

const saidWords: TextStyle = { fontFamily: fonts.bold, color: colours.text };

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page, overflow: "hidden" },
  count: { position: "absolute", left: COUNT_LEFT - COUNT_ROOM.left, paddingLeft: COUNT_ROOM.left, paddingTop: COUNT_ROOM.top, paddingRight: COUNT_ROOM.right, paddingBottom: COUNT_ROOM.bottom, flexDirection: "row", alignItems: "flex-end", gap: OF_GAP },
  // Its letters stand on the line the numerals stand on: Inter's own room under a line is about 7 points here.
  of: { marginBottom: -6, color: colours.text, textShadowColor: colours.wordShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  countSide: { flexDirection: "column", alignItems: "flex-start", gap: OF_GAP },
  ofSide: { marginBottom: 0, marginLeft: 4, fontSize: 22, ...WHOLE_LETTERS },
  lane: { position: "absolute", left: 8 },
  side: { position: "absolute", right: TILE_EDGE, alignItems: "flex-end" },
  tile: { borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: "hidden", backgroundColor: colours.raised, boxShadow: shadows.cameraTile },
  tileAlone: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  // Drawn over the clip's edge, so the clip keeps its size as the set starts.
  ring: { position: "absolute", right: -RING, top: -RING, borderWidth: RING, borderColor: colours.orange, borderTopLeftRadius: 14 + RING, borderTopRightRadius: 14 + RING },
  ringAlone: { borderBottomLeftRadius: 14 + RING, borderBottomRightRadius: 14 + RING },
  // Joined to the clip's foot, as wide as it, or wider to the left where the words need it (`followTabWide`); on one line.
  follow: { alignSelf: "stretch", minHeight: 40, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderTopWidth: 1, borderTopColor: colours.laneEdge, backgroundColor: colours.cameraTab, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 4, paddingVertical: 4 },
  followWider: { borderTopLeftRadius: 16 },
  followSide: { minHeight: FOLLOW_SIDE },
  nameSide: { position: "absolute", alignItems: "center" },
  followWords: { flexShrink: 1, fontFamily: fonts.bold, textAlign: "center" },
  setUp: { gap: 10, paddingHorizontal: 8, marginBottom: 12 },
  setUpSide: { gap: 6, marginBottom: 4 },
  busy: { flexDirection: "row", alignItems: "center", gap: 10 },
  grow: { flex: 1 },
  top: { position: "absolute", left: 0, right: 0, top: 0, height: "24%" },
  topShade: { experimental_backgroundImage: `linear-gradient(to bottom, ${colours.cameraTopShade}, ${colours.cameraShadeClear})` },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, height: "34%" },
  // The set-up's words reach higher than the title does.
  footSetUp: { height: "50%" },
  footSide: { height: "46%" },
  footSideSetUp: { height: "66%" },
  footShade: { experimental_backgroundImage: `linear-gradient(to bottom, ${colours.cameraShadeClear} 0%, ${colours.cameraFootShade} 70%, ${colours.cameraFootDeep} 100%)` },
  bottom: { position: "absolute", left: 14, right: 14, bottom: 0, gap: 8 },
  setUpWords: { fontSize: 25, ...WHOLE_LETTERS, letterSpacing: -0.3 },
  setUpLine: { color: colours.text },
  setUpWordsSide: { fontSize: 19, ...WHOLE_LETTERS, letterSpacing: -0.2 },
  setUpLineSide: { color: colours.text, fontSize: 14, lineHeight: 19 },
  line: { minHeight: 76, borderRadius: 22, paddingHorizontal: 20, paddingVertical: 14, flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 6 },
  lineSide: { minHeight: 54, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, gap: 12, marginBottom: 2 },
  lineAmber: { backgroundColor: colours.footAmber },
  lineRed: { backgroundColor: colours.footRed },
  told: { fontSize: 30, ...WHOLE_LETTERS, letterSpacing: -0.4 },
  toldSide: { fontSize: 22, ...WHOLE_LETTERS, letterSpacing: -0.2 },
  toldLongSide: { fontSize: 18, ...WHOLE_LETTERS, letterSpacing: -0.2 },
  said: { paddingHorizontal: 6, marginBottom: 10 },
  coach: { ...saidWords, textAlign: "center", fontSize: 34, ...WHOLE_LETTERS, letterSpacing: -0.4 },
  longWords: { ...saidWords, textAlign: "center", fontSize: 28, ...WHOLE_LETTERS, letterSpacing: -0.4 },
  coachSide: { ...saidWords, textAlign: "center", fontSize: 24, ...WHOLE_LETTERS, letterSpacing: -0.3 },
  longWordsSide: { ...saidWords, textAlign: "center", fontSize: 20, ...WHOLE_LETTERS, letterSpacing: -0.2 },
  // The bar and Resume as wide as they are upright, never the whole of a wide phone.
  barSide: { alignSelf: "center", width: "100%", maxWidth: 380 },
  scrim: { backgroundColor: colours.scrim },
  resume: { marginBottom: 8 },
});
