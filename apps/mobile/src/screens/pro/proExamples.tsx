// The examples a free person sees fade under KWAZO Pro (ROADMAP Stage 5 21e-iii; Kd's drawing of 2026-12-14): one fixed
// example for each place, the same for everybody, drawn with the app's own pieces so the look is the real thing's. The
// numbers are the app's own for real foods and a real run (the breakfast of a meal plan, a 5.2 km run), never the
// person's: nothing here is read from the server.
import { PREDICTIONS_CALC_VERSION, type ProgressPredictions, type Units } from "@app/shared";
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

const EXAMPLE_FOODS: readonly FoodLine[] = [
  { name: "Oatmeal (cooked)", amount: "117 g" },
  { name: "Soy milk", amount: "360 g" },
  { name: "Raspberries", amount: "100 g" },
  { name: "Peanuts", amount: "28 g" },
];

/** A meal plan's next meal, as What to eat and Recommended For You show one. */
export function ExampleMealPlan({ art = false }: { art?: boolean }) {
  const words = (
    <View style={styles.gap}>
      <FromRow badge={{ icon: "calendar" }} title="Your plan" sub="Monday" />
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
      <NumberTiles kcal={413} proteinG={22} carbsG={37} fatG={22} />
    </View>
  );
}

const none = () => undefined;

/** One's own four daily numbers, as My own's boxes show them. */
export function ExampleOwnNumbers() {
  const boxes = [
    { label: "Calories (kcal)", value: "2100" },
    { label: "Protein (g)", value: "150" },
    { label: "Carbs (g)", value: "210" },
    { label: "Fat (g)", value: "70" },
  ];
  // A row of its own over the boxes for the EXAMPLE mark, so it never sits on a box's name.
  return (
    <View style={[styles.fields, styles.markRow]}>
      {boxes.map((b) => (
        <View key={b.label} style={styles.half}>
          <Field label={b.label} value={b.value} onChange={none} disabled />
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

/** Progress's predictions for somebody training mornings, four days a week. */
export const EXAMPLE_PREDICTIONS: ProgressPredictions = {
  calcVersion: PREDICTIONS_CALC_VERSION,
  workouts: 15,
  forecast: {
    available: true,
    days: [
      { date: "2026-01-06", kcalPoint: 0, kcalLow: 0, kcalHigh: 0 },
      { date: "2026-01-07", kcalPoint: 245, kcalLow: 200, kcalHigh: 290 },
      { date: "2026-01-08", kcalPoint: 0, kcalLow: 0, kcalHigh: 0 },
      { date: "2026-01-09", kcalPoint: 240, kcalLow: 195, kcalHigh: 285 },
      { date: "2026-01-10", kcalPoint: 0, kcalLow: 0, kcalHigh: 0 },
      { date: "2026-01-11", kcalPoint: 245, kcalLow: 200, kcalHigh: 290 },
      { date: "2026-01-12", kcalPoint: 0, kcalLow: 0, kcalHigh: 0 },
    ],
    totalPoint: 730,
    totalLow: 595,
    totalHigh: 865,
  },
  weekGoal: { available: true, target: 4, done: 1, daysLeft: 5, moreNeeded: 3, band: "doable" },
  steady: {
    available: true,
    steady: true,
    recentDays: 14,
    kcal: { before: 255, recent: 242.5, changePct: -4.9 },
    minutes: { before: 40, recent: 40, changePct: 0 },
    form: { before: 78.9, recent: 75.8, changePct: -3.9 },
  },
  bestTime: { available: true, best: "morning", slots: [{ slot: "morning", workouts: 15, avgForm: 78 }] },
  limitedToDays: null,
};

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

/** "10K plan · Week 2 · 20 km", in the person's own units. */
export const exampleWeekLine = (units: Units): string =>
  `${EXAMPLE_PLAN.goal} · Week ${String(EXAMPLE_PLAN.week)} · ${planDistance(EXAMPLE_PLAN.weekM, units)}`;

/** A 10K plan's second week: runs on Monday, Wednesday, Friday and Sunday, Monday's done. */
export const EXAMPLE_WEEK = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  day: `2026-01-${String(4 + weekday).padStart(2, "0")}`,
  weekday,
  planned: weekday % 2 === 1,
  done: weekday === 1,
  unplanned: false,
}));
export const EXAMPLE_WEEK_TODAY = "2026-01-05";
export const EXAMPLE_PLAN = { goal: "10K plan", week: 2, weekM: 20_000, todayM: 4_700 } as const;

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
  markRow: { paddingTop: 30 },
});
