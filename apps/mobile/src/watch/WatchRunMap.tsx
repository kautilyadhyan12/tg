// A watch run's map, asked for on its page (ROADMAP Stage 5 item 40a-ii). Health Connect asks the person before it lets
// an app read another app's route, run by run, so a run from a watch can come in with no map. Where this phone's Health
// Connect holds that run's route, its page shows Show map in the map's place: Android's own box asks for that one run,
// and the map comes once the server has the route. Where nothing can be asked from here, nothing is shown.
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { RUN_WORDS, type RunDetail } from "@app/shared";
import { Button } from "../look/Button";
import { colours, sizes } from "../look/colours";
import { Txt } from "../look/Txt";
import { useWatchRuns } from "./WatchRuns";
import type { MapShown, MapState } from "./watchSync";

/** The words under the card's title, for each state the person can find it in. */
export const MAP_WORDS = {
  ask: "Google Health Connect asks you first.",
  waiting: "Map not added yet.",
  refused: "The route wasn't shared.",
  none: "No route came with this run.",
  later: "No connection. The map is added when you're back online.",
  added: "Map added. Its distance and pace now come from the route.",
} as const;

type Said = { words: string; tone: "soft" | "good" | "bad" };

/** What a press came to, as the card says it; and whether Show map stays. */
function saidOf(shown: MapShown): { said: Said; ask: boolean } {
  switch (shown.kind) {
    case "added":
      return { said: { words: MAP_WORDS.added, tone: "good" }, ask: false };
    case "refused":
      return { said: { words: MAP_WORDS.refused, tone: "soft" }, ask: true };
    case "none":
      return { said: { words: MAP_WORDS.none, tone: "soft" }, ask: false };
    case "later":
      return { said: { words: MAP_WORDS.later, tone: "soft" }, ask: false };
    case "notAdded":
      return { said: { words: shown.message, tone: "bad" }, ask: false };
    case "gone":
      return { said: { words: RUN_WORDS.not_found, tone: "bad" }, ask: false };
  }
}

/** In the map's place on the page of a run from a watch with no route. */
export function WatchRunMap({ run }: { run: Pick<RunDetail, "id" | "startedAt" | "fromApp" | "polyline" | "indoor"> }) {
  const { watch, view } = useWatchRuns();
  const waitingHere = view.maps.includes(run.id);
  /** null while the phone looks: nothing is drawn before there is something to show. */
  const [state, setState] = useState<MapState | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [asking, setAsking] = useState(true);

  useEffect(() => {
    setSaid(null);
    setAsking(true);
  }, [run.id]);

  useEffect(() => {
    if (watch === null) {
      setState(null);
      return undefined;
    }
    let live = true;
    void watch.mapState(run).then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
    // Looked at again when Health Connect's standing changes, or a map starts or stops waiting.
  }, [watch, run, view.phase, waitingHere]);

  const answered = (shown: MapShown) => {
    const next = saidOf(shown);
    setSaid(next.said);
    setAsking(next.ask);
  };

  const show = async (healthId: string) => {
    if (watch === null || busy) return;
    setBusy(true);
    setSaid(null);
    answered(await watch.showMap(run.id, healthId));
    setBusy(false);
  };

  const again = async () => {
    if (watch === null || busy) return;
    setBusy(true);
    setSaid(null);
    const shown = await watch.sendMap(run.id);
    answered(shown ?? { kind: "none" });
    setBusy(false);
  };

  if (state === null || (state.kind === "none" && said === null)) return null;
  const line: Said | null = said ?? (state.kind === "ask" ? { words: MAP_WORDS.ask, tone: "soft" } : state.kind === "waiting" ? { words: MAP_WORDS.waiting, tone: "soft" } : null);
  return (
    <View style={styles.card} testID="watch-run-map">
      <Txt kind="h3">Route</Txt>
      {line === null ? null : (
        <Txt kind="small" colour={line.tone === "good" ? "goodText" : line.tone === "bad" ? "badText" : "textSoft"}>
          {line.words}
        </Txt>
      )}
      {state.kind === "ask" && asking ? (
        <Button label="Show map" kind="soft" icon="map" small busy={busy} say="Show this run's map" style={styles.button} onPress={() => void show(state.healthId)} />
      ) : state.kind === "waiting" && said === null ? (
        <Button label="Try again" kind="link" say="Add this run's map again" busy={busy} style={styles.button} onPress={() => void again()} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 12 },
  button: { alignSelf: "flex-start" },
});
