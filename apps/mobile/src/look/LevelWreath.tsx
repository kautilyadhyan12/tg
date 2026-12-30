import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Stop } from "react-native-svg";
import { medal } from "./colours";
import { WREATH_BOX, WREATH_LEAVES } from "./laurel";
import { fonts, Txt } from "./Txt";
import { SoftBar } from "./Waiting";

/** The level as a gold laurel wreath round its number, in carved capitals (Kd, 2026-11-05): over Achievements, and smaller on
 *  a workout's Results (45b). */
export function LevelWreath({ level, failed = false, size = 84 }: { level: number | null; failed?: boolean; size?: number }) {
  const small = size < 84;
  return (
    <View style={[styles.wreath, { width: size, height: size }]} accessible accessibilityLabel={level !== null ? `Level ${String(level)}` : failed ? "Level couldn’t load" : "Level loading"}>
      <Svg width={size} height={size} viewBox={`0 0 ${String(WREATH_BOX)} ${String(WREATH_BOX)}`} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="wreathGold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={medal.goldLight} />
            <Stop offset="0.5" stopColor={medal.gold} />
            <Stop offset="1" stopColor={medal.goldDeep} />
          </LinearGradient>
        </Defs>
        <Circle cx={39} cy={39} r={27} fill={medal.wreathInside} stroke={medal.wreathRing} strokeWidth={1.5} />
        {WREATH_LEAVES.map((l) => (
          <Ellipse
            key={`${l.x.toFixed(1)}-${l.y.toFixed(1)}`}
            cx={l.x}
            cy={l.y}
            rx={3}
            ry={7}
            transform={`rotate(${l.turn.toFixed(1)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`}
            fill="url(#wreathGold)"
            stroke={medal.leafEdge}
            strokeWidth={0.5}
          />
        ))}
      </Svg>
      {level === null ? <SoftBar kind="h1" width={28} failed={failed} /> : <Txt numberOfLines={1} fit style={small ? styles.numberSmall : styles.number}>{String(level)}</Txt>}
      <Txt kind="tiny" numberOfLines={1} fit style={small ? styles.wordSmall : styles.word}>
        LEVEL
      </Txt>
    </View>
  );
}

const word = { textAlign: "center", fontFamily: fonts.carved, letterSpacing: 0.6, color: medal.levelWord } as const;
const styles = StyleSheet.create({
  wreath: { alignItems: "center", justifyContent: "center" },
  number: { fontFamily: fonts.carved, fontSize: 28, lineHeight: 32, color: medal.goldLight },
  numberSmall: { width: 38, textAlign: "center", fontFamily: fonts.carved, fontSize: 21, lineHeight: 24, color: medal.goldLight },
  word: { ...word, width: 40, marginTop: -4 },
  wordSmall: { ...word, width: 32, fontSize: 11, marginTop: -3 },
});
