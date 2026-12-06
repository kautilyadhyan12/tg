// A run's share card, drawn as Kd's ninth drawing draws it (ROADMAP Stage 5 39a; `reviews/39-drawing/cards9.html`,
// `rulings/2026-12-06-39-share-plan.md`): a 360 by 640 card, every size in the drawing's own points times `scale`, so the
// card on the Share page and the 1080 by 1920 picture shared are one drawing. Each number against the right edge with
// one short word under it; the business's name at the top left; the route, the title and its day, the record in gold
// and the KWAZO mark down the left, all starting 16 from the edge. The words' sizes are the picture's own: on a phone's
// story they read at the size Kd accepted, and they never grow with the phone's text size, which would move them off the
// layout he accepted (so plain Text, not the look's Txt, which grows).
import { useEffect, useRef, type ReactNode } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import Svg, { ClipPath, Defs, G, LinearGradient, Mask, Path, Polyline, RadialGradient, Rect, Stop } from "react-native-svg";
import { colours } from "../../look/colours";
import { fonts } from "../../look/Txt";
import { cardTitle, shownNumbers, shownRecord, type CardChoice, type RunCardFacts } from "./runCard";
import { ROUTE_EDGE_WIDTH, ROUTE_LINE_WIDTH, ROUTE_PAD, type CardRoute } from "./shareRoute";

/** The card's own size, in the drawing's points; shared at three times it. */
export const CARD = { w: 360, h: 640 } as const;
export const PICTURE = { w: 1080, h: 1920 } as const;
/** How much smaller than the card the photo's blurred copy is drawn before it is stretched to fill it. */
const BLUR_SHRINK = 10;

/** Your photo, and a see-through Sticker. The drawing's Poster is not made (Kd, 2026-12-06: *"the poster thing in middle
 *  not needed other two is suffiecient"*). */
export type CardKind = "photo" | "sticker";
/** The cards to swipe, in the drawing's order. */
export const CARD_KINDS_SHOWN: readonly CardKind[] = ["photo", "sticker"];

export interface ShareCardProps {
  kind: CardKind;
  facts: RunCardFacts;
  choice: CardChoice;
  /** The business the person is a member of, or null for somebody who belongs to none. */
  business: string | null;
  route: CardRoute | null;
  /** The person's own photo, for `photo`; none yet: the card's ground is plain. */
  photo: string | null;
  /** The drawing's points to the phone's: 1 is the drawing's size. */
  scale: number;
  /** Round corners on the Share page; square on the picture shared. */
  rounded?: boolean;
  /** The card's picture has loaded, or it has none: it can be made into a picture now. */
  onReady?: () => void;
  /** The photo could not be shown as it is (a kind of file the phone does not draw). */
  onPhotoFailed?: () => void;
  testID?: string;
}

