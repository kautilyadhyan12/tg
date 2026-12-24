import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Image, Keyboard, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import {
  FOOD_ALLERGY_CAUTION,
  MEAL_MOST_FOODS,
  MORE_NUTRIENTS,
  foodSearchEachSchema,
  mealMeasuresResponseSchema,
  mealPreviewSchema,
  nutritionTargetsResponseSchema,
  recentFoodsEachSchema,
  type ChosenItem,
  type FoodDayTargets,
  type FoodMeasure,
  type FoodSearchItem,
  type MealEditItem,
  type DailyAmountsResponse,
  type MealItem,
  type MealPreview,
  type MealType,
  type OwnFoodItem,
  type NutritionTargetsResponse,
  type RecentFood,
  type SetupScreenId,
  type WaitingChange,
  missingText,
} from "@app/shared";
import { Across } from "../look/Across";
import { Button } from "../look/Button";
import { Card } from "../look/Card";
import { Chip } from "../look/Chip";
import { colours, orangeGradient, shadows, sizes } from "../look/colours";
import { Field } from "../look/Field";
import { Icon } from "../look/Icon";
import { Page } from "../look/Page";
import { pictures } from "../look/pictures";
import { Sheet } from "../look/Sheet";
import { fonts, Txt } from "../look/Txt";
import { SoftBar } from "../look/Waiting";
import { useSession } from "../session/SessionProvider";
import { NOT_KNOWN, count } from "./dashboard/words";
import { Kcal, MealCards } from "./food/MealNumbers";
import { useRead } from "./dashboard/useRead";
import { dayRows, useDayMeals } from "./food/dayRows";
import { WhatToEatNext } from "./food/MealPlan";
import type { WeekAsk } from "./food/GymMealPlan";
import { useSetupFirst } from "./setupFirst";
import { AnswersLine, useAskFirst, useAskFirstContext } from "./askFirst";
import { foodsOfRow } from "./food/planRules";
import {
  MEAL_TYPES,
  TARGETS_READ,
  aboutKcal,
  daySums,
  creditOf,
  dayWords,
  hasEstimate,
  itemMark,
  kcalWords,
  leftWords,
  mealNumbers,
  mealTypeName,
  monthWeeks,
  monthWords,
  noCutWords,
  uncountedWords,
  unshownWords,
  notCountedWords,
  sameDay,
  sectionOf,
  startOfDay,
  type Sums,
} from "./food/day";
import { AmountPicker, DishesOnMeal, dishByName, pickedDish, useDishes } from "./food/AmountPicker";
import { useMealOutbox } from "./food/MealOutbox";
import { MealPhoto } from "./food/MealPhoto";
import { useKeptSheet } from "./food/PhotoSheetStore";
import { holdWords } from "./food/numbers";
import { basketName, basketNumbers, foodsWords, withBasketFood, type BasketFood, type BasketPick, type PlanMealTarget } from "./food/basket";
import { OwnFood } from "./food/OwnFood";
import { sharedDishOfItems, wholeDishEdits, wholeDishOffEdits } from "./food/dishShares";
import { WholeDish, type DishPicked } from "./food/WholeDish";
import { OwnNumbers } from "./food/OwnNumbers";
import {
  FILL_CHOICES,
  amountRefusal,
  chosenItem,
  dishMeasure,
  formatAmount,
  OVER_THE_MOST_WORDS,
  loggedAmount,
  overTheMost,
  parseAmount,
  startWords,
  startingAmount,
  underAGram,
  type Amount,
} from "./food/measures";
import {
  amountOf,
  clockWords,
  foodLines,
  foodNames,
  foodTitle,
  foodsHeld,
  measuresWithoutServer,
  phoneRows,
  steppedTime,
  totalsWithout,
  typedAmount,
  withAmount,
  without,
  type Row,
} from "./food/rows";
import { newGoalId } from "./goals/words";
import { FiguresLink, Nutrients, useDailyAmounts } from "./food/MoreFigures";
import { ExampleMealPlan } from "./pro/proExamples";
import { GROUND, ProTeaser, useProNow } from "./pro/ProTeaser";
import { PastDaysNote, dayStand, usePastFrom } from "./pro/PastDays";
import { FoodWeek, useFoodWeek } from "./food/FoodWeek";
import { localDayKey, weekBars, type TodayHere } from "./food/weekRules";
import { FoodTop } from "./food/FoodTop";
import { FoodBox, MEAL_PICTURES } from "./food/MealCard";
import { MacroPlate } from "./food/MacroPlate";
import { DayPlate, DayPlates } from "./food/DayPlates";
import { PackWords } from "./food/PackWords";
import { Credits, SOURCE_WORDS, SourceLine } from "./food/SourceLine";
import { Setup, accountUnits } from "./setup/Setup";
import { mealToShare, type MealShared } from "./share/mealCard";
import { SharePage } from "./share/SharePage";
import { SharePill } from "./share/SharePill";

// The Food tab (ROADMAP Stage 5 items 32b-i and 32b-ii-a; drawn again in 32c-i, Kd's drawing of 2026-11-14:
// his floating bowl at the top, the week's days as plates, the day's macros on a plate, and three tabs, Meals,
// What to eat and Week): the day's macros against the person's daily numbers, the day's four meals, a food added by search and measure or from the person's recent foods,
// a meal changed or removed. Every number is the server's. A meal logged, and a change to one, is kept
// on the phone until the server has it (food/outbox.ts).

const NO_CONNECTION = "No connection. Try again.";
const MEAL_CHANGED_WORDS = "This meal was changed on another device. Close it and open it again.";


