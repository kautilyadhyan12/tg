import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Polygon, Stop, Text } from "react-native-svg";
import { colours, foils, objects, shadows, shopObject as ink } from "./colours";
import { medalPictures } from "./medals";
import { usePageSize } from "./Sides";
import { SHOP_THING, printedName, printedSize, shopThingWide } from "./sizing";
import { fonts } from "./Txt";

// The things for sale at a business (44b, Kd's drawing of 2026-12-23): a shop's shelves, each thing the object itself with
// its price printed on it. A membership is a member's card on its clip, in a foil of its own; a pack a paper punch card with
// a hole for each class; a day pass a gold ticket. All that is printed is said in words beside it too, so the object is a
// picture to a screen reader.

export type Thing =
  /** `foil`: its place among the memberships; `per`: "A MONTH", "PAID ONCE", or null for nothing. */
  | { kind: "card"; foil: number; per: string | null }
  /** `holes`: one for each class, none where there are too many to draw; `label`: "10 CLASSES". */
  | { kind: "punch"; holes: number; label: string }
  | { kind: "ticket" };

interface Printed {
  price: string;
  business: string;
}

/** The thing, `wide` points across. */
export function ThingForSale({ thing, price, business, wide }: { thing: Thing; wide: number } & Printed) {
  const tall = Math.round(wide * SHOP_THING.tall);
  const at = wide / 200;
  const coin = thing.kind === "card" ? { source: medalPictures.coin_training_days_gold, x: 13, y: 42, side: 34 } : thing.kind === "ticket" ? { source: medalPictures.place_1, x: 30, y: 58, side: 30 } : null;
  return (
    <View testID={`thing-${thing.kind}`} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: wide, height: tall }}>
      <Svg width={wide} height={tall} viewBox="0 0 200 152">
        {thing.kind === "card" ? <MemberCard foil={thing.foil} per={thing.per} price={price} business={business} /> : thing.kind === "punch" ? <PunchCard holes={thing.holes} label={thing.label} price={price} /> : <GoldTicket price={price} business={business} />}
      </Svg>
      {coin === null ? null : <Image source={coin.source} resizeMode="contain" accessible={false} style={[styles.coin, { left: coin.x * at, top: coin.y * at, width: coin.side * at, height: coin.side * at }]} />}
    </View>
  );
}

/** A box with round corners, drawn as one line round it. */
function box(x: number, y: number, wide: number, tall: number, round: number): string {
  const r = String(round);
  const turn = (across: number, down: number) => `a${r} ${r} 0 0 1 ${String(across)} ${String(down)}`;
  return `M${String(x + round)} ${String(y)}h${String(wide - 2 * round)}${turn(round, round)}v${String(tall - 2 * round)}${turn(-round, round)}h${String(2 * round - wide)}${turn(-round, -round)}v${String(2 * round - tall)}${turn(round, -round)}z`;
}

const Gold = ({ id }: { id: string }) => (
  <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
    <Stop offset="0" stopColor={ink.goldLight} />
    <Stop offset="0.5" stopColor={ink.gold} />
    <Stop offset="1" stopColor={ink.goldDeep} />
  </LinearGradient>
);

