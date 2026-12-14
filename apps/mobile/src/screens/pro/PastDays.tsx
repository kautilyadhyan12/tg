// The free plan's last 7 days (ROADMAP Stage 5 21e-iv-a; Kd, rulings/2026-12-05-21e-plan.md: "Last 90 days should be 7
// days"): under a list of the person's past (runs, meals, body measurements, a calendar's day of workouts), for a person
// whose plan shows only its last days, as the server says (`history_days`): which days are shown, that the older ones are
// kept, and See KWAZO Pro, which opens the KWAZO Pro page. The server sends nothing older; this only says so. Nothing for
// a person whose plan shows every day, or while the plan is not known: nobody who pays is told of a limit.
import { StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Txt } from "../../look/Txt";
import { useProState } from "./ProState";
import { SEE_PRO } from "./ProTeaser";

/** What a list holds, in the words its page uses. */
export type PastThings = "runs" | "meals" | "entries" | "workouts";

/** How many of their last days the person's past is shown: null for every day, or while it is not known. */
export const usePastDays = (): number | null => useProState().pastDays;

/** The first of the plan's last `days` days, at its start, in the phone's own time: an earlier day's past is not sent. */
export function firstShownDay(days: number, now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

/** When the plan's days begin: the server's own instant (`history_from`), or, from a server that does not say, the start
 *  of the first of them on the phone's clock; null for every day, and while the plan is not known. */
export function usePastFrom(): Date | null {
  const { pastDays, pastFrom, pastHeard } = useProState();
  if (pastDays === null) return null;
  if (pastFrom === null || pastHeard === null) return firstShownDay(pastDays);
  return movedOn(pastFrom, pastHeard, new Date());
}

/** The server's first instant, moved on by as many days as the phone's date has changed since it was heard (its re-check,
 *  N1): an app left open past midnight marks the day that has just left the plan's days as the server does, before the
 *  next read. Calendar days, so a clock change moves it by a day, never by 23 or 25 hours. */
export function movedOn(from: Date, heard: Date, now: Date): Date {
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(heard.getFullYear(), heard.getMonth(), heard.getDate()).getTime()) / 86_400_000);
  if (days <= 0) return from;
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, from.getHours(), from.getMinutes(), from.getSeconds(), from.getMilliseconds());
}

/** Where a day of the phone's own calendar stands against the plan's first instant (21e-iv-a review, L2): `before` wholly
 *  older, so nothing of it is sent; `cut` its first hours older, as when the server counts days in another zone; `shown`. */
export type DayStand = "shown" | "cut" | "before";
export function dayStand(day: Date, from: Date | null): DayStand {
  if (from === null) return "shown";
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  if (next.getTime() <= from.getTime()) return "before";
  return start.getTime() < from.getTime() ? "cut" : "shown";
}

/** A day written "2026-12-03", as the phone's own day. */
export const localDay = (key: string): Date => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

/** "your last 7 days". */
export const lastDaysWords = (days: number): string => `your last ${String(days)} ${days === 1 ? "day" : "days"}`;

/** The note's two lines, for a plan that shows `days` days of `things`. */
export function pastDaysLines(days: number, things: PastThings): { head: string; line: string } {
  return { head: `Showing ${lastDaysWords(days)}`, line: `Any older ${things} are still saved. KWAZO Pro shows them all.` };
}

/** The note under a list, or nothing (`pastDays` null). `boxed`: on a box of its own, on a page; false inside a box or a
 *  sheet already. */
export function PastDaysNote({ things, boxed = true }: { things: PastThings; boxed?: boolean }) {
  const { pastDays, open } = useProState();
  if (pastDays === null) return null;
  const { head, line } = pastDaysLines(pastDays, things);
  return (
    <View style={[styles.note, boxed ? styles.box : null]} testID="past-days-note">
      <Txt kind="strong">{head}</Txt>
      <Txt kind="body">{line}</Txt>
      {/* The dim button, not the glowing main one (Kd, 2026-12-14): the page's own main button stays the brightest thing. */}
      <Button label={SEE_PRO} kind="soft" compact onPress={open} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  note: { gap: 6, alignItems: "flex-start" },
  box: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16 },
  button: { marginTop: 6 },
});
