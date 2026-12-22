import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Options } from "./Choice";
import { colours, orangeGradient, shadows, sizes } from "./colours";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { READABLE_MOST } from "./sizing";
import { fonts, Txt } from "./Txt";

/** Whose plan a box shows, as one switch under its title (Recommended For You's Suggested, a gym's plan,
 *  My plan; spec Part 6 §16.6). The picked one is orange and glows (Kd's drawing, 2026-11-08). It is one line whatever the
 *  names are and however many places there are (Kd, 2026-12-21): a long name ends in "…", and more than one place
 *  (`place`) are one part with an arrow, which opens a box to pick from. */
export function ChoiceSwitch({ said, choices, trouble, even = false }: {
  /** What the switch picks, for a screen reader: "Whose meals". */
  said: string;
  choices: readonly { key: string; label: string; on: boolean; onPress: () => void; place?: boolean }[];
  trouble: string | null;
  /** Each part an equal share of the switch, a long name ending in "…": two places' names on a small phone (the Gym tab, 43e). */
  even?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  const places = choices.filter((c) => c.place === true);
  const picked = places.find((c) => c.on);
  const face = places.length > 1 ? (picked ?? places[0]) : undefined;
  return (
    <View style={styles.box}>
      <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={said}>
        {choices.map((c) => face !== undefined && c.place === true ? (c !== places[0] ? null : (
          <Pressable
            key="places"
            accessibilityRole="button"
            accessibilityLabel={`${face.label}${picked === undefined ? ` and ${String(places.length - 1)} more` : ""}. Choose a place`}
            accessibilityState={{ selected: picked !== undefined, expanded: open }}
            hitSlop={SLOP}
            onPress={() => {
              setOpen(true);
            }}
            style={({ pressed }) => [styles.part, styles.place, picked !== undefined ? styles.on : null, pressed ? styles.pressed : null]}
          >
            <Txt colour={picked !== undefined ? "onOrange" : "textSoft"} style={[styles.label, styles.placeName]} numberOfLines={1}>
              {face.label}
            </Txt>
            <Icon name="down" size={14} colour={picked !== undefined ? "onOrange" : "textSoft"} />
          </Pressable>
        )) : (
          <Pressable
            key={c.key}
            accessibilityRole="radio"
            accessibilityLabel={c.label}
            accessibilityState={{ selected: c.on }}
            hitSlop={SLOP}
            onPress={c.onPress}
            style={({ pressed }) => [styles.part, c.place === true ? styles.place : null, even ? styles.even : null, c.on ? styles.on : null, pressed ? styles.pressed : null]}
          >
            <Txt colour={c.on ? "onOrange" : "textSoft"} style={styles.label} numberOfLines={1}>
              {c.label}
            </Txt>
          </Pressable>
        ))}
      </View>
      {trouble === null ? null : (
        <Txt kind="small" colour="badText">
          {trouble}
        </Txt>
      )}
      {face === undefined ? null : (
        <Sheet
          open={open}
          title="Choose a place"
          onClose={() => {
            setOpen(false);
          }}
        >
          <ScrollView testID="places-list" style={{ maxHeight: height * 0.62 }}>
          <Options
            options={places.map((c) => ({ value: c.key, label: c.label }))}
            selected={picked?.key}
            onPick={(key) => {
              setOpen(false);
              places.find((c) => c.key === key)?.onPress();
            }}
          />
          </ScrollView>
        </Sheet>
      )}
    </View>
  );
}

const SLOP = { top: 6, bottom: 6, left: 0, right: 0 };

const styles = StyleSheet.create({
  box: { gap: 6 },
  // A phone's width on a wide screen, never a bar across a tablet (21h-iii-a).
  track: {
    maxWidth: READABLE_MOST,
    flexDirection: "row",
    padding: 3,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.line,
    backgroundColor: colours.fill,
  },
  part: { flexGrow: 1, flexShrink: 0, flexBasis: "auto", minHeight: 34, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderRadius: sizes.round },
  // A place's name gives way to the words beside it, never the other way round.
  place: { flexDirection: "row", flexShrink: 1, minWidth: 0, gap: 4 },
  placeName: { flexShrink: 1 },
  even: { flexBasis: 0, flexShrink: 1, minWidth: 0 },
  on: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient, boxShadow: shadows.chip },
  pressed: { opacity: 0.85 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17 },
});
