// Your runs (ROADMAP Stage 5 37c-i): every run the person saved, newest first, under its month with
// the whole month's runs and distance; runs still on the phone at the top; more as the list is
// scrolled. The small calendar button picks a day, and the list opens there (Kd, 2026-11-07).
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { runPageSchema, type RunMonthTotal, type RunSummary, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { FadesAtTop } from "../../look/TopStrip";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { PastDaysNote, dayStand, lastDaysWords, localDay, usePastDays, usePastFrom } from "../pro/PastDays";
import { KeptRunWhen, RefusedRuns } from "./RefusedRuns";
import { RunCalendar, monthWords } from "./RunCalendar";
import { RunPage, RUNS_PATH } from "./RunPage";
import { RunRow } from "./RunRow";
import { useRunOutbox } from "./RunOutbox";
import { useWatchRuns, watchRunsChanged } from "../../watch/WatchRuns";
import { distance, runWhen, unitWord } from "./runWords";

const PAGE = 20;

interface Listed {
  items: RunSummary[];
  next: string | null;
  months: Map<string, RunMonthTotal>;
  total: { runs: number; distanceM: number } | null;
  /** The number of the first read these runs came from: "More runs" goes on from that read only. */
  read: number;
  /** The day these runs are on and before; null for the newest. */
  upTo: string | null;
}
const EMPTY: Listed = { items: [], next: null, months: new Map(), total: null, read: 0, upTo: null };

/** The most runs one read gives (the server's own limit). */
const MOST_READ = 100;

/** `stale`: a list is shown, and reading it again failed. */
type Status = "loading" | "ok" | "stale" | "failed";

const runsWords = (runs: number, metres: number, units: Units): string =>
  `${String(runs)} ${runs === 1 ? "run" : "runs"} · ${distance(metres, units)} ${unitWord(units)}`;

/** "Fri 6 Nov" for a day YYYY-MM-DD. */
const dayWords = (day: string): string => runWhen(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))).split(" · ")[0] ?? day;

