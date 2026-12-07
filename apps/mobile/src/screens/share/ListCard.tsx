// The whole workout's card (ROADMAP Stage 5 39b; Kd's ninth drawing, "The whole workout"; Kd: *"showing 3 exercises what
// if user did 20exercies"*): KWAZO's own picture across its top, the business's name and the KWAZO mark over it, the title
// and the records, the totals in one row, then every exercise with its sets, a gold star beside each that made a record.
// Twenty lines fit; past them the last says how many more. Every size is the drawing's own, times `k`.
import { Image, StyleSheet, Text, View, type TextStyle } from "react-native";
import Svg, { Defs, G, LinearGradient, Rect, Stop } from "react-native-svg";
import { colours } from "../../look/colours";
import { pictures } from "../../look/pictures";
import { fonts } from "../../look/Txt";
import { count } from "../dashboard/words";
import { cardTitle, shownNumbers, type CardChoice, type CardFacts, type CardList } from "./card";
import { CARD, KwazoMark, Words } from "./cardParts";

/** The picture's band across the card's top, and the part of the picture it shows (the drawing's 40% across, 30% down). */
const ART = { h: 210, x: 0.4, y: 0.3, opacity: 0.9, clearFrom: 0.3 } as const;
/** Where the title and the totals start, and where the exercises start, from the card's top. */
const HEAD_TOP = 150;
const ROWS_TOP = 296;

export interface ListCardProps {
  facts: CardFacts;
  list: CardList;
  choice: CardChoice;
  business: string | null;
  k: number;
  rounded: boolean;
  onReady?: () => void;
  testID?: string;
}

