import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { GymPostReaction } from "@app/shared";
import { colours, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { fonts, Txt } from "../../look/Txt";
import { reactionButtons, reactionSummary, type Reactable } from "./updatesView";

const REACTION_ICONS: Readonly<Record<GymPostReaction, IconName>> = { like: "like", love: "heart", strong: "strong", fire: "flame" };

/** The things whose reaction is on its way, each until its own answer. */
export function useBusyIds() {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  return {
    has: (id: string): boolean => ids.has(id),
    add: (id: string): void => {
      setIds((was) => new Set(was).add(id));
    },
    remove: (id: string): void => {
      setIds((was) => {
        const next = new Set(was);
        next.delete(id);
        return next;
      });
    },
  };
}

/** What was given, each kind with its number, or React; tapped, the four to choose from, and picking one closes them (Kd's
 *  click-through, 2026-10-30; words and symbols alone since 44d). `onPicking` says while the four are open, so what sits beside
 *  them can make room. */
export function Reactions({ item, what, busy, onReact, onPicking }: { item: Reactable; what: string; busy: boolean; onReact: (reaction: GymPostReaction) => void; onPicking?: (picking: boolean) => void }) {
  const [picking, setPickingNow] = useState(false);
  const setPicking = (next: boolean) => {
    setPickingNow(next);
    onPicking?.(next);
  };
  const summary = reactionSummary(item, what);
  if (picking) {
    return (
      <>
        {reactionButtons(item).map((r) => (
          <Pressable
            key={r.id}
            testID={`react-${r.id}`}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            accessibilityState={{ selected: r.mine, disabled: busy }}
            disabled={busy}
            onPress={() => {
              setPicking(false);
              onReact(r.id);
            }}
            style={[styles.choice, r.mine ? styles.choiceMine : null]}
          >
            <Icon name={REACTION_ICONS[r.id]} size={17} colour={r.mine ? "orange" : "text"} />
            {r.count > 0 ? (
              <Txt kind="small" colour={r.mine ? "orange" : "text"} style={styles.semibold}>
                {r.count.toLocaleString("en")}
              </Txt>
            ) : null}
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close reactions"
          onPress={() => {
            setPicking(false);
          }}
          style={styles.choice}
        >
          <Icon name="x" size={16} colour="text" />
        </Pressable>
      </>
    );
  }
  return (
    <Pressable
      testID="react-open"
      accessibilityRole="button"
      accessibilityLabel={summary.label}
      accessibilityState={{ selected: item.mine !== null, disabled: busy }}
      disabled={busy}
      onPress={() => {
        setPicking(true);
      }}
      style={[writingAction.row, summary.given.length === 0 ? null : styles.all]}
    >
      {summary.given.length === 0 ? (
        <>
          <Icon name="smileplus" size={16} colour="textSoft" />
          <Txt kind="small" colour="textSoft" style={styles.semibold}>
            React
          </Txt>
        </>
      ) : (
        summary.given.map((r) => (
          <View key={r.id} style={styles.given}>
            <Icon name={REACTION_ICONS[r.id]} size={16} colour={r.mine ? "orange" : "textSoft"} />
            <Txt kind="small" colour={r.mine ? "orange" : "textSoft"} style={styles.semibold}>
              {r.count.toLocaleString("en")}
            </Txt>
          </View>
        ))
      )}
    </Pressable>
  );
}

/** One thing to press in the row under a post or a comment: words and a symbol, no box, pressed over 44. */
export const writingAction = StyleSheet.create({
  row: { minHeight: sizes.press, minWidth: sizes.press, flexDirection: "row", alignItems: "center", gap: 6 },
});

const styles = StyleSheet.create({
  semibold: { fontFamily: fonts.semibold },
  all: { gap: 20 },
  given: { flexDirection: "row", alignItems: "center", gap: 6 },
  choice: {
    minHeight: 40,
    minWidth: 40,
    paddingHorizontal: 11,
    borderRadius: sizes.round,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colours.fill,
  },
  choiceMine: { backgroundColor: colours.orangeFill },
});
