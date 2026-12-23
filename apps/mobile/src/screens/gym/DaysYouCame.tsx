import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import type { GymAttendanceHistoryResponse, GymAttendanceVisit } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, objects, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import type { Answer } from "../../session/calls";
import {
  ADDED_LATER,
  FIRST_MONTH,
  MONTHS_SHORT,
  WEEK_HEADS,
  dayIn,
  dayLabel,
  emptyMonthNote,
  monthGrid,
  monthName,
  monthOfDay,
  monthWindow,
  shiftMonth,
  type ClockFormat,
  type DayCell,
} from "./visitsView";

// Attendance: one place's month of visits, under that place's shelves, on the place's own clock: a wall calendar (44a,
// Kd's drawing), the month on an orange strip on steel rings, and a flame on each day they came. A day they came is tapped for its times; the month's name opens every month.
//
// MOUNTED ONCE PER PLACE, KEYED BY ITS ID, so nothing here can carry one place's visits to another.
// It reads the month on screen when it is shown, when a month is stepped to, and each time `read`
// changes (the tab opened, the app back in front, the pass closed after a scan).

export const DAYS_COULD_NOT = "Couldn’t load your attendance.";
export const DAYS_MORE = "Some check-ins this month aren’t shown.";

export const historyPath = (gymId: string, window: { from: string; to: string }, cursor: string | null = null) =>
  `/v1/orgs/${encodeURIComponent(gymId)}/attendance/history?from=${window.from}&to=${window.to}${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}`;

/** The most answers read for one month: 100 check-ins each, more than anybody makes in a month. */
export const HISTORY_PAGES = 5;

export type FetchVisits = (path: string) => Promise<Answer<GymAttendanceHistoryResponse>>;

type Held =
  | { status: "loading" }
  | { status: "failed"; forMonth: string }
  | { status: "ready"; forMonth: string; visits: GymAttendanceVisit[]; zone: string; clock: ClockFormat; more: boolean };