export function ListCard({ facts, list, choice, business, k, rounded, onReady, testID }: ListCardProps) {
  const p = (n: number) => n * k;
  const numbers = shownNumbers(facts, choice);
  const records = choice.hidden.has("record") ? 0 : list.records;
  const label: TextStyle = { fontFamily: fonts.bold, fontSize: p(9.5), lineHeight: p(11.5), letterSpacing: p(1.1), textTransform: "uppercase", color: colours.text, includeFontPadding: false };
  // The picture covers its band, as the drawing's `object-fit: cover` does, the part shown chosen as it chose it.
  const size = Image.resolveAssetSource(pictures.pushup);
  const cover = size.width > 0 && size.height > 0 ? Math.max(CARD.w / size.width, ART.h / size.height) : 1;
  const artW = size.width * cover;
  const artH = size.height * cover;
  const ready = () => onReady?.();
  return (
    <View collapsable={false} testID={testID} style={[styles.card, { width: p(CARD.w), height: p(CARD.h), borderRadius: rounded ? p(14) : 0 }]}>
      <View style={{ position: "absolute", left: 0, top: 0, width: p(CARD.w), height: p(ART.h), overflow: "hidden", opacity: ART.opacity }}>
        <Image
          testID={testID === undefined ? undefined : `${testID}-art`}
          source={pictures.pushup}
          fadeDuration={0}
          onLoad={ready}
          onError={ready}
          style={{ position: "absolute", width: p(artW), height: p(artH), left: p((CARD.w - artW) * ART.x), top: p((ART.h - artH) * ART.y) }}
          accessibilityIgnoresInvertColors
        />
      </View>
      {/* The picture fades into the card below its first third, and the card's top is shaded for the words over it. */}
      <Svg width={p(CARD.w)} height={p(CARD.h)} viewBox={`0 0 ${String(CARD.w)} ${String(CARD.h)}`} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          {/* In the fade's own room, which starts a third of the way down the picture. */}
          <LinearGradient id="sink" x1="0" y1="0" x2="0" y2={String(ART.h * (1 - ART.clearFrom))} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colours.page} stopOpacity={0} />
            <Stop offset="1" stopColor={colours.page} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id="top" x1="0" y1="0" x2="0" y2={String(CARD.h * 0.13)} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colours.cardTop} stopOpacity={0.5} />
            <Stop offset="1" stopColor={colours.cardTop} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G transform={`translate(0 ${String(ART.h * ART.clearFrom)})`}>
          <Rect width={CARD.w} height={ART.h * (1 - ART.clearFrom) + 1} fill="url(#sink)" />
        </G>
        <Rect width={CARD.w} height={CARD.h} fill="url(#top)" />
      </Svg>

      <View style={[styles.at, styles.between, { left: p(16), right: p(16), top: p(20) }]}>
        {business === null ? <View /> : (
          <View style={[styles.row, { gap: p(8), flexShrink: 1 }]}>
            <View style={{ width: p(3), height: p(15), borderRadius: p(2), backgroundColor: colours.orange }} />
            <Words k={k} lines={1} style={{ fontFamily: fonts.bold, fontSize: p(12), lineHeight: p(14.5), letterSpacing: p(2), textTransform: "uppercase", color: colours.onOrange, includeFontPadding: false, flexShrink: 1 }}>
              {business}
            </Words>
          </View>
        )}
        <KwazoMark height={p(13)} style={{ marginLeft: p(12) }} />
      </View>

      <View style={[styles.at, { left: p(16), right: p(16), top: p(HEAD_TOP) }]}>
        <View style={[styles.between, { alignItems: "flex-start", gap: p(10) }]}>
          <Words k={k} lines={2} style={{ flexShrink: 1, fontFamily: fonts.bold, fontSize: p(12), lineHeight: p(14.5), letterSpacing: p(1.5), textTransform: "uppercase", color: colours.onOrange, includeFontPadding: false }}>
            {cardTitle(facts, choice)}
            <Text allowFontScaling={false} style={{ fontFamily: fonts.semibold, color: colours.cardDay }}>{` · ${facts.day}`}</Text>
          </Words>
          {records === 0 ? null : (
            <Words k={k} style={{ fontFamily: fonts.semibold, fontSize: p(12), lineHeight: p(14.5), color: colours.onOrange, includeFontPadding: false }}>
              <Text allowFontScaling={false} style={{ color: colours.gold }}>★ </Text>
              {`${count(records)} new ${records === 1 ? "record" : "records"}`}
            </Words>
          )}
        </View>
        <View style={{ marginTop: p(8), paddingTop: p(8), borderTopWidth: Math.max(1, p(1)), borderTopColor: colours.cardRule }}>
          <View style={[styles.row, { alignItems: "baseline", gap: p(8) }]}>
            <Words k={k} style={[styles.number, { fontSize: p(34), lineHeight: p(36), letterSpacing: p(0.2) }]}>{facts.first.value}</Words>
            <Words k={k} style={label}>{facts.first.word}</Words>
          </View>
          <View style={[styles.between, { marginTop: p(6) }]}>
            {numbers.map((n) => (
              <View key={n.key}>
                <Words k={k} style={[styles.number, { fontSize: p(18), lineHeight: p(20), letterSpacing: p(0.2) }]}>{n.value}</Words>
                <Words k={k} lines={1} style={[label, { fontSize: p(8.5), lineHeight: p(10.5) }]}>{n.word}</Words>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View testID={testID === undefined ? undefined : `${testID}-rows`} style={[styles.at, { left: p(16), right: p(16), top: p(ROWS_TOP) }]}>
        {list.rows.map((row) => (
          <View key={row.key} style={[styles.between, { borderBottomWidth: Math.max(1, p(1)), borderBottomColor: colours.cardRowLine }]}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.rowWords, { flexShrink: 1, fontFamily: fonts.medium, fontSize: p(11.5), lineHeight: p(15.2) }]}>
              {row.name}
              {row.record && records > 0 ? <Text allowFontScaling={false} style={{ color: colours.gold }}> ★</Text> : null}
            </Text>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.rowWords, { color: colours.cardRowSoft, fontFamily: fonts.regular, fontSize: p(11.5), lineHeight: p(15.2), marginLeft: p(10) }]}>
              {row.amount}
            </Text>
          </View>
        ))}
        {list.more === 0 ? null : (
          <Text allowFontScaling={false} style={[styles.rowWords, { color: colours.cardRowSoft, fontFamily: fonts.regular, fontSize: p(11.5), lineHeight: p(15.2) }]}>
            {`and ${count(list.more)} more ${list.more === 1 ? "exercise" : "exercises"}`}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", backgroundColor: colours.page },
  at: { position: "absolute" },
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  number: { fontFamily: fonts.display, color: colours.onOrange, includeFontPadding: false },
  rowWords: { color: colours.onOrange, includeFontPadding: false },
});