/** A member's card on its clip: dark, with a band of foil, one of Kd's coins, and its price. */
function MemberCard({ foil, per, price, business }: { foil: number; per: string | null } & Printed) {
  const of = foils[foil % foils.length] ?? foils[0];
  return (
    <>
      <Defs>
        <LinearGradient id="dark" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={ink.cardTop} />
          <Stop offset="0.55" stopColor={ink.cardMiddle} />
          <Stop offset="1" stopColor={ink.cardFoot} />
        </LinearGradient>
        <LinearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={of.light} />
          <Stop offset="0.5" stopColor={of.deep} />
          <Stop offset="1" stopColor={of.light} />
        </LinearGradient>
        <Gold id="gold" />
        <LinearGradient id="shine" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={ink.price} stopOpacity={0.22} />
          <Stop offset="0.45" stopColor={ink.price} stopOpacity={0} />
        </LinearGradient>
        <ClipPath id="card">
          <Path d={box(4, 28, 192, 120, 13)} />
        </ClipPath>
      </Defs>
      <Path d={box(91, 0, 18, 24, 0)} fill="url(#foil)" />
      <Path d={box(97, 0, 6, 24, 0)} fill={ink.clipShade} />
      <Path d={box(4, 28, 192, 120, 13)} fill="url(#dark)" />
      <G clipPath="url(#card)">
        <Polygon points="146,28 186,28 114,148 74,148" fill="url(#foil)" opacity={0.9} />
        <Polygon points="194,28 202,28 130,148 122,148" fill="url(#foil)" opacity={0.55} />
        <Path d={box(4, 28, 192, 120, 0)} fill="url(#shine)" />
      </G>
      <Path d={box(4.75, 28.75, 190.5, 118.5, 12.5)} fill="none" stroke="url(#gold)" strokeWidth={1.5} />
      <Path d={box(84, 18, 32, 17, 5)} fill="url(#gold)" stroke={ink.clipEdge} />
      <Path d={box(92, 24, 16, 5, 2.5)} fill={ink.hole} />
      <Text transform="translate(53 57)" fontFamily={fonts.carved} fontSize={11} letterSpacing={1.6} fill="url(#gold)">
        MEMBER
      </Text>
      <Text transform="translate(14 92)" fontFamily={fonts.semibold} fontSize={6.8} letterSpacing={1.1} fill={ink.name}>
        {printedName(business, 28).toUpperCase()}
      </Text>
      <Price price={price} x={187} y={124} size={printedSize(price, 25, 150)} fill={ink.price} edge={ink.priceEdge} />
      {per === null ? null : (
        <Text transform="translate(187 138)" textAnchor="end" fontFamily={fonts.bold} fontSize={7.5} letterSpacing={1.4} fill={ink.name}>
          {per}
        </Text>
      )}
    </>
  );
}

/** A paper punch card: a hole for each class, its count on the orange strip, its price under them. */
function PunchCard({ holes, label, price }: { holes: number; label: string; price: string }) {
  const many = holes > 10;
  const across = many ? { row: 10, round: 6.3, step: 17.4, down: 19 } : { row: 5, round: 10.5, step: 34, down: 29 };
  const rows = Math.ceil(holes / across.row);
  const first = { x: 100 - ((Math.min(holes, across.row) - 1) * across.step) / 2, y: many ? 64 : rows > 1 ? 66 : 80 };
  return (
    <>
      <Defs>
        <LinearGradient id="punch" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={ink.punchTop} />
          <Stop offset="0.6" stopColor={ink.punchMiddle} />
          <Stop offset="1" stopColor={ink.punchFoot} />
        </LinearGradient>
        <LinearGradient id="strip" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={colours.orange} />
          <Stop offset="1" stopColor={colours.orangeLight} />
        </LinearGradient>
        <ClipPath id="paper">
          <Path d={box(6, 14, 188, 134, 11)} />
        </ClipPath>
      </Defs>
      <Path d={box(6, 14, 188, 134, 11)} fill="url(#punch)" />
      <G clipPath="url(#paper)">
        <Path d={box(6, 14, 188, 30, 0)} fill="url(#strip)" />
        <Path d="M6 44 H194" stroke={ink.punchRule} strokeWidth={1} />
      </G>
      <Circle cx="24" cy="29" r="5.5" fill={ink.hole} stroke={ink.punchRule} />
      <Text transform="translate(108 34.5)" textAnchor="middle" fontFamily={fonts.carved} fontSize={13} letterSpacing={1.5} fill={ink.punchInk}>
        {label}
      </Text>
      {Array.from({ length: holes }, (_, i) => (
        <Circle
          key={i}
          cx={first.x + (i % across.row) * across.step}
          cy={first.y + Math.floor(i / across.row) * across.down}
          r={across.round}
          fill={ink.punchHole}
          stroke={ink.punchHoleEdge}
          strokeWidth={1.4}
          strokeDasharray="3 2"
        />
      ))}
      <Price price={price} x={186} y={139} size={printedSize(price, 21, 165)} fill={ink.punchInk} />
    </>
  );
}

