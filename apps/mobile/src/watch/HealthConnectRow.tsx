// Settings' line for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04): where the signed-in person's one Set
// up stands, read from the very places the Steps box and Runs from a watch read theirs, so the three never disagree; Set
// up, Disconnect, and Allow where Android allows nothing (one Set up box again). A kind left off alone is said here, and
// its Allow is in its own place only, the Steps box or Runs from a watch (Kd's ruling of 2026-12-04).
import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { HEALTH_CONNECT as HC } from "@app/shared";
import { Button } from "../look/Button";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { othersWatchedHere } from "../screens/food/fileStore";
import { useSession } from "../session/SessionProvider";
import { DisconnectStep, Kinds, SetUpStep, kinds, phoneSteps, useHealthLink } from "./HealthConnectSetUp";
import { healthNative } from "./healthNative";
import type { StepsPhase } from "./stepsSync";
import { useSteps } from "./StepsBox";
import type { WatchPhase } from "./watchSync";
import { useWatchRuns } from "./WatchRuns";

/** What the person set up and Android does not allow, as the runs and the steps read it: a phase still being read is
 *  neither (it is said once it is read). */
export function notAllowed(runs: WatchPhase, steps: StepsPhase, phoneCounts: boolean): { runs: boolean; steps: boolean } {
  return { runs: runs === "blocked", steps: phoneCounts && steps === "blocked" };
}

/** What Set up came to, in one sentence, once Android's box has closed: only what was allowed is named. */
export function setUpWords(runs: WatchPhase, steps: StepsPhase, phoneCounts: boolean): string {
  const off = notAllowed(runs, steps, phoneCounts);
  if (off.runs && (off.steps || !phoneCounts)) return `Set up. KWAZO isn't allowed to read your ${kinds(phoneCounts)} in ${HC}.`;
  if (off.steps) return `Set up for runs. Steps aren't allowed in ${HC}.`;
  if (off.runs) return `Set up for steps. Runs aren't allowed in ${HC}.`;
  if (runs !== "on" || (phoneCounts && steps !== "on")) return "Set up.";
  return `Set up. KWAZO adds your ${kinds(phoneCounts)} each time you open it.`;
}

/** Nothing to ask with (no link or box yet): as if Android said no. */
const nothingAsked = (): Promise<"on" | "refused"> => Promise.resolve("refused");

export function HealthConnectRow() {
  const { state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link, view } = useHealthLink();
  const { view: runsView } = useWatchRuns();
  const { view: stepsView } = useSteps();
  const [open, setOpen] = useState<"setUp" | "disconnect" | "setUpDone" | null>(null);
  const [othersHere, setOthersHere] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Android said no to Allow's box: pressed again, it may show nothing, so Health Connect's own page is offered. */
  const [refused, setRefused] = useState(false);
  const status = healthNative?.status() ?? "none";
  const counts = phoneSteps();
  const off = notAllowed(runsView.phase, stepsView.phase, counts);
  const anyOff = view.connected === true && (off.runs || off.steps);
  /** Android allows KWAZO nothing it set up: Allow asks the one Set up box again. */
  const nothing = view.connected === true && off.runs && (off.steps || !counts);
  /** Disconnected since KWAZO was opened: Android takes the permissions back when it closes, and would undo Allow. */
  const waiting = link?.needsRestart() === true;

  useEffect(() => {
    if (open !== null && me !== null) setOthersHere(othersWatchedHere(me));
  }, [open, me]);
  useEffect(() => {
    if (!nothing) setRefused(false);
  }, [nothing]);

  const ready = healthNative !== null && status === "available" && view.connected !== null;
  const bad = ready && anyOff && !waiting && (off.runs || view.stepsAsked);
  const words =
    healthNative === null || status === "none"
      ? Platform.OS === "ios"
        ? "Coming soon"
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
                  : off.runs
                    ? `Runs not allowed in ${HC}`
                    : view.stepsAsked
                      ? `Steps not allowed in ${HC}`
                      : "Connected for runs";
  /** Allow, where Android allows nothing: the one Set up box again, for everything. */
  const allow = () => {
    setBusy(true);
    void (link?.setUp() ?? nothingAsked()).then((answer) => {
      setBusy(false);
      setRefused(answer === "refused");
    });
  };
  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <View style={styles.row}>
        <View style={styles.rowWords}>
          <Txt kind="body">{Kinds(counts)}</Txt>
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
            {refused ? (
              <Button kind="link" label="Open" say={`Open ${HC}`} style={styles.end} onPress={() => { healthNative?.openSettings(); }} />
            ) : (
              <Button kind="link" label="Allow" say={`Allow ${kinds(counts)}`} busy={busy} style={styles.end} onPress={allow} />
            )}
            <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} style={styles.end} onPress={() => { setOpen("disconnect"); }} />
          </View>
        )}
      </View>
      <Sheet open={open !== null} title={HC} onClose={close}>
        {open === "disconnect" ? (
          <DisconnectStep othersHere={othersHere} onKeep={close} onDone={close} />
        ) : open === "setUpDone" ? (
          <View style={styles.step}>
            <Txt kind="body">{setUpWords(runsView.phase, stepsView.phase, counts)}</Txt>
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
