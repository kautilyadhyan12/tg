// A share card, drawn as Kd's ninth drawing draws it (ROADMAP Stage 5 39a and 39b; `reviews/39-drawing/cards9.html`,
// `rulings/2026-12-06-39-share-plan.md`): a 360 by 640 card, every size in the drawing's own points times `scale`, so the
// card on the Share page and the 1080 by 1920 picture shared are one drawing. Each number against the right edge with
// one short word under it; the business's name at the top left; a run's route or a workout's muscles, the title and its
// day, the record in gold and the KWAZO mark down the left, all starting 16 from the edge. A workout's whole list is its
// own card (`ListCard`).
import { useEffect, useRef } from "react";
import { Image, StyleSheet, Text, View, type TextStyle } from "react-native";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { colours } from "../../look/colours";
import { fonts } from "../../look/Txt";
import { cardTitle, shownNumbers, shownRecord, type CardChoice, type CardFacts } from "./card";
import { CardFigure, type CardBody } from "./CardFigure";
import { CARD, KwazoMark, Words, type CardKind } from "./cardParts";
import { ListCard } from "./ListCard";
import { ROUTE_EDGE_WIDTH, ROUTE_LINE_WIDTH, ROUTE_PAD, type CardRoute } from "./shareRoute";

/** How much smaller than the card the photo's blurred copy is drawn before it is stretched to fill it. */
const BLUR_SHRINK = 10;

export interface ShareCardProps {
  kind: CardKind;
  facts: CardFacts;
  choice: CardChoice;
  /** The business the person is a member of, or null for somebody who belongs to none. */
  business: string | null;
  /** A run's route; null for a workout, and for a run with none. */
  route: CardRoute | null;
  /** A workout's muscles on the body figure; null for a run, and until the person's figure is known. */
  figure: CardBody | null;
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

export function ShareCard({ kind, facts, choice, business, route, figure, photo, scale: k, rounded = false, onReady, onPhotoFailed, testID }: ShareCardProps) {
  // The whole workout's card: its own drawing, its picture KWAZO's own.
  if (kind === "list" && facts.list !== null) {
    return <ListCard facts={facts} list={facts.list} choice={choice} business={business} k={k} rounded={rounded} {...(onReady === undefined ? {} : { onReady })} {...(testID === undefined ? {} : { testID })} />;
  }
  return <OverCard kind={kind} facts={facts} choice={choice} business={business} route={route} figure={figure} photo={photo} scale={k} rounded={rounded} {...(onReady === undefined ? {} : { onReady })} {...(onPhotoFailed === undefined ? {} : { onPhotoFailed })} {...(testID === undefined ? {} : { testID })} />;
}

/** Your photo and the Sticker: the numbers over a photo, or over nothing. */
function OverCard({ kind, facts, choice, business, route, figure, photo, scale: k, rounded = false, onReady, onPhotoFailed, testID }: ShareCardProps) {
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
        {figure === null ? null : <CardFigure body={figure} k={k} />}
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

const styles = StyleSheet.create({
  card: { overflow: "hidden", backgroundColor: colours.page },
  clear: { backgroundColor: "transparent" },
  at: { position: "absolute" },
  row: { flexDirection: "row", alignItems: "center" },
  column: { flexDirection: "column", alignItems: "flex-end" },
  number: { fontFamily: fonts.display, color: colours.onOrange, includeFontPadding: false, textAlign: "right" },
});
