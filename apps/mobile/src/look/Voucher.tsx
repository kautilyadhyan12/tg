import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Polygon, Stop } from "react-native-svg";
import { colours, medal, objects, shadows } from "./colours";
import { Icon } from "./Icon";
import { fonts, Txt, WHOLE_LETTERS } from "./Txt";

// A gift as a voucher (44a, Kd's drawing of Invite a friend): the member's own dark with gold thread, their friend's on
// cream paper, leaning towards each other, each with its gold rosette.

/** Points round a circle, for the rosette's edge and its star. */
function around(x: number, y: number, outer: number, inner: number, points: number, turn = 0): string {
  return Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const at = turn + (i * Math.PI) / points;
    return `${(x + r * Math.cos(at)).toFixed(1)},${(y + r * Math.sin(at)).toFixed(1)}`;
  }).join(" ");
}
const EDGE = around(24, 22, 20, 16.5, 12);
const STAR = around(24, 22, 9, 4, 5, -Math.PI / 2);

/** A gold rosette with two ribbon tails: the mark of a gift. */
export function Rosette() {
  return (
    <Svg width={48} height={62} viewBox="0 0 48 62" accessible={false}>
      <Defs>
        <LinearGradient id="rosette" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={medal.goldLight} />
          <Stop offset="0.5" stopColor={medal.gold} />
          <Stop offset="1" stopColor={medal.goldDeep} />
        </LinearGradient>
      </Defs>
      <Path d="M15 34 L10 60 L18 54 L23 61 L24 36 Z" fill={colours.orange} />
      <Path d="M33 34 L38 60 L30 54 L25 61 L24 36 Z" fill={colours.ribbonShade} />
      <Polygon points={EDGE} fill="url(#rosette)" stroke={colours.goldLip} strokeWidth={0.8} />
      <Circle cx="24" cy="22" r="13" fill="none" stroke={colours.goldLip} strokeWidth={1} />
      <Polygon points={STAR} fill={colours.inkHead} />
    </Svg>
  );
}

/** One gift: whose it is, its words large, and what it needs under them, a line each. */
export function Voucher({ whose, label, gift, notes }: { whose: "you" | "friend"; label: string; gift: string; notes: readonly string[] }) {
  const mine = whose === "you";
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${gift}. ${notes.map((note) => note.replace(/\.$/, "")).join(". ")}.`}
      style={[styles.voucher, mine ? styles.mine : styles.friends]}
    >
      <View style={[styles.frame, mine ? styles.frameMine : null]} pointerEvents="none" />
      <View style={[styles.notch, styles.notchLeft]} />
      <View style={[styles.notch, styles.notchRight]} />
      <View style={styles.rosette}>
        <Rosette />
      </View>
      <Txt kind="printed" colour={mine ? "goldFoil" : "inkHead"} style={styles.beside}>
        {label}
      </Txt>
      <Txt kind="ticket" colour={mine ? "text" : "ink"} style={[styles.gift, styles.beside]}>
        {gift}
      </Txt>
      {notes.map((note) => (
        <View key={note} style={styles.note}>
          <View style={styles.tick}>
            <Icon name="check" size={13} colour={mine ? "goldFoil" : "inkOrange"} />
          </View>
          <Txt kind="small" colour={mine ? "text" : "inkSoft"} style={styles.grow}>
            {note}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const NOTCH = 22;

const styles = StyleSheet.create({
  voucher: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 18, borderRadius: 14, boxShadow: shadows.object },
  mine: { backgroundColor: colours.board, experimental_backgroundImage: objects.dark, transform: [{ rotate: "-1.6deg" }] },
  friends: { backgroundColor: colours.paperMiddle, experimental_backgroundImage: objects.paper, transform: [{ rotate: "1.4deg" }] },
  frame: { position: "absolute", top: 7, left: 7, right: 7, bottom: 7, borderRadius: 9, borderWidth: 1.5, borderStyle: "dashed", borderColor: colours.browns },
  frameMine: { borderColor: colours.goldThread },
  notch: { position: "absolute", top: "50%", width: NOTCH, height: NOTCH, marginTop: -NOTCH / 2 + 18, borderRadius: NOTCH / 2, backgroundColor: colours.page },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  rosette: { position: "absolute", right: 16, top: 12 },
  beside: { marginRight: 56 },
  gift: { marginTop: 6, fontFamily: fonts.bold, fontSize: 20, ...WHOLE_LETTERS },
  note: { flexDirection: "row", gap: 9, marginTop: 9 },
  tick: { paddingTop: 2 },
  grow: { flex: 1 },
});
