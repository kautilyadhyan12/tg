import { memo } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { laneOf } from "../../camera/lane";
import { colours, medal } from "../../look/colours";
import { TORCH, TORCH_BOX, WREATH_BOX, WREATH_LEAVES } from "../../look/laurel";
import { CARVED, carvedSize } from "../../look/sizing";
import { Txt, WHOLE_LETTERS, fonts, type TxtKind } from "../../look/Txt";

// The camera screen's own pieces since its new look (ROADMAP Stage 5 53p; Kd's drawing of 2026-12-24): the count in carved
// numerals, the torch climbing the lane up the left edge, the coach's words straight on the picture, the dots beside the set's
// title. Each is drawn again only when what it shows changes, never with a picture of the camera. The phone lays every picture
// of the camera under them afresh, though, and works out large letters and their soft edges again each time unless it is told
// to keep them drawn (`KEPT`): measured on Kd's phone (53p), the big numeral took the drawing thread from 14 ms a picture to
// as much as 21, on a phone with 3.4 GB of memory that has nothing to spare for it.

/** Kept drawn by Android as one picture, made again only when it changes. A kept picture ends at its view's edges, so a view
 *  that is kept has room round its letters for their soft edge. The iPhone keeps its words this way by itself. */
export const KEPT = { renderToHardwareTextureAndroid: true } as const;

/** The count, `tall` points high as the lit digits were, or as high as `room` across lets it be. It does not grow with the
 *  phone's text size: it is as large as the screen lets it be already. Its row is kept drawn (`KEPT`). */
export function CarvedCount({ text, counted, tall, room }: { text: string; counted: boolean; tall: number; room: number }) {
  const size = carvedSize(text, tall, room);
  return (
    <Text
      testID="camera-count"
      allowFontScaling={false}
      numberOfLines={1}
      style={[styles.carved, { fontSize: size, marginTop: -Math.round((CARVED.ascent - CARVED.tall) * size), marginBottom: -Math.round(CARVED.descent * size) }, counted ? styles.counted : null]}
    >
      {text}
    </Text>
  );
}

const WREATH = 50;
/** Where the lane starts under the wreath's top, so its first line meets the wreath's foot. */
const LANE_TOP = 46;
const MID = WREATH / 2;
/** Under this there is no room for a lane that says anything: a window of split screen. */
const LANE_LEAST = 120;
const TORCH_TALL = 46;

/** An upright bar `wide` across the lane's middle from `top` to `foot`, round at both ends. */
function bar(wide: number, top: number, foot: number): string {
  const r = Math.min(wide, foot - top) / 2;
  const n = (v: number) => v.toFixed(1);
  const [left, right] = [n(MID - wide / 2), n(MID + wide / 2)];
  const round = `${n(wide / 2)} ${n(r)} 0 0 1`;
  return `M${left} ${n(top + r)}A${round} ${right} ${n(top + r)}V${n(foot - r)}A${round} ${left} ${n(foot - r)}Z`;
}

/** The torch's lane: `done` of `target`, reps or a hold's whole seconds, `tall` points from the wreath's top to the lane's
 *  foot. The words say the same count, so a screen reader is not told it twice. */
export const TorchLane = memo(function TorchLane({ done, target, timed, tall }: { done: number; target: number; timed: boolean; tall: number }) {
  const long = tall - LANE_TOP;
  if (long < LANE_LEAST) return null;
  const { share, notches, reached } = laneOf(done, target, timed);
  const foot = tall - 1;
  const y = (at: number) => foot - at * (foot - LANE_TOP);
  const filled = share > 0 ? y(share) : null;
  const flame = TORCH_TALL / TORCH_BOX.height;
  return (
    <View testID="camera-lane" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={WREATH} height={tall} viewBox={`0 0 ${String(WREATH)} ${String(tall)}`}>
        <Defs>
          <LinearGradient id="laneFire" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={colours.orange} />
            <Stop offset="1" stopColor={medal.gold} />
          </LinearGradient>
          <RadialGradient id="wreathLight" cx="50%" cy="50%" r="50%">
            <Stop offset="0.4" stopColor={medal.gold} stopOpacity={0.5} />
            <Stop offset="1" stopColor={medal.gold} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {reached ? <Circle testID="camera-wreath-lit" cx={MID} cy={MID} r={MID} fill="url(#wreathLight)" /> : null}
        <G transform={`scale(${String(WREATH / WREATH_BOX)})`}>
          {WREATH_LEAVES.map((l) => (
            <Ellipse
              key={`${l.x.toFixed(1)}-${l.y.toFixed(1)}`}
              cx={l.x}
              cy={l.y}
              rx={3}
              ry={7}
              transform={`rotate(${l.turn.toFixed(1)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`}
              fill={reached ? medal.gold : colours.laneTrack}
              stroke={reached ? medal.leafEdge : colours.laneLeafLine}
              strokeWidth={reached ? 0.6 : 1}
            />
          ))}
        </G>
        <Path d={bar(8, LANE_TOP, foot)} fill={colours.laneTrack} stroke={colours.laneEdge} strokeWidth={1} />
        {filled === null ? null : (
          <>
            <Path d={bar(18, filled, foot)} fill={colours.orange} opacity={0.14} />
            <Path d={bar(13, filled, foot)} fill={colours.orange} opacity={0.24} />
            <Path d={bar(8, filled, foot)} fill="url(#laneFire)" />
          </>
        )}
        {notches.map((n) => (
          <Line key={String(n.at)} testID={n.lit ? "notch-lit" : "notch"} x1={MID - 10} x2={MID + 10} y1={y(n.at)} y2={y(n.at)} stroke={n.lit ? colours.laneNotchLit : colours.laneNotch} strokeWidth={2} />
        ))}
        {filled === null || reached ? null : (
          <G testID="camera-torch" transform={`translate(${String(MID - (TORCH_BOX.width * flame) / 2)} ${String(filled + 6 - TORCH_TALL)}) scale(${String(flame)})`}>
            <Path d={TORCH.light} fill={colours.orange} opacity={0.35} />
            <Path d={TORCH.flame} fill={colours.orange} />
            <Path d={TORCH.heart} fill={colours.flamePale} />
          </G>
        )}
      </Svg>
    </View>
  );
});