export function ShareCard({ kind, facts, choice, business, route, photo, scale: k, rounded = false, onReady, onPhotoFailed, testID }: ShareCardProps) {
  const numbers = shownNumbers(facts, choice);
  const record = shownRecord(facts, choice);
  const title = cardTitle(facts, choice);
  const p = (n: number) => n * k;
  const label: TextStyle = { fontFamily: fonts.bold, fontSize: p(9.5), lineHeight: p(11.5), letterSpacing: p(1.1), textTransform: "uppercase", color: colours.text, includeFontPadding: false };
  // The photo is drawn twice, whole and blurred behind: ready once both have loaded, counted from a load alone, never from
  // the end of a try that failed (round one, L2).
  const loaded = useRef(new Set<string>());
  useEffect(() => {
    loaded.current = new Set();
  }, [photo]);
  const ready = () => onReady?.();
  const photoLoaded = (which: string) => {
    loaded.current.add(which);
    if (loaded.current.size === 2) ready();
  };
  // `fadeDuration={0}` on each picture: Android fades a picture in once it has loaded, and a card made into a picture in
  // that moment kept a quarter of a photo (seen on Kd's phone, 39a's walk).
  const hasPicture = kind === "photo" && photo !== null;
  return (
    <View
      collapsable={false}
      testID={testID}
      onLayout={hasPicture ? undefined : ready}
      style={[styles.card, { width: p(CARD.w), height: p(CARD.h), borderRadius: rounded ? p(14) : 0 }, kind === "sticker" ? styles.clear : null]}
    >
      {kind === "photo" && photo !== null ? (
        <>
          {/* The whole photo, never cut, whatever its shape; the room round it filled with the same photo blurred, as a
              story does with a photo not shaped like the phone (Kd, 2026-12-06: "the photo was cuted"). */}
          {/* The blurred copy is drawn a tenth of the card's size and stretched to fill it: once blurred it looks the same,
              and the phone makes it in a moment where a full-size blur took seconds (39a's walk). */}
          <Image
            source={{ uri: photo }}
            resizeMode="cover"
            resizeMethod="resize"
            blurRadius={2}
            fadeDuration={0}
            testID={testID === undefined ? undefined : `${testID}-blur`}
            onLoad={() => { photoLoaded("blur"); }}
            style={{
              position: "absolute",
              width: p(CARD.w / BLUR_SHRINK),
              height: p(CARD.h / BLUR_SHRINK),
              left: p((CARD.w - CARD.w / BLUR_SHRINK) / 2),
              top: p((CARD.h - CARD.h / BLUR_SHRINK) / 2),
              transform: [{ scale: BLUR_SHRINK }],
            }}
            accessibilityIgnoresInvertColors
          />
          <Image
            testID={testID === undefined ? undefined : `${testID}-art`}
            source={{ uri: photo }}
            resizeMode="contain"
            resizeMethod="resize"
            fadeDuration={0}
            onLoad={() => { photoLoaded("whole"); }}
            onError={() => onPhotoFailed?.()}
            style={StyleSheet.absoluteFill}
            accessibilityIgnoresInvertColors
          />
        </>
      ) : null}
      {kind === "sticker" ? null : <CardShade k={k} />}

      {business === null ? null : (
        <View style={[styles.at, styles.row, { left: p(16), top: p(20), gap: p(8) }]}>
          <View style={{ width: p(3), height: p(15), borderRadius: p(2), backgroundColor: colours.orange }} />
          <Words k={k} lines={1} style={{ fontFamily: fonts.bold, fontSize: p(12), lineHeight: p(14.5), letterSpacing: p(2), textTransform: "uppercase", color: colours.onOrange, includeFontPadding: false, maxWidth: p(CARD.w - 48) }}>
            {business}
          </Words>
        </View>
      )}

      <View style={[styles.at, styles.column, { right: p(16), bottom: p(20) }]}>
        <Words k={k} style={[styles.number, { fontSize: p(42), lineHeight: p(44), letterSpacing: p(0.2) }]}>{facts.first.value}</Words>
        <Words k={k} style={label}>{facts.first.word}</Words>
        <View style={{ width: p(54), height: p(2), borderRadius: p(2), backgroundColor: colours.orange, marginTop: p(8), marginBottom: p(10) }} />
        {numbers.map((n, i) => (
          <View key={n.key} style={[styles.column, { marginBottom: i === numbers.length - 1 ? 0 : p(9) }]}>
            <Words k={k} style={[styles.number, { fontSize: p(21), lineHeight: p(25), letterSpacing: p(0.2) }]}>{n.value}</Words>
            <Words k={k} style={label}>{n.word}</Words>
          </View>
        ))}
      </View>

      <View style={[styles.at, { left: p(16), bottom: p(20), width: p(214) }]}>
        {route === null ? null : <RouteLine route={route} k={k} />}
        <Words k={k} lines={3} style={{ fontFamily: fonts.bold, fontSize: p(12), lineHeight: p(14.5), letterSpacing: p(1.5), textTransform: "uppercase", color: colours.onOrange, includeFontPadding: false }}>
          {title}
          <Text allowFontScaling={false} style={{ fontFamily: fonts.semibold, color: colours.cardDay }}>{` · ${facts.day}`}</Text>
        </Words>
        {record === null ? null : (
          <Words k={k} gap={p(5)} style={{ fontFamily: fonts.semibold, fontSize: p(12), lineHeight: p(17), color: colours.onOrange, includeFontPadding: false }}>
            <Text allowFontScaling={false} style={{ color: colours.gold }}>★ </Text>
            {record}
          </Words>
        )}
        <KwazoMark height={p(13)} style={{ marginTop: p(11), marginLeft: p(-1) }} />
      </View>
    </View>
  );
}

