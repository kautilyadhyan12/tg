// A gym's run plan on the phone (ROADMAP Stage 5 37w; spec Part 6 §16.6; Kd's yes to the drawing, 2026-12-01):
// as the coach wrote it, by who wrote it, from the Monday after it first reached the member; each run with how
// hard to go and the coach's note, today's started with each step said; before week 1, when it starts; after
// its last week, finished; a gym that gave none says so, with Contact the gym. Nothing on it is changed from
// the phone, and a run past the member's own 10 % line is said beside it, never changed.
import { StyleSheet, View } from "react-native";
import { nextGymRun, type GymRunEffort, type GymRunToDo, type KeptRunGuide, type MemberGymRunDay, type MemberGymRunPlan, type MyGymRunPlan, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { fonts, Txt } from "../../look/Txt";
import { FromRow, initialsOf } from "../food/MealCard";
import { NoGymPlan } from "../food/GymMealPlan";
import {
  EFFORT_BARS,
  EFFORT_WORDS,
  OVER_LINE,
  finishedLine,
  gymPlanSub,
  gymRunParts,
  gymRunTitle,
  gymWeekLine,
  isGymRun,
  nextPlanLine,
  noGymRunPlanLine,
  notPlannedLine,
  runPlanEmailSubject,
  runsWord,
  startsLine,
} from "./gymRunWords";
import { dayName, weekLeftLine, weekdayShort } from "./runPlanWords";

/** Whose plan: the writer's initials, the plan's name, who wrote it and where the member is in it. */
export function GymRunFrom({ gym, plan }: { gym: Pick<MyGymRunPlan, "name">; plan: MemberGymRunPlan }) {
  return <FromRow cut badge={{ initials: initialsOf(plan.writtenBy ?? gym.name) }} title={plan.name} sub={gymPlanSub(plan)} />;
}

/** How hard to go, as three bars and the talk test: "Hard · only a word or two". */
export function EffortLine({ effort, full = true }: { effort: GymRunEffort; full?: boolean }) {
  const words = EFFORT_WORDS[effort];
  return (
    <View style={styles.effort} accessible accessibilityLabel={`${words.name} effort: ${words.line}`}>
      <View style={styles.gauge}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[styles.bar, { height: 4 + n * 4 }, n <= EFFORT_BARS[effort] ? styles.barOn : null]} />
        ))}
      </View>
      <Txt kind="small" style={styles.grow}>
        <Txt kind="small" colour="text" style={styles.effortName}>
          {words.name}
        </Txt>
        {full ? ` · ${words.line}` : ""}
      </Txt>
    </View>
  );
}

/** The coach's note, in their words, with who wrote it. */
export function CoachNote({ note, by }: { note: string; by: string | null }) {
  if (note === "") return null;
  return (
    <View style={styles.note}>
      <Txt kind="small" colour="text">{`“${note}”`}</Txt>
      {by === null ? null : <Txt kind="tiny">{by}</Txt>}
    </View>
  );
}

/** The run to do next: today's, or the next this week, with Start today's run under today's. */
export function GymNextRun({ plan, today, units, guide, onStartToday, compact = false }: {
  plan: MemberGymRunPlan;
  today: string;
  units: Units;
  guide: KeptRunGuide | null;
  onStartToday: ((guide: KeptRunGuide) => void) | null;
  compact?: boolean;
}) {
  const next = nextGymRun(plan.days, today);
  if (next === null) {
    return <Txt kind="small">{weekLeftLine(plan.days.filter((d) => isGymRun(d.run)).map((d) => d.done))}</Txt>;
  }
  return (
    <>
      <Txt kind="eyebrow">{next.today ? "Today’s run" : `Next run · ${dayName(next.day.weekday)}`}</Txt>
      <Txt kind="strong">{gymRunTitle(next.day.run, units)}</Txt>
      <RunDetail run={next.day.run} over={next.day.over} by={plan.writtenBy} compact={compact} />
      {guide !== null && onStartToday !== null ? (
        <Button label="Start today’s run" say="Start today’s run, with each step said" compact style={styles.start} onPress={() => { onStartToday(guide); }} />
      ) : null}
    </>
  );
}

/** A run's parts, effort, note and 10 % line, under its name. */
function RunDetail({ run, over, by, compact }: { run: GymRunToDo; over: boolean; by: string | null; compact: boolean }) {
  const parts = gymRunParts(run);
  return (
    <>
      {parts === null ? null : <Txt kind="small">{parts}</Txt>}
      <EffortLine effort={run.effort} full={!compact} />
      {compact ? null : <CoachNote note={run.note} by={by} />}
      {over ? (
        <Txt kind={compact ? "tiny" : "small"} colour="gold">
          {OVER_LINE}
        </Txt>
      ) : null}
    </>
  );
}

/** Before week 1: when it starts, how many runs week 1 holds and the first of them. */
export function GymPlanStarts({ plan, units }: { plan: MemberGymRunPlan; units: Units }) {
  const runs = plan.days.filter((d): d is MemberGymRunDay & { run: GymRunToDo } => isGymRun(d.run));
  const first = runs[0];
  return (
    <>
      <Txt kind="strong">{startsLine(plan.startsOn)}</Txt>
      <Txt kind="small">
        {first === undefined ? "Week 1 isn’t planned yet." : `Week 1 has ${runsWord(runs.length)}. The first is on ${dayName(first.weekday)}: ${gymRunTitle(first.run, units)}.`}
      </Txt>
    </>
  );
}

