// Steps through Health Connect (ROADMAP Stage 5 item 40b), on the phone: the signed-in person's steps read whenever the
// app comes back and each time the Running page is shown; the Steps box under the plan there (today's steps, and the last seven
// days with today lit, as Kd's drawing of 2026-12-03); and its sheet, with each day's number and Disconnect. On an iPhone,
// through Apple Health (41f-ii), said by its own name; Apple never says whether KWAZO may read Steps, so a box with no steps
// at all says where to check.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { STEP_DAYS_SHOWN } from "@app/shared";
import { Button } from "../look/Button";
import { Card } from "../look/Card";
import { artEdgeFade, barGradient, colours, sizes, weekBarGlow } from "../look/colours";
import { Icon } from "../look/Icon";
import { pictures } from "../look/pictures";
import { Sheet } from "../look/Sheet";
import { fonts, Txt } from "../look/Txt";
import { Shown } from "../look/Waiting";
import { useDayTurned } from "../screens/dashboard/useToday";
import { count } from "../screens/dashboard/words";
import { othersWatchedHere, stepsFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import { DisconnectStep, SetUpStep, useHealthLink } from "./HealthConnectSetUp";
import { healthStoreName } from "./healthName";
import { healthNative } from "./healthNative";
import { createSteps, lastDays, noStepsFound, stepsSender, stepsToday, type Steps, type StepsView } from "./stepsSync";

const StepsContext = createContext<Steps | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's steps are never read for another. */
export function StepsProvider({ store = stepsFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const { link } = useHealthLink();
  const [steps, setSteps] = useState<Steps | null>(null);

  useEffect(() => {
    if (me === null || link === null) return undefined;
    const made = createSteps({
      native: healthNative,
      store: store(me),
      send: stepsSender(session, me),
      timeZone: phoneTimeZone,
      link,
      othersHere: () => othersWatchedHere(me),
    });
    setSteps(made);
    void made.start();
    // Back from Health Connect, Google Play or a walk: where steps stand now, then the steps.
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void made.recheck().then(() => made.read(false));
    });
    return () => {
      made.stop();
      heard.remove();
      setSteps((was) => (was === made ? null : was));
    };
  }, [me, session, store, link]);

  return <StepsContext.Provider value={steps}>{children}</StepsContext.Provider>;
}

const LOADING: StepsView = { phase: "loading", days: null, readOn: null, failed: false, othersHere: false };
const noListen = () => () => undefined;