/** The phone's own date, until the place's answer has said its zone. */
function phoneDay(now: Date): string {
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

interface DaysYouCameProps {
  gymId: string;
  /** Changed by the Gym tab when the month should be read again. */
  read: number;
  fetchVisits: FetchVisits;
}

export function DaysYouCame({ gymId, read, fetchVisits }: DaysYouCameProps) {
  const [held, setHeld] = useState<Held>({ status: "loading" });
  // The place's zone and clock, from its last answer: the month and today are the place's.
  const [zone, setZone] = useState<string | null>(null);
  // The month stepped to, or null for the place's month now.
  const [step, setStep] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  // Bumped by Try again; `trying` while its read is away.
  const [attempt, setAttempt] = useState(0);
  const [trying, setTrying] = useState(false);
  // The month picker is open.
  const [picking, setPicking] = useState(false);
  // Reads are numbered as they start: an answer stands only if no later read has started.
  const started = useRef(0);

  // The phone's clock, read again whenever the tab asks for a fresh read.
  const now = useNow(read);
  const today = zone === null ? null : dayIn(zone, now);
  const thisMonth = monthOfDay(today ?? phoneDay(now));
  const month = step ?? thisMonth;

  useEffect(() => {
    if (month === null) return undefined;
    const window = monthWindow(month);
    if (window === null) return undefined;
    started.current += 1;
    const number = started.current;
    let live = true;
    const readMonth = async () => {
      // The month's answers, page after page, while the server says there are more.
      const first = await fetchVisits(historyPath(gymId, window));
      if (first.kind !== "ok") return null;
      const { attendance } = first.data;
      const visits = [...attendance.visits];
      let cursor = attendance.nextCursor;
      for (let page = 1; cursor !== null && page < HISTORY_PAGES && live; page += 1) {
        const next = await fetchVisits(historyPath(gymId, window, cursor));
        if (next.kind !== "ok") break;
        visits.push(...next.data.attendance.visits);
        cursor = next.data.attendance.nextCursor;
      }
      return { attendance, visits, more: cursor !== null };
    };
    void readMonth().then((answer) => {
      if (!live || number !== started.current) return;
      setTrying(false);
      if (answer !== null) {
        setZone(answer.attendance.timezone);
        setHeld({
          status: "ready",
          forMonth: month,
          // Only this month's days, whatever the answer holds.
          visits: answer.visits.filter((visit) => visit.day >= window.from && visit.day < window.to),
          zone: answer.attendance.timezone,
          clock: answer.attendance.clockFormat,
          more: answer.more,
        });
      } else {
        // A month already on screen stays: a failed look again is no reason to take it away.
        setHeld((was) => (was.status === "ready" && was.forMonth === month ? was : { status: "failed", forMonth: month }));
      }
    });
    return () => {
      live = false;
    };
  }, [gymId, month, read, attempt, fetchVisits]);

  if (month === null) return null;
  const fresh = held.status !== "loading" && held.forMonth === month;
  const ready = fresh && held.status === "ready" ? held : null;
  const grid = monthGrid(month, ready?.visits ?? [], ready?.zone ?? "", ready?.clock ?? "24h", today);
  if (grid === null) return null;
  const opened = ready === null ? null : (grid.cells.find((cell) => cell.date === openDay && cell.came) ?? null);
  const atNow = thisMonth !== null && month >= thisMonth;
  const atFirst = month <= FIRST_MONTH;

  const move = (by: number) => {
    setOpenDay(null);
    setStep(shiftMonth(month, by));
  };

  const cells: (DayCell | null)[] = [...Array.from({ length: grid.leading }, () => null), ...grid.cells];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <View testID={`days-${gymId}`} style={styles.box}>
      <Txt kind="h2" style={styles.heading}>
        Attendance
      </Txt>
      <View style={styles.calendar}>
        <View style={styles.strip}>
          <MonthArrow icon="back" say="Previous month" onPaper disabled={atFirst} onPress={() => { move(-1); }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${monthName(month, thisMonth)}, choose a month`}
            onPress={() => { setPicking(true); }}
            style={({ pressed }) => [styles.monthButton, pressed ? styles.pressed : null]}
          >
            <Txt kind="printed" colour="onStrip" fit numberOfLines={1} style={styles.month}>
              {monthName(month, thisMonth)}
            </Txt>
            <Icon name="down" size={14} colour="onStrip" />
          </Pressable>
          <MonthArrow icon="go" say="Next month" onPaper disabled={atNow} onPress={() => { move(1); }} />
        </View>

        {fresh && held.status === "failed" ? (
          <View style={styles.failed}>
            <Txt kind="paperSmall" colour="inkBad">
              {DAYS_COULD_NOT}
            </Txt>
            <Button
              label="Try again"
              kind="dark"
              small
              busy={trying}
              onPress={() => {
                setTrying(true);
                setAttempt((n) => n + 1);
              }}
            />
          </View>
        ) : (
          <>
            <View style={[styles.weeks, ready === null ? styles.waiting : null]} accessibilityState={{ busy: ready === null }}>
              <View style={styles.week}>
                {WEEK_HEADS.map((head) => (
                  <Txt key={head} kind="tiny" colour="inkFaint" style={styles.weekHead}>
                    {head}
                  </Txt>
                ))}
              </View>
              {weeks.map((week) => (
                <View key={week.find((cell) => cell !== null)?.date ?? "none"} style={styles.week}>
                  {week.map((cell, i) =>
                    cell === null ? (
                      <View key={`blank-${String(i)}`} style={styles.cell} />
                    ) : (
                      <Day key={cell.date} cell={cell} monthName={monthName(month, null)} onPress={() => { setOpenDay(cell.date); }} />
                    ),
                  )}
                </View>
              ))}
            </View>
            {ready !== null && grid.cells.every((cell) => !cell.came) ? (
              <Txt kind="paperSmall" style={styles.note}>
                {emptyMonthNote(month, thisMonth)}
              </Txt>
            ) : null}
            {ready?.more === true ? (
              <Txt kind="paperSmall" style={styles.note}>
                {DAYS_MORE}
              </Txt>
            ) : null}
          </>
        )}
        <View style={styles.rings} pointerEvents="none">
          {RINGS.map((ring) => (
            <View key={ring} style={styles.ring} />
          ))}
        </View>
        <View style={styles.curl} pointerEvents="none">
          <Svg width={CURL} height={CURL} viewBox="0 0 24 24">
            <Path d="M24 0V24H0Z" fill={colours.page} />
            <Path d="M24 0H0V24Z" fill={colours.paperFold} />
          </Svg>
        </View>
      </View>

      <Sheet open={opened !== null} title={opened === null ? "" : dayLabel(opened.date)} onClose={() => { setOpenDay(null); }}>
        {opened === null ? null : (
          <View style={styles.visits}>
            {(opened.times.length > 0 ? opened.times : [""]).map((time, i, all) => (
              <View key={`${String(i)}-${time}`} style={[styles.visit, i < all.length - 1 ? styles.visitLine : null]}>
                <Flame size={22} />
                <Txt colour="text" style={styles.grow}>
                  {time === ADDED_LATER ? ADDED_LATER : "Checked in"}
                </Txt>
                {time === ADDED_LATER || time === "" ? null : <Txt colour="text" style={styles.time}>{time}</Txt>}
              </View>
            ))}
          </View>
        )}
      </Sheet>

      <MonthPicker
        open={picking}
        month={month}
        thisMonth={thisMonth}
        onClose={() => { setPicking(false); }}
        onPick={(picked) => {
          setPicking(false);
          setOpenDay(null);
          setStep(picked);
        }}
      />
    </View>
  );
}

/** Every month of a year, to jump to one: the months after this one are not offered. */
function MonthPicker({
  open,
  month,
  thisMonth,
  onClose,
  onPick,
}: {
  open: boolean;
  month: string;
  thisMonth: string | null;
  onClose: () => void;
  onPick: (month: string) => void;
}) {
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  // Opened on the year of the month on screen.
  useEffect(() => {
    if (open) setYear(Number(month.slice(0, 4)));
  }, [open, month]);
  const lastYear = thisMonth === null ? Infinity : Number(thisMonth.slice(0, 4));
  const firstYear = Number(FIRST_MONTH.slice(0, 4));
  const rows = [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => r * 4 + c));
  return (
    <Sheet open={open} title="Choose a month" onClose={onClose}>
      <View style={styles.yearRow}>
        <MonthArrow icon="back" say="Previous year" disabled={year <= firstYear} onPress={() => { setYear((y) => y - 1); }} />
        <Txt kind="printed" colour="text" style={styles.year}>
          {String(year)}
        </Txt>
        <MonthArrow icon="go" say="Next year" disabled={year >= lastYear} onPress={() => { setYear((y) => y + 1); }} />
      </View>
      <View style={styles.monthGrid}>
        {rows.map((row) => (
          <View key={row[0]} style={styles.monthRow}>
            {row.map((index) => {
              const key = `${String(year).padStart(4, "0")}-${String(index + 1).padStart(2, "0")}`;
              const later = (thisMonth !== null && key > thisMonth) || key < FIRST_MONTH;
              const on = key === month;
              const name = MONTHS_SHORT[index] ?? "";
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${name} ${String(year)}`}
                  accessibilityState={{ disabled: later, selected: on }}
                  disabled={later}
                  onPress={() => { onPick(key); }}
                  style={({ pressed }) => [styles.monthCell, on ? styles.monthOn : null, later ? styles.off : null, pressed ? styles.pressed : null]}
                >
                  <Txt colour={on ? "onStrip" : "ink"} style={styles.monthWord}>
                    {name}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** The phone's clock, looked at again each time `key` changes. */
function useNow(key: number): Date {
  const [now, setNow] = useState(() => new Date());
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setNow(new Date());
  }, [key]);
  return now;
}