/** A gold ticket, cut in at both ends, for a single day. */
function GoldTicket({ price, business }: Printed) {
  return (
    <>
      <Defs>
        <LinearGradient id="ticket" x1="0" y1="0" x2="1" y2="1">
          {ink.ticketStops.map((colour, i) => (
            <Stop key={colour} offset={[0, 0.25, 0.5, 0.68, 1][i] ?? 1} stopColor={colour} />
          ))}
        </LinearGradient>
      </Defs>
      <Path d="M14 40 H186 A8 8 0 0 1 194 48 V78 A14 14 0 0 0 194 106 V140 A8 8 0 0 1 186 148 H14 A8 8 0 0 1 6 140 V106 A14 14 0 0 0 6 78 V48 A8 8 0 0 1 14 40 Z" fill="url(#ticket)" stroke={ink.ticketEdge} />
      <Path d={box(20, 50, 160, 88, 6)} fill="none" stroke={ink.ticketDashes} strokeWidth={1.2} strokeDasharray="4 3" />
      <Text transform="translate(68 73)" fontFamily={fonts.carved} fontSize={15} letterSpacing={1.5} fill={ink.ticketInk}>
        DAY PASS
      </Text>
      <Text transform="translate(68 85)" fontFamily={fonts.bold} fontSize={6.8} letterSpacing={0.9} fill={ink.ticketInk}>
        {printedName(business, 20).toUpperCase()}
      </Text>
      <Price price={price} x={172} y={126} size={printedSize(price, 24, 140)} fill={ink.ticketInk} />
    </>
  );
}

/** Carved, from its right end. `edge`: a dark line round it, drawn behind, where it lies on foil. */
function Price({ price, x, y, size, fill, edge }: { price: string; x: number; y: number; size: number; fill: string; edge?: string }) {
  const words = { transform: `translate(${String(x)} ${String(y)})`, textAnchor: "end", fontFamily: fonts.carved, fontSize: size } as const;
  return (
    <>
      {edge === undefined ? null : (
        <Text {...words} fill={edge} stroke={edge} strokeWidth={1.4}>
          {price}
        </Text>
      )}
      <Text {...words} fill={fill}>
        {price}
      </Text>
    </>
  );
}

/** A thing standing on its shelf, what is said of it beside it. `turn`: how it leans, by its place. */
export function OnShelf({ thing, price, business, turn, children }: { thing: Thing; turn: number; children: ReactNode } & Printed) {
  const { width } = usePageSize();
  return (
    <View style={styles.row}>
      <View style={styles.ledge} pointerEvents="none" />
      <View style={[styles.stands, { transform: [{ rotate: `${String(TURNS[turn % TURNS.length] ?? 0)}deg` }] }]}>
        <ThingForSale thing={thing} price={price} business={business} wide={shopThingWide(width)} />
      </View>
      <View style={styles.words}>{children}</View>
    </View>
  );
}
const TURNS = [2, -2, 3, -3] as const;

/** A thing alone in a light of its own, at the top of its page, with its name and what it gives under it. */
export function InItsLight({ thing, price, business, children }: { thing: Thing; children: ReactNode } & Printed) {
  const { width } = usePageSize();
  return (
    <View testID="in-its-light" style={styles.spot}>
      <View style={styles.leans}>
        <ThingForSale thing={thing} price={price} business={business} wide={shopThingWide(width, true)} />
      </View>
      <View style={styles.spotLedge} />
      <View style={styles.spotWords}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  coin: { position: "absolute" },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 14, paddingTop: 16, paddingBottom: 18 },
  ledge: { position: "absolute", left: -6, right: -6, bottom: 8, height: 10, borderRadius: 3, experimental_backgroundImage: objects.shelf, boxShadow: shadows.shelf },
  stands: { transformOrigin: "50% 100%" },
  words: { flex: 1, paddingBottom: 12 },
  spot: { alignItems: "center", paddingTop: 24, borderRadius: 26, borderWidth: 1, borderColor: colours.spotEdge, backgroundColor: colours.box, experimental_backgroundImage: objects.spot, overflow: "hidden" },
  leans: { transform: [{ rotate: "-3deg" }] },
  spotLedge: { alignSelf: "stretch", height: 11, marginHorizontal: 22, borderRadius: 3, experimental_backgroundImage: objects.shelf, boxShadow: shadows.shelf },
  spotWords: { alignItems: "center", gap: 4, paddingTop: 14, paddingHorizontal: 18, paddingBottom: 18 },
});