/** The person's steps and where they stand now. */
export function useSteps(): { steps: Steps | null; view: StepsView } {
  const steps = useContext(StepsContext);
  const view = useSyncExternalStore(steps?.subscribe ?? noListen, () => steps?.view() ?? LOADING);
  return { steps, view };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Under the bars, one letter a day, as step charts show them: three letters do not fit seven bars beside the picture. */
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const DAY_WORDS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** "2026-12-03" as a date at noon on the phone, where its day name is read. */
const dateOf = (day: string): Date => {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
/** A day in the sheet: "Today", or "Wed 2 Dec". */
export function stepDayWords(day: string, today: string): string {
  if (day === today) return "Today";
  const at = dateOf(day);
  return `${DAY_NAMES[at.getDay()] ?? ""} ${String(at.getDate())} ${MONTHS[at.getMonth()] ?? ""}`;
}
/** "6,240 steps", "1 step". */
export const stepsWords = (steps: number): string => `${count(steps)} ${steps === 1 ? "step" : "steps"}`;

/** A phone that cannot count steps. */
export const cannotCountWords = (): string => (Platform.OS === "ios" ? "Steps can't be counted on this device." : "Step counting needs Android 14 or later.");

/** The Steps box on the Running page (Kd, 2026-12-04). `focused`: the page is what the person sees, so the steps are read again. */
export function StepsBox({ focused }: { focused: boolean }) {
  const { steps, view } = useSteps();
  /** The sheet, and the step it opens on: the days, Set up (one box for runs and steps), or Disconnect. */
  const [open, setOpen] = useState<SheetStart | null>(null);

  // Left open past midnight, the new day's steps are read.
  const dayTurned = useDayTurned(focused);
  useEffect(() => {
    if (focused) void steps?.read(false);
  }, [focused, steps, dayTurned]);

  const sheet = (
    <StepsSheet
      open={open !== null}
      startAt={open ?? "main"}
      onClose={() => {
        setOpen(null);
      }}
    />
  );

  const title = (
    <View style={styles.titleRow}>
      <Icon name="footprints" size={16} colour="orange" />
      <Txt kind="h3" style={styles.boxTitle}>
        Steps
      </Txt>
    </View>
  );

  // No steps found is said in the box's own words, never inside its button, where a screen reader would not reach it (41f-ii's
  // round one, L2).
  const now = new Date();
  const read = stepsToday(view, now, Platform.OS === "ios");
  if (read.kind === "count" && view.days !== null) {
    const week = lastDays(view.days, now, STEP_DAYS_SHOWN);
    const today = read.steps;
    const most = Math.max(...week.map(([, n]) => n));
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Steps. ${stepsWords(today)} today.`}
          accessibilityHint="Shows your steps for each of the last seven days"
          onPress={() => {
            setOpen("main");
          }}
          style={({ pressed }) => [styles.box, pressed ? styles.pressed : null]}
        >
          <Art />
          <View style={styles.inner}>
            {title}
            <View style={styles.today}>
              <Txt kind="h1">{count(today)}</Txt>
              <Txt kind="small">{today === 1 ? "step today" : "steps today"}</Txt>
            </View>
            {view.days.length === 0 ? (
              <Txt kind="small" style={styles.narrow}>
                Your steps are counted from now. Keep your phone with you.
              </Txt>
            ) : (
              <View style={styles.week} accessible={false} importantForAccessibility="no-hide-descendants">
                {week.map(([day, n], i) => {
                  const isToday = i === week.length - 1;
                  const share = most > 0 && n > 0 ? Math.max(8, Math.round((n / most) * 100)) : 0;
                  return (
                    <View key={day} style={styles.day} testID={`step-bar-${day}`}>
                      <View style={styles.track}>
                        <View style={{ flex: 100 - share }} />
                        {/* An empty day draws no fill: no gradient on a view with no height. */}
                        {share > 0 ? <View style={[styles.fill, isToday ? styles.fillToday : null, { flex: share }]} /> : null}
                      </View>
                      <Txt kind="tiny" colour={isToday ? "orange" : "textFaint"} style={styles.dayName} numberOfLines={1}>
                        {DAY_LETTERS[dateOf(day).getDay()] ?? ""}
                      </Txt>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </Pressable>
        {sheet}
      </>
    );
  }

  return (
    <>
      <Card style={styles.card}>
        <Art />
        <View style={styles.inner}>
          {title}
          <StepsAsk narrow go={setOpen} />
        </View>
      </Card>
      {sheet}
    </>
  );
}

/** What stands where there are no steps to show, and the button that puts it right: in the Steps box, and in the sheet the
 *  Dashboard's Today opens (43h). `narrow`: the words keep clear of the box's picture. */
function StepsAsk({ narrow = false, go }: { narrow?: boolean; go: (step: "setup" | "disconnect") => void }) {
  const { steps, view } = useSteps();
  const { link: health, view: healthView } = useHealthLink();
  /** Android said no to Allow's box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const HC = healthStoreName();
  const iPhone = Platform.OS === "ios";
  const words = narrow ? styles.narrow : null;

  /** Allow, where steps were left off: Android's box for Steps alone. */
  const allow = () => {
    if (steps === null) return;
    setBusy(true);
    void steps.allow().then((answer) => {
      setBusy(false);
      setRefused(answer === "refused");
    });
  };
  const openSettings = () => {
    healthNative?.openSettings();
  };

  return (
    <>
      {noStepsFound(view, iPhone) ? (
        <>
          <Txt kind="small" style={words}>{`No steps found. Check that KWAZO is allowed to read Steps in ${HC}.`}</Txt>
          <View style={styles.actions}>
            <Button kind="link" label={`Open ${HC}`} onPress={openSettings} />
            <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} onPress={() => { go("disconnect"); }} />
          </View>
        </>
      ) : view.phase === "loading" || (view.phase === "on" && !view.failed) ? (
        <Shown kind="h1" width={96} value={null} />
      ) : view.phase === "on" ? (
        <>
          <Txt kind="small" style={words}>
            {"Your steps couldn't load."}
          </Txt>
          <Button kind="link" label="Try again" style={styles.start} onPress={() => void steps?.read(true)} />
        </>
      ) : view.phase === "none" ? (
        <Txt kind="small" style={words}>
          {cannotCountWords()}
        </Txt>
      ) : view.phase === "update" ? (
        <>
          <Txt kind="small" style={words}>{`To count your steps, update ${HC}.`}</Txt>
          <Button label="Update" small style={styles.start} onPress={() => { healthNative?.openStore(); }} />
        </>
      ) : view.phase === "off" ? (
        <>
          <Txt kind="body" style={words}>
            Track your daily steps from your phone and watch.
          </Txt>
          {/* Google asks apps never to offer "Connect" to Health Connect itself, and to say "Set up". */}
          <Button label="Set up" say="Set up steps" small style={styles.start} onPress={() => { go("setup"); }} />
        </>
      ) : health?.needsRestart() === true ? (
        // A Disconnect waits for KWAZO to close (Android takes the permissions back then): Allow would be undone.
        <Txt kind="small" style={words}>
          To allow steps, close KWAZO and open it again.
        </Txt>
      ) : !healthView.stepsAsked ? (
        // Set up for runs before one Set up covered steps: never asked about Steps, so asked here, with no warning.
        <>
          <Txt kind="body" style={words}>
            Track your daily steps from your phone and watch.
          </Txt>
          <Button label="Allow" say="Allow steps" small busy={busy} style={styles.start} onPress={allow} />
        </>
      ) : (
        <>
          <Txt kind="small" colour="badText" style={words}>{`KWAZO isn't allowed to read your steps in ${HC}.`}</Txt>
          <View style={styles.actions}>
            <Button label="Allow" say="Allow steps" small busy={busy} onPress={allow} />
            {refused ? (
              <Button kind="link" label={`Open ${HC}`} onPress={openSettings} />
            ) : (
              <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} onPress={() => { go("disconnect"); }} />
            )}
          </View>
        </>
      )}
    </>
  );
}

