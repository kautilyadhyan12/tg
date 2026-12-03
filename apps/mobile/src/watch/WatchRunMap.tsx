// A watch run's map, asked for on its page (ROADMAP Stage 5 item 40a-ii). Health Connect asks the person before it lets
// an app read another app's route, so a run from a watch can come in with no map. Where this phone's Health Connect
// holds that run's route, its page shows a Route box in the map's place; where nothing can be asked from here, nothing.
//
// On a phone short of memory Health Connect can fail to draw its one-run box at all (a dark, empty screen: Kd's phone,
// 3 Dec 2026), and nothing on it tells the person to press Back. So the box leads with the way that always works:
// Health Connect's own page, where every route can be allowed for KWAZO. Its button opens a box from the bottom with
// what to tap there and the button that opens it (Kd, 2026-12-03: the taps out of the Route box, and read on the way,
// never behind a button somebody may skip). Back on that run's page, even after Android closed KWAZO meanwhile (Kd's
// phone does), its map is added with no second press. Android's box for this one run is the second choice. Another
// run's route is read only when Show map is pressed on its own page.
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { RUN_WORDS, WATCH_MAPS_MOST, type RunDetail } from "@app/shared";
import { Button } from "../look/Button";
import { colours, sizes } from "../look/colours";
import { Sheet } from "../look/Sheet";
import { Txt } from "../look/Txt";
import { healthNative } from "./healthNative";
import { useWatchRuns } from "./WatchRuns";
import type { MapShown, MapState } from "./watchSync";

/** The words under the box's title, for each state the person can find it in. */
export const MAP_WORDS = {
  ask: "Google Health Connect needs your permission to share this run's route.",
  ready: "Routes are allowed in Google Health Connect.",
  adding: "Adding the map…",
  waiting: "Map not added yet.",
  refused: "No route came back from Google Health Connect.",
  /** The box from the bottom: what to tap in Health Connect. Android opens its main page, never KWAZO's own (an
   *  ordinary app is refused that: 40a's walk on Kd's phone), so KWAZO is found first: under Your health apps on Kd's
   *  phone, under See more health apps or App permissions where more apps or an older Health Connect put it. */
  allowTitle: "Allow routes",
  allowLead: "In Google Health Connect, tap:",
  allowSteps: ["KWAZO, in your apps", "Additional access", "Access exercise routes", "Always allow"],
  allowBack: "Then come back to this run, and its map is added.",
  none: "No route came with this run.",
  later: "No connection. The map is added when you're back online.",
  full: `No connection. ${String(WATCH_MAPS_MOST)} maps are already waiting to be added. Try this one again when you're back online.`,
  added: "Map added. Its distance and pace now come from the route.",
} as const;

type Said = { words: string; tone: "soft" | "good" | "bad" };

/** What a press came to, as the box says it, and whether the box still offers to ask. */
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
    case "full":
      return { said: { words: MAP_WORDS.full, tone: "soft" }, ask: true };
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
  /** Grows each time the person comes back to the app (from Health Connect's page): the box looks again. */
  const [looks, setLooks] = useState(0);
  /** The box from the bottom with what to tap in Health Connect. */
  const [howOpen, setHowOpen] = useState(false);

  useEffect(() => {
    setSaid(null);
    setAsking(true);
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
  };

  const show = async (healthId: string) => {
    if (watch === null || busy) return;
    setBusy(true);
    setSaid(null);
    answered(await watch.showMap(run.id, healthId));
    setBusy(false);
  };

  // Back with every route allowed, after this run's box sent the person to Health Connect's page: its map, with no second
  // press. The note is let go as the map is asked for, so it is asked for once.
  const askedId = state?.kind === "ready" && state.asked ? state.healthId : null;
  useEffect(() => {
    if (askedId === null) return;
    void show(askedId);
    // `show` is made anew each render and reads only the watch and this run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedId, run.id]);

  const again = async () => {
    if (watch === null || busy) return;
    setBusy(true);
    setSaid(null);
    const shown = await watch.sendMap(run.id);
    answered(shown ?? { kind: "none" });
    setBusy(false);
  };

  if (state === null || (state.kind === "none" && said === null)) return null;
  const line: Said | null =
    said ??
    (state.kind === "ask"
      ? { words: state.noRoute ? MAP_WORDS.refused : MAP_WORDS.ask, tone: "soft" }
      : state.kind === "ready"
        ? { words: busy ? MAP_WORDS.adding : MAP_WORDS.ready, tone: "soft" }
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
      {state.kind === "ask" && asking ? (
        <>
          <Button
            label="Allow routes in Google Health Connect"
            kind="soft"
            icon="map"
            small
            disabled={busy}
            style={styles.grows}
            onPress={() => {
              setHowOpen(true);
            }}
          />
          <Button label="Ask for this run only" kind="link" say="Ask Google Health Connect for this run's route only" busy={busy} style={styles.button} onPress={() => void show(state.healthId)} />
        </>
      ) : state.kind === "ready" && asking && !busy ? (
        <Button label="Show map" kind="soft" icon="map" small say="Show this run's map" style={styles.button} onPress={() => void show(state.healthId)} />
      ) : state.kind === "waiting" && said === null ? (
        <Button label="Try again" kind="link" say="Add this run's map again" busy={busy} style={styles.button} onPress={() => void again()} />
      ) : null}
      <Sheet
        open={howOpen && state.kind === "ask"}
        title={MAP_WORDS.allowTitle}
        onClose={() => {
          setHowOpen(false);
        }}
      >
        <View style={styles.steps} testID="watch-run-map-steps">
          <Txt kind="body" colour="textSoft">
            {MAP_WORDS.allowLead}
          </Txt>
          {MAP_WORDS.allowSteps.map((step, i) => (
            <Txt key={step} kind="body" colour="text">{`${String(i + 1)}. ${step}`}</Txt>
          ))}
          <Txt kind="body" colour="textSoft">
            {MAP_WORDS.allowBack}
          </Txt>
        </View>
        <Button
          label="Open Google Health Connect"
          wide
          onPress={() => {
            setHowOpen(false);
            // Kept before the page opens: Android may close KWAZO while it is up.
            void watch?.allowFor(run.id).then(() => {
              healthNative?.openSettings();
            });
          }}
        />
        {/* Kd, 2026-12-03: "Not now", never "Don't allow": refusing lives in Health Connect; this keeps and opens nothing. */}
        <Button
          kind="link"
          label="Not now"
          style={styles.centred}
          onPress={() => {
            setHowOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 12 },
  button: { alignSelf: "flex-start" },
  /** Its words are long and wrap on a small phone or with large text: the button grows with them. */
  grows: { alignSelf: "flex-start", height: undefined, minHeight: sizes.press, paddingVertical: 10 },
  steps: { gap: 6, marginBottom: 18 },
  centred: { alignSelf: "center", marginTop: 6 },
});