/** `onPaper`: on the calendar's orange strip, its arrow in ink. */
function MonthArrow({ icon, say, disabled = false, onPaper = false, onPress }: { icon: "back" | "go"; say: string; disabled?: boolean; onPaper?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={say}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={ARROW_SLOP}
      style={({ pressed }) => [styles.arrow, onPaper ? styles.arrowOnPaper : null, disabled ? styles.off : null, pressed ? styles.pressed : null]}
    >
      <Icon name={icon} size={17} colour={onPaper ? "onStrip" : "text"} />
    </Pressable>
  );
}

/** A day they came is a flame with its date in white, as the browser draws it (Kd, 2026-10-28); today is
 *  its date in orange, underlined; any other day is its date alone. */
function Day({ cell, monthName: name, onPress }: { cell: DayCell; monthName: string; onPress: () => void }) {
  const month = name.split(" ")[0] ?? "";
  return (
    <Pressable
      accessibilityRole={cell.came ? "button" : "text"}
      accessibilityLabel={`${String(cell.day)} ${month}${cell.today ? ", today" : ""}${cell.came ? ", checked in" : ""}`}
      disabled={!cell.came}
      onPress={onPress}
      style={[styles.cell, cell.future ? styles.future : null]}
    >
      <View style={styles.mark}>
        {cell.came ? (
          <View style={styles.flame} pointerEvents="none">
            <Flame size={FLAME} />
          </View>
        ) : null}
        <Txt colour={cell.came ? "onOrange" : cell.today ? "inkOrange" : "ink"} style={cell.came ? styles.cameNumber : cell.today ? styles.todayNumber : styles.number}>
          {cell.day}
        </Txt>
        {cell.today && !cell.came ? <View style={styles.todayLine} /> : null}
      </View>
    </Pressable>
  );
}

