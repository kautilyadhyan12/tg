import { appWorkoutSchema, type AppWorkout } from "@app/shared";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import type { Shape } from "../../session/calls";
import { useSession } from "../../session/SessionProvider";
import { hoursWords } from "../dashboard/words";
import { dayTitle, pastWhen } from "../progress/calendarRules";
import { dayKeyOf } from "../progress/progressRules";
import { HeartLine, Tile, Wall } from "./WorkoutParts";
import { clock } from "./words";

// A gym workout from a watch, looked back on (ROADMAP Stage 5 item 40d): opened from Recent Activity on Today and from a
// day of Progress's Calendar. The same look as a workout recorded in KWAZO (`PastWorkout`): its time and calories on the
// wall timer, its heart rate, its kind and the app it came from; Delete, after which it never comes back from that app.

export const appWorkoutPath = (id: string): string => `/v1/training/app-workouts/${encodeURIComponent(id)}`;

const NO_CONNECTION = "No connection. Try again.";
const nothing: Shape<null> = { safeParse: (raw) => (raw === null ? { success: true, data: null } : { success: false }) };

type Read = { kind: "loading" } | { kind: "ok"; workout: AppWorkout } | { kind: "gone" } | { kind: "failed" };

/** "Strength training · From Garmin Connect", or the app alone where the name is the kind's. */
export const appWorkoutFrom = (w: Pick<AppWorkout, "name" | "kindName" | "fromApp">): string => (w.name === w.kindName ? `From ${w.fromApp}` : `${w.kindName} · From ${w.fromApp}`);

/** `workoutId` null: closed. `onDeleted`: it was deleted, here or on another phone, and the page closes; the place it was
 *  opened from says so, with its name. */
export function AppWorkoutPage({ workoutId, onClose, onDeleted }: { workoutId: string | null; onClose: () => void; onDeleted: (name: string) => void }) {
  const { session } = useSession();
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [asked, setAsked] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  useEffect(() => {
    if (workoutId === null) return undefined;
    let live = true;
    setRead({ kind: "loading" });
    void session.signedIn({ method: "GET", path: appWorkoutPath(workoutId) }, appWorkoutSchema).then((answer) => {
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
  const today = dayKeyOf(new Date());

  const remove = async () => {
    if (workoutId === null || busy) return;
    setBusy(true);
    setTrouble(null);
    const answer = await session.signedIn({ method: "DELETE", path: appWorkoutPath(workoutId) }, nothing);
    setBusy(false);
    // Deleted now, or already, on this phone or another: gone either way.
    if (answer.kind === "ok" || (answer.kind === "refused" && answer.status === 404)) {
      setDeleting(false);
      onDeleted(read.kind === "ok" ? read.workout.name : "The workout");
      onClose();
      return;
    }
    setTrouble(answer.kind === "no_answer" || answer.message === "" ? NO_CONNECTION : answer.message);
  };

  const title = w === null ? "Workout" : w.name;
  const hero = <PictureTop picture="exhero" tall={0.7} {...(w === null ? {} : { eyebrow: pastWhen(new Date(w.startedAt), today), title })} />;

  return (
    <CoverPage open={workoutId !== null} title={title} onClose={onClose} hero={hero}>
      {read.kind === "loading" ? (
        <Txt kind="small">Loading your workout…</Txt>
      ) : read.kind === "gone" ? (
        <Txt kind="body">This workout is no longer in your history.</Txt>
      ) : read.kind === "failed" || w === null ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Your workout couldn't load.
          </Txt>
          <Button label="Try again" kind="link" say="Try your workout again" onPress={() => { setAsked((n) => n + 1); }} />
        </View>
      ) : (
        <>
          <Wall>
            <Tile label="Time" text={clock(w.movingS * 1000)} colour="ledAmber" />
            <Tile label="Kcal" text={w.kcal === null ? "888" : String(w.kcal)} colour={w.kcal === null ? "ledOff" : "ledRed"} say={w.kcal === null ? "not known" : `about ${String(w.kcal)} calories`} />
          </Wall>
          {w.heartAvg === null ? null : <HeartLine avg={w.heartAvg} max={w.heartMax} />}
          <View style={styles.row}>
            <Icon name="dumbbell" size={18} colour="orangeLight" />
            <Txt kind="body" colour="text" style={styles.grow}>
              {appWorkoutFrom(w)}
            </Txt>
          </View>
          <Button kind="dangerLink" label="Delete workout" style={styles.centredButton} onPress={() => { setTrouble(null); setDeleting(true); }} />
        </>
      )}
      <Sheet
        open={deleting}
        title="Delete this workout?"
        onClose={() => {
          setDeleting(false);
        }}
      >
        <Txt kind="body" colour="textSoft">
          {w === null ? "" : `${w.name}, ${hoursWords(Math.max(60_000, w.movingS * 1000))} on ${dayTitle(dayKeyOf(new Date(w.startedAt)), today)}, will be deleted. It won't come back from ${w.fromApp}. You can't undo this.`}
        </Txt>
        {trouble === null ? null : (
          <Txt kind="small" colour="badText">
            {trouble}
          </Txt>
        )}
        <Button kind="danger" label="Delete workout" wide busy={busy} onPress={() => void remove()} />
        <Button
          kind="link"
          label="Keep workout"
          style={styles.centredButton}
          onPress={() => {
            setDeleting(false);
          }}
        />
      </Sheet>
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  centredButton: { alignSelf: "center" },
});