/** A card's words, each letter with a dark edge so white reads on a white sky as on a dark gym (Kd's fourth drawing). The
 *  drawing's second, wider glow is left out: a phone draws one shadow a word, and two copies drew a grey box behind each
 *  number on Kd's phone (39a's walk). */
function Words({ k, style, lines, gap = 0, children }: { k: number; style: StyleProp<TextStyle>; lines?: number; gap?: number; children: ReactNode }) {
  const edge: TextStyle = { textShadowColor: colours.cardWordEdge, textShadowOffset: { width: 0, height: k }, textShadowRadius: 3 * k };
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={[style, edge, gap === 0 ? null : { marginTop: gap }]}>
      {children}
    </Text>
  );
}

/** The dark in the card's two bottom corners and across its top, so white words read on a bright photo (the drawing's
 *  three gradients). */
function CardShade({ k }: { k: number }) {
  const w = CARD.w;
  const h = CARD.h;
  return (
    <Svg width={w * k} height={h * k} viewBox={`0 0 ${String(w)} ${String(h)}`} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="top" x1="0" y1="0" x2="0" y2={String(h * 0.13)} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colours.cardTop} stopOpacity={0.5} />
          <Stop offset="1" stopColor={colours.cardTop} stopOpacity={0} />
        </LinearGradient>
        <RadialGradient id="right" cx={String(w)} cy={String(h)} rx={String(w * 0.75)} ry={String(h * 0.62)} fx={String(w)} fy={String(h)} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colours.cardShade} stopOpacity={0.86} />
          <Stop offset="0.38" stopColor={colours.cardShade} stopOpacity={0.6} />
          <Stop offset="1" stopColor={colours.cardShade} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="left" cx="0" cy={String(h)} rx={String(w * 0.85)} ry={String(h * 0.46)} fx="0" fy={String(h)} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colours.cardShade} stopOpacity={0.86} />
          <Stop offset="0.4" stopColor={colours.cardShade} stopOpacity={0.55} />
          <Stop offset="1" stopColor={colours.cardShade} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={w} height={h} fill="url(#left)" />
      <Rect width={w} height={h} fill="url(#right)" />
      <Rect width={w} height={h} fill="url(#top)" />
    </Svg>
  );
}