export function FoodScreen() {
  // While the person looks at the app before setup (14d), a meal logged or numbers set wait for setup.
  const first = useSetupFirst();
  // What to eat's plan and ideas are KWAZO Pro's (21e-iii): a free person sees a look of them under KWAZO Pro.
  const pro = useProNow();
  // Scan food, Search and a meal added ask how the person eats first, while it is not given (14f).
  const askFirst = useAskFirst();
  const askedFood = useAskFirstContext()?.version ?? 0;
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const { outbox, view } = useMealOutbox();
  const { read, again } = useDayMeals(day);
  const targets = useRead(TARGETS_READ, nutritionTargetsResponseSchema);
  const { daily, again: dailyAgain } = useDailyAmounts();
  const [dayFigures, setDayFigures] = useState(false);
  // The rings as the server answered a save of the daily numbers, until a read begun after the save
  // comes back: from then the reads are drawn, whatever they say (32b-ii-b's review, H2).
  const [justSaved, setJustSaved] = useState<NutritionTargetsResponse | null>(null);
  const savedAfter = useRef(0);
  const [numbers, setNumbers] = useState(false);
  // What a save of the numbers did, said on the card while the numbers drawn are still the ones saved.
  const [numbersSaid, setNumbersSaid] = useState<{ words: string; source: NutritionTargetsResponse["source"] } | null>(null);
  const readTargets = targets.read;
  useEffect(() => {
    if (justSaved !== null && targets.shownFrom > savedAfter.current) setJustSaved(null);
  }, [targets.shownFrom, justSaved]);
  const shownTargets: typeof readTargets = justSaved === null ? readTargets : { kind: "ok", data: justSaved };
  const [adding, setAdding] = useState<MealType | null>(null);
  const [open, setOpen] = useState<Row | null>(null);
  // `meal`: the meal the line says was added, whose Share ends the line once the account holds it (39c).
  const [said, setSaid] = useState<{ section: MealType; words: string; meal?: string } | null>(null);
  // The meal on the Share page (39c), as its box shows it.
  const [sharing, setSharing] = useState<MealShared | null>(null);
  const { state } = useSession();
  const units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  const [setupAt, setSetupAt] = useState<SetupScreenId | "where" | null>(null);
  const [picking, setPicking] = useState(false);
  // Moves when setup answers change: the two food boxes hang on them.
  const [answers, setAnswers] = useState(0);
  // Moves with the answers and with a save of the daily numbers: the week reads its targets again.
  const [weekFresh, setWeekFresh] = useState(0);
  const answered = () => {
    targets.again();
    dailyAgain();
    setAnswers((n) => n + 1);
    setWeekFresh((n) => n + 1);
  };
  // A meal from a photo (33b-i): the camera, and the photo meal kept until it is saved.
  const kept = useKeptSheet();
  const [photoOpen, setPhotoOpen] = useState(false);
  // Opened from "Scan a barcode" beside a photo meal kept: the camera, with that meal left as it is.
  const [barcodeFirst, setBarcodeFirst] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const photoKept = kept.sheet !== null && kept.sheet !== undefined;
  const today = sameDay(day, new Date());
  // A day before the plan's last days (21e-iv-a: the free plan's 7): the server sends none of its meals, so the page says
  // that in place of the day's macros and meals, never an empty day as if nothing had been eaten. A day whose first hours
  // are older (`cut`: the server counts days in another zone) keeps what it has, and says so under its macros.
  const stand = dayStand(day, usePastFrom());
  const beyond = stand === "before";
  // The day the page last knew as today. Left open past midnight, a page still on that day moves to the
  // new today when the app comes back or the tab is opened again (food hunt B3); another day stays.
  const knownToday = useRef(startOfDay(new Date()).getTime());
  const catchUpToday = useCallback(() => {
    const now = startOfDay(new Date()).getTime();
    const was = knownToday.current;
    if (now === was) return;
    knownToday.current = now;
    setDay((shown) => (shown.getTime() === was ? new Date(now) : shown));
  }, []);
  useFocusEffect(catchUpToday);
  useEffect(() => {
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") catchUpToday();
    });
    return () => {
      heard.remove();
    };
  }, [catchUpToday]);
  // Meals, What to eat or Week (32c-i): one at a time under the day's plate, so the page is short.
  const [tab, setTab] = useState<FoodTab>("meals");
  // A meal shows two of its foods, and See all opens the rest; opening another closes it (Kd, 2026-11-14).
  const [allOf, setAllOf] = useState<MealType | null>(null);
  // More ideas on the Dashboard opens this page's box, so the page goes to today.
  const asked = useRoute().params;
  const toToday = typeof asked === "object" && "today" in asked ? asked.today : null;
  // The Dashboard's See meal plan opens the week itself.
  const askedWeek = typeof asked === "object" && "week" in asked && typeof asked.week === "number" ? asked.week : null;
  // Opened once: coming back to today later never opens it again.
  const askedWeekGym = typeof asked === "object" && "weekGym" in asked && typeof asked.weekGym === "string" ? asked.weekGym : null;
  const [toWeek, setToWeek] = useState<WeekAsk | null>(null);
  const weekSeen = useRef<number | null>(null);
  useEffect(() => {
    if (askedWeek === null || askedWeek === weekSeen.current) return;
    weekSeen.current = askedWeek;
    setToWeek({ at: askedWeek, gymId: askedWeekGym });
    setDay(startOfDay(new Date()));
    setTab("eat");
  }, [askedWeek, askedWeekGym]);
  useEffect(() => {
    if (toToday === null) return;
    setDay(startOfDay(new Date()));
    setTab("eat");
  }, [toToday]);
  const scroller = useRef<ScrollView | null>(null);
  // The Dashboard's Log meal opens this page at What to eat, where the meal is logged (Kd,
  // 2026-11-02). The page keeps the box in view as the boxes above it load, until the person scrolls.
  const askedNext = typeof asked === "object" && "next" in asked && typeof asked.next === "number" ? asked.next : null;
  const nextSeen = useRef<number | null>(null);
  const [toNext, setToNext] = useState(false);
  useEffect(() => {
    if (askedNext === null || askedNext === nextSeen.current) return;
    nextSeen.current = askedNext;
    setDay(startOfDay(new Date()));
    setTab("eat");
    setToNext(true);
  }, [askedNext]);
  // The Dashboard's plate opens today's own meals, from the page's top (43h), and ends Log meal's keeping of its box in view.
  const askedMeals = typeof asked === "object" && "meals" in asked && typeof asked.meals === "number" ? asked.meals : null;
  useEffect(() => {
    if (askedMeals === null) return;
    setDay(startOfDay(new Date()));
    setTab("meals");
    setToNext(false);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [askedMeals]);
  // Where the box sits: under the page's picture and the gap below it, at its own place among the boxes.
  // It stops below the phone's clock bar, which the page runs under.
  const topHeight = useRef<number | null>(null);
  const nextAt = useRef<number | null>(null);
  const clockBar = useSafeAreaInsets().top;
  const showNext = useCallback(() => {
    if (topHeight.current === null || nextAt.current === null) return;
    scroller.current?.scrollTo({ y: Math.max(0, topHeight.current + sizes.gap + nextAt.current - sizes.edge - clockBar), animated: true });
  }, [clockBar]);
  useEffect(() => {
    if (toNext) showNext();
  }, [toNext, showNext]);

  const rows = dayRows(read, view, day);
  // Today as the plate shows it: the week's bars draw today from it where the server has not caught up.
  const here: TodayHere | null =
    today && rows !== null && rows.every((r) => r.totals !== null)
      ? { day: localDayKey(day), sums: daySums(rows), meals: rows.length, about: rows.some((r) => hasEstimate(r.items)) }
      : null;
  const week = useFoodWeek({ fresh: weekFresh, sent: view.sent, today: localDayKey(new Date()) });
  const dayBars = new Map(week.read.kind === "ok" ? weekBars(week.read.data, "kcal", here).map((b) => [b.day, b] as const) : []);
  // A past day's plate is measured by the target kept that day, where the week's read holds it (B8).
  const pastGoal = today || week.read.kind !== "ok" ? null : (week.read.data.days.find((d) => d.day === localDayKey(day) && d.targetsOfTheDay)?.targets ?? null);
  // The meal open in its box, as the day now reads it: a change saved there shows at once.
  const openRow = open === null ? null : (rows?.find((r) => r.id === open.id) ?? open);

  // With no read of the day, the meals of it this phone holds (B2).
  const onPhone = rows === null ? phoneRows(view, day) : [];
  // The meal just added, once it can be shared: Share ends the line that says it was added.
  // With no read of the day, among the meals this phone holds, as the section's rows are (round one, L1).
  const addedRow = said?.meal === undefined ? null : ((rows ?? onPhone).find((r) => r.id === said.meal) ?? null);
  const added = addedRow === null ? null : mealToShare(addedRow);
  const section = (type: MealType, list: Row[]) => (
    <Section
      key={type}
      type={type}
      rows={list}
      canAdd={today}
      all={allOf === type}
      onAll={(on) => { setAllOf(on ? type : null); }}
      said={said?.section === type ? said.words : null}
      share={said?.section === type && added !== null && addedRow !== null ? { say: `Share ${addedRow.name}`, onPress: () => { setSharing(added); } } : null}
      onAdd={askFirst("food", "Continue", () => {
        setSaid(null);
        setAdding(type);
      })}
      onOpen={(row) => {
        setSaid(null);
        setOpen(row);
      }}
    />
  );

  const goTo = (next: Date) => {
    setSaid(null);
    setDay(startOfDay(next));
  };
  // A meal logged now lands today: the day goes there, and says so in the meal it went to.
  const loggedNow = (type: MealType, name: string, meal: string) => {
    goTo(new Date());
    setTab("meals");
    setSaid({ section: type, words: `${name} added.`, meal });
    setAllOf(type);
  };

  return (
    <Page
      scroller={scroller}
      onDrag={() => {
        setToNext(false);
      }}
      top={
        <View
          onLayout={(e) => {
            topHeight.current = e.nativeEvent.layout.height;
            if (toNext) showNext();
          }}
        >
          <FoodTop
            eyebrow="Nutrition"
            title="Fuel Your Training"
            foot={
              <View style={styles.topButtons}>
                <Button label={photoKept ? "Finish photo meal" : "Scan food"} icon="camera" raised onPress={askFirst("food", photoKept ? "Finish photo meal" : "Scan food", () => { setSaid(null); setBarcodeFirst(false); setPhotoOpen(true); })} />
                {/* Beside the scan (32c-i): the Add box for the meal that fits the hour, as the scan's own Search food instead opens. */}
                <Button
                  label="Search"
                  icon="search"
                  kind="link"
                  onPress={askFirst("food", "Search", () => {
                    setSaid(null);
                    goTo(new Date());
                    setTab("meals");
                    setAdding(sectionOf({ mealType: null, takenAt: new Date().toISOString() }));
                  })}
                />
              </View>
            }
          />
        </View>
      }
    >
      {photoKept ? (
        // Finish is the picture's own button above; this says why, and offers the other way out.
        <Card style={[styles.lineCard, styles.kept]}>
          <View style={styles.lineSign}>
            <Icon name="camera" size={18} colour="orange" />
          </View>
          <View style={styles.grow}>
            <Txt kind="small" colour="text" style={styles.lineWords}>
              Your photo meal isn’t saved yet.
            </Txt>
            <View style={styles.lineButtons}>
              <Button label="Scan a barcode" kind="link" onPress={askFirst("food", "Scan a barcode", () => { setSaid(null); setBarcodeFirst(true); setPhotoOpen(true); })} />
              <Button label="Discard" kind="quiet" onPress={() => { setDiscarding(true); }} />
            </View>
          </View>
        </Card>
      ) : null}
      {view.refused.map((r) => (
        <Card key={r.id} style={styles.refused}>
          <Icon name="warn" size={18} colour="badText" />
          <Txt kind="small" colour="text" style={styles.grow}>
            {r.name} wasn’t saved. {r.message}
          </Txt>
          <Button label="OK" kind="link" onPress={() => { outbox?.forget(r.id); }} />
        </Card>
      ))}
      <DayPlates day={day} bars={dayBars} onGo={goTo} onPick={() => { setPicking(true); }} />
      {beyond ? <PastDaysNote things="meals" /> : null}
      {beyond ? null : <Macros
        title={today ? "Today’s Macros" : `Macros · ${dayWords(day, new Date())}`}
        today={today}
        dayGoal={pastGoal}
        targets={shownTargets}
        retry={targets.again}
        said={numbersSaid !== null && shownTargets.kind === "ok" && shownTargets.data.source === numbersSaid.source ? numbersSaid.words : null}
        onChange={first(() => {
          setNumbersSaid(null);
          setNumbers(true);
        })}
        eaten={rows === null || rows.some((r) => r.totals === null) ? null : daySums(rows)}
        uncounted={rows === null ? 0 : rows.filter((r) => r.totals === null).length}
        unshown={read.kind === "ok" ? read.unreadable + (today ? read.undated : 0) : 0}
        about={rows !== null && rows.some((r) => hasEstimate(r.items))}
        onSetup={setSetupAt}
        foot={rows === null || rows.length === 0 ? null : <NutrientsLine onPress={() => { setDayFigures(true); }} />}
      />}
      {stand === "cut" ? <PastDaysNote things="meals" /> : null}
      <Sheet open={dayFigures && rows !== null} title={`Nutrients · ${dayWords(day, new Date())}`} onClose={() => { setDayFigures(false); }}>
        <Nutrients
          items={(rows ?? []).flatMap((r) => r.items ?? [])}
          daily={daily}
          partial={(rows ?? []).some((r) => r.items === null) || (read.kind === "ok" && (read.cut || read.unreadable > 0))}
          partialWords={
            (rows ?? []).some((r) => r.items === null)
              ? "* A meal waiting to send isn’t counted yet."
              : read.kind === "ok" && read.cut
                ? "* Meals this far back couldn’t all be read."
                : read.kind === "ok" && read.unreadable > 0
                  ? `* ${notCountedWords(read.unreadable)}`
                  : null
          }
        />
      </Sheet>
      <View
        style={styles.tabbed}
        onLayout={(e) => {
          nextAt.current = e.nativeEvent.layout.y;
          if (toNext) showNext();
        }}
      >
        <FoodTabs tab={tab} onTab={(t) => { setToNext(false); setTab(t); }} />
        {tab === "meals" && !beyond ? (
          rows === null ? (
            read.kind === "failed" ? (
              <>
                {/* What this phone holds of the day, above the line: a meal just logged is never unseen. */}
                {MEAL_TYPES.filter(({ type }) => onPhone.some((r) => r.section === type) || said?.section === type).map(({ type }) =>
                  section(type, onPhone.filter((r) => r.section === type)),
                )}
                <Card style={styles.row}>
                  <Icon name="wifioff" size={18} colour="textSoft" />
                  <Txt kind="small" style={styles.grow}>
                    {onPhone.length === 0 ? "Your meals couldn’t load." : "Your other meals couldn’t load."}
                  </Txt>
                  <Button label="Try again" kind="link" onPress={again} />
                </Card>
              </>
            ) : (
              <SoftBar width="70%" />
            )
          ) : (
            <>
              {/* Two a row on a tablet (21h-iii-a). */}
              <Across least={440} most={2}>
                {MEAL_TYPES.map(({ type }) => section(type, rows.filter((r) => r.section === type)))}
              </Across>
              {read.kind === "ok" && read.cut ? <Txt kind="small">Meals this far back couldn’t all be read.</Txt> : null}
              {read.kind === "ok" && read.unreadable > 0 ? <Txt kind="small">{unshownWords(read.unreadable)}</Txt> : null}
            </>
          )
        ) : null}
        {today && pro === "loading" ? (
          tab === "eat" ? <SoftBar width="70%" /> : null
        ) : today && pro === "free" ? (
          tab === "eat" ? (
            <FoodBox choices={null} testID="what-to-eat-pro">
              <ProTeaser place="eat" ground={GROUND.raised} inset={14}>
                <ExampleMealPlan />
              </ProTeaser>
            </FoodBox>
          ) : null
        ) : today ? (
          <View style={tab === "eat" ? null : styles.hidden}>
            <AnswersLine kind="food" />
            <WhatToEatNext
              pickFoods={(plan, onClose) => <AddFood type={plan.mealType} plan={plan} onClose={onClose} onAdded={onClose} />}
              foodsToday={rows === null ? null : rows.map((r) => foodsOfRow(r, view.waiting))}
              todayFailed={read.kind === "failed"}
              retryToday={again}
              openWeekAt={toWeek}
              onWeekOpened={() => {
                setToWeek(null);
              }}
              fresh={answers + askedFood}
              onAnswered={answered}
            />
          </View>
        ) : tab === "eat" ? (
          // What to eat is about today's meals: from another day, one press goes back to today.
          <Card style={styles.row}>
            <Txt kind="small" style={styles.grow}>
              What to eat is for today.
            </Txt>
            <Button label="Go to today" kind="link" onPress={() => { goTo(new Date()); }} />
          </Card>
        ) : null}
        {tab === "week" ? (
          <FoodWeek
            week={week}
            here={here}
            sent={view.sent}
            fresh={weekFresh}
            today={localDayKey(new Date())}
            noteAbove={stand !== "shown"}
            // Where the chart sends somebody with no daily numbers: the target weight when it is on the wrong side.
            onSetup={() => { setSetupAt(shownTargets.kind === "ok" && shownTargets.data.targetWrongSide ? "target" : "where"); }}
          />
        ) : null}
      </View>
      {/* Where the day's numbers come from, whichever tab is shown. */}
      {rows === null ? null : <Credits onOpen={() => { scroller.current?.scrollToEnd({ animated: true }); }} sources={new Set(rows.flatMap((r) => (r.items ?? []).map((i) => creditOf(i.nutritionSource, i.canonical))))} />}
      <MealPhoto
        open={photoOpen}
        barcode={barcodeFirst}
        kept={kept}
        onClose={() => { setPhotoOpen(false); }}
        onSaved={(type, name, meal) => {
          setPhotoOpen(false);
          loggedNow(type, name, meal);
        }}
        onSearch={() => {
          setPhotoOpen(false);
          goTo(new Date());
          setTab("meals");
          setAdding(sectionOf({ mealType: null, takenAt: new Date().toISOString() }));
        }}
      />
      <Sheet open={discarding} title="Discard your photo meal?" onClose={() => { setDiscarding(false); }}>
        <Txt kind="small">Its foods aren’t saved, and the scan it used isn’t given back.</Txt>
        <Button
          label="Discard"
          kind="danger"
          wide
          onPress={() => {
            setDiscarding(false);
            kept.forget();
          }}
        />
        <Button label="Keep it" kind="quiet" wide onPress={() => { setDiscarding(false); }} />
      </Sheet>
      <AddFood
        type={adding}
        onClose={() => { setAdding(null); }}
        onAdded={(type, name, meal) => {
          setAdding(null);
          setSaid({ section: type, words: `${name} added.`, meal });
          // What was just added is in view, however many the meal holds.
          setAllOf(type);
        }}
      />
      <MealSheet
        daily={daily}
        unsaved={view.unsaved}
        row={openRow}
        onClose={() => { setOpen(null); }}
        onRemove={(row) => {
          setOpen(null);
          void outbox?.remove(row.id);
          setSaid({ section: row.section, words: `${row.name} removed.` });
        }}
        onChanged={(section, words) => {
          setOpen(null);
          setSaid({ section, words });
        }}
        onShare={setSharing}
      />
      {/* Over the meal's box, which is still open under it when the Share page closes. */}
      <SharePage what={sharing === null ? null : { kind: "meal", id: sharing.id, meal: sharing }} units={units} onClose={() => { setSharing(null); }} />
      <MonthPick
        open={picking}
        day={day}
        onClose={() => { setPicking(false); }}
        onPick={(picked) => {
          setPicking(false);
          goTo(picked);
        }}
      />
      {shownTargets.kind === "ok" ? (
        <OwnNumbers
          open={numbers}
          targets={shownTargets.data}
          onClose={() => { setNumbers(false); }}
          onSaved={(answer) => {
            setNumbers(false);
            savedAfter.current = targets.begun();
            setJustSaved(answer);
            setWeekFresh((n) => n + 1);
            setNumbersSaid({ words: answer.source === "own" ? "Now using your own numbers." : "Now using the app’s plan.", source: answer.source });
            targets.again();
          }}
        />
      ) : null}
      <Setup
        open={setupAt !== null}
        at={setupAt === "where" ? null : setupAt}
        onClose={() => {
          setSetupAt(null);
          setJustSaved(null);
          answered();
        }}
        onSettled={answered}
      />
    </Page>
  );
}