/** The flame of a day they came. */
function Flame({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colours.orangeLight} />
          <Stop offset="1" stopColor={colours.orange} />
        </LinearGradient>
      </Defs>
      <Path d={FLAME_SHAPE} fill="url(#flame)" />
    </Svg>
  );
}

const ARROW_SLOP = { top: 4, bottom: 4, left: 4, right: 4 };
// A solid flame that fills its day; its date sits in the round lower part, centred at 15.5 of 24.
const FLAME = 46;
/** The calendar's steel rings, and its turned corner. */
const RINGS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const CURL = 24;
const FLAME_SHAPE =
  "M12 1.5c.6 3.2 2.6 5.3 4.4 7.3 1.8 2 3.1 3.9 3.1 6.7a7.5 7.5 0 0 1-15 0c0-2.6 1.2-4.6 2.6-6.1.2 1.4.7 2.3 1.5 2.8C8.8 8.6 10.4 4.6 12 1.5z";

const styles = StyleSheet.create({
  box: { gap: 18, marginTop: 4 },
  heading: { fontSize: 18, ...WHOLE_LETTERS, letterSpacing: 0 },
  calendar: { borderRadius: 14, paddingBottom: 16, backgroundColor: colours.paperMiddle, experimental_backgroundImage: objects.paper, boxShadow: shadows.object },
  strip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 18,
    paddingBottom: 8,
    paddingHorizontal: 12,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    backgroundColor: colours.orange,
    experimental_backgroundImage: objects.strip,
  },
  rings: { position: "absolute", top: -13, left: 26, right: 26, flexDirection: "row", justifyContent: "space-between" },
  ring: { width: 10, height: 26, borderRadius: 5, backgroundColor: colours.barSteel, experimental_backgroundImage: objects.ring, boxShadow: shadows.wax },
  curl: { position: "absolute", right: 0, bottom: 0, width: CURL, height: CURL },
  failed: { gap: 10, alignItems: "flex-start", paddingTop: 14, paddingHorizontal: 16 },
  note: { paddingTop: 8, paddingLeft: 16, paddingRight: 32 },
  grow: { flex: 1 },
  monthButton: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: sizes.press, paddingHorizontal: 4 },
  month: { flexShrink: 1, fontSize: 18, ...WHOLE_LETTERS, letterSpacing: 1.5 },
  arrow: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colours.fieldLine },
  arrowOnPaper: { backgroundColor: colours.stripRound },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.8 },
  weeks: { paddingTop: 10, paddingHorizontal: 8 },
  waiting: { opacity: 0.4 },
  week: { flexDirection: "row" },
  weekHead: { flex: 1, textAlign: "center", fontFamily: fonts.bold, letterSpacing: 0.5, textTransform: "uppercase" },
  cell: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 50 },
  // The days still to come: there, and quiet.
  future: { opacity: 0.5 },
  mark: { minWidth: FLAME, minHeight: FLAME, alignItems: "center", justifyContent: "center" },
  flame: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  todayNumber: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  todayLine: { width: 20, height: 2.5, borderRadius: sizes.round, marginTop: 1, backgroundColor: colours.orange },
  cameNumber: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, paddingTop: 12 },
  visits: { gap: 4 },
  visit: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.press },
  visitLine: { borderBottomWidth: 1, borderBottomColor: colours.line },
  time: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  yearRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  year: { fontSize: 20, ...WHOLE_LETTERS, letterSpacing: 1 },
  monthGrid: { gap: 8 },
  monthRow: { flexDirection: "row", gap: 8 },
  // One edge whichever is picked: Android closed the app where a gradient came as a border went (15b).
  monthCell: { flex: 1, minHeight: sizes.press, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colours.paperMiddle, experimental_backgroundImage: objects.paper },
  monthOn: { experimental_backgroundImage: objects.strip },
  monthWord: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
});
