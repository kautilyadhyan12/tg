// Settings' line for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04): where the signed-in person's one Set
// up stands, read from the very places the Steps box, Runs from a watch and Body's smart scale line (40c) read theirs, so
// they never disagree; Set up, Disconnect, and Allow where Android allows nothing (one Set up box again). A kind left off
// alone is said here, and its Allow is in its own place only, the Steps box, Runs from a watch or Body (Kd's ruling of
// 2026-12-04). On an iPhone the line is Apple Health's (41f-i), runs and workouts until 41f-ii brings steps and weight.
import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { othersWatchedHere } from "../screens/food/fileStore";
import { useSession } from "../session/SessionProvider";
import { DisconnectStep, Kinds, SetUpStep, kinds, phoneSteps, phoneWeight, useHealthLink } from "./HealthConnectSetUp";
import { healthStoreName } from "./healthName";
import { healthNative } from "./healthNative";
import type { StepsPhase } from "./stepsSync";
import { useSteps } from "./StepsBox";
import type { WatchPhase } from "./watchSync";
import { useWatchRuns } from "./WatchRuns";
import { useWeighIns } from "./WeightFromScale";
import type { WeightPhase } from "./weightSync";

type Kind = "runs" | "steps" | "weight";
/** The kinds this phone reads, in the order said: steps only where the phone counts them, weight where it reads it (an
 *  iPhone from 41f-ii). */
const kindsHere = (phoneCounts: boolean, weighs = true): Kind[] => ["runs" as const, ...(phoneCounts ? ["steps" as const] : []), ...(weighs ? ["weight" as const] : [])];
/** "exercise", "exercise and steps", "exercise, steps and weight". */
export const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`);
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
/** Each kind as a sentence names it where some are allowed and some are not: runs and gym workouts by the name of their one
 *  switch in Android's box and Google Health Connect, "Exercise" (40d), so the person finds it there; Apple's is "Workouts". */
const named = (list: readonly Kind[]): string => listed(list.map((k) => (k === "runs" ? (Platform.OS === "ios" ? "workouts" : "exercise") : k)));

/** What the person set up and Android does not allow, as the runs, the steps and the weight read it: a phase still being
 *  read is neither (it is said once it is read). */
export function notAllowed(runs: WatchPhase, steps: StepsPhase, weight: WeightPhase, phoneCounts: boolean): Record<Kind, boolean> {
  return { runs: runs === "blocked", steps: phoneCounts && steps === "blocked", weight: weight === "blocked" || weight === "ask" };
}

/** What Set up came to, in one sentence, once Android's box has closed: only what was allowed is named. */
export function setUpWords(runs: WatchPhase, steps: StepsPhase, weight: WeightPhase, phoneCounts: boolean, weighs = true): string {
  const HC = healthStoreName();
  const off = notAllowed(runs, steps, weight, phoneCounts);
  const here = kindsHere(phoneCounts, weighs);
  const offKinds = here.filter((k) => off[k]);
  if (offKinds.length === here.length) return `Set up. KWAZO isn't allowed to read your ${kinds(phoneCounts, weighs)} in ${HC}.`;
  if (offKinds.length > 0) {
    const verb = offKinds.length === 1 && offKinds[0] !== "steps" ? "isn't" : "aren't";
    return `Set up for ${named(here.filter((k) => !off[k]))}. ${capital(named(offKinds))} ${verb} allowed in ${HC}.`;
  }
  const phases: Record<Kind, string> = { runs, steps, weight };
  if (here.some((k) => phases[k] !== "on")) return "Set up.";
  return `Set up. KWAZO adds your ${kinds(phoneCounts, weighs)} each time you open it.`;
}


