import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { TryPress, TrySet } from "../../camera/trySet";
import { shownReps } from "../../camera/trySet";
import { holdWords, weightParts, type Units } from "../../library/records";
import { clockDigits } from "../../library/workoutSetup";
import { Button } from "../../look/Button";
import { colours, shadows, sizes } from "../../look/colours";
import { useWholeScreen } from "../../look/Sides";
import { Icon, type IconName } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { Led } from "../library/Records";
import { CameraPrivacy } from "./CameraPrivacy";

// The box a tap on the camera screen opens (ROADMAP Stage 5 53a; Kd's drawing of 2026-11-26, board 4, "A tap: reps, weight,
// pause"): everything a person changes in the middle of a set, as the workout's own set has it (64a-ii), in a small box
// from the bottom while the camera goes on counting above it. Once the camera has stopped, it stays open: the set goes on
// by hand. Follow along's box (53b-ii) is built of the same pieces.

/** Sets and Rest while a set is being done (Kd, 2026-12-01), in a workout's box: how many sets the exercise has now, the rest
 *  after this set, whether each − and + can do anything, and the press. */
export interface BoxPlan {
  sets: number;
  restSeconds: number;
  can: (kind: "sets" | "restAfter", by: 1 | -1) => boolean;
  press: (kind: "sets" | "restAfter", by: 1 | -1) => void;
}

export interface CameraBoxProps {
  set: TrySet;
  units: Units;
  sound: { on: boolean; flip: () => void };
  press: (p: TryPress) => void;
  /** A workout's set: its Sets and Rest rows. None in Try the camera (one set, no rest). */
  plan?: BoxPlan | undefined;
  /** The camera is off for the rest of the set: the box stays open, with no Count this set myself. */
  byHand: boolean;
  onClose: () => void;
  onByHand: () => void;
  onEnd: () => void;
  onSkip: () => void;
}

/** "7 reps", "1 rep", "20 s". */
export const repsWords = (n: number): string => `${String(n)} ${n === 1 ? "rep" : "reps"}`;
/** The Sets and Rest rows as a screen reader reads them: "3 sets", "Rest 01:00". */
export const setsWords = (n: number): string => `${String(n)} ${n === 1 ? "set" : "sets"}`;
export const restRowWords = (seconds: number): string => `Rest ${clockDigits(seconds)}`;

export function CameraBox({ set, units, sound, press, plan, byHand, onClose, onByHand, onEnd, onSkip }: CameraBoxProps) {
  const timed = set.measuredIn === "time";
  const reps = shownReps(set);
  const main = timed ? `Set done · ${holdWords(set.heldMs / 1000)}` : `Set done · ${repsWords(reps)}`;
  const rows = (
      <BoxRows>
        {timed ? (
          <Row label="HELD">
            <Led text={String(Math.floor(set.heldMs / 1000))} colour="ledRed" height={30} />
            <Txt kind="small" colour="timerWords">
              s
            </Txt>
          </Row>
        ) : (
          <Row label="REPS" less="One rep less" more="One rep more" onPress={(by) => { press({ kind: "count", by }); }}>
            <Led text={String(reps)} colour="ledRed" height={30} />
            <Txt kind="small" colour="timerWords">
              counted
            </Txt>
          </Row>
        )}
        <Row label="TARGET" less={timed ? "Shorten the target" : "Lower the target"} more={timed ? "Lengthen the target" : "Raise the target"} onPress={(by) => { press({ kind: "target", by }); }} line>
          <Led text={String(set.target)} colour="ledAmber" height={30} />
          <Txt kind="small" colour="timerWords">
            {timed ? "s" : "reps"}
          </Txt>
        </Row>
        <WeightRow grams={set.weightGrams} units={units} onPress={(by) => { press({ kind: "weight", by, units }); }} />
        {plan === undefined ? null : <PlanRows plan={plan} />}
      </BoxRows>
  );
  const acts = (
    <>
      <Button label={main} onPress={() => { press({ kind: "done" }); }} raised wide />
      <BoxPills>
        <Pill icon={set.paused ? "play" : "pause"} words={set.paused ? "Resume" : "Pause"} onPress={() => { press({ kind: set.paused ? "resume" : "pause" }); }} />
        <Pill icon={sound.on ? "volume" : "volumeOff"} words={sound.on ? "Sound on" : "Sound off"} onPress={sound.flip} />
        <Pill words="End" danger onPress={onEnd} />
      </BoxPills>
      <BoxLinks>
        <Button label="Reset set" kind="link" onPress={() => { press({ kind: "reset" }); }} />
        {byHand ? null : <Button label="Count this set myself" kind="link" onPress={onByHand} />}
        <Button label="Skip exercise" kind="link" onPress={onSkip} />
      </BoxLinks>
      {/* The camera screen's one line of privacy (spec Part 2 §11.8, step 7), here and not over the person. */}
      <CameraPrivacy />
    </>
  );
  return (
    <BoxSheet testID="camera-box" closeID="camera-box-close" onClose={byHand ? null : onClose}>
      <RowsAndActs testID="camera-box-beside" rows={rows} acts={acts} />
    </BoxSheet>
  );
}