interface MacrosProps {
  title: string;
  today: boolean;
  /** A past day's own target, kept that day, where the week's read holds it: its plate is measured by
   *  it, as its small plate above is (food hunt B8). Null for today's. */
  dayGoal: FoodDayTargets | null;
  targets: ReturnType<typeof useRead<NutritionTargetsResponse>>["read"];
  retry: () => void;
  /** Null when a meal on the day has no numbers yet (`uncounted`). */
  eaten: Sums | null;
  /** Meals logged with no signal before the server priced them: their numbers come once sent. */
  uncounted: number;
  /** The day's meals this app version cannot read: not in `eaten`, and said under the plate. */
  unshown: number;
  /** A food on the day holds the scan's estimate: what is left is "about". */
  about: boolean;
  onSetup: (at: SetupScreenId | "where") => void;
  /** What a save of the daily numbers did, said on the card. */
  said: string | null;
  /** Opens the daily numbers: the app's plan or the person's own. */
  onChange: () => void;
  /** Under the plate: the day's Nutrients, once it has a meal. */
  foot: ReactNode;
}

/** The day's plate against the person's daily numbers (32c-i: a plate, not four rings), what is left of
 *  them today, and why the calories hold no cut where the plan holds none. With no daily numbers it says
 *  which answer is missing and opens setup on it. */
function Macros({ title, today, dayGoal, targets, retry, eaten, uncounted, unshown, about, onSetup, said, onChange, foot }: MacrosProps) {
  const left = (target: number, had: number, unit: "kcal" | "g") => `${about ? "about " : ""}${leftWords(target, had, unit)}`;
  const heading = (
    <View style={styles.titleRow}>
      <Icon name="target" size={16} colour="orange" />
      <Txt kind="h3">{title}</Txt>
    </View>
  );
  if (targets.kind !== "ok") {
    return (
      <Card raised style={styles.macros}>
        {heading}
        {targets.kind === "failed" ? (
          <View style={styles.row}>
            <Txt kind="small" style={styles.grow}>
              Your daily numbers couldn’t load. Your meals are kept.
            </Txt>
            <Button label="Try again" kind="link" onPress={retry} />
          </View>
        ) : (
          <SoftBar width="70%" />
        )}
        {foot === null ? null : <View style={styles.plateFoot}>{foot}</View>}
      </Card>
    );
  }
  const t = targets.data;
  if (t.targets === null) {
    const words = t.targetWrongSide
      ? "Time to set a new target weight. Pick one to see your daily calories and macros."
      : t.missing.length > 0
        ? `To see your daily calories and macros, answer ${missingText(t.missing)}.`
        : "Finish setting up to see your daily calories and macros.";
    return (
      <Card raised style={styles.macros}>
        {heading}
        <View style={styles.row}>
          <View style={styles.targetRing}>
            <Icon name="target" size={22} colour="orange" />
          </View>
          <Txt kind="small" style={styles.grow}>
            {words}
          </Txt>
        </View>
        <Button
          label={t.targetWrongSide ? "Pick a new target" : "Answer now"}
          kind="soft"
          small
          onPress={() => { onSetup(t.targetWrongSide ? "target" : "where"); }}
          style={styles.start}
        />
        {foot === null ? null : <View style={styles.plateFoot}>{foot}</View>}
      </Card>
    );
  }
  const goal = dayGoal ?? t.targets;
  const noCut = noCutWords(t);
  const hold = holdWords(t.ownHeld);
  return (
    <Card raised style={styles.macros}>
      <View style={styles.row}>
        <View style={[styles.titleRow, styles.grow]}>
          <Icon name="target" size={16} colour="orange" />
          <Txt kind="h3">{title}</Txt>
        </View>
        <Button label="Change" kind="link" say="Change your daily numbers" onPress={onChange} />
      </View>
      <MacroPlate
        goal={goal}
        eaten={eaten}
        left={today && eaten !== null ? (key) => left(goal[key], eaten[key], "g") : null}
      />
      <View style={styles.left}>
        <Txt kind="small">of {count(goal.kcal)} kcal</Txt>
        {today && eaten !== null ? (
          <View style={styles.leftWords} accessible accessibilityLabel={`Remaining today, ${left(goal.kcal, eaten.kcal, "kcal")}`}>
            <Txt kind="tiny" style={styles.label}>
              Remaining today
            </Txt>
            <View style={styles.leftPill}>
              <Txt kind="small" colour="orangeLight">
                {left(goal.kcal, eaten.kcal, "kcal")}
              </Txt>
            </View>
          </View>
        ) : null}
      </View>
      {uncounted > 0 ? (
        <Txt kind="small">
          {uncountedWords(uncounted)}
        </Txt>
      ) : null}
      {unshown > 0 ? <Txt kind="small">{notCountedWords(unshown)}</Txt> : null}
      {t.source === "own" && said === null ? <Txt kind="tiny">These are your own daily numbers.</Txt> : null}
      {hold === null ? null : (
        <Txt kind="small" colour="gold">
          {hold}
        </Txt>
      )}
      {said === null ? null : (
        <View style={styles.row}>
          <Icon name="check" size={14} colour="goodText" />
          <Txt kind="small" colour="goodText" style={styles.grow}>
            {said}
          </Txt>
        </View>
      )}
      {noCut === null ? null : (
        <View style={styles.row}>
          <Icon name="shield" size={14} colour="gold" />
          <Txt kind="small" colour="gold" style={styles.grow}>
            {noCut}
          </Txt>
        </View>
      )}
      {foot === null ? null : <View style={styles.plateFoot}>{foot}</View>}
    </Card>
  );
}

/** Under the plate (32c-i, as drawn): the ten figures the day's Nutrients holds, and the link to them. */
function NutrientsLine({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Nutrients" onPress={onPress} style={({ pressed }) => [styles.nutrients, pressed ? styles.pressed : null]}>
      <Txt kind="tiny" style={styles.grow}>
        Fibre, sugar, sodium and {String(MORE_NUTRIENTS.length - 3)} more
      </Txt>
      <Txt kind="small" colour="orange" style={styles.nutrientsLink}>
        Nutrients
      </Txt>
      <Icon name="go" size={14} colour="orange" />
    </Pressable>
  );
}

