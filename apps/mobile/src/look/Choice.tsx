import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colours, orangeGradient, sizes } from "./colours";
import { READABLE_MOST } from "./sizing";
import { Badge } from "./Card";
import { Icon, type IconName } from "./Icon";
import { fonts, Txt } from "./Txt";

// What a person picks by tapping, drawn over a page's own picture, which shows through every box
// (Kd, 2026-10-27). One of a few with a line each: a card each, spaced apart, a round mark on the
// picked one. Several short ones: a grid of equal boxes, a few to a row, never a scatter. A short
// scale (kg or lb, lose · keep · gain): segments in one track. Picked reads orange.

export interface Option<V> {
  value: V;
  label: string;
  desc?: string;
  /** A short gold line: why this one suits the person. */
  note?: string | null;
  /** A small sign before the words, in its own colour (Daily numbers: the app's plan, my own; 32c-ii-a). */
  icon?: { name: IconName; tone: "orange" | "good" };
}

/** One of a few: a card each. `solid` for cards of long words, darker so the words read over the picture. */
export function Options<V extends string | number>({
  options,
  selected,
  onPick,
  solid = false,
  disabled = false,
  markFirst = false,
}: {
  options: readonly Option<V>[];
  selected: V | null | undefined;
  onPick: (value: V) => void;
  solid?: boolean;
  /** Held while an answer is on its way: dimmed, and a tap does nothing. */
  disabled?: boolean;
  /** The round mark before the words, as a list of reasons is drawn (44b). */
  markFirst?: boolean;
}) {
  return (
    <View style={styles.cards}>
      {options.map((o) => {
        const on = o.value === selected;
        const mark = <View style={[styles.mark, on ? styles.markOn : null]}>{on ? <Icon name="check" size={12} colour="onOrange" /> : null}</View>;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityLabel={[o.label, o.desc, o.note].filter((words) => typeof words === "string" && words !== "").join(". ")}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => {
              onPick(o.value);
            }}
            style={({ pressed }) => [
              styles.card,
              solid ? styles.solid : null,
              on ? styles.on : null,
              solid && on ? styles.solidOn : null,
              pressed ? styles.pressed : null,
              disabled ? styles.off : null,
            ]}
          >
            {markFirst ? mark : null}
            {o.icon === undefined ? null : <Badge icon={o.icon.name} tone={o.icon.tone} />}
            <View style={styles.grow}>
              <Txt style={[styles.cardLabel, on ? styles.labelOn : null]}>{o.label}</Txt>
              {o.desc === undefined ? null : <Txt style={styles.desc}>{o.desc}</Txt>}
              {o.note === undefined || o.note === null ? null : <Txt style={styles.note}>{o.note}</Txt>}
            </View>
            {markFirst ? null : mark}
          </Pressable>
        );
      })}
    </View>
  );
}

export interface Cell {
  key: string;
  label: string;
  selected: boolean;
  onPress: () => void;
  /** What a screen reader says, where the label alone does not. */
  say?: string;
  /** Held while an answer is on its way: dimmed, and a tap does nothing. */
  disabled?: boolean;
}