/** A box's rows, and what acts under them; beside them with the phone on its side, which is wide and short, so that all of it fits
 *  (53q-i). */
export function RowsAndActs({ testID, rows, acts }: { testID: string; rows: ReactNode; acts: ReactNode }) {
  const beside = useWholeScreen().onSide;
  if (!beside) {
    return (
      <>
        {rows}
        {acts}
      </>
    );
  }
  return (
    <View testID={testID} style={styles.beside}>
      <View style={styles.half}>{rows}</View>
      <ScrollView style={[styles.half, styles.actsHalf]} contentContainerStyle={styles.acts} bounces={false}>
        {acts}
      </ScrollView>
    </View>
  );
}

/** The button that opens the set's box, at the foot of the camera screen and of Follow along (Kd's click-through of 53b-ii:
 *  a tap anywhere on the screen opened it, and nobody would know). A tap anywhere still opens it too. */
export function BoxButton({ words, onPress, column = false }: { words: string; onPress: () => void; column?: boolean }) {
  return (
    <Pressable testID="box-button" accessibilityRole="button" accessibilityLabel={words} onPress={onPress} style={[styles.open, column ? styles.openColumn : null]}>
      <Icon name="sliders" size={18} colour="orangeLight" />
      <Txt kind="strong" colour="text" {...(column ? { numberOfLines: 1, fit: true, style: styles.pillWords } : {})}>
        {words}
      </Txt>
    </Pressable>
  );
}

/** The box's button, and End beside it where the screen is a workout's (64b-ii-b, Kd's click-through: End was only inside
 *  the box, whose button never says End, while the workout's own screen always shows it). End opens the same question as the
 *  box's End. Without `onEnd` the box's button alone, as Try the camera shows it. `column`: at the foot of a narrow column beside a
 *  clip (Follow along with the phone on its side, 53q-ii), always one line from the column's left, the words smaller before End
 *  would go under them. */
export function BoxFoot({ words, onPress, onEnd, column = false }: { words: string; onPress: () => void; onEnd?: (() => void) | undefined; column?: boolean }) {
  if (onEnd === undefined) return <BoxButton words={words} onPress={onPress} column={column} />;
  return (
    <View testID="box-foot" style={column ? styles.footColumn : styles.footRow}>
      <BoxButton words={words} onPress={onPress} column={column} />
      <Pressable testID="box-end" accessibilityRole="button" accessibilityLabel="End" onPress={onEnd} style={[styles.end, column ? styles.endColumn : null]}>
        <Txt kind="strong" colour="badText">
          End
        </Txt>
      </Pressable>
    </View>
  );
}

/** The camera screen's bar (53p, Kd's drawing of 2026-12-24): the same button and the same End, as `BoxFoot` has them on Follow
 *  along and over a rest, in one bar across the foot, the picture showing through it (Kd, 2026-12-23). */
