import { mealTypeAtHour, UK_FOOD_TABLE_PREFIX, type Meal, type MealItem, type MealPageEach, type MealType, type NutritionTargetsResponse } from "@app/shared";
import { count } from "../dashboard/words";

// One day of the person's food, in the phone's own days, as the old website read it
// (its Nutrition.jsx, Card 5d, deleted 2026-12-07): the meals list has no date filter, so newest-first
// pages are read until one passes the day. Every number is the server's; the phone only adds them up.

export const TARGETS_READ = "/v1/nutrition/targets";
export const MEAL_PAGE_SIZE = 100;
export const MOST_MEAL_PAGES = 10;

export const MEAL_TYPES: readonly { type: MealType; name: string }[] = [
  { type: "breakfast", name: "Breakfast" },
  { type: "lunch", name: "Lunch" },
  { type: "dinner", name: "Dinner" },
  { type: "snack", name: "Snack" },
];

export const mealTypeName = (type: MealType): string => MEAL_TYPES.find((m) => m.type === type)?.name ?? "Meal";

export function startOfDay(at: Date): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate());
}

export function addDays(day: Date, n: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
}

export const sameDay = (a: Date, b: Date): boolean => startOfDay(a).getTime() === startOfDay(b).getTime();

export function inDay(takenAt: string, day: Date): boolean {
  const t = Date.parse(takenAt);
  return t >= startOfDay(day).getTime() && t < addDays(startOfDay(day), 1).getTime();
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "Today", "Yesterday", else "Mon, 26 Oct". */
export function dayWords(day: Date, now: Date): string {
  if (sameDay(day, now)) return "Today";
  if (sameDay(day, addDays(now, -1))) return "Yesterday";
  return `${WEEKDAYS[day.getDay()] ?? ""}, ${String(day.getDate())} ${MONTHS[day.getMonth()] ?? ""}`;
}

/** A meal saved with no section of its own sits where its hour puts it, as on the browser. */
export function sectionOf(meal: Pick<Meal, "mealType" | "takenAt">): MealType {
  if (meal.mealType !== null) return meal.mealType;
  return mealTypeAtHour(new Date(meal.takenAt).getHours());
}

/** When a meal this app cannot read was eaten, where that much of it can still be read. */
function takenAtOf(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  const at: unknown = Reflect.get(raw, "takenAt");
  return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : null;
}

/** The day's meals from newest-first pages, each meal read on its own. `cut`: the day lies deeper than the
 *  pages read. `unreadable`: the day's meals this app version cannot read, counted where their time can be
 *  read, never drawn (the food hunt's B1). `undated`: the meals on those pages whose time it cannot read either. */
export async function walkDay(
  readPage: (cursor: string | null) => Promise<Pick<MealPageEach, "items" | "nextCursor"> & { unreadable?: readonly unknown[] } | null>,
  day: Date,
): Promise<{ meals: Meal[]; cut: boolean; unreadable: number; undated: number } | null> {
  const from = startOfDay(day).getTime();
  const meals: Meal[] = [];
  let unreadable = 0;
  let undated = 0;
  let cursor: string | null = null;
  for (let pages = 0; pages < MOST_MEAL_PAGES; pages += 1) {
    const page = await readPage(cursor);
    if (page === null) return null;
    let older = false;
    for (const meal of page.items) {
      if (inDay(meal.takenAt, day)) meals.push(meal);
      if (Date.parse(meal.takenAt) < from) older = true;
    }
    for (const raw of page.unreadable ?? []) {
      const at = takenAtOf(raw);
      if (at === null) {
        undated += 1;
        continue;
      }
      if (inDay(at, day)) unreadable += 1;
      if (Date.parse(at) < from) older = true;
    }
    if (older || page.nextCursor === null) return { meals, cut: false, unreadable, undated };
    cursor = page.nextCursor;
  }
  return { meals, cut: true, unreadable, undated };
}

export interface Sums {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** What the day's meals come to, from each meal's own totals as the server worked them out. */
export function daySums(meals: readonly { totals: Meal["totals"] | null }[]): Sums {
  const sum = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const { totals } of meals) {
    if (totals === null) continue;
    sum.kcal += totals.kcalPoint;
    sum.proteinG += totals.proteinG;
    sum.carbsG += totals.carbsG;
    sum.fatG += totals.fatG;
  }
  return { kcal: Math.round(sum.kcal), proteinG: Math.round(sum.proteinG), carbsG: Math.round(sum.carbsG), fatG: Math.round(sum.fatG) };
}

/** Why a day's sum is not all that was eaten: a meal the server would not save, until the person has read so on Food; one
 *  still to be sent, or sent and not read back yet; one this app version cannot read. */
export type DayShort = "refused" | "waiting" | "unread";

/** The day's sums only when every meal eaten that day is in them, for a place with no room to say what is missing (the
 *  Dashboard's Today, 43h); else why not, never a smaller number than was eaten. */
export function wholeDaySums(
  day: { cut: boolean; unreadable: number; undated: number },
  held: { unseen: number; refused: number },
  meals: readonly { totals: Meal["totals"] | null }[],
): { sums: Sums } | { short: DayShort } {
  if (held.refused > 0) return { short: "refused" };
  if (held.unseen > 0 || meals.some((m) => m.totals === null)) return { short: "waiting" };
  if (day.cut || day.unreadable > 0 || day.undated > 0) return { short: "unread" };
  return { sums: daySums(meals) };
}

export const kcalWords = (n: number): string => `${count(n)} kcal`;

/** "680 kcal left", or how far past it the day went ("120 kcal over"). */
export function leftWords(target: number, eaten: number, unit: "kcal" | "g"): string {
  const left = Math.round(target - eaten);
  const n = count(Math.abs(left));
  const amount = unit === "kcal" ? `${n} kcal` : `${n} g`;
  return left < 0 ? `${amount} over` : `${amount} left`;
}

/** The rings' line when the plan holds back a calorie cut: true of the plan only, so it is said only
 *  while the rings show the plan's numbers. */
export function noCutWords(targets: NutritionTargetsResponse): string | null {
  if (targets.source !== "app" || targets.targets === null || !targets.targets.noCalorieCut) return null;
  return "Your plan has no calorie cut, so these calories keep your weight.";
}

/** Whether a meal's numbers hold the photo scan's own estimate for a food: its totals are then "about". */
export const hasEstimate = (items: readonly Pick<MealItem, "nutritionSource">[] | null): boolean =>
  items?.some((i) => i.nutritionSource === "estimate") ?? false;

/** A calorie figure that holds a scan's estimate reads "about 462 kcal". */
export const aboutKcal = (n: number, about: boolean): string => `${about ? "about " : ""}${kcalWords(n)}`;

/** A meal's four numbers as its box writes them under its foods, and its share card too (ROADMAP Stage 5 39c): one place,
 *  so the two never disagree. The calories "about" where a food is the scan's estimate; the grams whole. */
export interface MealNumbers {
  /** "1,245". */
  kcal: string;
  about: boolean;
  proteinG: string;
  carbsG: string;
  fatG: string;
}
export const mealNumbers = (totals: Meal["totals"], items: readonly Pick<MealItem, "nutritionSource">[] | null): MealNumbers => ({
  kcal: count(totals.kcalPoint),
  about: hasEstimate(items),
  proteinG: count(Math.round(totals.proteinG)),
  carbsG: count(Math.round(totals.carbsG)),
  fatG: count(Math.round(totals.fatG)),
});

/** What a logged food's line adds about whose numbers they are, as on the browser. */
export function itemMark(item: Pick<MealItem, "nutritionSource">): string {
  if (item.nutritionSource === "estimate") return " · estimate";
  if (item.nutritionSource === "own") return " · your numbers";
  return "";
}

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** "October 2026". */
export const monthWords = (month: Date): string => `${MONTH_NAMES[month.getMonth()] ?? ""} ${String(month.getFullYear())}`;

/** A month as a calendar draws it: weeks Monday to Sunday, as the Dashboard's week, with no day in
 *  the cells before the 1st and after the last. */
export function monthWeeks(month: Date): (Date | null)[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** The data's own credits, for the sources on screen. USDA FoodData Central asks only to be named as
 *  the source; Open Food Facts' licence (ODbL 1.0, section 4.3a) asks for its notice wherever its data
 *  is shown, the database and the licence each linked; the UK's table (ROADMAP 43d) is shown under the
 *  Open Government Licence v3.0, whose attribution statement is given whole and linked. Words as the
 *  browser's. Behind the ⓘ under the list (Kd, 2026-12-21), never under each food. */
export interface Credit {
  key: "usda" | "uk" | "openfoodfacts";
  parts: ({ text: string } | { text: string; link: string })[];
}

/** The credit a food on screen calls for: a food of the UK's table is a `usda` source by its kind, and
 *  its own table by its canonical. */
export const creditOf = (source: string, canonical: string | null | undefined): string =>
  source === "usda" && canonical?.startsWith(UK_FOOD_TABLE_PREFIX) === true ? "uk" : source;

export function creditsFor(sources: ReadonlySet<string>): Credit[] {
  const credits: Credit[] = [];
  if (sources.has("usda")) {
    credits.push({
      key: "usda",
      parts: [
        { text: "Food data from " },
        { text: "USDA FoodData Central", link: "https://fdc.nal.usda.gov" },
        { text: ", U.S. Department of Agriculture, Agricultural Research Service." },
      ],
    });
  }
  if (sources.has("uk")) {
    credits.push({
      key: "uk",
      parts: [
        { text: "UK food data from " },
        { text: "McCance and Widdowson’s Composition of Foods", link: "https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid" },
        { text: ". Contains public sector information licensed under the " },
        { text: "Open Government Licence v3.0", link: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" },
        { text: "." },
      ],
    });
  }
  if (sources.has("openfoodfacts")) {
    credits.push({
      key: "openfoodfacts",
      parts: [
        { text: "Packaged products contain information from " },
        { text: "Open Food Facts", link: "https://openfoodfacts.org" },
        { text: ", which is made available here under the " },
        { text: "Open Database License (ODbL)", link: "https://opendatacommons.org/licenses/odbl/1-0/" },
        { text: "." },
      ],
    });
  }
  return credits;
}

/** Under the day's meals, where some of them this app version cannot read (the food hunt's B1). */
export function unshownWords(n: number): string {
  return n === 1 ? "1 meal can’t be shown here. Update the app to see it." : `${count(n)} meals can’t be shown here. Update the app to see them.`;
}

/** Under the plate, where a meal of the day this app version cannot read is not in its numbers. */
export function notCountedWords(n: number): string {
  return n === 1 ? "1 meal isn’t counted. Update the app to see it." : `${count(n)} meals aren’t counted. Update the app to see them.`;
}

/** The rings' line while a meal logged with no signal has no numbers yet. */
export function uncountedWords(n: number): string {
  return n === 1
    ? "1 meal is waiting for its numbers. They come once it is sent."
    : `${count(n)} meals are waiting for their numbers. They come once they are sent.`;
}
