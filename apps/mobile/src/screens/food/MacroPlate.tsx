import { useId } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { colours } from "../../look/colours";
import { Fork, Knife } from "../../look/Cutlery";
import { pictures } from "../../look/pictures";
import { Txt } from "../../look/Txt";
import { NOT_KNOWN, count } from "../dashboard/words";
import { PART_SWEEP, PLATE_PARTS, edgePath, fillReach, partPath, plateShare } from "./plateRules";

// Today's macros on a plate (32c-i, Kd's drawing of 2026-11-14: "use some imagination", not rings): a plate
// with a fork and a knife; its rim glows with the calories eaten of the day's number, and its three
// parts fill from the middle outward with chicken (protein), quinoa (carbs) and avocado (fat) as they are
// eaten. Under it, each figure's numbers in words. Every number is the server's.

/** The plate is drawn on a 224 grid and shown at 180 (Kd, 2026-11-14: "a little compact"). */
const SIZE = 224;
const SHOWN = 180;
const C = SIZE / 2;
const RIM = 100;
const WELL = 90;
/** The middle: Food's holds the calories in words; the small plate's holds none, so its food reaches further in (43h). */
const WORDED = { hub: 35, inner: 36 } as const;
const PLAIN = { hub: 20, inner: 22 } as const;
const OUTER = 82;

/** A part's cut-out is named by how far its food reaches: Android keeps a cut-out's first shape under its
 *  name, so a plate filled after it was first drawn would stay as it was (seen on Kd's phone, 32c-i). */
const clipId = (part: string, plate: string, reach: number) => `${part}${plate}r${String(Math.round(reach * 10))}`;

export interface PlateNumbers {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** The plate itself, `shown` points across: its rim the calories, its three parts filling from `middle` outward with what
 *  was eaten. */
function PlateDrawing({ goal, eaten, shown, middle }: { goal: PlateNumbers; eaten: PlateNumbers | null; shown: number; middle: { hub: number; inner: number } }) {
  const id = useId().replace(/:/g, "");
  const around = 2 * Math.PI * RIM;
  const calShare = plateShare(eaten?.kcal ?? null, goal.kcal);
  return (
    <Svg width={shown} height={shown} viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}>
      <Defs>
        <RadialGradient id={`rim${id}`} cx="38%" cy="32%" r="80%">
          <Stop offset="0" stopColor={colours.plateRim} />
          <Stop offset="1" stopColor={colours.raised} />
        </RadialGradient>
        <LinearGradient id={`cal${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={colours.orangeLight} />
          <Stop offset="1" stopColor={colours.calDeep} />
        </LinearGradient>
        {PLATE_PARTS.map((p) => {
          const reach = fillReach(plateShare(eaten?.[p.key] ?? null, goal[p.key]), middle.inner, OUTER);
          return (
            <ClipPath key={clipId(p.key, id, reach)} id={clipId(p.key, id, reach)}>
              <Path d={partPath(C, C, p.from, p.from + PART_SWEEP, middle.inner, reach)} />
            </ClipPath>
          );
        })}
      </Defs>
      <Circle cx={C} cy={C} r={C - 4} fill={`url(#rim${id})`} stroke={colours.plateEdge} strokeWidth={1} />
      <Path d={edgePath(C, C, 200, 290, 104)} stroke={colours.plateRimLight} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Circle cx={C} cy={C} r={RIM} stroke={colours.scrim} strokeWidth={9} fill="none" />
      {calShare > 0 ? (
        <Circle
          cx={C}
          cy={C}
          r={RIM}
          stroke={`url(#cal${id})`}
          strokeWidth={7}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${String(around * calShare)} ${String(around)}`}
          transform={`rotate(-90 ${String(C)} ${String(C)})`}
        />
      ) : null}
      <Circle cx={C} cy={C} r={WELL} fill={colours.plateWell} stroke={colours.scrim} strokeWidth={2} />
      {PLATE_PARTS.map((p) => {
        const share = plateShare(eaten?.[p.key] ?? null, goal[p.key]);
        const reach = fillReach(share, middle.inner, OUTER);
        const to = p.from + PART_SWEEP;
        return (
          <G key={p.key}>
            <Path d={partPath(C, C, p.from, to, middle.inner, OUTER)} fill={colours[p.colour]} fillOpacity={0.1} stroke={colours[p.colour]} strokeOpacity={0.85} strokeWidth={1.5} strokeDasharray="4 3" />
            <Path d={edgePath(C, C, p.from + 2, to - 2, OUTER + 4)} stroke={colours[p.colour]} strokeOpacity={0.55} strokeWidth={3} strokeLinecap="round" fill="none" />
            {share > 0 ? (
              <>
                <G clipPath={`url(#${clipId(p.key, id, reach)})`}>
                  <G transform={`translate(${String(C - OUTER)} ${String(C - OUTER)})`}>
                    <SvgImage href={pictures[p.picture]} width={OUTER * 2} height={OUTER * 2} preserveAspectRatio="xMidYMid slice" />
                  </G>
                </G>
                <Path d={edgePath(C, C, p.from + 1, to - 1, reach)} stroke={colours[p.colour]} strokeOpacity={0.3} strokeWidth={9} strokeLinecap="round" fill="none" />
                <Path d={edgePath(C, C, p.from + 1, to - 1, reach)} stroke={colours[p.colour]} strokeWidth={4} strokeLinecap="round" fill="none" />
              </>
            ) : null}
          </G>
        );
      })}
      <Circle cx={C} cy={C} r={middle.hub} fill={colours.page} stroke={colours.lineStrong} strokeWidth={1} />
    </Svg>
  );
}