/** The route: a white line on a dark edge, round at its ends and turns, in its own box. */
function RouteLine({ route, k }: { route: CardRoute; k: number }) {
  return (
    <Svg testID="share-route" width={route.w * k} height={route.h * k} viewBox={`0 0 ${route.w.toFixed(1)} ${route.h.toFixed(1)}`} style={{ marginLeft: -(ROUTE_PAD - ROUTE_EDGE_WIDTH / 2) * k, marginBottom: 10 * k }}>
      <Path d={route.d} fill="none" stroke={colours.cardRouteEdge} strokeWidth={ROUTE_EDGE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={route.d} fill="none" stroke={colours.trail} strokeWidth={ROUTE_LINE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// KWAZO's mark as the drawing's `kwazo-wordmark.svg` draws it: cream letters leaning, the Z orange, the O a rounded box
// with its slot. Drawn twice, the first a step lower and dark, so it reads on a bright photo as the drawing's shadow.
const MARK_BOX = { x: -34, y: -36, w: 653, h: 172 } as const;

/** A box `w` by `h` at `x`, `y`, its corners rounded by `r`, as a path. */
function box(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `M${String(x)} ${String(y)}h${String(w)}v${String(h)}h${String(-w)}Z`;
  const a = `A${String(r)} ${String(r)} 0 0 1`;
  return `M${String(x + r)} ${String(y)}H${String(x + w - r)}${a} ${String(x + w)} ${String(y + r)}V${String(y + h - r)}${a} ${String(x + w - r)} ${String(y + h)}H${String(x + r)}${a} ${String(x)} ${String(y + h - r)}V${String(y + r)}${a} ${String(x + r)} ${String(y)}Z`;
}

function MarkShapes({ cream, orange, id }: { cream: string; orange: string; id: string }) {
  return (
    <G transform="skewX(-12)">
      <G clipPath={`url(#${id}c)`}>
        <Path d="M0.0,0.0 L30.0,0.0 L30.0,100.0 L0.0,100.0 Z" fill={cream} />
        <Path d="M28.3,84.9 L106.3,-3.1 L81.7,-24.9 L3.7,63.1 Z" fill={cream} />
        <Path d="M29.9,52.3 L83.9,126.3 L112.1,105.7 L58.1,31.7 Z" fill={cream} />
        <Path d="M263.3,120.3 L315.3,-5.7 L284.7,-18.3 L232.7,107.7 Z" fill={cream} />
        <Path d="M280.7,-5.7 L332.7,120.3 L363.3,107.7 L311.3,-18.3 Z" fill={cream} />
        <Path d="M275.0,61.0 L325.0,61.0 L329.0,76.0 L271.0,76.0 Z" fill={cream} />
        <Polyline points="124,-18 153,112 182,48 211,112 240,-18" fill="none" stroke={cream} strokeWidth={30} strokeLinejoin="miter" strokeMiterlimit={6} />
      </G>
      <Path d={box(468, 0, 96, 100, 30)} fill={cream} mask={`url(#${id}m)`} />
      <G clipPath={`url(#${id}c)`} fill={orange}>
        <Path d="M366.0,0.0 L456.0,0.0 L456.0,26.0 L366.0,26.0 Z" />
        <Path d="M362.0,74.0 L452.0,74.0 L452.0,100.0 L362.0,100.0 Z" />
        <Path d="M416.0,25.0 L456.0,25.0 L428.0,54.0 L388.0,54.0 Z" />
        <Path d="M406.0,46.0 L446.0,46.0 L418.0,75.0 L378.0,75.0 Z" />
      </G>
    </G>
  );
}

function KwazoMark({ height, style }: { height: number; style: object }) {
  const width = (height * MARK_BOX.w) / MARK_BOX.h;
  return (
    <Svg width={width} height={height} viewBox={`${String(MARK_BOX.x)} ${String(MARK_BOX.y)} ${String(MARK_BOX.w)} ${String(MARK_BOX.h)}`} style={style} accessibilityLabel="KWAZO">
      <Defs>
        {["mark", "edge"].map((id) => (
          <G key={id}>
            <ClipPath id={`${id}c`}>
              <Path d={box(-200, 0, 1400, 100, 0)} />
            </ClipPath>
            <Mask id={`${id}m`} maskUnits="userSpaceOnUse">
              <Path d={box(-200, -200, 1400, 500, 0)} fill={colours.cardMaskKeep} />
              <Path d={box(498, 30, 36, 40, 8)} fill={colours.cardTop} />
            </Mask>
          </G>
        ))}
      </Defs>
      <G transform="translate(0 8)">
        <MarkShapes cream={colours.cardMarkEdge} orange={colours.cardMarkEdge} id="edge" />
      </G>
      <MarkShapes cream={colours.markCream} orange={colours.orange} id="mark" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", backgroundColor: colours.page },
  clear: { backgroundColor: "transparent" },
  at: { position: "absolute" },
  row: { flexDirection: "row", alignItems: "center" },
  column: { flexDirection: "column", alignItems: "flex-end" },
  number: { fontFamily: fonts.display, color: colours.onOrange, includeFontPadding: false, textAlign: "right" },
});
