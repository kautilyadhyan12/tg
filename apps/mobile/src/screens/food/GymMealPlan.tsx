import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { MY_GYM_MEAL_PLANS_PATH, contactGymLabel, gymContactWays, myGymMealPlansResponseSchema, type DietPlanMeal, type LowestKcal, type MyGymMealPlan } from "@app/shared";
import { Button } from "../../look/Button";
import { colours } from "../../look/colours";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { useRead } from "../dashboard/useRead";
import { count } from "../dashboard/words";
import { newGoalId } from "../goals/words";
import { mealTypeName } from "./day";
import { GYM_NOTHING_TODAY, gymMeal, noGymPlanLine, planEmail, notCheckedFoods, notCheckedLine, underLine, writtenByLine, type GymOfMine } from "./gymPlanRules";
import { ideaName } from "./ideaRules";
import { AllergyFoot, DayBar, FoodBox, foodsLine, FromRow, initialsOf, LoggedPill, MealThumb, nextMealWords, Notice, PlanMealCard } from "./MealCard";
import { MealIdeas } from "./MealIdeas";
import { useMealOutbox } from "./MealOutbox";
import { useLookOpen } from "../setupFirst";
import { DietUnknown, useAskFirstContext } from "../askFirst";
import { loggedOfDay, planDayName, planDayOf, planMealAsMeal, stepDay } from "./planRules";

// The plan a gym gave the person, on the Food page's What to eat (ROADMAP Stage 5 31g; spec Part 6
// §16.6): today's next meal from it with Log meal, and its week as the gym wrote it. Nothing on it is
// changed from the phone; the person's own plan is My plan.

const LINK_NOT_OPENED = "No app on this phone can open that.";

/** Each gym the person is a member of, and the plan it gave them. */
export function useGymPlans(fresh = 0) {
  return useRead(MY_GYM_MEAL_PLANS_PATH, myGymMealPlansResponseSchema, fresh);
}

/** The gym the choice names, from the gyms read. That read and the plan's are two requests, so one can
 *  be newer than the other and miss the gym: it is read again once, and still missing, the choice is drawn
 *  as the server starts one without that gym ("missing"). */
export function useNamedGym(gyms: ReturnType<typeof useGymPlans>, gymId: string | null): GymOfMine | "loading" | "failed" | "missing" | null {
  const { read, again, begun, shownFrom } = gyms;
  const [tried, setTried] = useState<{ gymId: string; after: number } | null>(null);
  const found = gymId === null || read.kind !== "ok" ? undefined : read.data.gyms.find((g) => g.gymId === gymId);
  const absent = gymId !== null && read.kind === "ok" && found === undefined;
  useEffect(() => {
    if (!absent || tried?.gymId === gymId) return;
    setTried({ gymId, after: begun() });
    again();
  }, [absent, gymId, tried, begun, again]);
  if (gymId === null) return null;
  if (read.kind === "loading") return "loading";
  if (read.kind === "failed") return "failed";
  if (found !== undefined) return found;
  return tried?.gymId === gymId && shownFrom > tried.after ? "missing" : "loading";
}

/** The gym's line, its "hasn't given you a meal plan" unless another is given, with Contact the gym under it;
 *  an email to the gym is titled for the plan it is about ("Meal plan", or a run plan's, 37w). */