export function BoxBar({ words, onPress, onEnd }: { words: string; onPress: () => void; onEnd?: (() => void) | undefined }) {
  return (
    <View testID="camera-bar" style={styles.bar}>
      <Pressable testID="box-button" accessibilityRole="button" accessibilityLabel={words} onPress={onPress} style={styles.barButton}>
        <Icon name="sliders" size={18} colour="text" />
        <Txt kind="strong" colour="text" style={styles.barWords}>
          {words}
        </Txt>
      </Pressable>
      {onEnd === undefined ? null : (
        <Pressable testID="box-end" accessibilityRole="button" accessibilityLabel="End" onPress={onEnd} style={styles.barEnd}>
          <Txt kind="strong" colour="badText">
            End
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

/** The box from the bottom, over the screen: a tap above it closes it, or, with no `onClose`, it stays. Room for that tap is
 *  always left above it: on a small phone at its largest text the box's rows scroll instead (53g's walk: with Sets and Rest
 *  the box left a strip of about 30 dp). */
export function BoxSheet({ testID, closeID, onClose, children }: { testID: string; closeID?: string; onClose: (() => void) | null; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const beside = useWholeScreen().onSide;
  const above = [styles.above, { minHeight: insets.top + (beside ? ABOVE_LEAST_BESIDE : ABOVE_LEAST) }];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {onClose === null ? <View style={above} pointerEvents="none" /> : <Pressable testID={closeID} style={above} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />}
      <View testID={testID} style={[styles.box, { paddingBottom: insets.bottom + (beside ? 12 : 18) }, beside ? styles.boxBeside : null]}>
        <View style={styles.grab} />
        {children}
      </View>
    </View>
  );
}

/** The box's lit rows, on the wall timer's own dark face. Never taller than 45% of the phone: on a small phone at its largest
 *  text they scroll, and Set done, the round buttons and the words that act stay in view under them. With the phone on its side
 *  those stand beside the rows, which have the box's whole height. */
export function BoxRows({ children }: { children: ReactNode }) {
  const screen = useWholeScreen();
  return (
    <ScrollView style={[styles.rowsScroll, screen.onSide ? null : { maxHeight: screen.height * 0.45 }]} bounces={false}>
      <View style={styles.rows}>{children}</View>
    </ScrollView>
  );
}

/** Sets and Rest, as the set-up names them: one set fewer or one more, and the rest after this set 15 seconds less or more. */
export function PlanRows({ plan }: { plan: BoxPlan }) {
  return (
    <>
      <Row
        label="SETS"
        less="One set fewer"
        more="One more set"
        onPress={(by) => { plan.press("sets", by); }}
        canLess={plan.can("sets", -1)}
        canMore={plan.can("sets", 1)}
        line
        say={setsWords(plan.sets)}
      >
        <Led text={String(plan.sets)} colour="ledAmber" height={30} />
      </Row>
      <Row
        label="REST"
        less="15 seconds less rest"
        more="15 seconds more rest"
        onPress={(by) => { plan.press("restAfter", by); }}
        canLess={plan.can("restAfter", -1)}
        canMore={plan.can("restAfter", 1)}
        line
        say={restRowWords(plan.restSeconds)}
      >
        <Led text={clockDigits(plan.restSeconds)} colour="ledGreen" height={30} />
      </Row>
    </>
  );
}

/** The box's row of round buttons: Pause, Sound, End. */
export function BoxPills({ children }: { children: ReactNode }) {
  return <View style={styles.pills}>{children}</View>;
}

/** The box's last row of words that act: Reset set, Count this set myself, Skip exercise. */
export function BoxLinks({ children }: { children: ReactNode }) {
  return <View style={styles.links}>{children}</View>;
}

/** The set's weight, as the workout's set has it: "None", or the lit number and its unit. */
export function WeightRow({ grams, units, onPress }: { grams: number | null; units: Units; onPress: (by: 1 | -1) => void }) {
  const weight = grams === null ? null : weightParts(grams, units);
  return (
    <Row label="WEIGHT" less="Less weight" more="More weight" onPress={onPress} line>
      {weight === null ? (
        <Txt kind="strong" colour="textSoft">
          None
        </Txt>
      ) : (
        <>
          <Led text={weight[0]} colour="orange" height={30} />
          <Txt kind="small" colour="timerWords">
            {weight[1]}
          </Txt>
        </>
      )}
    </Row>
  );
}

/** One lit row: its name, −, what it shows, +. A − or + that can do nothing now (`canLess`, `canMore` false) is faint. `say`:
 *  what the lit number reads as to a screen reader. */
export function Row({ label, less, more, onPress, canLess = true, canMore = true, line = false, say, children }: { label: string; less?: string; more?: string; onPress?: (by: 1 | -1) => void; canLess?: boolean; canMore?: boolean; line?: boolean; say?: string; children: ReactNode }) {
  const beside = useWholeScreen().onSide;
  return (
    <View style={[styles.row, line ? styles.rowLine : null, beside ? styles.rowBeside : null]}>
      <Txt kind="tiny" colour="timerWords" style={styles.label}>
        {label}
      </Txt>
      {onPress === undefined ? <View style={styles.roundSpace} /> : <Round mark="minus" say={less ?? ""} disabled={!canLess} onPress={() => { onPress(-1); }} />}
      <View style={styles.value} {...(say === undefined ? {} : { accessible: true, accessibilityLabel: say })}>
        {children}
      </View>
      {onPress === undefined ? <View style={styles.roundSpace} /> : <Round mark="plus" say={more ?? ""} disabled={!canMore} onPress={() => { onPress(1); }} />}
    </View>
  );
}

function Round({ mark, say, disabled, onPress }: { mark: IconName; say: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.round, disabled ? styles.faint : null]} hitSlop={4}>
      <Icon name={mark} size={22} colour="text" />
    </Pressable>
  );
}

export function Pill({ icon, words, danger = false, onPress }: { icon?: IconName; words: string; danger?: boolean; onPress: () => void }) {
  const beside = useWholeScreen().onSide;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={words} onPress={onPress} style={[styles.pill, beside ? styles.pillBeside : null]}>
      {icon === undefined ? null : <Icon name={icon} size={18} colour="text" filled={icon === "pause" || icon === "play"} />}
      <Txt kind="strong" colour={danger ? "badText" : "text"} numberOfLines={1} fit={beside} style={beside ? styles.pillWords : null}>
        {words}
      </Txt>
    </Pressable>
  );
}

/** The least of the screen left above a box, under the phone's top bar, for the tap that closes it. */
const ABOVE_LEAST = 64;
/** The same with the phone on its side, where the whole screen is about 400 tall. */
const ABOVE_LEAST_BESIDE = 44;
const GLOW_ROOM = 12;

const styles = StyleSheet.create({
  pills: { flexDirection: "row", gap: 8 },
  // Side by side, centred; on a narrow phone at its largest text End goes under the box's button.
  footRow: { flexDirection: "row", flexWrap: "wrap", alignSelf: "center", alignItems: "center", justifyContent: "center", gap: 10 },
  footColumn: { flexDirection: "row", alignItems: "center", gap: 10 },
  openColumn: { alignSelf: "flex-start", flexShrink: 1, paddingHorizontal: 14, gap: 8 },
  endColumn: { paddingHorizontal: 18 },
  end: { minHeight: sizes.button, paddingHorizontal: 24, alignItems: "center", justifyContent: "center", borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised },
  bar: { minHeight: 60, borderRadius: 30, borderWidth: 1, borderColor: colours.cameraBarLine, flexDirection: "row", alignItems: "center", padding: 7 },
  barButton: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: colours.cameraBarButton, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 6 },
  // On a narrow phone at its largest text the button's words take a second line, and End keeps its place.
  barWords: { flexShrink: 1, textAlign: "center" },
  barEnd: { minWidth: 78, minHeight: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  above: { flex: 1 },
  // As wide as it needs, in the middle: the tap that closes the box reaches down both its sides.
  boxBeside: { width: "90%", maxWidth: 850, alignSelf: "center" },
  beside: { flexShrink: 1, flexDirection: "row", gap: 18 },
  half: { flex: 1, flexShrink: 1 },
  // A little wider than the rows, so that its three words that act stand on one line at the phone's usual text sizes; and room round
  // it for the main button's glow, which a list that scrolls cuts at its own edge.
  actsHalf: { flex: 1.1, marginHorizontal: -GLOW_ROOM, marginTop: -GLOW_ROOM },
  acts: { gap: 10, paddingHorizontal: GLOW_ROOM, paddingTop: GLOW_ROOM },
  rowBeside: { paddingVertical: 4 },
  // Three in half a small phone's width: less room at their ends, and their words a little smaller before they would be cut.
  pillBeside: { paddingHorizontal: 6, gap: 5 },
  pillWords: { flexShrink: 1 },
  box: {
    flexShrink: 1,
    backgroundColor: colours.box,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: sizes.edge,
    paddingTop: 10,
    gap: 12,
    boxShadow: shadows.sheet,
  },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: sizes.round, backgroundColor: colours.grab },
  rows: { borderRadius: 22, borderWidth: 1, borderColor: colours.timerEdge, backgroundColor: colours.timerFace, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  rowLine: { borderTopWidth: 1, borderTopColor: colours.timerSplit },
  label: { width: 66, letterSpacing: 1.1, fontWeight: "700" },
  value: { flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 6, minHeight: 48 },
  round: { width: 48, height: 48, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised, alignItems: "center", justifyContent: "center" },
  roundSpace: { width: 48 },
  // As the workout's own screen draws a button that can do nothing now.
  faint: { opacity: 0.35 },
  rowsScroll: { flexGrow: 0, flexShrink: 1 },
  pill: { flex: 1, minHeight: sizes.button, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 10 },
  open: { alignSelf: "center", minHeight: sizes.button, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 8, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised },
});