/** Short choices in rows of equal boxes, `columns` to a row; a last row short of boxes keeps their width. */
export function Grid({ cells, columns }: { cells: readonly Cell[]; columns: number }) {
  const rows: Cell[][] = [];
  cells.forEach((cell, i) => {
    if (i % columns === 0) rows.push([]);
    rows[rows.length - 1]?.push(cell);
  });
  return (
    <View style={styles.cards}>
      {rows.map((row, r) => (
        <View key={`row-${String(r)}`} style={styles.gridRow}>
          {row.map((cell) => (
            <Pressable
              key={cell.key}
              accessibilityRole="button"
              accessibilityLabel={cell.say ?? cell.label}
              accessibilityState={{ selected: cell.selected, disabled: cell.disabled === true }}
              disabled={cell.disabled === true}
              onPress={cell.onPress}
              style={({ pressed }) => [
                styles.cell,
                cell.selected ? styles.on : null,
                pressed ? styles.pressed : null,
                cell.disabled === true ? styles.off : null,
              ]}
            >
              {cell.selected ? <Icon name="check" size={14} colour="orangeLight" /> : null}
              <Txt numberOfLines={1} style={[styles.cellLabel, cell.selected ? styles.labelOn : null]}>
                {cell.label}
              </Txt>
            </Pressable>
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap-${String(i)}`} accessible={false} style={[styles.cell, styles.unseen]} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** One of any number, alone on its line: "Not sure". */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected ? styles.on : null, pressed ? styles.pressed : null]}
    >
      {selected ? <Icon name="check" size={13} colour="orangeLight" /> : null}
      <Txt style={[styles.cellLabel, selected ? styles.labelOn : null]}>{label}</Txt>
    </Pressable>
  );
}

/** One small choice of a few, the drawing's pill (43b): orange when picked, no mark; its box grows with its words. */
export function Pill({
  label,
  say,
  selected,
  onPress,
  disabled = false,
  style,
}: {
  label: string;
  say?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={say ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, selected ? styles.on : null, pressed ? styles.pressed : null, disabled ? styles.off : null, style]}
    >
      <Txt style={[styles.cellLabel, styles.pillLabel, selected ? styles.pillLabelOn : null]}>{label}</Txt>
    </Pressable>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

interface Segment<V> {
  value: V;
  label: string;
  say?: string;
  /** A count beside the label, such as My Workout's exercises (63c); none at 0. */
  count?: number;
}

/** One of a few, side by side in one track. */
export function Segments<V extends string | number>({
  options,
  selected,
  onPick,
  disabled = false,
  fitWords = false,
}: {
  options: readonly Segment<V>[];
  selected: V | null | undefined;
  onPick: (value: V) => void;
  /** While an answer saves (Health's No and Yes, 43b). */
  disabled?: boolean;
  /** Each segment as wide as its words, never cut: a small switch beside a label (setup's units, 43b). */
  fitWords?: boolean;
}) {
  return (
    <View style={[styles.track, disabled ? styles.off : null]}>
      {options.map((o) => {
        const on = o.value === selected;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityLabel={`${o.say ?? o.label}${o.count === undefined || o.count === 0 ? "" : `, ${String(o.count)}`}`}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => {
              onPick(o.value);
            }}
            style={({ pressed }) => [styles.segment, fitWords ? styles.segmentFit : null, on ? styles.segmentOn : null, pressed ? styles.pressed : null]}
          >
            <View style={styles.segmentInner}>
              <Txt numberOfLines={1} fit={o.count !== undefined && o.count > 0} style={[styles.segmentLabel, fitWords ? null : styles.segmentLabelShrink, on ? styles.segmentLabelOn : null]}>
                {o.label}
              </Txt>
              {o.count === undefined || o.count === 0 ? null : (
                <View style={[styles.segmentCount, on ? styles.segmentCountOn : null]}>
                  <Txt style={[styles.segmentCountWords, on ? styles.segmentCountWordsOn : null]}>{String(o.count)}</Txt>
                </View>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

interface Choice<V> {
  value: V;
  label: string;
}

/** One of two or three, quieter than `Segments`: a grey track whose picked part is a lighter grey with white words (Food's
 *  7 days or 30 days, 21e-iv-a, Kd: the orange chips were too many). A radio group: one press picks, a screen reader says
 *  which is picked. */
export function GreySegments<V extends string | number>({ options, selected, onPick }: { options: readonly Choice<V>[]; selected: V; onPick: (value: V) => void }) {
  return (
    <View style={styles.greyTrack} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === selected;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              onPick(o.value);
            }}
            style={({ pressed }) => [styles.greySegment, on ? styles.greySegmentOn : null, pressed ? styles.pressed : null]}
          >
            <Txt numberOfLines={1} style={[styles.segmentLabel, on ? styles.greyLabelOn : null]}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A few words side by side, the picked one white with a short orange line under it (Food's Calories, Protein, Carbs and
 *  Fat, 21e-iv-a): what a chart shows, said without a row of buttons. A radio group, each word pressed over 44. */
export function WordTabs<V extends string | number>({ options, selected, onPick }: { options: readonly Choice<V>[]; selected: V; onPick: (value: V) => void }) {
  return (
    <View style={styles.wordRow} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === selected;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              onPick(o.value);
            }}
            style={({ pressed }) => [styles.word, pressed ? styles.pressed : null]}
          >
            <View style={[styles.wordInner, on ? styles.wordInnerOn : null]}>
              <Txt numberOfLines={1} fit style={[styles.wordLabel, on ? styles.wordLabelOn : null]}>
                {o.label}
              </Txt>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const box = {
  borderRadius: 14,
  borderWidth: 1,
  borderColor: colours.lineStrong,
  backgroundColor: colours.overPicture,
} as const;

const styles = StyleSheet.create({
  cards: { gap: 10 },
  card: { ...box, flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.button + 8, paddingHorizontal: 14, paddingVertical: 12 },
  on: { borderColor: colours.orange, backgroundColor: colours.orangeFill },
  solid: { backgroundColor: colours.overWords },
  solidOn: { backgroundColor: colours.boxPicked },
  pressed: { opacity: 0.8 },
  off: { opacity: 0.5 },
  grow: { flex: 1, gap: 2 },
  cardLabel: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colours.text },
  labelOn: { color: colours.orangeLight },
  desc: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, color: colours.textSoft },
  note: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colours.gold },
  mark: {
    width: 22,
    height: 22,
    borderRadius: sizes.round,
    borderWidth: 1.5,
    borderColor: colours.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  markOn: { borderColor: colours.orange, backgroundColor: colours.orange },
  gridRow: { flexDirection: "row", gap: 10 },
  cell: { ...box, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: sizes.button, paddingHorizontal: 8 },
  // The empty place at the end of a short row is a box like the others, unseen, so every box is one width.
  unseen: { opacity: 0 },
  cellLabel: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: colours.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { ...box, alignItems: "center", justifyContent: "center", minHeight: sizes.press, paddingHorizontal: 14, paddingVertical: 8, borderRadius: sizes.round },
  pillLabel: { textAlign: "center" },
  pillLabelOn: { fontFamily: fonts.semibold, color: colours.orangeLight },
  chip: { ...box, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, height: sizes.press, paddingHorizontal: 16, borderRadius: sizes.round },
  // A chooser keeps a phone's width on a wide screen, never a bar across a tablet (21h-iii-a).
  track: {
    maxWidth: READABLE_MOST,
    flexDirection: "row",
    padding: 3,
    gap: 3,
    borderRadius: sizes.round,
    backgroundColor: colours.overPicture,
    borderWidth: 1,
    borderColor: colours.lineStrong,
  },
  segment: { flex: 1, height: sizes.press - 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: sizes.round },
  segmentFit: { flex: 0, flexShrink: 0, paddingHorizontal: 12 },
  segmentOn: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  segmentLabel: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: colours.textSoft },
  segmentLabelOn: { fontFamily: fonts.semibold, color: colours.onOrange },
  segmentInner: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1, maxWidth: "100%" },
  segmentLabelShrink: { flexShrink: 1 },
  greyTrack: {
    maxWidth: READABLE_MOST,
    flexDirection: "row",
    padding: 3,
    gap: 3,
    borderRadius: sizes.round,
    backgroundColor: colours.fill,
    borderWidth: 1,
    borderColor: colours.lineStrong,
  },
  greySegment: { flex: 1, minHeight: sizes.press - 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderRadius: sizes.round },
  greySegmentOn: { backgroundColor: colours.switchOn },
  greyLabelOn: { fontFamily: fonts.semibold, color: colours.text },
  // Each word as wide as itself, spread across the row (the first at the left, the last at the right), so a long word
  // never runs into the next one on a small phone.
  wordRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderBottomColor: colours.lineStrong },
  word: { flexShrink: 1, minHeight: sizes.press, alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 4 },
  wordInner: { paddingHorizontal: 2, paddingBottom: 8, borderBottomWidth: 3, borderBottomColor: "transparent", marginBottom: -1 },
  wordInnerOn: { borderBottomColor: colours.orange },
  wordLabel: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colours.textSoft },
  wordLabelOn: { fontFamily: fonts.semibold, color: colours.text },
  segmentCount: { minWidth: 18, height: 18, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", borderRadius: sizes.round, backgroundColor: colours.orange },
  segmentCountOn: { backgroundColor: colours.onOrange },
  segmentCountWords: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colours.onOrange },
  segmentCountWordsOn: { color: colours.orange },
});
