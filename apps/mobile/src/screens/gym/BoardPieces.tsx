import { type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import type { LeaderboardCircle } from "@app/shared";
import { boardLook, colours, medal, medalShades, sizes } from "../../look/colours";
import { TORCH, TORCH_BOX } from "../../look/laurel";
import { medalPicture } from "../../look/medals";
import { usePageSize } from "../../look/Sides";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import { useNow, type Watched } from "../../look/watched";
import { useSession } from "../../session/SessionProvider";
import { Torch } from "../achievements/parts";
import { STEP_TALL, seatsOf, stepOf } from "./boardRules";
import { PersonCircle, type CircleTone } from "./PersonCircle";
import { lettersOf } from "./PlaceCircle";

// What a board of people is drawn with (44c, Kd's drawing): the podium, a person's lane, the member's own place at the foot of
// the screen, and a week's flames. The Leaderboard, a challenge, its whole board and Achievements' board all use these; each
// draws only the people the server sent.

/** One person as a board draws them; every word already worked out by the page. */
export interface BoardPerson {
  userId: string;
  /** "You" for the person holding the phone. */
  name: string;
  initials: string;
  place: number;
  isMe: boolean;
  number: string;
  /** The word after the number; empty where the number says it ("4 min 10 s"). */
  unit: string;
  /** The week's flames, or Reached. */
  mark?: ReactNode;
  /** What a screen reader says. */
  say: string;
  /** Opens the person's page, the reader's own as anybody's. */
  onPress: () => void;
}

const METALS = { 1: "gold", 2: "silver", 3: "bronze" } as const;
const metalOf = (place: number): "gold" | "silver" | "bronze" | null => (place === 1 || place === 2 || place === 3 ? METALS[place] : null);
const coinOf = (place: number) => medalPicture(`place_${String(place)}`);
/** A number this long is a time ("4 min 10 s"), carved smaller. */
const LONG_NUMBER = 6;

/** The first three on their steps: the first row sent in the middle, the next at its left, the third at its right. A seat
 *  nobody holds stands empty. */
export function Podium({ people }: { people: readonly BoardPerson[] }) {
  const [left, middle, right] = seatsOf(people);
  return (
    <View testID="podium" style={styles.podium}>
      <View style={styles.light} pointerEvents="none" />
      <Stand person={left} seat={2} />
      <Stand person={middle} seat={1} />
      <Stand person={right} seat={3} />
      <View style={styles.floor} pointerEvents="none" />
    </View>
  );
}

function Stand({ person, seat }: { person: BoardPerson | null; seat: 1 | 2 | 3 }) {
  const centre = seat === 1;
  const across = centre ? styles.centreStand : styles.sideStand;
  if (person === null) {
    const coin = coinOf(seat);
    return (
      <View testID="empty-seat" style={across}>
        <View style={[styles.empty, centre ? styles.emptyCentre : null]} />
        <View style={[styles.step, styles.stepEmpty, { height: STEP_TALL[seat] }]}>{coin === null ? null : <Image source={coin} accessible={false} style={[styles.stepCoin, seat === 3 ? styles.lowCoin : null, styles.dimCoin]} />}</View>
      </View>
    );
  }
  const step = stepOf(person.place);
  const metal = METALS[step];
  const coin = coinOf(step);
  const long = person.number.length > LONG_NUMBER;
  const inside = (
    <>
      <View style={person.place === 1 ? styles.wreathRoom : null}>
        <PersonCircle person={person} size={centre ? 72 : 56} tone={person.isMe ? "mine" : metal} glow={person.isMe || person.place === 1} wreath={person.place === 1} />
      </View>
      <Txt kind="strong" numberOfLines={1} style={styles.standName}>
        {person.name}
      </Txt>
      <View style={styles.numberRow}>
        <Txt numberOfLines={1} fit style={[long ? styles.longNumber : centre ? styles.bigNumber : styles.number, { color: person.isMe ? colours.orange : NUMBER_INK[metal] }]}>
          {person.number}
        </Txt>
        {person.unit === "" ? null : (
          <Txt style={styles.unit} colour="textSoft">
            {person.unit}
          </Txt>
        )}
      </View>
      {person.mark === undefined ? null : <View style={styles.standMark}>{person.mark}</View>}
      <View testID="podium-step" style={[styles.step, person.isMe ? styles.stepMine : styles[STEP_STYLE[metal]], { height: STEP_TALL[step] }]}>
        {coin === null ? null : <Image source={coin} accessible={false} style={[styles.stepCoin, step === 1 ? styles.firstCoin : null, step === 3 ? styles.lowCoin : null]} />}
      </View>
    </>
  );
  return (
    <Pressable testID={`row-${person.userId}`} accessibilityRole="button" accessibilityLabel={person.say} onPress={person.onPress} style={({ pressed }) => [across, pressed ? styles.pressed : null]}>
      {inside}
    </Pressable>
  );
}

const NUMBER_INK = { gold: medal.gold, silver: medal.silver, bronze: boardLook.bronzeNumber } as const;
const STEP_STYLE = { gold: "stepGold", silver: "stepSilver", bronze: "stepBronze" } as const;

/** One person's lane: their place (a coin for the top three, a stone for the rest), their circle, their name with what stands
 *  beside it, the torch as far along as their number goes, and the number. */
export function Lane({ person, length }: { person: BoardPerson; length: number }) {
  const metal = metalOf(person.place);
  const coin = metal === null ? null : coinOf(person.place);
  const torch = person.isMe ? colours.orange : metal === null ? medal.laneOther : medal[metal];
  const tone: CircleTone = person.isMe ? "mine" : (metal ?? "plain");
  const inside = (
    <>
      {coin === null ? (
        <View style={styles.stone}>
          <Txt kind="small" style={styles.stoneWords} numberOfLines={1} fit>
            {String(person.place)}
          </Txt>
        </View>
      ) : (
        <Image source={coin} accessible={false} style={styles.coin} />
      )}
      <PersonCircle person={person} size={36} tone={tone} glow={person.isMe} />
      <View style={styles.grow}>
        <View style={styles.laneName}>
          <Txt kind="strong" numberOfLines={1} style={styles.shrink}>
            {person.name}
          </Txt>
          {person.mark}
        </View>
        <View style={styles.track}>
          <View style={styles.trackLine} />
          <View testID="lane-run" style={[styles.runRow, { flex: Math.max(length, 0.0001) }]}>
            {length > 0 ? <View style={[styles.run, { backgroundColor: torch }]} /> : null}
            <View style={styles.torch}>
              <Torch colour={torch} />
            </View>
          </View>
          <View style={{ flex: 1 - length }} />
        </View>
      </View>
      <View style={styles.value}>
        <Txt kind={person.number.length > LONG_NUMBER ? "strong" : "big"} colour={person.isMe ? "orange" : "text"} numberOfLines={1}>
          {person.number}
        </Txt>
        {person.unit === "" ? null : (
          <Txt kind="tiny" colour="textSoft" numberOfLines={1}>
            {person.unit}
          </Txt>
        )}
      </View>
    </>
  );
  const look = [styles.lane, person.isMe ? styles.laneMine : null];
  return (
    <Pressable testID={`row-${person.userId}`} accessibilityRole="button" accessibilityLabel={person.say} onPress={person.onPress} style={({ pressed }) => [look, pressed ? styles.pressed : null]}>
      {inside}
    </Pressable>
  );
}

/** A lane of a long list, drawn one at a time as it comes on the screen: together they are one box, round at its two ends. */
export function LaneInList({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  return <View style={[styles.laneFrame, first ? styles.laneFirst : null, last ? styles.laneLast : null]}>{children}</View>;
}

/** The bar over a board, once its picture has scrolled under Back: told by itself, so the board's rows are not drawn again. */
export function OnceScrolled({ scrolled, children }: { scrolled: Watched<boolean>; children: ReactNode }) {
  return useNow(scrolled) ? children : null;
}

/** Small capitals under a number on the podium, or beside a name: they reached the number. */
export function Reached() {
  return (
    <Txt colour="orangeLight" style={styles.reached}>
      Reached
    </Txt>
  );
}

const flameInk = (c: LeaderboardCircle): string => (c === "yes" ? colours.orange : c === "skipped" ? boardLook.flameSkipped : boardLook.flameNone);

/** One flame: a day that counted is lit, today or this week still open is outlined, any other is dim. */
function Flame({ c }: { c: LeaderboardCircle }) {
  if (c === "open") return <Path d={TORCH.flame} fill="none" stroke={colours.orange} strokeWidth={1.8} />;
  return (
    <>
      <Path d={TORCH.flame} fill={flameInk(c)} />
      {c === "yes" ? <Path d={TORCH.heart} fill={colours.flamePale} /> : null}
    </>
  );
}

/** The narrowest page, in the usual text's points, with room for a name beside flames at their full size. */
const ROOMY = 340;
const STEP_ACROSS = TORCH_BOX.width + 6;
const ACROSS = 7 * TORCH_BOX.width + 6 * 6;

/** A person's seven flames in a row of the board, one small picture: up to a hundred rows draw one each. */
export function RowFlames({ circles }: { circles: readonly LeaderboardCircle[] }) {
  const { width, fontScale } = usePageSize();
  // On a small phone they stand a little smaller, so that the name beside them is read whole.
  const tall = width / Math.max(1, fontScale) < ROOMY ? 9 : 11;
  return (
    <Svg width={Math.round((ACROSS / TORCH_BOX.height) * tall)} height={tall} viewBox={`0 0 ${String(ACROSS)} ${String(TORCH_BOX.height)}`}>
      {circles.map((c, i) => (
        <G key={i} transform={`translate(${String(i * STEP_ACROSS)} 0)`}>
          <Flame c={c} />
        </G>
      ))}
    </Svg>
  );
}

/** One larger flame, on its own. */
export function OneFlame({ c, tall = 19 }: { c: LeaderboardCircle; tall?: number }) {
  return (
    <Svg width={Math.round((TORCH_BOX.width / TORCH_BOX.height) * tall)} height={tall} viewBox={`0 0 ${String(TORCH_BOX.width)} ${String(TORCH_BOX.height)}`}>
      <Flame c={c} />
    </Svg>
  );
}

/** The person holding the phone, by their own name and its letters: a board does not send them where they are not on it. */
export function useMyself(): { userId: string; name: string; initials: string } | null {
  const { state } = useSession();
  return state.kind === "in" ? { userId: state.user.id, name: state.user.displayName, initials: lettersOf(state.user.displayName) } : null;
}

/** What a screen reader says of the person's own circle or row, which opens their own page (Kd, 2026-12-24). */
const SEE_YOURS = "See your profile";

/** The person's own place, kept at the foot of the screen: their circle, their place, what stands beside it, their number,
 *  and what the page has to say about it under that. `onPerson`: their circle opens their own page. */
export function YouFoot({ person, place, middle, number, bottom, onPress, onPerson, children, testID }: { person: { userId: string; initials: string } | null; place: string; middle?: ReactNode; number: string; bottom: number; onPress?: () => void; onPerson: () => void; children?: ReactNode; testID?: string }) {
  // A long place ("Not ranked yet") takes the row, and what stands beside it goes under them.
  const under = place.length > LONG_NUMBER;
  const row = (
    <View style={styles.footRow}>
      {person === null ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={SEE_YOURS} hitSlop={6} onPress={onPerson}>
          <PersonCircle person={person} size={44} tone="mine" glow />
        </Pressable>
      )}
      <View style={styles.footPlace}>
        <Txt kind="eyebrow">You</Txt>
        <Txt colour="text" style={styles.footBig}>
          {place}
        </Txt>
      </View>
      {under ? null : middle}
      <Txt colour="text" style={styles.footNumber}>
        {number}
      </Txt>
    </View>
  );
  return (
    <View testID={testID} style={[styles.foot, { paddingBottom: bottom + 12 }]}>
      {/* The whole row opens what the words under it open; a screen reader reads the row's own words and presses those. */}
      {onPress === undefined ? (
        row
      ) : (
        <Pressable accessible={false} onPress={onPress}>
          {row}
        </Pressable>
      )}
      {under ? middle : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  podium: { flexDirection: "row", alignItems: "flex-end", gap: 6, width: "100%", maxWidth: 520, alignSelf: "center", paddingTop: 22 },
  light: { position: "absolute", left: "10%", right: "10%", top: -20, height: 260, experimental_backgroundImage: boardLook.light },
  floor: { position: "absolute", left: -sizes.edge, right: -sizes.edge, bottom: 0, height: 1, experimental_backgroundImage: boardLook.floor },
  sideStand: { flex: 1, minWidth: 0, alignItems: "center" },
  centreStand: { flex: 1.15, minWidth: 0, alignItems: "center" },
  // The wreath's leaves reach past the circle they stand round.
  wreathRoom: { marginBottom: 14, marginTop: 14 },
  standName: { marginTop: 8, maxWidth: "100%", textAlign: "center" },
  numberRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "center", columnGap: 5, maxWidth: "100%" },
  number: { fontFamily: fonts.carved, fontSize: 26, ...WHOLE_LETTERS },
  bigNumber: { fontFamily: fonts.carved, fontSize: 34, ...WHOLE_LETTERS },
  longNumber: { fontFamily: fonts.carved, fontSize: 17, ...WHOLE_LETTERS },
  unit: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  standMark: { marginTop: 5 },
  step: { width: "100%", marginTop: 9, borderTopLeftRadius: 12, borderTopRightRadius: 12, alignItems: "center", paddingTop: 8, overflow: "hidden", backgroundColor: boardLook.stepBase, boxShadow: boardLook.stepLip },
  stepGold: { experimental_backgroundImage: boardLook.stepGold },
  stepSilver: { experimental_backgroundImage: boardLook.stepSilver },
  stepBronze: { experimental_backgroundImage: boardLook.stepBronze },
  stepMine: { experimental_backgroundImage: boardLook.stepMine },
  stepEmpty: { marginTop: 14, experimental_backgroundImage: boardLook.stepEmpty },
  stepCoin: { width: 40, height: 40 },
  firstCoin: { width: 50, height: 50 },
  lowCoin: { width: 34, height: 34 },
  dimCoin: { opacity: 0.35, filter: [{ grayscale: 1 }] },
  empty: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderStyle: "dashed", borderColor: boardLook.emptySeat },
  emptyCentre: { width: 72, height: 72, borderRadius: 36 },
  pressed: { opacity: 0.75 },
  reached: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: "uppercase" },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  lane: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 64, borderTopWidth: 1, borderTopColor: medal.laneLine },
  laneMine: { experimental_backgroundImage: medalShades.mine, boxShadow: medalShades.mineEdge },
  laneName: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginRight: 12 },
  laneFrame: { marginHorizontal: sizes.edge, backgroundColor: colours.box, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colours.line, overflow: "hidden" },
  laneFirst: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, paddingTop: 4 },
  laneLast: { borderBottomLeftRadius: 22, borderBottomRightRadius: 22, borderBottomWidth: 1, paddingBottom: 4 },
  coin: { width: 34, height: 34 },
  stone: { width: 30, height: 30, margin: 2, borderRadius: 15, alignItems: "center", justifyContent: "center", experimental_backgroundImage: medalShades.stone, backgroundColor: medal.stone },
  stoneWords: { color: medal.stoneText, fontWeight: "700" },
  track: { height: 22, marginTop: 4, marginRight: 12, flexDirection: "row", alignItems: "center" },
  trackLine: { position: "absolute", left: 0, right: 0, height: 3, borderRadius: 2, backgroundColor: medal.laneTrack },
  runRow: { height: 22, justifyContent: "center" },
  run: { height: 5, borderRadius: 3, opacity: 0.85 },
  torch: { position: "absolute", right: -9, top: -2 },
  value: { minWidth: 38, maxWidth: "40%", alignItems: "flex-end" },
  foot: { backgroundColor: boardLook.foot, borderTopWidth: 1, borderTopColor: boardLook.footEdge, paddingHorizontal: sizes.edge, paddingTop: 12, gap: 4 },
  footRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 8, minHeight: sizes.press },
  footPlace: { flexShrink: 1 },
  footBig: { fontFamily: fonts.bold, fontSize: 20, ...WHOLE_LETTERS },
  footNumber: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, marginLeft: "auto" },
});