/** With no daily numbers there is nothing to fill the plate against: it stays empty. */
const NO_GOAL: PlateNumbers = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** The plate small, with its fork and knife and no words of its own (the Dashboard's Today, 43h): the number eaten stands
 *  under it, and is what a screen reader reads. */
export function SmallPlate({ goal, eaten }: { goal: PlateNumbers | null; eaten: PlateNumbers | null }) {
  return (
    <View style={styles.smallTable}>
      <Fork height={94} />
      <PlateDrawing goal={goal ?? NO_GOAL} eaten={eaten} shown={112} middle={PLAIN} />
      <Knife height={94} />
    </View>
  );
}

/** `eaten` is null where a meal of the day has no numbers yet: the plate stays empty, never guessed. `planned`: the day's plan
 *  itself, as You're all set shows it (43b): the plate full, the day's number in its middle and each part's grams. */
export function MacroPlate({ goal, eaten: eatenSoFar, left, planned = false }: { goal: PlateNumbers; eaten: PlateNumbers | null; left: ((key: keyof PlateNumbers) => string) | null; planned?: boolean }) {
  const eaten = planned ? goal : eatenSoFar;
  return (
    <View style={styles.box}>
      <View style={styles.table}>
        <Fork height={118} />
        <View
          style={styles.plate}
          accessible
          accessibilityLabel={planned ? `${count(goal.kcal)} kcal a day` : `Calories, ${eaten === null ? "not known" : count(eaten.kcal)} of ${count(goal.kcal)} kcal`}
        >
          <PlateDrawing goal={goal} eaten={eaten} shown={SHOWN} middle={WORDED} />
          <View style={styles.hub} pointerEvents="none">
            <Txt kind="strong" numberOfLines={1} fit style={styles.hubNumber}>
              {eaten === null ? NOT_KNOWN : count(eaten.kcal)}
            </Txt>
            <Txt kind="tiny" colour="textSoft" numberOfLines={1} fit style={styles.hubWords}>
              {planned ? "kcal a day" : "kcal eaten"}
            </Txt>
          </View>
        </View>
        <Knife height={118} />
      </View>
      <View style={[styles.parts, planned ? styles.partsPlanned : null]}>
        {PLATE_PARTS.map((p) => {
          const had = eaten === null ? null : eaten[p.key];
          if (planned) {
            return (
              <View key={p.key} style={styles.named} accessible accessibilityLabel={`${p.name}, ${count(goal[p.key])} g a day`}>
                <View style={[styles.food, { borderColor: colours[p.colour] }]}>
                  <Image source={pictures[p.picture]} resizeMode="cover" style={styles.fill} accessible={false} />
                </View>
                <Txt kind="small">{p.name}</Txt>
                <Txt kind="strong" numberOfLines={1}>{`${count(goal[p.key])} g`}</Txt>
              </View>
            );
          }
          return (
            <View key={p.key} style={styles.part} accessible accessibilityLabel={`${p.name}, ${had === null ? "not known" : count(had)} of ${count(goal[p.key])} g`}>
              <View style={styles.named}>
                <View style={[styles.food, { borderColor: colours[p.colour] }]}>
                  <Image source={pictures[p.picture]} resizeMode="cover" style={styles.fill} accessible={false} />
                </View>
                <Txt kind="tiny" colour="textSoft">
                  {p.name}
                </Txt>
              </View>
              <Txt kind="strong" numberOfLines={1} fit>
                {had === null ? NOT_KNOWN : count(had)}
                <Txt kind="tiny"> / {count(goal[p.key])} g</Txt>
              </Txt>
              {left === null ? null : <Txt kind="tiny">{left(p.key)}</Txt>}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  table: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  smallTable: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  plate: { width: SHOWN, height: SHOWN, alignItems: "center", justifyContent: "center" },
  hub: { position: "absolute", width: ((WORDED.hub * 2 - 6) * SHOWN) / SIZE, alignItems: "center" },
  hubNumber: { fontSize: 16, lineHeight: 20 },
  // Under the number the middle is narrower than across its centre: on an iPhone the words ran over its edge (41p).
  hubWords: { maxWidth: (WORDED.hub * 1.55 * SHOWN) / SIZE },
  parts: { flexDirection: "row", gap: 8 },
  part: { flex: 1, alignItems: "center", gap: 1 },
  partsPlanned: { justifyContent: "space-around", flexWrap: "wrap", rowGap: 6 },
  named: { flexDirection: "row", alignItems: "center", gap: 5 },
  food: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, overflow: "hidden" },
  fill: { width: "100%", height: "100%" },
});
