// A watch run's map, asked for on its page (ROADMAP Stage 5 item 40a-ii). Health Connect asks the person before it lets
// an app read another app's route, run by run, so a run from a watch can come in with no map. Where this phone's Health
// Connect holds that run's route, its page shows Show map in the map's place: Android's own box asks for that one run,
// and the map comes once the server has the route. Where nothing can be asked from here, nothing is shown.
//
// On a phone short of memory Health Connect can fail to draw its box at all and hand back nothing (Kd's phone, 3 Dec
// 2026): so where no route comes back, the card also opens Health Connect, where every route can be allowed for KWAZO;
// back from it, Show map reads the route with no question.
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { RUN_WORDS, WATCH_MAPS_MOST, type RunDetail } from "@app/shared";
import { Button } from "../look/Button";
import { colours, sizes } from "../look/colours";
import { Txt } from "../look/Txt";
import { healthNative } from "./healthNative";
import { useWatchRuns } from "./WatchRuns";
import type { MapShown, MapState } from "./watchSync";

/** The words under the card's title, for each state the person can find it in. */
export const MAP_WORDS = {
  ask: "Google Health Connect asks you first.",
  ready: "Routes are allowed in Google Health Connect.",
  waiting: "Map not added yet.",
  refused: "No route came back from Google Health Connect.",
  /** Under the button that opens Health Connect: what to choose there. Android opens its main page, never KWAZO's own
   *  (an ordinary app is refused that: 40a's walk on Kd's phone), so KWAZO is found first: under Your health apps on
   *  Kd's phone, under See more health apps or App permissions where more apps or an older Health Connect put it. */
  allowHow: "There, find KWAZO in your apps, then choose Additional access, then Access exercise routes, then Always allow.",
  none: "No route came with this run.",
  later: "No connection. The map is added when you're back online.",
  full: `No connection. ${String(WATCH_MAPS_MOST)} maps are already waiting to be added. Try this one again when you're back online.`,
  added: "Map added. Its distance and pace now come from the route.",
} as const;

type Said = { words: string; tone: "soft" | "good" | "bad" };

/** What a press came to, as the card says it; whether Show map stays; and whether Health Connect's page is offered. */
function saidOf(shown: MapShown): { said: Said; ask: boolean; refused: boolean } {
  switch (shown.kind) {
    case "added":
      return { said: { words: MAP_WORDS.added, tone: "good" }, ask: false, refused: false };
    case "refused":
      return { said: { words: MAP_WORDS.refused, tone: "soft" }, ask: true, refused: true };
    case "none":
      return { said: { words: MAP_WORDS.none, tone: "soft" }, ask: false, refused: false };
    case "later":
      return { said: { words: MAP_WORDS.later, tone: "soft" }, ask: false, refused: false };
    case "full":
      return { said: { words: MAP_WORDS.full, tone: "soft" }, ask: true, refused: false };
    case "notAdded":
      return { said: { words: shown.message, tone: "bad" }, ask: false, refused: false };
    case "gone":
      return { said: { words: RUN_WORDS.not_found, tone: "bad" }, ask: false, refused: false };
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
  /** No route came back: Health Connect's own page is offered, with what to choose there. */
  const [refused, setRefused] = useState(false);
  /** Grows each time the person comes back to the app (from Health Connect's page): the card looks again. */
  const [looks, setLooks] = useState(0);

  useEffect(() => {
    setSaid(null);
    setAsking(true);
    setRefused(false);
  }, [run.id]);

  useEffect(() => {
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") setLooks((n) => n + 1);
    });
    return () => {
      heard.remove();
    };
  }, []);

  useEffect(() => {
    if (watch === null) {
      setState(null);
      return undefined;
    }
    let live = true;
    void watch.mapState(run).then((next) => {
      if (!live) return;
      setState(next);
      // Back with every route allowed: what came of the last press is done with.
      if (next.kind === "ready") {
        setRefused(false);
        setAsking(true);
        setSaid((was) => (was?.words === MAP_WORDS.refused ? null : was));
      }
    });
    return () => {
      live = false;
    };
    // Looked at again when Health Connect's standing changes, a map starts or stops waiting, or the person comes back.
  }, [watch, run, view.phase, waitingHere, looks]);

  const answered = (shown: MapShown) => {
    const next = saidOf(shown);
    setSaid(next.said);
    setAsking(next.ask);
    setRefused(next.refused);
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
  // The last box for this run brought no route back, though Android closed KWAZO before it could say so.
  const noRouteBefore = state.kind === "ask" && state.noRoute && said === null;
  const line: Said | null =
    said ??
    (state.kind === "ask"
      ? { words: state.noRoute ? MAP_WORDS.refused : MAP_WORDS.ask, tone: "soft" }
      : state.kind === "ready"
        ? { words: MAP_WORDS.ready, tone: "soft" }
        : state.kind === "waiting"
          ? { words: MAP_WORDS.waiting, tone: "soft" }
          : null);
  return (
    <View style={styles.card} testID="watch-run-map">
      <Txt kind="h3">Route</Txt>
      {line === null ? null : (
        <Txt kind="small" colour={line.tone === "good" ? "goodText" : line.tone === "bad" ? "badText" : "textSoft"}>
          {line.words}
        </Txt>
      )}
      {(state.kind === "ask" || state.kind === "ready") && asking ? (
        <Button label="Show map" kind="soft" icon="map" small busy={busy} say="Show this run's map" style={styles.button} onPress={() => void show(state.healthId)} />
      ) : state.kind === "waiting" && said === null ? (
        <Button label="Try again" kind="link" say="Add this run's map again" busy={busy} style={styles.button} onPress={() => void again()} />
      ) : null}
      {(refused || noRouteBefore) && state.kind === "ask" ? (
        <View style={styles.allow}>
          <Button
            label="Allow routes in Google Health Connect"
            kind="link"
            say="Open Google Health Connect to allow routes"
            style={styles.button}
            onPress={() => {
              healthNative?.openSettings();
            }}
          />
          <Txt kind="small" colour="textSoft">
            {MAP_WORDS.allowHow}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 12 },
  button: { alignSelf: "flex-start" },
  allow: { gap: 4 },
});