export function HealthConnectRow() {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link, view } = useHealthLink();
  const { view: runsView } = useWatchRuns();
  const { view: stepsView } = useSteps();
  const { view: weightView } = useWeighIns();
  const [open, setOpen] = useState<"setUp" | "disconnect" | "setUpDone" | null>(null);
  const [othersHere, setOthersHere] = useState(false);
  const status = healthNative?.status() ?? "none";
  const counts = phoneSteps();
  const weighs = phoneWeight();
  const HC = healthStoreName();
  const off = notAllowed(runsView.phase, stepsView.phase, weightView.phase, counts);
  const here = kindsHere(counts, weighs);
  const offKinds = here.filter((k) => off[k]);
  /** Left off in Android's box, as against not yet chosen by this person (set up before Set up covered steps or weight,
   *  or weight allowed on this phone only by another account's yes). */
  const asked: Record<Kind, boolean> = { runs: true, steps: view.stepsAsked, weight: weightView.phase !== "ask" };
  const offAsked = offKinds.filter((k) => asked[k]);
  const anyOff = view.connected === true && offKinds.length > 0;
  /** Android allows KWAZO nothing it set up: Allow asks the one Set up box again. */
  const nothing = view.connected === true && offKinds.length === here.length;
  /** Disconnected since KWAZO was opened: Android takes the permissions back when it closes, and would undo Allow. */
  const waiting = link?.needsRestart() === true;

  useEffect(() => {
    if (open !== null && me !== null) setOthersHere(othersWatchedHere(me));
  }, [open, me]);

  const ready = healthNative !== null && status === "available" && view.connected !== null;
  const bad = ready && anyOff && !waiting && offAsked.length > 0;
  const words =
    healthNative === null || status === "none"
      ? Platform.OS === "ios"
        ? "Not on this device"
        : "Not on this phone"
      : status !== "available"
        ? `Needs ${HC}`
        : view.connected === null
          ? HC
          : !view.connected
            ? "Not set up"
            : !anyOff
              ? "Connected"
              : waiting
                ? "To allow it, close KWAZO and open it again."
                : nothing
                  ? `Not allowed in ${HC}`
                  : offAsked.length > 0
                    ? `${capital(named(offAsked))} not allowed in ${HC}`
                    : `Connected for ${named(here.filter((k) => !off[k]))}`;
  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <View style={styles.row}>
        <View style={styles.rowWords}>
          <Txt kind="body">{Kinds(counts, weighs)}</Txt>
          <Txt kind="small" colour={bad ? "badText" : "textFaint"} numberOfLines={2}>
            {words}
          </Txt>
        </View>
        {!ready ? (
          healthNative === null || status === "none" || view.connected === null ? null : (
            <Button kind="link" label="Update" say={`Update ${HC}`} onPress={() => { healthNative?.openStore(); }} />
          )
        ) : !view.connected ? (
          <Button kind="link" label="Set up" say={`Set up ${HC}`} onPress={() => { setOpen("setUp"); }} />
        ) : !nothing || waiting ? (
          <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} onPress={() => { setOpen("disconnect"); }} />
        ) : (
          <View style={styles.actions}>
            {/* Allow, where Android allows nothing: the one Set up box again (round one L1), which says first where another
                account on this phone has set it up, and offers Health Connect's own page where Android says no. */}
            <Button kind="link" label="Allow" say={`Allow ${kinds(counts, weighs)}`} style={styles.end} onPress={() => { setOpen("setUp"); }} />
            <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} style={styles.end} onPress={() => { setOpen("disconnect"); }} />
          </View>
        )}
      </View>
      <Sheet open={open !== null} title={HC} onClose={close}>
        {open === "disconnect" ? (
          <DisconnectStep othersHere={othersHere} onKeep={close} onDone={close} />
        ) : open === "setUpDone" ? (
          <View style={styles.step}>
            <Txt kind="body">{setUpWords(runsView.phase, stepsView.phase, weightView.phase, counts, weighs)}</Txt>
            {/* Apple never says what KWAZO may read, so "Set up." is said whatever was switched on in its box: where to check
                is said here too, as in Runs from a watch (41f-i, round one L3). */}
            {Platform.OS === "ios" ? (
              <>
                <Txt kind="small" colour="textSoft">{`Missing a run? Check that KWAZO is allowed to read Workouts in ${HC}.`}</Txt>
                <Button kind="link" label={`Open ${HC}`} style={styles.centred} onPress={() => { healthNative?.openSettings(); }} />
              </>
            ) : null}
            <Button kind="link" label="Done" style={styles.centred} onPress={close} />
          </View>
        ) : (
          <SetUpStep
            othersHere={othersHere}
            onSetUp={async () => {
              const answer = link === null ? "refused" : await link.setUp();
              if (answer === "on") setOpen("setUpDone");
              return answer;
            }}
            onNotNow={close}
          />
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowWords: { flex: 1 },
  actions: { alignItems: "flex-end", gap: 4 },
  end: { alignSelf: "flex-end" },
  step: { gap: 14 },
  centred: { alignSelf: "center" },
});