export function RunsPage({ open, units, onClose, onStart }: { open: boolean; units: Units; onClose: () => void; onStart: () => void }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const insets = useSafeAreaInsets();
  const { view } = useRunOutbox();
  const watchChanged = watchRunsChanged(useWatchRuns().view);
  const [listed, setListed] = useState<Listed>(EMPTY);
  const [status, setStatus] = useState<Status>("loading");
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const [upTo, setUpTo] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  // A plan that shows only its last days (21e-iv-a): the server sends those runs alone, and the page says so.
  const pastDays = usePastDays();
  const pastFrom = usePastFrom();
  const [changed, setChanged] = useState(0);
  // Each first read is numbered: an answer to an older one (a day picked since) is dropped.
  const reading = useRef(0);

  /** An answer drawn only for the person who asked, while it is still the newest read. */
  const stillMine = useCallback((number: number): boolean => {
    const now = session.state();
    return number === reading.current && now.kind === "in" && now.user.id === me;
  }, [session, me]);

  // How many runs the list holds, read through a ref: read again, it reads as many as were shown, so it
  // stays where the person was. A day picked, or Show newest, reads its first page only.
  const shownCount = useRef(0);
  shownCount.current = listed.upTo === upTo ? listed.items.length : 0;
  const statusNow = useRef(status);
  statusNow.current = status;

  const first = useCallback(async () => {
    reading.current += 1;
    const mine = reading.current;
    // A "More runs" still on its way belongs to the list as it was.
    setMore("idle");
    const want = Math.max(PAGE, shownCount.current);
    const answer = await session.signedIn({ method: "GET", path: `${RUNS_PATH}?limit=${String(Math.min(MOST_READ, want))}${upTo === null ? "" : `&upTo=${upTo}`}` }, runPageSchema);
    if (!stillMine(mine)) return;
    if (answer.kind !== "ok") {
      // A list already shown stays, says it could not be read again, and More runs still goes on from it.
      const shown = statusNow.current === "ok" || statusNow.current === "stale";
      setStatus(shown ? "stale" : "failed");
      if (shown) setListed((was) => ({ ...was, read: mine }));
      return;
    }
    const items = [...answer.data.items];
    const months = new Map(answer.data.months.map((m) => [m.month, m]));
    let next = answer.data.nextCursor;
    // Past the server's most a read, page on from the cursor until as many runs as were shown are read again: a
    // rename or a run sent never cuts a list scrolled back past 100 down to 100 (the second running hunt, E7). A page
    // that fails leaves More runs to go on from where the reading stopped.
    while (items.length < want && next !== null) {
      const page = await session.signedIn({ method: "GET", path: `${RUNS_PATH}?limit=${String(Math.min(MOST_READ, want - items.length))}&cursor=${encodeURIComponent(next)}` }, runPageSchema);
      if (!stillMine(mine)) return;
      if (page.kind !== "ok") break;
      const seen = new Set(items.map((r) => r.id));
      items.push(...page.data.items.filter((r) => !seen.has(r.id)));
      for (const m of page.data.months) months.set(m.month, m);
      next = page.data.nextCursor;
    }
    setListed({ items, next, months, total: answer.data.total, read: mine, upTo });
    setStatus("ok");
  }, [session, upTo, stillMine]);

  // Read when the page opens, when a day is picked, when a run is sent or changed.
  useEffect(() => {
    if (!open) return;
    void first();
  }, [open, first, view.sent, watchChanged, changed]);
  // Closed: nothing of the list is kept, so it is never drawn again before a new read lands.
  useEffect(() => {
    if (open) return;
    reading.current += 1;
    setListed(EMPTY);
    setUpTo(null);
    setSaid(null);
    setStatus("loading");
    setMore("idle");
  }, [open]);

  const loadMore = useCallback(async () => {
    const cursor = listed.next;
    // Only from the newest list: a day picked, or the list read again, since it was shown is not gone on from.
    const mine = listed.read;
    if (cursor === null || more === "loading" || mine !== reading.current) return;
    setMore("loading");
    const answer = await session.signedIn({ method: "GET", path: `${RUNS_PATH}?limit=${String(PAGE)}&cursor=${encodeURIComponent(cursor)}` }, runPageSchema);
    if (!stillMine(mine)) return;
    if (answer.kind !== "ok") {
      setMore("failed");
      return;
    }
    setListed((was) => {
      const months = new Map(was.months);
      for (const m of answer.data.months) months.set(m.month, m);
      const seen = new Set(was.items.map((r) => r.id));
      return { items: [...was.items, ...answer.data.items.filter((r) => !seen.has(r.id))], next: answer.data.nextCursor, months, total: was.total, read: was.read, upTo: was.upTo };
    });
    setMore("idle");
  }, [listed.next, listed.read, more, session, stillMine]);

  // The runs under their months, in the list's order.
  const groups: { month: string; runs: RunSummary[] }[] = [];
  for (const run of listed.items) {
    const month = run.day.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.month === month) last.runs.push(run);
    else groups.push({ month, runs: [run] });
  }
  const total = listed.total;

  const hero = (
    <View>
      <PictureTop
        picture="runners"
        tall={0.62}
        title="Your runs"
        foot={
          <Txt kind="small" colour="textSoft">
            {total === null
              ? " "
              : total.runs === 0
                ? pastDays === null
                  ? "No runs yet"
                  : `No runs in ${lastDaysWords(pastDays)}`
                : `${runsWords(total.runs, total.distanceM, units)}${pastDays === null ? "" : ` in ${lastDaysWords(pastDays)}`}`}
          </Txt>
        }
      />
      {/* Part of the picture, so it scrolls with it, and fades as it nears the phone's clock (21j). */}
      <FadesAtTop testID="runs-calendar" style={[styles.calendarAt, { top: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pick a day"
          onPress={() => {
            setPicking(true);
          }}
          style={styles.calendar}
        >
          <Icon name="calendar" size={20} />
        </Pressable>
      </FadesAtTop>
    </View>
  );

  return (
    <CoverPage open={open} title="Your runs" onClose={onClose} hero={hero} onNearEnd={() => void loadMore()}>
      {said === null ? null : (
        <Txt kind="small" colour="goodText">
          {said}
        </Txt>
      )}
      {upTo === null ? null : (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            {`Runs on ${dayWords(upTo)} and before`}
          </Txt>
          <Button
            label="Show newest"
            kind="link"
            onPress={() => {
              setSaid(null);
              setStatus("loading");
              setUpTo(null);
            }}
          />
        </View>
      )}
      {/* A run the server has already, its answer lost on the way, is in the list: not shown again as waiting (E7). */}
      {view.waiting.filter((r) => !listed.items.some((item) => item.id === r.runId)).map((r) => (
        <View key={r.runId} style={styles.waiting}>
          <View style={styles.waitingIcon}>
            <Icon name="cloud" size={18} colour="gold" />
          </View>
          <View style={styles.grow}>
            <Txt kind="strong">{r.name}</Txt>
            <KeptRunWhen run={r} units={units} />
            <Txt kind="small" colour="textSoft">
              {view.failing.includes(r.runId) ? "Not sent yet. Trying again soon." : "Waiting to send. It goes when you're online."}
            </Txt>
          </View>
        </View>
      ))}
      <RefusedRuns units={units} />
      {status === "stale" ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Your runs couldn't refresh.
          </Txt>
          <Button label="Try again" kind="link" say="Refresh your runs" onPress={() => void first()} />
        </View>
      ) : null}
      {status === "loading" ? (
        <Txt kind="small">Loading your runs…</Txt>
      ) : status === "failed" ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Your runs couldn't load.
          </Txt>
          <Button label="Try again" kind="link" say="Try your runs again" onPress={() => void first()} />
        </View>
      ) : listed.items.length === 0 ? (
        upTo === null ? (
          <View style={styles.empty}>
            <Txt kind="body">{pastDays === null ? "No runs yet. Your runs show here once you save one." : `No runs in ${lastDaysWords(pastDays)}.`}</Txt>
            <Button label="Start a run" compact onPress={onStart} />
          </View>
        ) : dayStand(localDay(upTo), pastFrom) === "shown" ? (
          <Txt kind="body">{`No runs on ${dayWords(upTo)} or before.`}</Txt>
        ) : null
        // A day before the plan's days, or part of one (21e-iv-a review, H1): the note at the list's end says which days
        // are shown and that the older runs are kept, never "No runs on 3 Dec or before".
      ) : (
        groups.map((g) => {
          const whole = listed.months.get(g.month);
          return (
            <View key={g.month} style={styles.group}>
              <View style={styles.monthRow}>
                <Txt style={styles.monthName}>{monthWords(g.month)}</Txt>
                {/* A plan's last days (21e-iv-a review, L1): the month's own total would count only those, so the page's
                    head says the days' total and the month line says none. */}
                {whole === undefined || pastDays !== null ? null : (
                  <Txt kind="small" colour="textFaint">
                    {runsWords(whole.runs, whole.distanceM, units)}
                  </Txt>
                )}
              </View>
              <View style={styles.box}>
                {g.runs.map((run, i) => (
                  <RunRow key={run.id} run={run} units={units} line={i > 0} onOpen={setOpened} />
                ))}
              </View>
            </View>
          );
        })
      )}
      {more === "failed" ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            More runs couldn't load.
          </Txt>
          <Button label="Try again" kind="link" say="Try more runs again" onPress={() => void loadMore()} />
        </View>
      ) : listed.next !== null && (status === "ok" || status === "stale") ? (
        <Button label={more === "loading" ? "Loading…" : "More runs"} kind="link" style={styles.centred} onPress={() => void loadMore()} />
      ) : null}
      {/* At the list's end: which days it holds, that the older runs are kept, and KWAZO Pro. */}
      {(status === "ok" || status === "stale") && listed.next === null ? <PastDaysNote things="runs" /> : null}
      <RunCalendar
        open={picking}
        start={upTo}
        units={units}
        onClose={() => {
          setPicking(false);
        }}
        onPick={(day) => {
          setPicking(false);
          setSaid(null);
          setStatus("loading");
          setUpTo(day);
        }}
      />
      <RunPage
        runId={opened}
        units={units}
        onClose={() => {
          setOpened(null);
        }}
        onChanged={() => {
          setChanged((n) => n + 1);
        }}
        onDeleted={(gone) => {
          // Taken out where it stood, its month and the total less it: the list stays where the person was.
          setListed((was) => {
            const run = was.items.find((r) => r.id === gone.id);
            if (run === undefined) return was;
            const months = new Map(was.months);
            const month = months.get(run.day.slice(0, 7));
            if (month !== undefined) months.set(month.month, { ...month, runs: Math.max(0, month.runs - 1), distanceM: Math.max(0, month.distanceM - run.distanceM) });
            const total = was.total === null ? null : { runs: Math.max(0, was.total.runs - 1), distanceM: Math.max(0, was.total.distanceM - run.distanceM) };
            return { ...was, items: was.items.filter((r) => r.id !== gone.id), months, total };
          });
          setSaid(`${gone.name} was deleted.`);
        }}
      />
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  centred: { alignSelf: "center" },
  calendarAt: { position: "absolute", right: 8 },
  calendar: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.veil,
    borderWidth: 1,
    borderColor: colours.lineStrong,
  },
  waiting: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, padding: 13, backgroundColor: colours.goldFill, borderWidth: 1, borderColor: colours.goldLine },
  waitingIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colours.goldFill },
  empty: { gap: 12, alignItems: "flex-start" },
  group: { gap: 8 },
  monthRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, paddingHorizontal: 4 },
  monthName: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, letterSpacing: 1.5, textTransform: "uppercase", color: colours.textSoft },
  box: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, paddingHorizontal: 14 },
});