/** After its last week: finished, and who to ask for the next one. */
export function GymPlanFinished({ gym, plan }: { gym: MyGymRunPlan; plan: MemberGymRunPlan }) {
  return (
    <>
      <Txt kind="strong">{finishedLine(plan.name)}</Txt>
      <NoGymPlan gym={gym} line={nextPlanLine(gym.name)} subject={runPlanEmailSubject} />
    </>
  );
}

/** A gym that gave the member no run plan: the line, and Contact the gym. */
export function GymNoPlan({ gym }: { gym: MyGymRunPlan }) {
  return <NoGymPlan gym={gym} line={noGymRunPlanLine(gym.name)} subject={runPlanEmailSubject} />;
}

/** See plan: this week of the gym's plan, day by day, ticked as the runs are recorded, and the weeks after it;
 *  before week 1, week 1. Read only: the coach changes it, and the member sees it as written. */
export function GymRunWeekPage({ gym, today, units, onClose }: { gym: MyGymRunPlan | null; today: string; units: Units; onClose: () => void }) {
  const plan = gym?.plan ?? null;
  const shown = plan !== null && !plan.finished ? plan : null;
  const runs = shown === null ? [] : shown.days.filter((d): d is MemberGymRunDay & { run: GymRunToDo } => isGymRun(d.run));
  const by = shown?.writtenBy ?? null;
  const hero =
    shown === null || gym === null ? undefined : (
      <PictureTop
        picture="runner"
        tall={0.62}
        eyebrow={`${shown.name} · ${gym.name}`}
        title={`Week ${String(shown.week ?? 1)} of ${String(shown.weeks)}`}
        foot={
          <Txt kind="small" colour="textSoft">
            {[shown.week === null ? startsLine(shown.startsOn) : `${runsWord(runs.length)} this week`, by === null ? null : `By ${by}`].filter((x) => x !== null).join(" · ")}
          </Txt>
        }
      />
    );
  return (
    <CoverPage open={shown !== null} title="Training plan" onClose={onClose} {...(hero === undefined ? {} : { hero })}>
      {shown === null || gym === null ? null : (
        <>
          <View style={styles.list}>
            {runs.map((d, i) => (
              <View
                key={d.day}
                style={[styles.session, i === 0 ? null : styles.line]}
                accessible
                accessibilityLabel={`${weekdayShort(d.weekday)}${d.day === today ? ", today" : ""}: ${gymRunTitle(d.run, units)}. ${EFFORT_WORDS[d.run.effort].name} effort.${d.done ? " Done." : ""}`}
              >
                <Txt kind="tiny" colour={d.day === today ? "gold" : "textFaint"} style={styles.dayName}>
                  {weekdayShort(d.weekday).toUpperCase()}
                </Txt>
                <View style={styles.rowWords}>
                  <Txt kind="strong">{gymRunTitle(d.run, units)}</Txt>
                  <RunDetail run={d.run} over={d.over} by={null} compact={false} />
                </View>
                <View style={[styles.tick, d.done ? styles.tickDone : null]}>{d.done ? <Icon name="check" size={14} colour="onOrange" /> : null}</View>
              </View>
            ))}
            {runs.length === 0 ? (
              <Txt kind="small" style={styles.pad}>
                {shown.days.every((d) => d.run === null) ? notPlannedLine(gym.name) : "No runs this week."}
              </Txt>
            ) : null}
          </View>
          {shown.ahead.length === 0 ? null : (
            <>
              <View style={styles.monthRow}>
                <Txt kind="eyebrow">Upcoming weeks</Txt>
              </View>
              <View style={styles.list}>
                {shown.ahead.map((a, i) => (
                  <View key={a.week} style={[styles.ahead, i === 0 ? null : styles.line]}>
                    <Txt kind="strong">{`Week ${String(a.week)}`}</Txt>
                    <Txt kind="small">{gymWeekLine(a.days, units)}</Txt>
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  grow: { flexShrink: 1 },
  effort: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  gauge: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  bar: { width: 5, borderRadius: 2, backgroundColor: colours.lineStrong },
  barOn: { backgroundColor: colours.orange },
  effortName: { fontFamily: fonts.semibold },
  note: { marginTop: 6, borderLeftWidth: 2, borderLeftColor: colours.orangeLine, paddingLeft: 12, paddingVertical: 2, gap: 4 },
  start: { marginTop: 10, alignSelf: "flex-start" },
  list: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line },
  session: { flexDirection: "row", gap: 12, padding: 14, alignItems: "flex-start" },
  line: { borderTopWidth: 1, borderTopColor: colours.line },
  dayName: { width: 38, paddingTop: 3, fontFamily: fonts.bold, letterSpacing: 1 },
  rowWords: { flex: 1, gap: 3 },
  pad: { padding: 14 },
  tick: { width: 24, height: 24, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, alignItems: "center", justifyContent: "center" },
  tickDone: { backgroundColor: colours.orange, borderColor: colours.orange },
  monthRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 8, paddingHorizontal: 4 },
  ahead: { paddingHorizontal: 14, paddingVertical: 12, gap: 3 },
});