/** The steps picture on the box's right, its left edge melting into the box. */
function Art() {
  return (
    <View style={styles.art} pointerEvents="none">
      <Image source={pictures.steps} resizeMode="cover" style={styles.artFill} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.artFade]} />
    </View>
  );
}

/** `ask`: why there are no steps, with its button (from the Dashboard's Today, 43h). */
type SheetStart = "main" | "setup" | "ask" | "disconnect";

/** The sheet: each of the last seven days, newest first; Health Connect's settings (Apple Health on an iPhone); Disconnect,
 *  which asks first. Opened
 *  from Set up, it is the Set up step shared with Runs from a watch and Settings, and closes once set up: the box below
 *  shows the steps. */
export function StepsSheet({ open, startAt = "main", onClose }: { open: boolean; startAt?: SheetStart; onClose: () => void }) {
  const { steps, view } = useSteps();
  const [step, setStep] = useState<SheetStart>("main");
  const HC = healthStoreName();
  const iPhone = Platform.OS === "ios";

  useEffect(() => {
    if (open) setStep(startAt);
  }, [open, startAt]);

  // Allowed, or found: the page under the sheet shows the steps now.
  const shown = stepsToday(view, new Date(), iPhone).kind === "count";
  useEffect(() => {
    if (open && step === "ask" && shown) onClose();
  }, [open, step, shown, onClose]);

  const now = new Date();
  const week = view.days === null ? [] : [...lastDays(view.days, now, STEP_DAYS_SHOWN)].reverse();
  const today = week[0]?.[0] ?? "";

  return (
    <Sheet open={open} title="Steps" onClose={onClose}>
      {step === "disconnect" ? (
        <DisconnectStep othersHere={view.othersHere} onKeep={() => { setStep(startAt === "ask" ? "ask" : "main"); }} onDone={onClose} />
      ) : step === "setup" ? (
        <SetUpStep
          othersHere={view.othersHere}
          onSetUp={async () => {
            const answer = steps === null ? "refused" : await steps.connect();
            if (answer !== "refused") onClose();
            return answer;
          }}
          onNotNow={onClose}
        />
      ) : step === "ask" ? (
        <View style={styles.step}>
          <StepsAsk go={setStep} />
        </View>
      ) : (
        <View style={styles.step}>
          {week.length === 0 ? null : (
            <View style={styles.rows}>
              {week.map(([day, n], i) => (
                <View
                  key={day}
                  style={[styles.row, i === 0 ? null : styles.rowLine]}
                  accessible
                  accessibilityLabel={`${day === today ? "Today" : (DAY_WORDS[dateOf(day).getDay()] ?? "")}, ${stepsWords(n)}`}
                >
                  <Txt kind="body" colour={day === today ? "orange" : "text"}>
                    {stepDayWords(day, today)}
                  </Txt>
                  <Txt kind="strong" colour={day === today ? "orange" : "text"}>
                    {count(n)}
                  </Txt>
                </View>
              ))}
            </View>
          )}
          <Txt kind="small">{`Using a watch? Turn on sharing with ${HC} in your watch's app to include its steps.`}</Txt>
          <Button kind="link" label={iPhone ? `Open ${HC}` : `${HC} settings`} say={iPhone ? `Open ${HC}` : `Open ${HC} settings`} style={styles.centred} onPress={() => { healthNative?.openSettings(); }} />
          <Button kind="dangerLink" label="Disconnect" say={`Disconnect ${HC}`} style={styles.centred} onPress={() => { setStep("disconnect"); }} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colours.box,
    borderWidth: 1,
    borderColor: colours.line,
    borderRadius: sizes.boxRadius,
    overflow: "hidden",
  },
  card: { padding: 0, overflow: "hidden" },
  pressed: { opacity: 0.85 },
  inner: { padding: 14, gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  // As This Week's title: a title too long for its box goes onto a second line, never past the box's edge.
  boxTitle: { flexShrink: 1, fontSize: 14, lineHeight: 18, color: colours.textSoft },
  today: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 8 },
  // The words keep clear of the picture on the box's right.
  narrow: { maxWidth: "68%" },
  start: { alignSelf: "flex-start" },
  actions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 14 },
  // A share of the box, so the bars end where the picture starts on a small phone too (a fixed 258 ran today's bar under it).
  week: { flexDirection: "row", alignItems: "flex-end", gap: 9, width: "62%", maxWidth: 258, marginTop: 2 },
  day: { flex: 1, alignItems: "center", gap: 6 },
  track: { width: 14, height: 54, borderRadius: sizes.round, backgroundColor: colours.track, overflow: "hidden" },
  fill: { width: "100%", borderRadius: sizes.round, backgroundColor: colours.stepDay },
  // Lit from its top, glowing faintly, as the Week tab's bars (32c-i); no edge line, which crashed a gradient on Android 15.
  fillToday: { backgroundColor: colours.orange, experimental_backgroundImage: barGradient, boxShadow: weekBarGlow.orange },
  dayName: { fontFamily: fonts.bold, textTransform: "uppercase" },
  art: { position: "absolute", top: 0, bottom: 0, right: 0, width: 150 },
  artFill: { width: "100%", height: "100%" },
  artFade: { experimental_backgroundImage: artEdgeFade },
  step: { gap: 14 },
  centred: { alignSelf: "center" },
  rows: { borderRadius: 16, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.fill },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: colours.line },
});
