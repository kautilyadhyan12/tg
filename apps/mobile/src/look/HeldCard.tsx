import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Arcs } from "./Arcs";
import { Pill } from "./Card";
import { colours, objects, shadows, sizes } from "./colours";
import { Icon } from "./Icon";
import { fonts, Txt } from "./Txt";

// A membership as the card it is (44b, Kd's drawing): the business over its name, a tag, when it runs, and what is to pay.
// Orange once a payment is due, red once it is overdue, grey once it is over. The person's other memberships look out behind
// it by name, and a press brings one to the front.

export type HeldState = "well" | "due" | "overdue" | "over";
type PillTone = "good" | "orange" | "bad" | "plain";

export function HeldCard({
  business,
  name,
  state,
  tag,
  dates,
  left,
  children,
}: {
  business: string;
  name: string;
  state: HeldState;
  tag: { label: string; tone: PillTone };
  dates: string | null;
  /** A pack's classes: "7 of 10 classes left", and how much of it that is. */
  left: { words: string; share: number } | null;
  /** What is to pay, at its foot. */
  children?: ReactNode;
}) {
  const share = left === null ? 0 : Math.max(0, Math.min(1, left.share));
  return (
    <View testID={`held-${state}`} style={[styles.card, styles[state]]}>
      <Arcs past={50} />
      <View style={styles.slot} />
      <View style={styles.top}>
        <Txt kind="eyebrow" numberOfLines={2} style={styles.grow}>
          {business}
        </Txt>
        <Pill label={tag.label} tone={tag.tone} />
      </View>
      <Txt kind="h2" style={[styles.name, state === "over" ? styles.nameOver : null]}>
        {name}
      </Txt>
      {dates === null ? null : <Txt kind="small">{dates}</Txt>}
      {left === null ? null : (
        <>
          <Txt kind="small">{left.words}</Txt>
          <View testID="classes-left-bar" style={styles.track}>
            <View style={[styles.bar, { flex: share }]} />
            <View style={{ flex: 1 - share }} />
          </View>
        </>
      )}
      {children}
    </View>
  );
}

/** Another of the person's memberships, looking out behind the card: its name, and what it waits for. */
export function BehindCard({ name, fact, waits, say, onPress }: { name: string; fact: string | null; waits: boolean; say: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say} onPress={onPress} style={({ pressed }) => [styles.behind, pressed ? styles.pressed : null]}>
      <Txt kind="small" colour="text" numberOfLines={1} style={[styles.grow, styles.behindName]}>
        {name}
        {fact === null ? null : (
          <Txt kind="small" colour={waits ? "orange" : "text"} style={styles.behindName}>
            {` · ${fact}`}
          </Txt>
        )}
      </Txt>
      <Icon name="go" size={14} colour="textSoft" />
    </Pressable>
  );
}

/** How far the card in front lies over the one behind it. */
const OVER = 22;

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, paddingTop: 12, paddingHorizontal: 18, paddingBottom: 18, gap: 4, overflow: "hidden", backgroundColor: colours.box, boxShadow: shadows.object },
  well: { borderColor: colours.memberEdge, experimental_backgroundImage: objects.member },
  due: { borderColor: colours.memberDueEdge, experimental_backgroundImage: objects.memberDue },
  overdue: { borderColor: colours.memberOverdueEdge, experimental_backgroundImage: objects.memberOverdue },
  over: { borderColor: colours.memberOverEdge, experimental_backgroundImage: objects.memberOver },
  slot: { alignSelf: "center", width: 46, height: 8, borderRadius: 4, marginBottom: 8, borderWidth: 1, borderColor: colours.memberSlotEdge, backgroundColor: colours.page },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  grow: { flex: 1 },
  name: { marginTop: 4 },
  nameOver: { color: colours.scaleWords },
  track: { flexDirection: "row", height: 8, borderRadius: 4, marginTop: 10, backgroundColor: colours.lineStrong, overflow: "hidden" },
  bar: { height: "100%", borderRadius: 4, experimental_backgroundImage: objects.strip },
  behind: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: sizes.press + OVER,
    marginBottom: -OVER,
    marginHorizontal: 8,
    paddingHorizontal: 16,
    paddingBottom: OVER,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderColor: colours.memberEdge,
    backgroundColor: colours.box,
    experimental_backgroundImage: objects.place,
  },
  behindName: { fontFamily: fonts.semibold },
  pressed: { opacity: 0.85 },
});
