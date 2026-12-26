import { historyWorkoutSchema, recordValues, EFFORT_WORDS, type HistoryWorkout } from "@app/shared";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { Txt } from "../../look/Txt";
import type { Units } from "../../library/records";
import { useSession } from "../../session/SessionProvider";
import { useNamed } from "../library/useLibrary";
import { SharePage } from "../share/SharePage";
import { SharePill } from "../share/SharePill";
import { pastWhen, workoutName } from "../progress/calendarRules";
import { dayKeyOf } from "../progress/progressRules";
import { blocksOf, kcalLine, recordRowOf, type ShownSet } from "./afterWords";
import { formBox, formSetOfHistory } from "./formWords";
import { serverFirst, workoutPath } from "./pastWords";
import { appMistake, FormBox, HeartLine, RecordsBox, SetBlocks, Tile, Wall } from "./WorkoutParts";
import { ReportPage } from "./ReportPage";
import { clock } from "./words";

// One of the person's workouts, looked back on (ROADMAP Stage 5 64a-v, Kd's drawing of 2026-11-22): opened from a day
// of Progress's calendar, from Recent Activity on Today, and from My Workout's History. The same look as the screen
// after a workout (64a-iii): the wall timer with the time trained, calories and sets, the new records, then every set,
// exercise by exercise. A workout of any age opens, a free plan's older than its 7 days too, as 61b's read allows. Share
// sits on its picture, across from its ✕ (39b), and shares the workout as this page reads it.

type Read = { kind: "loading" } | { kind: "ok"; workout: HistoryWorkout } | { kind: "gone" } | { kind: "failed" };

/** `workoutId` null: closed. */
export function PastWorkout({ workoutId, units, onClose }: { workoutId: string | null; units: Units; onClose: () => void }) {
  const { session } = useSession();
  const named = useNamed();
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [asked, setAsked] = useState(0);
  const [sharing, setSharing] = useState(false);
  // An exercise's form report, opened from its row in the Form box (65i-c).
  const [reporting, setReporting] = useState<string | null>(null);

  useEffect(() => {
    if (workoutId === null) return undefined;
    let live = true;
    setSharing(false);
    setReporting(null);
    setRead({ kind: "loading" });
    void session.signedIn({ method: "GET", path: workoutPath(workoutId) }, historyWorkoutSchema).then((answer) => {
      if (!live) return;
      if (answer.kind === "ok") setRead({ kind: "ok", workout: answer.data });
      else if (answer.kind === "refused" && answer.status === 404) setRead({ kind: "gone" });
      else setRead({ kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [workoutId, session, asked]);

  const w = read.kind === "ok" ? read.workout : null;
  const shown = useMemo(() => {
    if (w === null) return null;
    const sets: ShownSet[] = w.sets.map((s) => ({ ...s, place: s.position }));
    const records = recordValues(w);
    const name = serverFirst(named, new Map(w.sets.map((s) => [s.exercise, s.exerciseName])));
    // The workout's score as the server keeps it, the one it earned XP by; the sets' own and what the camera saw beside it.
    const formSets = w.sets.map(formSetOfHistory);
    const form = formBox(w.formScore, formSets, (exercise) => name(exercise).name, appMistake);
    return { blocks: blocksOf(sets, name, records, units), records: records.map((r) => recordRowOf(r, sets, units)), form, formSets, name };
  }, [w, named, units]);

  const title = w === null ? "Workout" : workoutName(w.name);
  const hero = (
    <PictureTop picture="exhero" tall={0.7} {...(w === null ? {} : { eyebrow: pastWhen(new Date(w.startedAt), dayKeyOf(new Date())) })} {...(w === null ? {} : { title })} />
  );

  return (
    <CoverPage
      open={workoutId !== null}
      title={title}
      onClose={onClose}
      hero={hero}
      {...(w === null ? {} : { pictureAction: <SharePill say={`Share ${title}`} onPress={() => { setSharing(true); }} /> })}
    >
      {read.kind === "loading" ? (
        <Txt kind="small">Loading your workout…</Txt>
      ) : read.kind === "gone" ? (
        <Txt kind="body">This workout is no longer in your history.</Txt>
      ) : read.kind === "failed" || w === null || shown === null ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Your workout couldn't load.
          </Txt>
          <Button label="Try again" kind="link" say="Try your workout again" onPress={() => { setAsked((n) => n + 1); }} />
        </View>
      ) : (
        <>
          <Wall>
            <Tile label="Time" text={w.durationMs === null ? "--:--" : clock(w.durationMs)} colour={w.durationMs === null ? "ledOff" : "ledAmber"} {...(w.durationMs === null ? { say: "not known" } : {})} />
            <Tile
              label="Kcal"
              text={w.kcalPoint === null ? "888" : String(w.kcalPoint)}
              colour={w.kcalPoint === null ? "ledOff" : "ledRed"}
              say={w.kcalPoint === null ? "not known" : `about ${String(w.kcalPoint)} calories`}
            />
            <Tile label="Sets" text={String(w.sets.length).padStart(2, "0")} colour="ledGreen" say={String(w.sets.length)} />
          </Wall>
          {w.kcalPoint === null ? null : (
            <Txt kind="small" style={styles.centre}>
              {kcalLine(w.kcalPoint, w.kcalWeightKg, units)}
            </Txt>
          )}
          {w.effort === null ? null : (
            <View style={styles.row} accessible accessibilityLabel={`How hard it was: ${String(w.effort)} of 5, ${EFFORT_WORDS[w.effort - 1] ?? ""}`}>
              <Txt kind="body" style={styles.grow}>
                How hard it was
              </Txt>
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Icon key={n} name="star" size={16} colour={n <= (w.effort ?? 0) ? "ledAmber" : "textFaint"} filled={n <= (w.effort ?? 0)} />
                ))}
              </View>
              <Txt kind="small" colour="ledAmber">
                {EFFORT_WORDS[w.effort - 1] ?? ""}
              </Txt>
            </View>
          )}
          {w.heartAvg === null ? null : <HeartLine avg={w.heartAvg} max={w.heartMax} />}
          {shown.form === null ? null : <FormBox form={shown.form} onOpen={setReporting} />}
          {shown.records.length === 0 ? null : <RecordsBox rows={shown.records} />}
          {shown.blocks.length === 0 ? <Txt kind="body">No sets were done in this workout.</Txt> : <SetBlocks blocks={shown.blocks} prSaid={shown.records.length > 0} />}
        </>
      )}
      {w === null || shown === null ? null : (
        <ReportPage exercise={reporting} sets={shown.formSets} named={shown.name} units={units} workoutId={w.workoutId} onServer="saved" onClose={() => { setReporting(null); }} />
      )}
      <SharePage what={sharing && w !== null ? { kind: "workout", id: w.workoutId, workout: w } : null} units={units} onClose={() => { setSharing(false); }} />
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  centre: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  stars: { flexDirection: "row", gap: 2 },
});