export function NoGymPlan({ gym, line = noGymPlanLine(gym.name), subject = "Meal plan" }: { gym: Pick<GymOfMine, "name" | "orgType" | "contact">; line?: string; subject?: string }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const contact = gymContactWays(gym.contact, gym.name);
  const label = contactGymLabel(gym.orgType);
  return (
    <>
      <Txt kind="small">{line}</Txt>
      {contact.none === null ? (
        <Button label={label} kind="soft" icon="phone" compact style={styles.start} onPress={() => { setFailed(false); setOpen(true); }} />
      ) : (
        <Txt kind="small">{contact.none}</Txt>
      )}
      {failed ? <Txt kind="small" colour="badText">{LINK_NOT_OPENED}</Txt> : null}
      <Sheet open={open} title={label} onClose={() => { setOpen(false); }}>
        <View style={styles.sheet}>
          {contact.ways.map((way) => (
            <Button
              key={way.kind}
              label={way.label}
              kind="plain"
              icon={way.kind === "phone" ? "phone" : "mail"}
              wide
              onPress={() => {
                setOpen(false);
                Linking.openURL(planEmail(way.href, subject)).catch(() => { setFailed(true); });
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  );
}

interface GymPlanBoxProps {
  /** null while the gyms are read; the gym picked, else. */
  gym: GymOfMine | null | "failed";
  retry: () => void;
  choices: ReactNode;
  /** The foods of each meal on today's list; null until the list is read, and nothing is logged till then. */
  foodsToday: readonly (readonly string[])[] | null;
  todayFailed: boolean;
  retryToday: () => void;
  /** Another page asks for a week to open (the Dashboard's See meal plan). */
  openWeekAt: WeekAsk | null;
  onWeekOpened: () => void;
  /** As My plan's box: moves when setup answers change, and is told when they are answered from the ideas. */
  fresh: number;
  onAnswered: () => void;
}

/** A request from another page to open a week: the gym's, or the person's own when gymId is null. */
export interface WeekAsk { at: number; gymId: string | null }

/** The Food page's What to eat with the gym's plan picked. */
export function GymPlanBox({ gym, retry, choices, foodsToday, todayFailed, retryToday, openWeekAt, onWeekOpened, fresh, onAnswered }: GymPlanBoxProps) {
  // While the person looks at the app before setup (14d), a meal logged waits for setup, as on My plan.
  const look = useLookOpen();
  // Every action that logs or adds food asks how the person eats first while it is not given (14f, Kd's click-through:
  // "when tapping log meal it still logs without answering questions").
  const ask = useAskFirstContext();
  const askFood = ask?.asks;
  const { outbox } = useMealOutbox();
  const today = planDayOf(new Date());
  const [week, setWeek] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const loggingNow = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) {
      setSaid(null);
      setTrouble(null);
    }
  }, [focused]);
  const plan = gym !== null && gym !== "failed" ? gym.plan : null;
  // Only a request for this gym's week: Food's choice may still be the one before the Dashboard's pick.
  const gymId = gym !== null && gym !== "failed" ? gym.gymId : null;
  useEffect(() => {
    if (openWeekAt === null || gymId === null || openWeekAt.gymId !== gymId) return;
    if (plan !== null) setWeek(true);
    onWeekOpened();
  }, [openWeekAt, onWeekOpened, plan, gymId]);

  const log = async (meal: DietPlanMeal) => {
    if (look !== null) {
      look();
      return;
    }
    if (askFood?.("food", "Log meal", () => void log(meal)) === true) return;
    if (outbox === null || foodsToday === null || loggingNow.current) return;
    loggingNow.current = true;
    setLogging(true);
    setTrouble(null);
    const kept = await outbox.add(planMealAsMeal(meal, newGoalId(), new Date(), null));
    loggingNow.current = false;
    setLogging(false);
    if (kept) setSaid(`Logged to ${mealTypeName(meal.mealType)}.`);
    else {
      setSaid(null);
      setTrouble("Too many meals are waiting to send. Go online, then log this one.");
    }
  };
  const held = logging || outbox === null || foodsToday === null;
  const saidLine = said === null ? null : <Txt kind="small" colour="orange">{said}</Txt>;
  const troubleLine = trouble === null ? null : <Txt kind="small" colour="badText">{trouble}</Txt>;

  let body: ReactNode;
  if (gym === null) body = <SoftBar width="70%" />;
  else if (gym === "failed") {
    body = (
      <View style={styles.row}>
        <Txt kind="small" style={styles.grow}>
          Your gym’s meal plan couldn’t load.
        </Txt>
        <Button label="Try again" kind="link" say="Try your gym’s meal plan again" onPress={retry} />
      </View>
    );
  } else if (plan === null) body = <NoGymPlan gym={gym} />;
  else {
    const day = plan.days[today - 1];
    const meals = (day?.meals ?? []).map(gymMeal);
    const nextAt = loggedOfDay(meals, foodsToday ?? []).indexOf(false);
    const next = meals[nextAt];
    const seeWeek = <Button label="See the week" kind="link" compact onPress={() => { setSaid(null); setWeek(true); }} />;
    body = (
      <>
        <GymFrom gym={gym} plan={plan} />
        {saidLine}
        {troubleLine}
        {foodsToday === null ? (
          todayFailed ? (
            <View style={styles.row}>
              <Txt kind="small" style={styles.grow}>
                Your meals couldn’t load.
              </Txt>
              <Button label="Try again" kind="link" say="Try your meals again" onPress={retryToday} />
            </View>
          ) : (
            <SoftBar width="70%" />
          )
        ) : meals.length === 0 ? (
          // A day of the gym's plan with no meals: the app's ideas in its place, as on My plan and the Dashboard.
          <MealIdeas bare fresh={fresh} onAnswered={onAnswered} lead={{ words: GYM_NOTHING_TODAY, from: null, action: { label: "See the week", onPress: () => { setSaid(null); setWeek(true); } } }} />
        ) : next === undefined ? (
          <>
            <Txt kind="small">All of today’s meals are logged.</Txt>
            {seeWeek}
          </>
        ) : (
          <>
            <PlanMealCard meal={next} eyebrow={nextMealWords(next)} />
            <NotInDiet foods={next.outsideDiet} />
            <DietUnknown />
            <NotChecked foods={notCheckedFoods(next, plan.labelCaution)} gymName={gym.name} />
            <UnderLine under={day?.under} />
            <View style={styles.actions}>
              <Button label="Log meal" compact disabled={held} say={`Log ${ideaName(next)}`} onPress={() => { void log(next); }} />
              {seeWeek}
            </View>
          </>
        )}
        {/* A day with no meals has the ideas' own allergy lines: never the same lines twice (round one, L1). */}
        {meals.length === 0 ? null : <AllergyFoot lines={[plan.caution, plan.labelCaution]} />}
      </>
    );
  }

  return (
    <>
      <FoodBox choices={choices} testID="gym-plan-box">
        {body}
      </FoodBox>
      {plan === null || gym === null || gym === "failed" ? null : (
        <GymWeek
          // The week steps aside while the food box is open over it (14f review, L1).
          open={week && (ask?.opened ?? null) === null}
          gymName={gym.name}
          plan={plan}
          today={today}
          foodsToday={foodsToday}
          held={held}
          said={saidLine}
          trouble={troubleLine}
          onLog={(meal) => { void log(meal); }}
          onClose={() => { setWeek(false); setSaid(null); setTrouble(null); }}
        />
      )}
    </>
  );
}

/** The week as the gym wrote it, a day at a time, today first: Log meal on today's meals, nothing to change. */
function GymWeek({ open, gymName, plan, today, foodsToday, held, said, trouble, onLog, onClose }: {
  open: boolean;
  gymName: string;
  plan: MyGymMealPlan;
  today: number;
  foodsToday: readonly (readonly string[])[] | null;
  held: boolean;
  said: ReactNode;
  trouble: ReactNode;
  onLog: (meal: DietPlanMeal) => void;
  onClose: () => void;
}) {
  const { height } = useWindowDimensions();
  const [shownDay, setShownDay] = useState(today);
  useEffect(() => {
    if (open) setShownDay(today);
  }, [open, today]);
  const day = plan.days[shownDay - 1];
  const meals = (day?.meals ?? []).map(gymMeal);
  const logged = shownDay === today ? loggedOfDay(meals, foodsToday ?? []) : [];
  return (
    <Sheet open={open} title={`${gymName}’s meal plan`} onClose={onClose}>
      <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={styles.list}>
        <DietUnknown />
        <Txt kind="tiny" colour="textSoft">{writtenByLine(plan)}</Txt>
        <DayBar
          label={shownDay === today ? `Today · ${planDayName(shownDay)}` : planDayName(shownDay)}
          onBack={() => { setShownDay(stepDay(shownDay, -1)); }}
          onGo={() => { setShownDay(stepDay(shownDay, 1)); }}
        />
        {meals.length === 0 || day === undefined ? null : <Txt kind="small">{count(day.planned.kcal)} kcal planned</Txt>}
        <UnderLine under={day?.under} />
        {said}
        {trouble}
        {meals.length === 0 ? <Txt kind="small">Nothing planned for this day.</Txt> : null}
        {meals.map((meal, at) => (
          <View key={String(at)} style={styles.meal}>
            <MealThumb type={meal.mealType} />
            <View style={styles.mealRight}>
              <GymMealWords meal={meal} />
              <NotInDiet foods={meal.outsideDiet} />
              <NotChecked foods={notCheckedFoods(meal, plan.labelCaution)} gymName={gymName} />
              {shownDay !== today ? null : logged[at] === true ? (
                <View style={styles.actions}>
                  <LoggedPill />
                </View>
              ) : (
                <View style={styles.actions}>
                  <Button label="Log meal" kind="soft" compact disabled={held} say={`Log ${ideaName(meal)}`} onPress={() => { onLog(meal); }} />
                </View>
              )}
            </View>
          </View>
        ))}
        <Txt kind="tiny">{plan.caution}</Txt>
        {plan.labelCaution === null ? null : <Txt kind="tiny">{plan.labelCaution}</Txt>}
      </ScrollView>
    </Sheet>
  );
}

/** The day's one line where it holds less than the person may eat. */
/** The foods of a meal the person's diet doesn't eat: said, never taken out of the gym's plan. */
export function NotInDiet({ foods }: { foods: readonly string[] }) {
  if (foods.length === 0) return null;
  return <Notice>Not in your diet: {foods.join(", ")}.</Notice>;
}

/** The foods of a meal the app has no diet info for: said in a plain note, never a warning, and never taken
 *  out of the gym's plan. */
export function NotChecked({ foods, gymName }: { foods: readonly string[]; gymName: string }) {
  const words = notCheckedLine(foods, gymName);
  if (words === null) return null;
  return <Txt kind="small" colour="textSoft">{words}</Txt>;
}

export function UnderLine({ under }: { under: LowestKcal | null | undefined }) {
  const words = underLine(under ?? null);
  if (words === null) return null;
  return <Notice>{words}</Notice>;
}

/** Whose plan: the writer's initials, the plan's name, and who wrote it at which gym. */
export function GymFrom({ gym, plan }: { gym: GymOfMine; plan: Pick<MyGymMealPlan, "name" | "writtenBy"> }) {
  return (
    <FromRow
      cut
      badge={{ initials: initialsOf(plan.writtenBy ?? gym.name) }}
      title={plan.name}
      sub={plan.writtenBy === null ? gym.name : `By ${plan.writtenBy} · ${gym.name}`}
    />
  );
}

function GymMealWords({ meal }: { meal: DietPlanMeal }) {
  return (
    <View style={styles.words}>
      <Txt kind="strong">
        {mealTypeName(meal.mealType)} · {count(meal.totals.kcalPoint)} kcal
      </Txt>
      <Txt kind="small" colour="text">
        {foodsLine(meal)}
      </Txt>
      <Txt kind="tiny" style={styles.numbers}>
        {count(Math.round(meal.totals.proteinG))} g protein · {count(Math.round(meal.totals.carbsG))} g carbs · {count(Math.round(meal.totals.fatG))} g fat
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  start: { alignSelf: "flex-start" },
  sheet: { gap: 10 },
  actions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 },
  words: { gap: 3 },
  numbers: { fontFamily: fonts.semibold },
  list: { gap: 12, paddingBottom: 8 },
  meal: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colours.line },
  mealRight: { flex: 1, gap: 8 },
});