/** Eight dark copies of the words, each a little way off, are their outline: the phone has no outline of its own for words. */
const AROUND = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), y: Math.sin((i * Math.PI) / 4) }));

/** Words said straight on the camera's picture, white with a dark outline and no box (Kd, 2026-12-24: "it should be not ;ike
 *  with background black instead transparent"). The copies fill the same width as the words, so they turn to a new line where
 *  the words do; a screen reader finds the words once. `edge`: how thick the outline is, less for small words. */
export const OutlinedWords = memo(function OutlinedWords({ words, style, kind = "big", edge = 3 }: { words: string; style: StyleProp<TextStyle>; kind?: TxtKind; edge?: number }) {
  // Room for the outline inside what is kept drawn.
  const room = edge + 1;
  return (
    <View testID="outlined-words" {...KEPT} style={[styles.outlined, { padding: room, margin: -room }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {AROUND.map(({ x, y }) => (
          <View key={`${x.toFixed(1)} ${y.toFixed(1)}`} style={[styles.copy, { left: room + x * edge, right: room - x * edge, top: room + y * edge }]}>
            <Txt kind={kind} style={[style, styles.edge]}>
              {words}
            </Txt>
          </View>
        ))}
      </View>
      <Txt kind={kind} style={style}>
        {words}
      </Txt>
    </View>
  );
});

/** The set's title with a dot for each of its sets beside it: done, being done, to come. The title says the same in words, so
 *  a set alone has none. `narrow`: under the clip of a phone on its side (53q-i), smaller, the set and its dots each under the name. */
export function SetTitle({ title, sets, narrow = false }: { title: string; sets: { at: number; of: number }; narrow?: boolean }) {
  return (
    <View testID="camera-title" {...KEPT} style={[styles.title, narrow ? styles.titleUnder : null]}>
      <Txt kind="strong" style={[styles.titleWords, narrow ? styles.titleNarrow : null]}>
        {narrow ? title.replace(/ · (?=Set \d)/, "\n") : title}
      </Txt>
      {sets.of < 2 ? null : (
        <View testID="camera-set-dots" style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: sets.of }, (_, k) =>
            k + 1 === sets.at ? (
              <View key={k} testID="set-now" style={styles.glow}>
                <View style={[styles.dot, styles.now]} />
              </View>
            ) : (
              <View key={k} testID={k + 1 < sets.at ? "set-done" : "set-to-come"} style={[styles.dot, k + 1 < sets.at ? styles.done : null]} />
            ),
          )}
        </View>
      )}
    </View>
  );
}

/** The mark before a line that tells the person something is wrong; `small` with the phone on its side. */
export function Mark({ amber, small = false }: { amber: boolean; small?: boolean }) {
  return (
    <View testID="camera-line-mark" style={[styles.mark, small ? styles.markSmall : null, amber ? styles.markAmber : styles.markRed]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text allowFontScaling={false} style={[styles.markWord, { color: amber ? colours.footAmber : colours.footRed }]}>
        !
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  carved: { fontFamily: fonts.carved, includeFontPadding: false, color: colours.text, textShadowColor: colours.wordShadow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 3 } },
  counted: { color: colours.ledGreen },
  outlined: { alignSelf: "stretch" },
  copy: { position: "absolute" },
  edge: { color: colours.cameraWordEdge },
  title: { padding: 8, margin: -8, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: 10, rowGap: 4 },
  titleWords: { flexShrink: 1, textAlign: "center", fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, textShadowColor: colours.wordShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  titleUnder: { flexDirection: "column", rowGap: 8 },
  titleNarrow: { fontSize: 14, lineHeight: 20 },
  dots: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5, borderColor: colours.setDotLine },
  done: { backgroundColor: medal.gold, borderColor: medal.gold },
  now: { backgroundColor: colours.setDotNow, borderColor: colours.orange },
  // The light round the dot being done, inside the space its neighbours keep.
  glow: { margin: -3, padding: 3, borderRadius: 9, backgroundColor: colours.setDotGlow },
  mark: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  markSmall: { width: 34, height: 34 },
  markAmber: { backgroundColor: colours.onFootAmber },
  markRed: { backgroundColor: colours.text },
  markWord: { fontFamily: fonts.bold, fontSize: 24, ...WHOLE_LETTERS },
});
