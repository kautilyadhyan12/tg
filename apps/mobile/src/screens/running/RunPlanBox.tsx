// Your run plan on the Running page (ROADMAP Stage 5 item 37d-i): Make my plan before any answers;
// this week as seven footprints (Kd, 2026-11-10: footprints, not circles), lit where a run was
// recorded, today's run under them, and See plan; in Safe mode, why there is none. Suggested or My plan
// across its top (37d-iii-b): My plan is the person's own week, Build my own and Edit plan. Each gym the person is
// a member of between them (37w): the run plan it gave them, as written.
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { CHECK_FIRST_OPTIONS, RUN_PLAN_SHOWS_GYMS, healthScreeningResponseSchema, type CheckFirst, type KeptRunGuide, type MemberGymRunDay, type PlanDay, type RunPlan, type RunPlanResponse, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { Options } from "../../look/Choice";
import { colours, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { pictures } from "../../look/pictures";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { HEALTH_PATH } from "../setup/useHealthStep";
import { GymNextRun, GymNoPlan, GymPlanFinished, GymPlanStarts, GymRunFrom, GymRunWeekPage } from "./GymRunPlan";
import { gymRunTitle, isGymRun } from "./gymRunWords";
import { guideOf, gymGuideOf } from "./runGuide";
import { OwnRunWeek } from "./OwnRunWeek";
import { ChoiceSwitch } from "../../look/ChoiceSwitch";
import { EXAMPLE_WEEK, EXAMPLE_WEEK_TODAY, exampleWeekLine } from "../pro/proExamples";
import { ExampleMark, GROUND, ProTeaser } from "../pro/ProTeaser";
import { RunChoiceRow, isSafeMode, runShownOf, shownDays, shownGym, useRunChoice, type RunShown } from "./RunChoice";
import { GOAL_WORDS, dayName, ownLine, overCapLine, planDistance, sessionDetail, sessionTitle, weekLeftLine, weekdayLetter } from "./runPlanWords";

export const RUN_PLAN_PATH = `/v1/geo/run-plan${RUN_PLAN_SHOWS_GYMS}`;

export type PlanRead = { kind: "loading" } | { kind: "failed"; again: () => void } | { kind: "ok"; data: RunPlanResponse };

/** "10K plan · Week 3 · 24 km"; "Couch to 5K · Week 1 of 9". */
export function weekLine(plan: Exclude<RunPlan, { kind: "none" }>, units: Units): string {
  if (plan.kind === "c25k") return `Couch to 5K · Week ${String(plan.week)} of 9`;
  const easier = plan.easier ? " · recovery week" : "";
  return `${GOAL_WORDS[plan.goal]} plan · Week ${String(plan.week)} · ${planDistance(plan.weekM, units)}${easier}`;
}

/** Why the plan held back this week, in one line, or null: the person's own ratings after their runs. */
export function heldLine(plan: Exclude<RunPlan, { kind: "none" }>): string | null {
  if (plan.kind === "c25k") return plan.repeat ? "Your last run felt very hard, so your next run is the same one again." : null;
  return plan.hard ? "Your runs last week felt very hard, so this week stays the same." : null;
}

/** Today's planned run, step by step (37d-ii), from the plan picked (37d-iii-b), a gym's too (37w); null on a
 *  rest day, before a gym's plan starts, after it ends, or with no plan. */
export function todayGuide(read: PlanRead, units: Units, picked: RunShown | null = null): KeptRunGuide | null {
  // Safe mode starts no run from any plan (spec Part 6 §16.6), whatever the reply carries.
  if (read.kind !== "ok" || isSafeMode(read.data)) return null;
  const shown = picked ?? runShownOf(read.data);
  if (shown.choice === "gym") {
    const plan = shownGym(read.data, shown)?.plan ?? null;
    const next = plan === null ? null : nextGymRunToday(plan.days, read.data.today);
    return next === null ? null : gymGuideOf(next, gymRunTitle(next, units));
  }
  const days = shownDays(read.data, shown);
  if (days === null) return null;
  const next = nextRun(days, read.data.today);
  if (next === null || !next.today || next.day.session === null) return null;
  return guideOf(next.day.session, sessionTitle(next.day.session, units));
}

/** A gym's run planned today and not yet done, or null. */
function nextGymRunToday(days: readonly MemberGymRunDay[], today: string) {
  const d = days.find((x) => x.day === today);
  return d !== undefined && isGymRun(d.run) && !d.done ? d.run : null;
}

/** Today's run, or the next one this week, or null. */
export function nextRun(days: readonly PlanDay[], today: string): { day: PlanDay; today: boolean } | null {
  const todays = days.find((d) => d.day === today && d.session !== null && !d.done);
  if (todays !== undefined) return { day: todays, today: true };
  // A later run already ticked (a run on another day counts toward it, 37d-i) is not next.
  const later = days.find((d) => d.day > today && d.session !== null && !d.done);
  return later === undefined ? null : { day: later, today: false };
}

/** Today in the phone's own time, YYYY-MM-DD. */
export const phoneToday = (now: Date = new Date()): string =>
  `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** A day's footprint: planned, done. */
export interface Print { day: string; weekday: number; planned: boolean; done: boolean; /** A gym's day its coach has not planned yet, said as such (24c). */ unplanned: boolean }
export const printsOf = (days: readonly PlanDay[]): Print[] => days.map((d) => ({ day: d.day, weekday: d.weekday, planned: d.session !== null, done: d.done, unplanned: false }));
export const gymPrintsOf = (days: readonly MemberGymRunDay[]): Print[] => days.map((d) => ({ day: d.day, weekday: d.weekday, planned: isGymRun(d.run), done: d.done, unplanned: d.run === null }));

/** This week: a footprint a day, lit when its run is done, outlined where one is planned, the day's
 *  letter gold today. */
export function FootprintWeek({ days, today }: { days: readonly Print[]; today: string }) {
  return (
    <View style={styles.week} accessibilityRole="summary">
      {days.map((d) => {
        const isToday = d.day === today;
        const planned = d.planned;
        const said = `${weekdayLetter(d.weekday)}: ${d.done ? "run done" : planned ? "run planned" : d.unplanned ? "not planned yet" : "rest"}${isToday ? ", today" : ""}`;
        return (
          <View key={d.day} style={styles.day} accessible accessibilityLabel={said}>
            <Txt kind="tiny" colour={isToday ? "gold" : "textFaint"} style={styles.letter}>
              {weekdayLetter(d.weekday)}
            </Txt>
            <View style={[styles.print, d.done ? styles.printDone : planned ? styles.printPlanned : null, isToday ? styles.printToday : null]}>
              <Icon name="footprints" size={17} colour={d.done ? "onOrange" : planned ? (isToday ? "gold" : "orange") : "textFaint"} filled={d.done} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** The day's run, or the next one, with Start today's run under it. */
function NextRunPart({ days, today, paces, units, guide, onStartToday }: {
  days: readonly PlanDay[];
  today: string;
  paces: Parameters<typeof sessionDetail>[1];
  units: Units;
  guide: KeptRunGuide | null;
  onStartToday: ((guide: KeptRunGuide) => void) | null;
}) {
  const next = nextRun(days, today);
  return (
    <View style={styles.next}>
      {next === null || next.day.session === null ? (
        <Txt kind="small">{weekLeftLine(days.filter((d) => d.session !== null).map((d) => d.done))}</Txt>
      ) : (
        <>
          <Txt kind="eyebrow">{next.today ? "Today’s run" : `Next run · ${dayName(next.day.weekday)}`}</Txt>
          <Txt kind="strong">{sessionTitle(next.day.session, units)}</Txt>
          <Txt kind="small">{sessionDetail(next.day.session, paces, units)}</Txt>
          {guide !== null && onStartToday !== null ? (
            <Button
              label="Start today’s run"
              say="Start today’s run, with each step said"
              compact
              style={styles.make}
              onPress={() => {
                onStartToday(guide);
              }}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

/** onStartToday: Start today's run, step by step (37d-ii); null while a run is going on. took: a reply the
 *  person's own change brought (37d-iii-b). */
const EXAMPLE_CHOICES = [
  { key: "suggested", label: "Suggested", on: true, onPress: () => undefined },
  { key: "mine", label: "My plan", on: false, onPress: () => undefined },
];

export function RunPlanBox({
  read,
  took,
  units,
  onMake,
  onOpen,
  onCleared,
  onStartToday = null,
}: {
  read: PlanRead;
  took: (data: RunPlanResponse) => void;
  units: Units;
  onMake: () => void;
  onOpen: () => void;
  onCleared: () => void;
  onStartToday?: ((guide: KeptRunGuide) => void) | null;
}) {
  const [clearing, setClearing] = useState(false);
  const [building, setBuilding] = useState(false);
  const [gymWeekOpen, setGymWeekOpen] = useState(false);
  const choice = useRunChoice(read, took);
  if (read.kind === "loading") return null;
  if (read.kind === "failed") {
    return (
      <View style={[styles.box, styles.row]}>
        <Txt kind="small" style={styles.grow}>
          Your training plan couldn’t load.
        </Txt>
        <Button kind="link" label="Try again" say="Try your run plan again" onPress={read.again} />
      </View>
    );
  }
  const data = read.data;
  const plan = data.plan;
  // The run plan is KWAZO Pro's (21e-iii): the server answers a free person with the lock itself, after Safe mode; the
  // box keeps its title, and its week shows as a look under KWAZO Pro.
  if (plan?.kind === "none" && plan.why === "pro_only") {
    return (
      <View style={styles.box} testID="run-plan-box">
        <View style={styles.head}>
          <Txt kind="h3">Training plan</Txt>
          <ExampleMark />
        </View>
        <ProTeaser place="runPlan" ground={GROUND.box} inset={16} peek={150} mark={false}>
          <View style={styles.rowGap}>
            <ChoiceSwitch said="Whose plan" choices={EXAMPLE_CHOICES} trouble={null} />
          </View>
          <Txt kind="tiny" colour="textSoft">
            {exampleWeekLine(units)}
          </Txt>
          <FootprintWeek days={EXAMPLE_WEEK} today={EXAMPLE_WEEK_TODAY} />
        </ProTeaser>
      </View>
    );
  }
  const safe = isSafeMode(data);
  const picked = choice.shown ?? runShownOf(data);
  // Safe mode shows no run from any plan, so there is nothing to pick between (spec Part 6 §16.6).
  const row = safe ? null : (
    <View style={styles.rowGap}>
      <RunChoiceRow shown={picked} pick={choice.pick} trouble={choice.trouble} gyms={data.gyms} />
    </View>
  );
  const week = (
    <OwnRunWeek
      data={building ? data : null}
      units={units}
      onClose={() => {
        setBuilding(false);
      }}
      onSaved={(reply) => {
        setBuilding(false);
        took(reply);
      }}
    />
  );
  // The server's today, in the person's own time zone: the day the plan was worked out for.
  const today = data.today;
  const guide = todayGuide(read, units, picked);
  const paces = plan?.kind === "runner" ? plan.paces : null;

  // A gym's run plan (37w): as the coach wrote it, read only; Safe mode shows none of it.
  const gym = safe ? null : shownGym(data, picked);
  if (gym !== null) {
    const given = gym.plan;
    const during = given !== null && !given.finished && given.week !== null;
    return (
      <View style={styles.box} testID="run-plan-box">
        <View style={styles.head}>
          <Txt kind="h3">Training plan</Txt>
          {given !== null && !given.finished ? (
            <Button kind="link" label={during ? "View plan" : "See week 1"} say={`See ${gym.name}’s run plan`} onPress={() => { setGymWeekOpen(true); }} />
          ) : null}
        </View>
        {row}
        {given === null ? (
          <GymNoPlan gym={gym} />
        ) : (
          <>
            <GymRunFrom gym={gym} plan={given} />
            {given.finished ? (
              <GymPlanFinished gym={gym} plan={given} />
            ) : !during ? (
              <GymPlanStarts plan={given} units={units} />
            ) : (
              <>
                <FootprintWeek days={gymPrintsOf(given.days)} today={today} />
                <View style={styles.next}>
                  <GymNextRun plan={given} today={today} units={units} guide={guide} onStartToday={onStartToday} />
                </View>
              </>
            )}
          </>
        )}
        <GymRunWeekPage gym={gymWeekOpen ? gym : null} today={today} units={units} onClose={() => { setGymWeekOpen(false); }} />
      </View>
    );
  }

  if (picked.choice === "mine" && !safe) {
    const own = data.own;
    if (own === null) {
      return (
        <View style={styles.box} testID="run-plan-box">
          <Txt kind="h3">Training plan</Txt>
          {row}
          <Txt kind="strong">No plan of your own yet.</Txt>
          <Txt kind="small">Choose a run or a rest day for each day of your week.</Txt>
          <Button label="Build my own" compact style={styles.make} onPress={() => { setBuilding(true); }} />
          {week}
        </View>
      );
    }
    const caution = overCapLine(own.days, data.capM, units);
    return (
      <View style={styles.box} testID="run-plan-box">
        <View style={styles.head}>
          <Txt kind="h3">Training plan</Txt>
          <Button kind="link" label="Edit plan" say="Edit your own run plan" onPress={() => { setBuilding(true); }} />
        </View>
        {row}
        <Txt kind="tiny" colour="textSoft">
          {ownLine(own.days, units)}
        </Txt>
        {caution === null ? null : (
          <Txt kind="small" colour="gold">
            {caution}
          </Txt>
        )}
        <FootprintWeek days={printsOf(own.days)} today={today} />
        <NextRunPart days={own.days} today={today} paces={paces} units={units} guide={guide} onStartToday={onStartToday} />
        {week}
      </View>
    );
  }

  if (plan === null || plan.kind === "none") {
    return (
      <View style={[styles.box, styles.withArt]} testID="run-plan-box">
        <View style={styles.art} pointerEvents="none">
          <Image source={pictures.runners} style={[styles.artPicture, safe ? styles.artFaint : null]} resizeMode="cover" />
        </View>
        <View style={styles.words}>
          <Txt kind="h3">Training plan</Txt>
          {row}
          <Txt kind="small">
            {safe
              ? "No training plan until a professional has cleared you to exercise. You can still record a run."
              : plan?.why === "not_for_me"
                ? "No training plan for now. Create one any time."
                : "A weekly plan built from your current running."}
          </Txt>
          {safe ? (
            <Button kind="link" label="I’ve been cleared" say="Change your health answer" onPress={() => { setClearing(true); }} />
          ) : (
            <Button label="Create plan" compact style={styles.make} onPress={onMake} />
          )}
        </View>
        <ClearedSheet open={clearing} onClose={() => { setClearing(false); }} onSaved={() => { setClearing(false); onCleared(); }} />
      </View>
    );
  }
  return (
    <View style={styles.box} testID="run-plan-box">
      <View style={styles.head}>
        <Txt kind="h3">Training plan</Txt>
        <Button kind="link" label="View plan" say="View your training plan" onPress={onOpen} />
      </View>
      {row}
      <Txt kind="tiny" colour="textSoft">
        {weekLine(plan, units)}
      </Txt>
      {heldLine(plan) === null ? null : (
        <Txt kind="small" colour="gold">
          {heldLine(plan)}
        </Txt>
      )}
      <FootprintWeek days={printsOf(plan.days)} today={today} />
      <NextRunPart days={plan.days} today={today} paces={paces} units={units} guide={guide} onStartToday={onStartToday} />
    </View>
  );
}

export { dayName };

/** Safe mode's way out: the health answer's second question, asked again here. */
export function ClearedSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { session } = useSession();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pick = async (checkFirst: CheckFirst) => {
    setSaving(true);
    setProblem(null);
    const answer = await session.signedIn({ method: "PUT", path: HEALTH_PATH, body: { hasCondition: true, checkFirst } }, healthScreeningResponseSchema);
    setSaving(false);
    if (answer.kind !== "ok") {
      setProblem("Couldn’t save that answer. Check your connection and try again.");
      return;
    }
    onSaved();
  };
  return (
    <Sheet open={open} title="Has a professional cleared you?" onClose={onClose}>
      <View style={styles.sheet}>
        <Options
          options={(["cleared", "not_yet"] as const).map((value) => ({ value, label: CHECK_FIRST_OPTIONS[value].label, desc: CHECK_FIRST_OPTIONS[value].detail }))}
          selected="not_yet"
          disabled={saving}
          onPick={(value) => void pick(value)}
        />
        {problem === null ? null : (
          <Txt kind="small" colour="badText">
            {problem}
          </Txt>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 8 },
  withArt: { overflow: "hidden", minHeight: 132 },
  art: { position: "absolute", top: 0, bottom: 0, right: 0, width: "44%" },
  artPicture: { width: "100%", height: "100%", opacity: 0.9 },
  artFaint: { opacity: 0.45 },
  words: { width: "58%", gap: 6, alignItems: "flex-start" },
  make: { marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  week: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  day: { alignItems: "center", gap: 6, minWidth: 34 },
  letter: { fontFamily: fonts.semibold },
  print: { width: 34, height: 34, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colours.lineStrong },
  printPlanned: { borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  printDone: { borderColor: colours.orange, backgroundColor: colours.orange, boxShadow: shadows.button },
  printToday: { borderColor: colours.gold },
  next: { marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: colours.line, gap: 3 },
  sheet: { gap: 12 },
  rowGap: { marginBottom: 4 },
});
