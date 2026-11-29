// Runs the server would not take, kept whole on the phone (round one of 37a, H1), each with Try again
// and Remove; Remove asks first. Shown on the Running page and at the top of Your runs (37c-i), so
// both say the same of them. Each says its day, time and distance, so two of the same name are told apart (the second
// running hunt, E2), as each run waiting to be sent does on Your runs (`KeptRunWhen`).
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { saveRunRequestSchema, type SaveRunRequest, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { useRunOutbox } from "./RunOutbox";
import { sentDistanceInSlices } from "./runLive";
import { keptRunWhen } from "./runWords";

/** Each kept run's distance, worked out once while the app is open. */
const distances = new Map<string, number>();

/** A run kept on the phone as its row names it: "Sat 28 Nov · 7:12 am · 5.02 km", the distance worked out a slice at
 *  a time. Null for a run the app cannot read again. */
export function useKeptRunWhen(kept: unknown, units: Units): string | null {
  // The outbox hands the same run over at each draw until it changes: read once for it.
  const run = useMemo((): SaveRunRequest | null => {
    const parsed = saveRunRequestSchema.safeParse(kept);
    return parsed.success ? parsed.data : null;
  }, [kept]);
  const outdoor = run !== null && run.indoor === undefined;
  const [metres, setMetres] = useState<{ id: string; m: number } | null>(null);
  useEffect(() => {
    if (run === null || !outdoor || distances.has(run.runId)) return undefined;
    const runId = run.runId;
    return sentDistanceInSlices(run, (m) => {
      distances.set(runId, m);
      setMetres({ id: runId, m });
    });
  }, [run, outdoor]);
  if (run === null) return null;
  const m = distances.get(run.runId) ?? (metres?.id === run.runId ? metres.m : null);
  return keptRunWhen(new Date(run.startedAt), m, !outdoor, units);
}

/** The line under a kept run's name. */
export function KeptRunWhen({ run, units }: { run: unknown; units: Units }) {
  const when = useKeptRunWhen(run, units);
  return when === null ? null : (
    <Txt kind="small" colour="textSoft">
      {when}
    </Txt>
  );
}

export function RefusedRuns({ units }: { units: Units }) {
  const { view, outbox } = useRunOutbox();
  const [removing, setRemoving] = useState<{ runId: string; name: string; run: unknown } | null>(null);
  const removingWhen = useKeptRunWhen(removing?.run ?? null, units);
  return (
    <>
      {view.refused.map((r) => (
        <View key={r.runId} style={styles.problem}>
          <Txt kind="small" colour="badText">
            {`${r.name}: ${r.message}`}
          </Txt>
          <KeptRunWhen run={r.run} units={units} />
          <View style={styles.choices}>
            {/* Try again only for a run the server could take: one the app cannot read again is for Remove. */}
            {!saveRunRequestSchema.safeParse(r.run).success ? null : (
              <Button
                kind="link"
                label="Try again"
                say={`Send ${r.name} again`}
                onPress={() => {
                  void outbox?.retryRefused(r.runId).then(() => outbox.send());
                }}
              />
            )}
            <Button
              kind="dangerLink"
              label="Remove"
              say={`Remove ${r.name}`}
              onPress={() => {
                setRemoving({ runId: r.runId, name: r.name, run: r.run });
              }}
            />
          </View>
        </View>
      ))}
      <Sheet
        open={removing !== null}
        title="Remove this run?"
        onClose={() => {
          setRemoving(null);
        }}
      >
        <Txt kind="body" colour="textSoft">
          {`${removing?.name ?? "This run"}${removingWhen === null ? "" : ` (${removingWhen})`} will be deleted from this phone. It was never saved.`}
        </Txt>
        <Button
          kind="danger"
          label="Remove run"
          wide
          onPress={() => {
            if (removing !== null) outbox?.removeRefused(removing.runId);
            setRemoving(null);
          }}
        />
        <Button
          kind="link"
          label="Keep it"
          style={styles.middle}
          onPress={() => {
            setRemoving(null);
          }}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  problem: { gap: 4, alignItems: "flex-start" },
  choices: { flexDirection: "row", gap: 16, flexWrap: "wrap" },
  middle: { alignSelf: "center" },
});
