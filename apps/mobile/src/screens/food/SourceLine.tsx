import { useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import type { FoodSearchItem } from "@app/shared";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { creditsFor } from "./day";

// Where a food's numbers come from, and the food data's own credits, for every screen that lists
// foods: the Food tab and a meal photo's review (ROADMAP Stage 5 32b-i, 33b-i).

/** Where a food's numbers come from: a list's, the scan's estimate, or the person's own (33b-i). */
export type FoodSource = FoodSearchItem["source"] | "own";

/** How far to trust a food's numbers, under the food. A government food list is not named there
 *  (Kd, 2026-12-21: *"no need to show usda uk in each and every food"*): which one it was is in the
 *  credits behind the ⓘ under the list. */
export const SOURCE_WORDS: Readonly<Record<FoodSource, string>> = {
  curated: "Verified",
  usda: "",
  openfoodfacts: "Packaged product",
  estimate: "Estimate",
  own: "Your numbers",
  label: "From your label",
};

/** Where a food's numbers come from; the hand-checked foods with a tick. `after`: how much, on the
 *  same line (a meal photo's food, Kd's drawing 2c). */
export function SourceLine({ source, before = "", after = "" }: { source: FoodSource; before?: string; after?: string }) {
  const word = SOURCE_WORDS[source];
  // With no word to follow it, the line before ends at its own words ("94 kcal · 1 apple").
  const lead = word === "" ? before.replace(/\s*·\s*$/, "") : before;
  const tail = word === "" && lead === "" ? after : `· ${after}`;
  return (
    <View style={styles.source}>
      {lead === "" ? null : <Txt kind="tiny">{lead}</Txt>}
      {source === "curated" ? <Icon name="check" size={12} colour="goodText" /> : null}
      {/* A packaged product in orange, as Kd's drawing 2d has it (32c-iii). */}
      {word === "" ? null : (
        <Txt kind="tiny" colour={source === "curated" ? "goodText" : source === "openfoodfacts" ? "orange" : "textFaint"}>
          {word}
        </Txt>
      )}
      {after === "" ? null : <Txt kind="tiny">{tail}</Txt>}
    </View>
  );
}

/** The food data's own credits, for the sources on screen (food/day.ts, `creditsFor`), behind one
 *  small round ⓘ under the list (Kd, 2026-12-21). Pressed, they open under it and `onOpen` brings
 *  them into view, once they are laid out: at the foot of a list they open below the screen's edge,
 *  and nobody would know anything opened (Kd's click-through). Pressed again, they close. */
export function Credits({ sources, onOpen }: { sources: ReadonlySet<string>; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  // Brought into view once for each opening, not again when the list changes under it.
  const shown = useRef(false);
  const credits = creditsFor(sources);
  if (credits.length === 0) return null;
  return (
    <View style={styles.credits}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Where the food data comes from"
        accessibilityState={{ expanded: open }}
        onPress={() => { shown.current = false; setOpen((was) => !was); }}
        style={styles.info}
      >
        <Icon name="info" size={20} colour={open ? "text" : "textSoft"} />
      </Pressable>
      {open ? (
        <View
          style={styles.creditWords}
          onLayout={() => {
            if (shown.current) return;
            shown.current = true;
            onOpen?.();
          }}
        >
          {credits.map((credit) => (
        <Txt key={credit.key} kind="tiny">
          {credit.parts.map((part) =>
            "link" in part ? (
              <Txt
                key={part.text}
                kind="tiny"
                colour="textSoft"
                style={styles.link}
                onPress={() => { void Linking.openURL(part.link); }}
              >
                {part.text}
              </Txt>
            ) : (
              part.text
            ),
          )}
        </Txt>
      ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  source: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" },
  credits: { gap: 6, paddingTop: 4 },
  creditWords: { gap: 6 },
  // A finger's room around the small round sign.
  info: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", marginLeft: -12 },
  link: { textDecorationLine: "underline" },
});