type FoodTab = "meals" | "eat" | "week";
const FOOD_TABS: readonly { key: FoodTab; label: string }[] = [
  { key: "meals", label: "Meals" },
  { key: "eat", label: "What to eat" },
  { key: "week", label: "Week" },
];

/** Meals, What to eat and Week under the day's plate, as Progress's tabs (32c-i). */
function FoodTabs({ tab, onTab }: { tab: FoodTab; onTab: (tab: FoodTab) => void }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {FOOD_TABS.map((t) => (
        <Pressable
          key={t.key}
          accessibilityRole="tab"
          accessibilityLabel={t.label}
          accessibilityState={{ selected: tab === t.key }}
          onPress={() => { onTab(t.key); }}
          style={[styles.tab, tab === t.key ? styles.tabOn : null]}
        >
          <Txt kind="small" colour={tab === t.key ? "onOrange" : "textSoft"} numberOfLines={1} fit style={styles.tabWords}>
            {t.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

interface SectionProps {
  type: MealType;
  rows: Row[];
  canAdd: boolean;
  /** Every food shown, or the first `SHOWN_FOODS` and See all. */
  all: boolean;
  onAll: (on: boolean) => void;
  said: string | null;
  /** Share at the end of the line that says a meal was added, once the account holds it (39c). */
  share: { say: string; onPress: () => void } | null;
  onAdd: () => void;
  onOpen: (row: Row) => void;
}

const SHOWN_FOODS = 2;

function Section({ type, rows, canAdd, all, onAll, said, share, onAdd, onOpen }: SectionProps) {
  const name = mealTypeName(type);
  const sums = daySums(rows);
  const unknown = rows.some((r) => r.totals === null);
  return (
    <Card raised style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.mealPicture}>
          <Image source={pictures[MEAL_PICTURES[type]]} resizeMode="cover" style={styles.fill} accessible={false} />
        </View>
        <View style={styles.grow}>
          <Txt kind="h3">{name}</Txt>
          <Txt kind="tiny">
            {rows.length === 1 ? "1 meal" : `${count(rows.length)} meals`} · {unknown ? NOT_KNOWN : aboutKcal(sums.kcal, rows.some((r) => hasEstimate(r.items)))}
          </Txt>
        </View>
        {canAdd ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Add to ${name}`} onPress={onAdd} style={styles.add}>
            <Icon name="plus" size={18} colour="orange" />
          </Pressable>
        ) : null}
      </View>
      {said === null ? null : (
        <View style={styles.said}>
          <Icon name="check" size={14} colour="goodText" />
          <Txt kind="small" colour="goodText" style={styles.grow}>
            {said}
          </Txt>
          {share === null ? null : <SharePill compact say={share.say} onPress={share.onPress} />}
        </View>
      )}
      {rows.length === 0 ? (
        <Txt kind="small" style={styles.empty}>
          No {name.toLowerCase()} logged yet.
        </Txt>
      ) : (
        (all ? rows : rows.filter((r, i) => i < SHOWN_FOODS || r.waiting)).map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            accessibilityLabel={`${row.name}, ${row.totals === null ? "calories not known yet" : aboutKcal(row.totals.kcalPoint, hasEstimate(row.items))}${row.waiting ? ", waiting to send" : ""}`}
            onPress={() => { onOpen(row); }}
            style={({ pressed }) => [styles.meal, pressed ? styles.pressed : null]}
          >
            <View style={styles.grow}>
              <Txt kind="strong" numberOfLines={2}>
                {row.name}
              </Txt>
              <Txt kind="tiny">{row.waiting ? "Waiting to send" : amountLine(row.items)}</Txt>
            </View>
            <Txt kind="small" colour="text">
              {row.totals === null ? NOT_KNOWN : aboutKcal(row.totals.kcalPoint, hasEstimate(row.items))}
            </Txt>
            <Icon name="go" size={16} colour="textFaint" />
          </Pressable>
        ))
      )}
      {/* Only where a food is hidden, or all are open to close again. */}
      {(all ? rows.length > SHOWN_FOODS : rows.some((r, i) => i >= SHOWN_FOODS && !r.waiting)) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={all ? `Show less of ${name}` : `See all ${String(rows.length)} in ${name}`}
          onPress={() => { onAll(!all); }}
          style={({ pressed }) => [styles.seeAll, pressed ? styles.pressed : null]}
        >
          <Txt kind="small" colour="orange" style={styles.nutrientsLink}>
            {all ? "Show less" : `See all (${String(rows.length)})`}
          </Txt>
          <Icon name={all ? "up" : "down"} size={14} colour="orange" />
        </Pressable>
      ) : null}
    </Card>
  );
}

function amountLine(items: MealItem[] | null): string {
  if (items === null || items.length === 0) return "";
  const [only] = items;
  return items.length === 1 && only !== undefined ? loggedAmount(only) + itemMark(only) : `${count(items.length)} foods`;
}

type Mode = { kind: "foods" } | { kind: "figures" } | { kind: "remove" } | { kind: "details" } | { kind: "food"; at: number } | { kind: "removeFood"; at: number };

const HELD_WORDS = {
  not_sent: "You can change its foods once it’s sent.",
  change_waiting: "Your last change to its foods is waiting to send. You can change them again once it’s sent.",
} as const;

/** A meal's foods, each changed by its amount or removed; its name, meal and time; and Remove meal.
 *  Each removal asks first. A change is kept on the phone and sent as a meal is (food/outbox.ts). */
/** Each meal's foods as they were before its one dish, by meal, so undoing it puts them back after
 *  the box has closed; while the app is open. */
const beforeDish = new Map<string, readonly MealItem[]>();

function MealSheet({
  daily,
  row,
  unsaved,
  onClose,
  onRemove,
  onChanged,
  onShare,
}: {
  daily: DailyAmountsResponse | null;
  row: Row | null;
  unsaved: boolean;
  onClose: () => void;
  onRemove: (row: Row) => void;
  onChanged: (section: MealType, words: string) => void;
  /** Share, beside Edit, once the account holds the meal as its box shows it (39c). */
  onShare: (meal: MealShared) => void;
}) {
  const { session } = useSession();
  const { outbox, view } = useMealOutbox();
  const [mode, setMode] = useState<Mode>({ kind: "foods" });
  const [measures, setMeasures] = useState<FoodMeasure[][] | null>(null);
  const [full, setFull] = useState(false);
  // One change at a time: a second tap while the first is being kept would send a change read from the
  // same meal, which the server refuses as made on another device (food hunt B4).
  const keeping = useRef(false);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rowId = row?.id ?? null;
  // The server took something: the list of what waits is shorter, so a change can be kept again (B6).
  const sentNow = view.sent;
  useEffect(() => {
    setFull(false);
  }, [sentNow]);
  const savedVersion = row?.saved?.itemsVersion ?? null;
  useEffect(() => {
    setMode({ kind: "foods" });
    setFull(false);
  }, [rowId]);
  // The phone's back button: from a food, its removal, the meal's details or its removal, back a step.
  const back = (): boolean => {
    if (mode.kind === "foods") return false;
    setMode(mode.kind === "removeFood" ? { kind: "food", at: mode.at } : { kind: "foods" });
    return true;
  };
  // Each food's own measures, for the server's meal as it is now.
  useEffect(() => {
    setMeasures(null);
    if (rowId === null || savedVersion === null) return undefined;
    let stale = false;
    void session.signedIn({ method: "GET", path: `/v1/nutrition/meals/${rowId}/measures` }, mealMeasuresResponseSchema).then((answer) => {
      if (!stale && answer.kind === "ok") setMeasures(answer.data.measures);
    });
    return () => {
      stale = true;
    };
  }, [rowId, savedVersion, session]);
  if (row === null) return null;

  /** Whether the change was kept on the phone, to go to the server. */
  const keep = async (change: Omit<WaitingChange, "id" | "name" | "tried">, section: MealType, words: string): Promise<boolean> => {
    if (outbox === null || keeping.current) return false;
    keeping.current = true;
    const kept = await outbox.change({ id: row.id, name: row.name, takenAt: row.takenAt, tried: false, ...change }).finally(() => {
      keeping.current = false;
    });
    if (kept) onChanged(section, words);
    else setFull(true);
    return kept;
  };
  const fullWords = full ? (
    <Txt kind="small" colour="badText">
      Too many changes are waiting to be sent. Go online to send them, then make this one.
    </Txt>
  ) : null;

  if (mode.kind === "remove") {
    return (
      <Sheet open title="Remove this meal?" onClose={onClose} onBack={back}>
        <Txt kind="small">
          {row.name} comes off {mealTypeName(row.section).toLowerCase()} and out of the day’s totals.
        </Txt>
        <Button label="Remove meal" kind="danger" wide onPress={() => { onRemove(row); }} />
        <Button label="Keep it" kind="quiet" wide onPress={() => { setMode({ kind: "foods" }); }} />
      </Sheet>
    );
  }

  if (mode.kind === "details") {
    return (
      <Sheet open title="Edit meal" onClose={onClose} onBack={back}>
        <ScrollView style={styles.boxList} contentContainerStyle={styles.sheetList} keyboardShouldPersistTaps="handled">
          <MealDetails
            row={row}
            onSave={(fields) => {
              void keep(
                { body: { ...fields, changeId: newGoalId() }, items: null, totals: null, foods: null },
                fields.mealType ?? row.section,
                `${fields.mealName ?? row.name} updated.`,
              );
            }}
            onCancel={() => { setMode({ kind: "foods" }); }}
          />
          {fullWords}
        </ScrollView>
      </Sheet>
    );
  }

  const saved = row.saved;
  const item = (mode.kind === "food" || mode.kind === "removeFood") && saved !== null ? saved.items[mode.at] : undefined;
  if (saved !== null && item !== undefined && mode.kind === "removeFood") {
    const at = mode.at;
    return (
      <Sheet open title={`Remove ${foodTitle(item)}?`} onClose={onClose} onBack={back}>
        <Txt kind="small">
          {foodTitle(item)} comes off {row.name} and out of the day’s totals.
        </Txt>
        <Button
          label="Remove food"
          kind="danger"
          wide
          onPress={() => {
            void keep(
              {
                body: { items: without(saved.items, at), itemsVersion: saved.itemsVersion, changeId: newGoalId() },
                items: saved.items.filter((_, i) => i !== at),
                totals: totalsWithout(saved.items, at),
                foods: null,
              },
              row.section,
              `${foodTitle(item)} removed from ${row.name}.`,
            );
          }}
        />
        <Button label="Keep it" kind="quiet" wide onPress={() => { setMode({ kind: "food", at }); }} />
        {fullWords}
      </Sheet>
    );
  }
  if (mode.kind === "figures" && row.items !== null) {
    return (
      <Sheet open title={`Nutrients · ${row.name}`} onClose={onClose} onBack={back}>
        <Nutrients items={row.items} daily={daily} />
      </Sheet>
    );
  }
  if (saved !== null && item !== undefined && mode.kind === "food") {
    const at = mode.at;
    return (
      <Sheet open title={foodTitle(item)} onClose={onClose} onBack={back}>
        <FoodAmount
          key={`${row.id}-${String(at)}-${measures === null ? "own" : "server"}`}
          mealId={row.id}
          saved={saved}
          at={at}
          measures={measures?.[at] ?? measuresWithoutServer(item)}
          onSave={(edit) =>
            keep(
              {
                body: { items: edit.items, itemsVersion: saved.itemsVersion, changeId: newGoalId() },
                items: edit.preview?.items ?? null,
                totals: edit.preview?.totals ?? null,
                foods: edit.foods,
              },
              row.section,
              `${foodTitle(item)} updated.`,
            )
          }
          onRemove={saved.items.length > 1 ? () => { setMode({ kind: "removeFood", at }); } : null}
        />
        {fullWords}
      </Sheet>
    );
  }

  const held = foodsHeld(row);
  const lines = foodLines(row);
  const shared = mealToShare(row);
  const numbers = row.totals === null ? null : mealNumbers(row.totals, row.items);
  // The whole meal eaten from one dish (Kd, 2026-10-30): each food of the lists its part of it, in the
  // proportions they were saved at; the person's own foods kept as they are.
  const shareable = saved !== null && held === null && saved.items.filter((it) => it.nutritionSource !== "own").length > 0 && saved.items.length > 1;
  const useDish = ({ dish, fill }: DishPicked) => {
    if (saved === null) return;
    const items = wholeDishEdits(saved.items, dish.id, fill.value);
    if (items === null) return;
    if (sharedDishOfItems(saved.items) === null) beforeDish.set(row.id, saved.items);
    void keep(
      {
        body: { items, itemsVersion: saved.itemsVersion, changeId: newGoalId() },
        items: null,
        totals: null,
        foods: saved.items.map((it) => ({ ...foodNames(it), amount: it.nutritionSource !== "own" ? `Part of ${dish.label}, ${fill.words}` : loggedAmount(it) + itemMark(it) })),
      },
      row.section,
      `${row.name} shared out over ${dish.label}, ${fill.words}.`,
    );
  };
  const clearDish = () => {
    if (saved === null) return false;
    const before = beforeDish.get(row.id) ?? null;
    const items = wholeDishOffEdits(saved.items, before);
    beforeDish.delete(row.id);
    void keep(
      {
        body: { items, itemsVersion: saved.itemsVersion, changeId: newGoalId() },
        items: null,
        totals: null,
        foods: saved.items.map((it, i) => ({ ...foodNames(it), amount: it.nutritionSource === "own" ? loggedAmount(it) : before?.[i]?.canonical === it.canonical ? loggedAmount(before[i]) : `${String(Math.round(it.gramsPoint))} g` })),
      },
      row.section,
      `${row.name} is no longer shared out over one dish.`,
    );
    return true;
  };
  return (
    <Sheet open title={row.name} thumb={MEAL_PICTURES[row.section]} onClose={onClose}>
      {row.waiting ? (
        <Txt kind="small">
          {unsaved
            ? "Waiting to send. It couldn’t be saved on this phone yet, so keep the app open."
            : row.faulted
              ? "Couldn’t be saved yet. Trying again."
              : "Saved on this phone. It’s sent when you’re online."}
        </Txt>
      ) : null}
      <View style={styles.row}>
        <Txt kind="small" style={styles.grow}>
          {mealTypeName(row.section)} · {clockWords(row.takenAt)}
        </Txt>
        {shared === null ? null : <SharePill say={`Share ${row.name}`} onPress={() => { onShare(shared); }} />}
        <Button label="Edit" kind="link" onPress={() => { setMode({ kind: "details" }); }} />
      </View>
      <ScrollView style={{ maxHeight: Math.max(SHEET_LIST_LEAST, height - insets.top - SHEET_ABOVE_LIST - MEAL_SHEET_FOOT) }} contentContainerStyle={styles.sheetList}>
      {lines.map((line, i) => {
        const inner = (
          <>
            <View style={styles.grow}>
              <Txt kind="strong">{line.name}</Txt>
              {line.numbersFrom === null ? null : <SourceLine source={line.numbersFrom.source} before={`${line.numbersFrom.name} ·`} />}
              <Txt kind="tiny">{line.amount}</Txt>
            </View>
            <Kcal words={line.kcal === null ? NOT_KNOWN : kcalWords(line.kcal)} />
          </>
        );
        return held === null ? (
          <Pressable
            key={`${line.name}-${String(i)}`}
            accessibilityRole="button"
            accessibilityLabel={`Change ${line.name}, ${line.numbersFrom === null ? "" : `${line.numbersFrom.name}, `}${line.amount}`}
            onPress={() => { setMode({ kind: "food", at: i }); }}
            style={({ pressed }) => [styles.item, pressed ? styles.pressed : null]}
          >
            {inner}
            <Icon name="go" size={16} colour="textSoft" />
          </Pressable>
        ) : (
          <View key={`${line.name}-${String(i)}`} style={styles.item}>
            {inner}
          </View>
        );
      })}
      {held === null ? null : <Txt kind="small">{HELD_WORDS[held]}</Txt>}
      {shareable ? <WholeDish applied={sharedDishOfItems(saved.items)} held={null} onUse={useDish} onClear={clearDish} saved /> : null}
      </ScrollView>
      {fullWords}
      {numbers === null ? null : (
        <Txt kind="small" style={styles.totals}>
          <Txt kind="strong">{`${numbers.about ? "about " : ""}${numbers.kcal} kcal`}</Txt> · Protein {numbers.proteinG} g · Carbs {numbers.carbsG} g · Fat {numbers.fatG} g
        </Txt>
      )}
      {row.items === null ? null : <FiguresLink onPress={() => { setMode({ kind: "figures" }); }} />}
      <Button label="Remove meal" icon="trash" kind="danger" wide onPress={() => { setMode({ kind: "remove" }); }} />
    </Sheet>
  );
}

type DetailFields = { mealName?: string; mealType?: MealType; takenAt?: string };

/** A meal's name, which of the day's four meals it is, and its time, saved together. Only what was
 *  changed is sent. */
function MealDetails({ row, onSave, onCancel }: { row: Row; onSave: (fields: DetailFields) => void; onCancel: () => void }) {
  const [name, setName] = useState(row.name);
  const [type, setType] = useState<MealType>(row.section);
  const [time, setTime] = useState(row.takenAt);
  const trimmed = name.trim();
  const save = () => {
    const fields: DetailFields = {};
    if (trimmed !== row.name) fields.mealName = trimmed;
    if (type !== row.section || row.mealType === null) fields.mealType = type;
    if (time !== row.takenAt) fields.takenAt = time;
    if (Object.keys(fields).length === 0) onCancel();
    else onSave(fields);
  };
  return (
    <>
      <Field label="Name" value={name} onChange={setName} maxLength={200} />
      <Txt kind="tiny" style={styles.label}>
        Meal
      </Txt>
      <View style={styles.chips}>
        {MEAL_TYPES.map((m) => (
          <Chip key={m.type} label={m.name} on={type === m.type} onPress={() => { setType(m.type); }} />
        ))}
      </View>
      <Txt kind="tiny" style={styles.label}>
        Time
      </Txt>
      <View style={styles.amountRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Earlier" onPress={() => { setTime(steppedTime(time, -1)); }} style={styles.step}>
          <Icon name="minus" size={18} />
        </Pressable>
        <Txt kind="strong" style={styles.clock}>
          {clockWords(time)}
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="Later" onPress={() => { setTime(steppedTime(time, 1)); }} style={styles.step}>
          <Icon name="plus" size={18} />
        </Pressable>
      </View>
      {trimmed === "" ? (
        <Txt kind="small" colour="badText">
          Enter a name for this meal.
        </Txt>
      ) : null}
      <Button label="Save" wide disabled={trimmed === ""} onPress={save} />
    </>
  );
}

interface FoodEdit {
  items: MealEditItem[];
  preview: MealPreview | null;
  foods: (ReturnType<typeof foodNames> & { amount: string })[];
}

/** A logged food's new amount, by one of its own measures, with the server's numbers for it; Save, and
 *  Remove from meal where the meal holds other foods. */
function FoodAmount({
  mealId,
  saved,
  at,
  measures,
  onSave,
  onRemove,
}: {
  mealId: string;
  saved: { items: MealItem[]; itemsVersion: string };
  at: number;
  measures: FoodMeasure[];
  /** Whether the change was kept: one that was not leaves Save to press again. */
  onSave: (edit: FoodEdit) => Promise<boolean>;
  onRemove: (() => void) | null;
}) {
  const { session } = useSession();
  const item = saved.items[at];
  // The amount it was logged by, where that is one of its measures, else its grams.
  const logged = item === undefined ? null : amountOf(item);
  const usual: Amount =
    logged !== null && measures.some((m) => m.id === logged.measure) ? logged : { measure: "g", amount: String(Math.max(1, Math.round(item?.gramsPoint ?? 1))) };
  const [amount, setAmount] = useState<Amount | null>(() => (item === undefined ? null : usual));
  const [priced, setPriced] = useState<Priced>({ kind: "none" });
  const [saving, setSaving] = useState(false);
  const [panel, setPanel] = useState(false);
  const { dishes, again: dishesAgain } = useDishes();
  // A dish changed: read the dishes again and price the amount again, as its id and fill are the same.
  const [dishAsk, setDishAsk] = useState(0);
  const dishesChanged = () => {
    dishesAgain();
    setDishAsk((n) => n + 1);
  };
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Logged by a dish the person still has: it opens at that dish, as full as it was, once the dishes
  // are read (Kd, 32b-ii-b: a food logged by a dish opened at grams).
  const dishOpened = useRef(false);
  const openedAtDish = useRef<string | null>(null);
  useEffect(() => {
    const m = item?.measure;
    // A part of one dish the whole meal was eaten from opens at its grams: its part means nothing
    // without the meal's other foods (round one, High 1).
    if (dishOpened.current || m?.id !== "dish" || m.share !== undefined || dishes.kind !== "ok") return;
    dishOpened.current = true;
    const dish = dishByName(dishes, m.name);
    const fill = FILL_CHOICES.find((c) => c.value === m.amount);
    if (dish === null || fill === undefined) return;
    const opened = { measure: dishMeasure(dish.id), amount: String(fill.value) };
    openedAtDish.current = JSON.stringify(opened);
    setAmount(opened);
  }, [dishes, item]);
  const measure = amount === null ? undefined : measures.find((m) => m.id === amount.measure);
  const tooBig = amount !== null && overTheMost(measures, amount, pickedDish(dishes, amount.measure));
  const chosen = item === undefined || amount === null ? null : chosenItem(item.canonical, amount);
  const tooSmall = (amount !== null && underAGram(measure, amount)) || tooBig;
  const items =
    chosen === null || "grams" in chosen
      ? null
      : withAmount(saved.items, at, chosen.canonical, "measure" in chosen ? { measure: chosen.measure, amount: chosen.amount } : { dishwareId: chosen.dishwareId, fillLevel: chosen.fillLevel });
  const key = items === null ? "" : JSON.stringify(items);

  // The server's numbers for the meal at the new amount, a moment after it changes.
  useEffect(() => {
    if (items === null || tooSmall) {
      setPriced({ kind: "none" });
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(() => {
      void session
        .signedIn({ method: "POST", path: `/v1/nutrition/meals/${mealId}/preview`, body: { items, itemsVersion: saved.itemsVersion } }, mealPreviewSchema)
        .then((answer) => {
          if (stale) return;
          if (answer.kind === "ok") setPriced({ kind: "ok", preview: answer.data, for: key });
          else if (answer.kind === "refused" && answer.error === "meal_changed") setPriced({ kind: "refused", words: MEAL_CHANGED_WORDS, for: key });
          else if (answer.kind === "refused" && amountRefusal(answer.error) !== null) setPriced({ kind: "refused", words: amountRefusal(answer.error) ?? "", for: key });
          else setPriced({ kind: "none" });
        });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `key` is the whole of `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tooSmall, session, mealId, saved.itemsVersion, dishAsk]);

  // Opened at a dish since changed: the logged amount stands, so the box opens at its grams, and Save
  // never rewrites a past meal on its own.
  useEffect(() => {
    if (openedAtDish.current === null || priced.kind !== "ok" || priced.for !== key) return;
    const opened = openedAtDish.current;
    openedAtDish.current = null;
    const now = priced.preview.items[at]?.gramsPoint;
    if (JSON.stringify(amount) !== opened || now === undefined || item === undefined) return;
    if (Math.round(now) !== Math.round(item.gramsPoint)) setAmount({ measure: "g", amount: String(Math.round(item.gramsPoint)) });
    // Only when a price comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priced]);

  if (item === undefined || amount === null) return null;
  const preview = priced.kind === "ok" && priced.for === key ? priced.preview : null;
  const refusedWords = priced.kind === "refused" && priced.for === key ? priced.words : null;
  const now = preview?.items[at];
  const held = items === null || tooSmall || refusedWords !== null || saving;

  const save = () => {
    if (items === null || held) return;
    setSaving(true);
    const typed = parseAmount(amount.amount);
    void onSave({
      items,
      preview,
      foods: saved.items.map((it, i) => ({
        ...foodNames(it),
        amount: i !== at ? loggedAmount(it) + itemMark(it) : now === undefined ? typedAmount(measure, typed, pickedDish(dishes, amount.measure)) : loggedAmount(now) + itemMark(now),
      })),
    }).then((kept) => {
      if (!kept) setSaving(false);
    });
  };

  return (
    <>
      <ScrollView style={{ maxHeight: Math.max(SHEET_LIST_LEAST, height - insets.top - SHEET_ABOVE_LIST - (panel ? 0 : SHEET_FOOT + (onRemove === null ? 0 : 60))) }} contentContainerStyle={styles.sheetList}>
      <Txt kind="tiny">
        Logged: {loggedAmount(item) + itemMark(item)} · {kcalWords(item.kcalPoint)}
      </Txt>
      {item.seenAs === undefined ? null : <SourceLine source={item.nutritionSource} before={`${item.name} ·`} />}
      <AmountPicker
        measures={measures}
        amount={amount}
        onAmount={setAmount}
        dishes={dishes}
        onDishes={dishesChanged}
        onPanel={setPanel}
        grams={now === undefined || preview === null ? null : now.gramsPoint}
        usual={usual}
      />
      {panel ? null : (
        <>
          {tooSmall ? (
            <Txt kind="small" colour="badText">
              {tooBig ? OVER_THE_MOST_WORDS : "That comes to less than a gram. Pick a larger amount."}
            </Txt>
          ) : null}
          {refusedWords === null ? null : (
            <Txt kind="small" colour="badText">
              {refusedWords}
            </Txt>
          )}
        </>
      )}
      </ScrollView>
      {/* The food's numbers and Save stay in view under the list, on the smallest phone too. */}
      {panel ? null : (
        <View style={styles.foot}>
          {now === undefined || preview === null ? null : (
            <Txt kind="small" colour="text" style={styles.totals}>
              <Txt kind="strong">{kcalWords(now.kcalPoint)}</Txt> · Meal total {kcalWords(preview.totals.kcalPoint)}
            </Txt>
          )}
          <Button label="Save" wide disabled={held} onPress={save} />
          {onRemove === null ? null : <Button label="Remove from meal" icon="trash" kind="quiet" wide onPress={onRemove} />}
        </View>
      )}
    </>
  );
}

/** A meal's box under its foods: its totals and Remove meal. */
const MEAL_SHEET_FOOT = 150;
/** What sits above the box's list, and the box's own foot: its handle and title, the search box. */
const SHEET_ABOVE_LIST = 150;
const SHEET_ABOVE_SEARCH = SHEET_ABOVE_LIST + 70;
/** The box's foot under a picked food's list: its numbers and Add. */
const SHEET_FOOT = 130;
/** The list never shrinks below one food's row. */
const SHEET_LIST_LEAST = 120;


/** Whose words a search's food shows: USDA's numbers can sit beside Open Food Facts' allergens. */
const sourcesOf = (f: Pick<FoodSearchItem, "source" | "canonical" | "packaged">): string[] => [creditOf(f.source, f.canonical), ...(f.packaged?.allergensFrom == null ? [] : [f.packaged.allergensFrom])];

type Found = { kind: "idle" } | { kind: "looking" } | { kind: "ok"; items: FoodSearchItem[] } | { kind: "failed"; words: string };
/** A food in the picker: one found by the search, or one the person logged before, with the food as
 *  it was last logged, whose numbers stand in at that same amount until the server's come back. */
type Picked = BasketPick;
type Priced = { kind: "none" } | { kind: "ok"; preview: MealPreview; for: string } | { kind: "refused"; words: string; for: string };

/** Add to a meal: the foods logged before, or a search; a food's amount by one of its own measures,
 *  Add, which puts it on the meal's list (Kd, 2026-10-30: oats and milk in one meal); more foods; then
 *  one Save keeps them as one meal on the phone and sends it. The server prices each amount before it
 *  goes on the list. A food logged before opens at the amount last had (Kd, 2026-10-29). */
function AddFood({ type, plan, onClose, onAdded }: { type: MealType | null; plan?: PlanMealTarget; onClose: () => void; onAdded: (type: MealType, name: string, meal: string) => void }) {
  const creditsScroll = useRef<ScrollView | null>(null);
  const { session } = useSession();
  // Which meal the foods go to: where the box was opened from, and any of the four the person picks
  // (Kd, 2026-11-14: Search opened Snack at one in the morning, with no way to say Dinner).
  const [meal, setMeal] = useState<MealType | null>(type);
  const { outbox } = useMealOutbox();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found>({ kind: "idle" });
  const [food, setFood] = useState<Picked | null>(null);
  const [amount, setAmount] = useState<Amount | null>(null);
  const [priced, setPriced] = useState<Priced>({ kind: "none" });
  const [panel, setPanel] = useState(false);
  const { dishes, again: dishesAgain } = useDishes();
  // A dish changed: read the dishes again and price the amount again, as its id and fill are the same.
  const [dishAsk, setDishAsk] = useState(0);
  const dishesChanged = () => {
    dishesAgain();
    setDishAsk((n) => n + 1);
  };
  const [full, setFull] = useState(false);
  const [recent, setRecent] = useState<RecentFood[]>([]);
  // Held from the first press until the meal is kept: a second tap never logs it twice.
  const [adding, setAdding] = useState(false);
  // A food no list has, added with the person's own numbers (33b-i): its form in place of the search.
  const [own, setOwn] = useState(false);
  // The meal's foods so far, saved together (Kd, 2026-10-30).
  const [basket, setBasket] = useState<BasketFood[]>(plan?.start ?? []);
  // Leaving with foods on the list asks first: they are never thrown away by a back press.
  const [leaving, setLeaving] = useState(false);
  // The meal so far, or the search for its next food: after each Add the meal is shown, with Add
  // another food and Save (Kd, 2026-10-30).
  const [searching, setSearching] = useState((plan?.start.length ?? 0) === 0);
  // A food on the meal opened again to change: put back in its own place.
  const [changing, setChanging] = useState<string | null>(null);
  // The meal's own name, as the person types it; blank, the foods name it (Kd, 2026-10-30).
  const [mealName, setMealName] = useState("");
  const [ownAgain, setOwnAgain] = useState<OwnFoodItem | null>(null);
  const addingNow = useRef(false);
  // A meal of the meal plan: its foods on the list from the start, kept until something changes.
  const startFoods = plan?.start;
  const changed = plan === undefined ? basket.length > 0 : basket !== plan.start && basket.length > 0;
  // The box fits between the top of the screen and the keyboard: its title and the search box stay in
  // view, and the list under them scrolls.
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboard(e.endCoordinates.height);
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboard(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  useEffect(() => {
    if (type === null) return;
    setQuery("");
    setFound({ kind: "idle" });
    setFood(null);
    setAmount(null);
    setPriced({ kind: "none" });
    setFull(false);
    setPanel(false);
    setAdding(false);
    addingNow.current = false;
    setOwn(false);
    setBasket(startFoods ?? []);
    setLeaving(false);
    setSearching((startFoods ?? []).length === 0);
    setChanging(null);
    setOwnAgain(null);
    setMealName("");
    setMeal(type);
    // Opened again for another meal only when `type` changes; a plan meal's box is a new box each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  // The person's recent foods, read each time the box opens; with no answer the box offers the search.
  useEffect(() => {
    setRecent([]);
    if (type === null) return undefined;
    let stale = false;
    void session.signedIn({ method: "GET", path: "/v1/nutrition/foods/recent" }, recentFoodsEachSchema).then((answer) => {
      if (!stale && answer.kind === "ok") setRecent(answer.data.items);
    });
    return () => {
      stale = true;
    };
  }, [type, session]);

  // The search, a moment after the last letter; only the newest answer is drawn.
  useEffect(() => {
    const q = query.trim();
    if (q === "" || food !== null) {
      setFound({ kind: "idle" });
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(() => {
      setFound({ kind: "looking" });
      void session
        .signedIn({ method: "GET", path: `/v1/nutrition/foods?q=${encodeURIComponent(q.slice(0, 100))}&limit=10` }, foodSearchEachSchema)
        .then((answer) => {
          if (stale) return;
          if (answer.kind === "ok") setFound({ kind: "ok", items: answer.data.items });
          else setFound({ kind: "failed", words: answer.kind === "refused" ? "Search didn’t work. Try again." : NO_CONNECTION });
        });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, food, session]);

  const measure = food === null || amount === null ? undefined : food.measures.find((m) => m.id === amount.measure);
  const item: ChosenItem | null = food === null || amount === null ? null : chosenItem(food.canonical, amount);
  const tooBig = food !== null && amount !== null && overTheMost(food.measures, amount, pickedDish(dishes, amount.measure));
  const tooSmall = (amount !== null && underAGram(measure, amount)) || tooBig;
  const key = item === null ? "" : JSON.stringify(item);

  // The server's numbers for the amount picked, a moment after it changes.
  useEffect(() => {
    if (item === null || tooSmall) {
      setPriced({ kind: "none" });
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(() => {
      void session.signedIn({ method: "POST", path: "/v1/nutrition/meals/preview", body: { items: [item] } }, mealPreviewSchema).then((answer) => {
        if (stale) return;
        if (answer.kind === "ok") setPriced({ kind: "ok", preview: answer.data, for: key });
        else if (answer.kind === "refused" && amountRefusal(answer.error) !== null) {
          setPriced({ kind: "refused", words: amountRefusal(answer.error) ?? "", for: key });
        } else setPriced({ kind: "none" });
      });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `key` is the whole of `item`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tooSmall, session, dishAsk]);

  if (type === null) return null;
  const chosen = meal ?? type;
  const name = mealTypeName(chosen);
  const preview = priced.kind === "ok" && priced.for === key ? priced.preview : null;
  const refusedWords = priced.kind === "refused" && priced.for === key ? priced.words : null;
  const held = item === null || tooSmall || refusedWords !== null || outbox === null || adding;

  /** The list saved as one meal, kept on the phone and sent; for a meal of the plan, the plan's own save. */
  const save = async () => {
    if (plan !== undefined) {
      if (basket.length > 0) await plan.save(basket);
      return;
    }
    if (outbox === null || addingNow.current || basket.length === 0) return;
    addingNow.current = true;
    setAdding(true);
    const id = newGoalId();
    const named = mealName.trim() === "" ? basketName(basket) : mealName.trim().slice(0, 200);
    const numbers = basketNumbers(basket);
    const kept = await outbox.add({
      id,
      body: { id, mealName: named, takenAt: new Date().toISOString(), mealType: chosen, items: basket.map((f) => f.chosen) },
      items: numbers?.items ?? null,
      totals: numbers?.totals ?? null,
      tried: false,
    });
    addingNow.current = false;
    setAdding(false);
    if (kept) onAdded(chosen, named, id);
    else setFull(true);
  };
  // The dishes the foods on the list are weighed with: none of them can be removed till the meal is logged (C1).
  const basketDishes = basket.flatMap((f) => ("dishwareId" in f.chosen ? [f.chosen.dishwareId] : []));
  /** A food on the meal's list, and back to the search for the next. */
  const toList = (entry: Omit<BasketFood, "key">) => {
    setBasket((now) => withBasketFood(now, { ...entry, key: newGoalId() }, changing));
    setChanging(null);
    setOwnAgain(null);
    setFood(null);
    setAmount(null);
    setOwn(false);
    setPanel(false);
    setQuery("");
    setSearching(false);
  };
  const add = () => {
    if (food === null || item === null || held) return;
    // With no answer from the server yet, a food logged before at the amount last had keeps the
    // server's numbers from then until it has priced it again.
    const last = food.last;
    const same = last !== undefined && "measure" in item && item.measure === last.add.measure && item.amount === last.add.amount;
    const priced = preview?.items[0] ?? (same ? last.item : null);
    const words = priced === null ? typedAmount(measure, parseAmount(amount?.amount ?? "0"), pickedDish(dishes, amount?.measure ?? "")) : loggedAmount(priced) + itemMark(priced);
    toList({ name: food.name, chosen: item, amount: words, item: priced, ...(amount === null ? {} : { again: { food, amount } }) });
  };
  const open = (f: RecentFood) => {
    setFood({ canonical: f.canonical, name: f.item.name, source: f.source, measures: f.measures, startsAt: f.add, last: f, ...(f.packaged === undefined || f.kcal === undefined ? {} : { kcal: f.kcal, packaged: f.packaged }) });
    // Last had by a saved dish the person still has: that dish, as full as it was then. A dish that is
    // gone starts it where the server says, a count of it where it has one.
    const m = f.item.measure;
    // Only once the dishes are read: before then it opens where the server starts it.
    const dish = m?.id === "dish" && dishes.kind === "ok" ? dishByName(dishes, m.name) : null;
    const fill = FILL_CHOICES.find((c) => c.value === m?.amount);
    setAmount(dish !== null && fill !== undefined ? { measure: dishMeasure(dish.id), amount: String(fill.value) } : startingAmount({ startsAt: f.add }));
  };
  const showRecent = food === null && query.trim() === "" && recent.length > 0;
  // The phone's back button: from a food's amount, back to the foods.
  const back = (): boolean => {
    if (leaving) {
      setLeaving(false);
      return true;
    }
    if (own) {
      setOwn(false);
      return true;
    }
    if (food === null && basket.length > 0) {
      // From the search, back to the meal; from the meal, the question.
      if (searching) setSearching(false);
      else if (changed) setLeaving(true);
      else return false;
      return true;
    }
    if (food === null) return false;
    setFood(null);
    setAmount(null);
    setPanel(false);
    return true;
  };

  /** A food of the meal opened again to change, in its own place. */
  const reopen = (f: BasketFood) => {
    if ("own" in f.chosen) {
      setChanging(f.key);
      setSearching(true);
      setOwnAgain(f.chosen);
      setQuery(f.chosen.name);
      setOwn(true);
      return;
    }
    if (f.again === undefined) return;
    setChanging(f.key);
    setSearching(true);
    setFood(f.again.food);
    setAmount(f.again.amount);
  };
  // The X: with foods on the list it asks first, as the back button does.
  const close = () => {
    if (changed && !leaving) setLeaving(true);
    else onClose();
  };
  const saveHeld = plan === undefined ? outbox === null || adding : plan.busy;
  // The four meals to pick from, in a meal of the person's own; a plan's meal is the plan's.
  const mealChoice =
    plan === undefined ? (
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Meal">
        {MEAL_TYPES.map((m) => (
          <Chip key={m.type} label={m.name} small on={chosen === m.type} onPress={() => { setMeal(m.type); }} />
        ))}
      </View>
    ) : null;
  const saveLabel = plan === undefined ? `Save meal to ${name}` : "Save to your plan";
  const planTrouble = plan?.trouble == null ? null : (
    <Txt kind="small" colour="badText">
      {plan.trouble}
    </Txt>
  );
  if (leaving) {
    return (
      <Sheet open title={plan === undefined ? "Save this meal?" : "Save your changes?"} onClose={onClose} onBack={back}>
        <Txt kind="small">
          {plan === undefined
            ? `${basketName(basket)} ${basket.length === 1 ? "isn’t" : "aren’t"} saved yet.`
            : `Your changes to ${plan.title} aren’t saved to your plan yet.`}
        </Txt>
        {planTrouble}
        <Button label={plan === undefined ? `Save ${foodsWords(basket.length)} to ${name}` : saveLabel} wide disabled={saveHeld} onPress={() => { void save(); }} />
        <Button label="Leave without saving" kind="quiet" wide onPress={onClose} />
      </Sheet>
    );
  }

  if (basket.length > 0 && !searching && food === null && !own) {
    const numbers = basketNumbers(basket);
    return (
      <Sheet open title={plan === undefined ? `Add to ${name}` : plan.title} thumb={MEAL_PICTURES[chosen]} onClose={close} onBack={back}>
        <ScrollView style={{ maxHeight: Math.max(SHEET_LIST_LEAST, height - keyboard - insets.top - SHEET_ABOVE_LIST - SHEET_FOOT) }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetList}>
          {mealChoice}
          {plan === undefined ? <Field label="Meal name" value={mealName} onChange={setMealName} placeholder={basketName(basket)} maxLength={200} /> : null}
          <Txt kind="tiny" style={styles.label}>
            Your meal
          </Txt>
          {basket.map((f) => (
            <View key={f.key} style={styles.basketRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Change ${f.name}, ${f.amount}`}
                onPress={() => { reopen(f); }}
                style={({ pressed }) => [styles.grow, pressed ? styles.pressed : null]}
              >
                <Txt kind="strong" numberOfLines={2}>
                  {f.name}
                </Txt>
                <Txt kind="tiny">{f.amount}</Txt>
              </Pressable>
              {f.item === null ? null : <Kcal words={kcalWords(f.item.kcalPoint)} />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Take ${f.name} off`}
                onPress={() => { setBasket((now) => now.filter((x) => x.key !== f.key)); }}
                style={({ pressed }) => [styles.arrow, pressed ? styles.pressed : null]}
              >
                <Icon name="x" size={16} colour="textSoft" />
              </Pressable>
            </View>
          ))}
          {basket.length >= MEAL_MOST_FOODS ? (
            <Txt kind="small">A meal holds up to {String(MEAL_MOST_FOODS)} foods.</Txt>
          ) : (
            <Button label="Add another food" icon="plus" kind="soft" wide onPress={() => { setSearching(true); }} />
          )}
        </ScrollView>
        <View style={styles.foot}>
          {numbers === null ? null : <MealCards totals={numbers.totals} />}
          {planTrouble}
          <Button label={saveLabel} wide disabled={saveHeld} onPress={() => { void save(); }} />
          {full ? (
            <Txt kind="small" colour="badText">
              Too many meals are waiting to be sent. Go online to send them, then save this one.
            </Txt>
          ) : null}
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet open title={own ? "Your own food" : plan === undefined ? `Add to ${name}` : plan.title} thumb={MEAL_PICTURES[chosen]} onClose={close} onBack={back}>
      {food === null && !own && basket.length > 0 ? (
        <Button label={`Back to your meal · ${foodsWords(basket.length)}`} icon="back" kind="link" onPress={() => { setSearching(false); }} style={styles.start} />
      ) : null}
      {own ? (
        <ScrollView style={{ maxHeight: Math.max(SHEET_LIST_LEAST, height - keyboard - insets.top - SHEET_ABOVE_LIST) }} keyboardShouldPersistTaps="handled">
          <OwnFood start={ownAgain} name={query.trim()} action="Add" onDone={(mine) => { toList({ name: mine.name, chosen: mine, amount: `${formatAmount(mine.grams)} g · your numbers`, item: null }); }} />
        </ScrollView>
      ) : null}
      {food === null && !own ? mealChoice : null}
      {food === null && !own ? <Field label="Search food" bare icon="search" iconBare value={query} onChange={setQuery} placeholder="Search food" ready maxLength={100} /> : null}
      {own ? null : (
      <ScrollView ref={creditsScroll} style={{ maxHeight: Math.max(SHEET_LIST_LEAST, height - keyboard - insets.top - (food === null ? SHEET_ABOVE_SEARCH + (basket.length > 0 ? 50 : 0) : SHEET_ABOVE_LIST + (panel ? 0 : SHEET_FOOT))) }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetList}>
        {food === null ? (
          <>
            {showRecent ? (
              <>
                <Txt kind="tiny" style={styles.label}>
                  Previously logged
                </Txt>
                {recent.map((f) => (
                  <View key={f.canonical} style={[styles.found, styles.recent]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${f.item.name}, ${loggedAmount(f.item)}, ${kcalWords(f.item.kcalPoint)}`}
                      onPress={() => { open(f); }}
                      style={({ pressed }) => [styles.grow, pressed ? styles.pressed : null]}
                    >
                      <Txt kind="strong" numberOfLines={2}>
                        {f.item.name}
                      </Txt>
                      <Txt kind="tiny">
                        {loggedAmount(f.item)} · {kcalWords(f.item.kcalPoint)}
                      </Txt>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${f.item.name}`}
                      onPress={() => { open(f); }}
                      style={({ pressed }) => [styles.add, pressed ? styles.pressed : null]}
                    >
                      <Icon name="plus" size={18} colour="orange" />
                    </Pressable>
                  </View>
                ))}
              </>
            ) : null}
            {found.kind === "looking" ? <Txt kind="small">Searching…</Txt> : null}
            {found.kind === "failed" ? <Txt kind="small" colour="badText">{found.words}</Txt> : null}
            {found.kind === "ok" && found.items.length === 0 ? <Txt kind="small">No food found. Try another word.</Txt> : null}
            {found.kind === "ok"
              ? found.items.map((f) => (
                  <Pressable
                    key={f.canonical}
                    accessibilityRole="button"
                    accessibilityLabel={[f.name, startWords(f), SOURCE_WORDS[f.source]].filter((part) => part !== "").join(", ")}
                    onPress={() => {
                      setFood(f);
                      setAmount(startingAmount(f));
                    }}
                    style={({ pressed }) => [styles.found, pressed ? styles.pressed : null]}
                  >
                    <Txt kind="strong" numberOfLines={2}>
                      {f.name}
                    </Txt>
                    <SourceLine source={f.source} before={`${startWords(f)} ·`} />
                  </Pressable>
                ))
              : null}
            {found.kind === "ok" && query.trim() !== "" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Add ${query.trim()} with your own numbers`}
                onPress={() => { setOwn(true); }}
                style={({ pressed }) => [styles.found, pressed ? styles.pressed : null]}
              >
                <Txt kind="strong" colour="orange" numberOfLines={2}>
                  Add “{query.trim()}” with your own numbers
                </Txt>
                <Txt kind="tiny">Not on the list? Enter what you ate.</Txt>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Txt kind="strong">{food.name}</Txt>
                <SourceLine source={food.source} />
              </View>
              <Button
                label="Change"
                kind="link"
                onPress={() => {
                  setFood(null);
                  setAmount(null);
                }}
              />
            </View>
            {food.packaged === undefined || food.kcal === undefined ? null : <PackWords kcal={food.kcal} {...food.packaged} />}
            {amount === null ? null : (
              <DishesOnMeal.Provider value={basketDishes}>
              <AmountPicker
                key={food.canonical}
                measures={food.measures}
                amount={amount}
                onAmount={setAmount}
                dishes={dishes}
                onDishes={dishesChanged}
                onPanel={setPanel}
                grams={preview?.items[0]?.gramsPoint ?? null}
                usual={startingAmount(food)}
              />
              </DishesOnMeal.Provider>
            )}
            {panel ? null : (
              <>
                {tooSmall ? <Txt kind="small" colour="badText">{tooBig ? OVER_THE_MOST_WORDS : "That comes to less than a gram. Pick a larger amount."}</Txt> : null}
                {refusedWords === null ? null : (
                  <Txt kind="small" colour="badText">
                    {refusedWords}
                  </Txt>
                )}
              </>
            )}
          </>
        )}
        {/* A table's food carries no allergen list: the list says what is not known, never that there is none (43d). */}
        {food === null && found.kind === "ok" && found.items.length > 0 ? <Txt kind="tiny">{FOOD_ALLERGY_CAUTION}</Txt> : null}
        <Credits onOpen={() => { creditsScroll.current?.scrollToEnd({ animated: true }); }}
          sources={
            new Set(food === null ? [...(found.kind === "ok" ? found.items.flatMap(sourcesOf) : []), ...(showRecent ? recent.flatMap(sourcesOf) : [])] : sourcesOf(food))
          }
        />
      </ScrollView>
      )}
      {/* The food's numbers and its Add stay in view under the list, on the smallest phone too. */}
      {food === null || panel ? null : (
        <View style={styles.foot}>
          {preview === null ? null : (
            <Txt kind="small" colour="text" style={styles.totals}>
              <Txt kind="strong">{kcalWords(preview.totals.kcalPoint)}</Txt> · Protein {count(Math.round(preview.totals.proteinG))} g · Carbs{" "}
              {count(Math.round(preview.totals.carbsG))} g · Fat {count(Math.round(preview.totals.fatG))} g
            </Txt>
          )}
          <Button
            label={`${changing === null ? "Add" : "Update"} ${food.name}${preview === null ? "" : ` · ${kcalWords(preview.totals.kcalPoint)}`}`}
            wide
            disabled={held}
            onPress={() => {
              add();
            }}
          />
        </View>
      )}
    </Sheet>
  );
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;

/** A month to pick a day from, as standard apps draw it: today and the days before it, never after. */
function MonthPick({ open, day, onClose, onPick }: { open: boolean; day: Date; onClose: () => void; onPick: (day: Date) => void }) {
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  useEffect(() => {
    if (open) setMonth(new Date(day.getFullYear(), day.getMonth(), 1));
  }, [open, day]);
  if (!open) return null;
  const today = startOfDay(new Date());
  const thisMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  return (
    <Sheet open title="Pick a day" onClose={onClose}>
      {/* The days are plates (32c-i): every day up to today a plate, the one shown with its fork and knife. */}
      <View style={styles.monthHead}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => { setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1)); }}
          style={styles.arrow}
        >
          <Icon name="back" size={18} />
        </Pressable>
        <Txt kind="h3" style={styles.monthName}>
          {monthWords(month)}
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: thisMonth }}
          disabled={thisMonth}
          onPress={() => { setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1)); }}
          style={[styles.arrow, thisMonth ? styles.dim : null]}
        >
          <Icon name="go" size={18} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAY_LETTERS.map((letter, i) => (
          <Txt key={`${letter}${String(i)}`} kind="tiny" style={styles.cell}>
            {letter}
          </Txt>
        ))}
      </View>
      {monthWeeks(month).map((week, w) => (
        <View key={String(w)} style={styles.week}>
          {week.map((d, i) => {
            if (d === null) return <View key={`gap${String(i)}`} style={styles.cell} />;
            const after = d.getTime() > today.getTime();
            const on = sameDay(d, day);
            return (
              <Pressable
                key={d.getDate()}
                accessibilityRole="button"
                accessibilityLabel={dayWords(d, new Date())}
                accessibilityState={{ disabled: after, selected: on }}
                disabled={after}
                onPress={() => { onPick(d); }}
                style={[styles.cell, styles.dayCell]}
              >
                {after ? (
                  <Txt kind="small" colour="textFaint">
                    {String(d.getDate())}
                  </Txt>
                ) : (
                  <DayPlate date={d.getDate()} size={on ? 40 : 34} bar={null} picked={on} later={false} today={sameDay(d, today)} />
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  boxList: { flexGrow: 0, flexShrink: 1 },
  monthHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  monthName: { flex: 1, textAlign: "center" },
  week: { flexDirection: "row" },
  cell: { flex: 1, textAlign: "center", alignItems: "center", justifyContent: "center" },
  dayCell: { minHeight: sizes.press, borderRadius: sizes.round },
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  centre: { textAlign: "center" },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  label: { textTransform: "uppercase", letterSpacing: 0.9 },
  refused: { flexDirection: "row", alignItems: "center", gap: 10, borderColor: colours.badLine, backgroundColor: colours.badFill },
  kept: { borderColor: colours.orangeLine, backgroundColor: colours.boxPicked },
  lineCard: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  lineSign: { minHeight: 20, justifyContent: "center", paddingTop: 1 },
  lineWords: { lineHeight: 20 },
  lineButtons: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12, marginLeft: -4 },
  targetRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colours.orangeLine,
    backgroundColor: colours.orangeFill,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  macros: { gap: 10 },
  left: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 10 },
  nutrients: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: sizes.press },
  hidden: { display: "none" },
  leftWords: { flexDirection: "row", alignItems: "center", gap: 8 },
  seeAll: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: sizes.press, borderTopWidth: 1, borderTopColor: colours.line },
  nutrientsLink: { fontFamily: fonts.semibold },
  leftPill: { paddingHorizontal: 12, minHeight: 28, justifyContent: "center", borderRadius: sizes.round, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  plateFoot: { paddingTop: 4, borderTopWidth: 1, borderTopColor: colours.line },
  topButtons: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 14, marginTop: 6 },
  tabbed: { gap: sizes.gap },
  tabs: { flexDirection: "row", padding: 4, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.fill },
  tab: { flex: 1, minHeight: 38, paddingHorizontal: 6, borderRadius: sizes.round, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient, boxShadow: shadows.chip },
  tabWords: { fontFamily: fonts.semibold, textAlign: "center" },
  mealPicture: { width: 52, height: 52, borderRadius: 26, overflow: "hidden", borderWidth: 2, borderColor: colours.lineStrong, boxShadow: shadows.chip },
  fill: { width: "100%", height: "100%" },
  start: { alignSelf: "flex-start" },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dayWords: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  arrow: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { gap: 0, paddingHorizontal: 0, paddingVertical: 0, overflow: "hidden" },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  add: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    backgroundColor: colours.orangeFill,
    alignItems: "center",
    justifyContent: "center",
  },
  said: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingBottom: 10 },
  empty: { paddingHorizontal: 14, paddingBottom: 14 },
  meal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colours.line,
  },
  item: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  sheetList: { gap: 12, paddingBottom: 4 },
  foot: { gap: 10 },
  found: { minHeight: 56, justifyContent: "center", gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colours.line },
  recent: { flexDirection: "row", alignItems: "center", gap: 10 },
  basketRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  amountRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  step: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colours.fieldLine,
    backgroundColor: colours.field,
    alignItems: "center",
    justifyContent: "center",
  },
  clock: { minWidth: 96, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  totals: { flexWrap: "wrap" },
});

