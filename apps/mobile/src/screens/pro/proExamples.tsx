// The examples a free person sees fade under KWAZO Pro (ROADMAP Stage 5 21e-iii; Kd's drawing of 2026-12-14): one fixed
// example for each place, the same for everybody, drawn with the app's own pieces so the look is the real thing's. Nothing
// here is read from the server, and nothing says it is an example (21o): so what could be read as the person's own (their
// calories, their nutrients, a run done) has no number and no tick, and a plan's meal and week are ones not begun.
import type { Units } from "@app/shared";
import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import { Card } from "../../look/Card";
import { colours, raisedArtFadeAcross, raisedArtFadeDown } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { useKindTabs, type RecommendedKind } from "../dashboard/KindTabs";
import { EASY_BY_FEEL, planDistance } from "../running/runPlanWords";
import { pictures } from "../../look/pictures";
import { Eyebrow, FoodLines, FromRow, NumberTiles, ART_SIZE, type FoodLine } from "../food/MealCard";
import { PaceChart } from "../running/PaceChart";
import type { ForecastDay } from "../progress/predictionWords";

/** A breakfast with none of the foods an allergy law names on a label (US, EU), and vegan, so that nobody who takes it for
 *  their own plan is shown what they must not eat (21o). Its numbers are the app's own food list's, added up. */
const EXAMPLE_FOODS: readonly FoodLine[] = [
  { name: "Quinoa (cooked)", amount: "185 g" },
  { name: "Banana", amount: "120 g" },
  { name: "Blueberries", amount: "100 g" },
  { name: "Pumpkin seeds", amount: "28 g" },
];

/** A meal plan's next meal, as What to eat and Recommended For You show one. */
export function ExampleMealPlan({ art = false }: { art?: boolean }) {
  const words = (
    <View style={styles.gap}>
      <FromRow badge={{ icon: "calendar" }} title="Your plan" sub={null} />
      <Eyebrow words="Next meal · Breakfast" />
      <FoodLines foods={EXAMPLE_FOODS} />
    </View>
  );
  return (
    <View style={styles.gap}>
      {art ? (
        <View style={styles.beside}>
          <View style={styles.grow}>{words}</View>
          <View style={styles.art}>
            <Image source={pictures.foodbowl} resizeMode="contain" style={styles.fill} accessible={false} />
          </View>
        </View>
      ) : (
        words
      )}
      <NumberTiles kcal={542} proteinG={19} carbsG={84} fatG={18} />
    </View>
  );
}

const none = () => undefined;

/** One's own four daily numbers, as My own's boxes show them before any is typed. */
export function ExampleOwnNumbers() {
  return (
    <View style={styles.fields}>
      {["Calories (kcal)", "Protein (g)", "Carbs (g)", "Fat (g)"].map((label) => (
        <View key={label} style={styles.half}>
          <Field label={label} value="" onChange={none} disabled />
        </View>
      ))}
    </View>
  );
}

/** A 5.2 km run's pace, from start to finish: the line alone, with no paces written over it. */
const EXAMPLE_PACE = Array.from({ length: 120 }, (_, i) => Math.round(330 + 25 * Math.sin(i / 9) + 12 * Math.sin(i / 3.1) - (i > 60 && i < 80 ? 15 : 0)));

export function ExamplePace({ units }: { units: Units }) {
  return <PaceChart paceLine={EXAMPLE_PACE} hillLine={[]} distanceM={5200} movingS={1560} units={units} figures={false} />;
}

/** Progress's Next 7 days, for somebody training on three of them: the bars alone, with no calories written. */
export const EXAMPLE_FORECAST: readonly ForecastDay[] = ["M", "T", "W", "T", "F", "S", "S"].map((letter, i) =>
  i % 2 === 1 ? { letter, point: 240, low: 195, high: 285 } : { letter, point: 0, low: 0, high: 0 },
);

/** Recommended For You, as the Dashboard draws it, around what a free person sees in it (21e-iii). */
export function RecommendedFrame({ kind, children }: { kind: RecommendedKind; children: ReactNode }) {
  const tabs = useKindTabs(kind);
  return (
    <Card raised style={styles.card} testID="recommended-box">
      <View style={styles.titleRow}>
        <Icon name="target" size={16} colour="orange" />
        <Txt kind="h3" style={styles.boxTitle}>
          Recommended For You
        </Txt>
      </View>
      {tabs}
      {children}
    </Card>
  );
}

/** Today's run of a plan, as Recommended For You shows it. */
export function ExampleTodayRun({ units }: { units: Units }) {
  return (
    <View style={styles.beside}>
      <View style={[styles.grow, styles.gap]}>
        <FromRow badge={{ icon: "sparkles" }} title="Picked for you" sub={exampleWeekLine(units)} />
        <Eyebrow words="Today’s run" />
        <Txt kind="h2">{`Easy run · ${planDistance(EXAMPLE_PLAN.todayM, units)}`}</Txt>
        <Txt kind="small">{EASY_BY_FEEL}</Txt>
      </View>
      {/* The drawing melts into the box on every side, as the real box's does (Kd, 2026-11-11). */}
      <View style={styles.art}>
        <Image source={pictures.runner} resizeMode="cover" style={styles.fill} accessible={false} />
        <View style={[StyleSheet.absoluteFill, styles.fadeAcross]} />
        <View style={[StyleSheet.absoluteFill, styles.fadeDown]} />
      </View>
    </View>
  );
}

/** "10K plan · Week 1 · 20 km", in the person's own units. */
export const exampleWeekLine = (units: Units): string =>
  `${EXAMPLE_PLAN.goal} · Week ${String(EXAMPLE_PLAN.week)} · ${planDistance(EXAMPLE_PLAN.weekM, units)}`;

/** A 10K plan's first week, seen on its Monday: runs on Monday, Wednesday, Friday and Sunday, none done yet. */
export const EXAMPLE_WEEK = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  day: `2026-01-${String(4 + weekday).padStart(2, "0")}`,
  weekday,
  planned: weekday % 2 === 1,
  done: false,
  unplanned: false,
}));
export const EXAMPLE_WEEK_TODAY = "2026-01-05";
export const EXAMPLE_PLAN = { goal: "10K plan", week: 1, weekM: 20_000, todayM: 4_700 } as const;

const styles = StyleSheet.create({
  card: { gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  boxTitle: { fontSize: 14, lineHeight: 18, color: colours.textSoft },
  gap: { gap: 10 },
  beside: { flexDirection: "row", gap: 8 },
  grow: { flex: 1 },
  art: { width: ART_SIZE, height: ART_SIZE },
  fill: { width: "100%", height: "100%" },
  fadeAcross: { experimental_backgroundImage: raisedArtFadeAcross },
  fadeDown: { experimental_backgroundImage: raisedArtFadeDown },
  fields: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 12 },
  half: { flexGrow: 1, flexBasis: 140 },
});
