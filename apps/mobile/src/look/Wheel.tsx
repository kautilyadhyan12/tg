import { useEffect, useRef, type ReactNode } from "react";
import { PixelRatio, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { colours } from "./colours";
import { fonts, Txt, WHOLE_LETTERS } from "./Txt";

// Wheels of choices to spin, as a phone's own alarm clock has (a reminder's time, 19e; a date of birth, 14e-i):
// the middle row of each is the pick, on an orange band across them all. A row grows with the phone's text size,
// so a large word is never cut. A screen reader moves a wheel a row at a time.

const SHOWN_ROWS = 5;
/** A wheel's row grows with the phone's text size, so a large word is never cut. */
export const wheelRow = () => Math.round(40 * Math.min(PixelRatio.getFontScale(), 1.6));

/** Wheels side by side, with the band that marks the picked row; `wide` when the wheels share the whole width
 *  (`grow`), so the band runs under all of them. */
export function Wheels({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <View style={styles.wheels}>
      <View pointerEvents="none" style={[styles.band, wide ? styles.bandWide : null, { top: wheelRow() * 2, height: wheelRow() }]} />
      {children}
    </View>
  );
}

/** One wheel; `grow` shares the row's width by weight in place of the clock's narrow fixed width. */
export function Wheel({
  label,
  rows,
  index,
  onPick,
  grow,
}: {
  label: string;
  rows: readonly string[];
  index: number;
  onPick: (index: number) => void;
  grow?: number;
}) {
  const row = wheelRow();
  const list = useRef<ScrollView>(null);
  const last = rows.length - 1;
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const at = Math.max(0, Math.min(last, Math.round(e.nativeEvent.contentOffset.y / row)));
    if (at !== index) onPick(at);
  };
  useEffect(() => {
    list.current?.scrollTo({ y: index * row, animated: false });
  }, [index, row]);
  const pick = rows[index] ?? "";
  return (
    <View
      style={[styles.wheel, grow === undefined ? styles.narrow : { flex: grow }, { height: row * SHOWN_ROWS }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: pick }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "increment") onPick(Math.min(last, index + 1));
        if (e.nativeEvent.actionName === "decrement") onPick(Math.max(0, index - 1));
      }}
      testID={`wheel-${label}`}
    >
      <ScrollView
        ref={list}
        showsVerticalScrollIndicator={false}
        snapToInterval={row}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: row * 2 }}
        contentOffset={{ x: 0, y: index * row }}
        onMomentumScrollEnd={settle}
        onScrollEndDrag={(e) => {
          if (e.nativeEvent.velocity === undefined || Math.abs(e.nativeEvent.velocity.y) < 0.05) settle(e);
        }}
      >
        {rows.map((words, i) => (
          <View key={words} style={[styles.wheelRow, { height: row }]}>
            <Txt colour={i === index ? "text" : "textFaint"} numberOfLines={1} style={i === index ? styles.wheelPick : styles.wheelWords}>
              {words}
            </Txt>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wheels: { flexDirection: "row", justifyContent: "center", gap: 18, marginVertical: 12 },
  wheel: { overflow: "hidden" },
  narrow: { width: 72 },
  band: {
    position: "absolute",
    left: 24,
    right: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    backgroundColor: colours.orangeFill,
  },
  bandWide: { left: 0, right: 0 },
  wheelRow: { alignItems: "center", justifyContent: "center" },
  wheelWords: { fontFamily: fonts.regular, fontSize: 20, ...WHOLE_LETTERS },
  wheelPick: { fontFamily: fonts.bold, fontSize: 24, ...WHOLE_LETTERS },
});
