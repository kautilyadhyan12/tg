import { Pressable, StyleSheet, View } from "react-native";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { READABLE_MOST } from "../../look/sizing";
import { fonts, Txt } from "../../look/Txt";
import { dayInRow } from "./classesView";

// The row of seven days that Classes and Personal training are picked from (44c, Kd's drawing): a day's name over its
// number, the picked one orange, a green dot under a day the person has a place on, and the weeks either side.

export interface RowDay {
  day: string;
  /** What a screen reader says: "Tomorrow · Tue 22 Dec". */
  say: string;
  /** They have a place, or a session, that day. */
  mine: boolean;
  /** Nobody has a time that day: drawn faint, and still pressed to read why. */
  faint?: boolean;
}

interface DayRowProps {
  /** Null while the week has never been read: seven empty rounds. */
  days: readonly RowDay[] | null;
  picked: string | null;
  onPick: (day: string) => void;
  /** Null where there is no week that way. */
  onEarlier: (() => void) | null;
  onLater: (() => void) | null;
}

export function DayRow({ days, picked, onPick, onEarlier, onLater }: DayRowProps) {
  return (
    <View style={styles.row}>
      <Arrow icon="back" say="Earlier" onPress={onEarlier} />
      {days === null
        ? [0, 1, 2, 3, 4, 5, 6].map((n) => (
            <View key={n} style={styles.day}>
              <Txt style={styles.weekday}> </Txt>
              <View style={styles.round} />
              <View style={styles.dot} />
            </View>
          ))
        : days.map((d) => {
            const on = d.day === picked;
            const { weekday, number } = dayInRow(d.day);
            return (
              <Pressable
                key={d.day}
                testID={`day-pick-${d.day}`}
                accessibilityRole="radio"
                accessibilityLabel={d.mine ? `${d.say}, you’re booked` : d.say}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  onPick(d.day);
                }}
                style={({ pressed }) => [styles.day, pressed ? styles.pressed : null]}
              >
                <Txt colour={on ? "orange" : "textSoft"} style={styles.weekday} numberOfLines={1}>
                  {weekday}
                </Txt>
                <View style={[styles.round, d.faint === true ? styles.faint : null, on ? styles.on : null]}>
                  <Txt colour={on ? "brandInk" : d.faint === true ? "textSoft" : "text"} style={styles.number} numberOfLines={1}>
                    {number}
                  </Txt>
                </View>
                <View testID={d.mine ? `day-mine-${d.day}` : undefined} style={[styles.dot, d.mine ? styles.dotOn : null]} />
              </Pressable>
            );
          })}
      <Arrow icon="go" say="Later" onPress={onLater} />
    </View>
  );
}

function Arrow({ icon, say, onPress }: { icon: "back" | "go"; say: string; onPress: (() => void) | null }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say} accessibilityState={{ disabled: onPress === null }} disabled={onPress === null} onPress={onPress} hitSlop={ARROW_SLOP} style={[styles.arrow, onPress === null ? styles.off : null]}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

const ARROW_WIDE = 26;
/** The arrow's touch area runs out to the page's edge, away from the day beside it. */
const ARROW_SLOP = { left: sizes.edge, right: sizes.edge, top: 0, bottom: 0 };

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", width: "100%", maxWidth: READABLE_MOST, alignSelf: "center" },
  arrow: { width: ARROW_WIDE, minHeight: sizes.press, alignItems: "center", justifyContent: "center", paddingTop: 10 },
  off: { opacity: 0.35 },
  day: { flex: 1, alignItems: "center", gap: 4, paddingTop: 2, zIndex: 1 },
  pressed: { opacity: 0.75 },
  weekday: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15, letterSpacing: 0.4, textTransform: "uppercase" },
  round: { minWidth: 36, minHeight: 36, borderRadius: sizes.round, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center", backgroundColor: colours.track },
  faint: { backgroundColor: "transparent", borderColor: colours.lineStrong },
  on: { backgroundColor: colours.orange, borderColor: colours.orange },
  number: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { backgroundColor: colours.goodText },
});
