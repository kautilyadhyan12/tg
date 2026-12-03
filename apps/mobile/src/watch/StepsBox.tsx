// Steps through Health Connect (ROADMAP Stage 5 item 40b), on the phone: the signed-in person's steps read whenever the
// app comes back and each time the Dashboard is shown; the Steps box under This Week (today's steps, and the last seven
// days with today lit, as Kd's drawing of 2026-12-03); and its sheet, with each day's number and Disconnect.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { HEALTH_CONNECT as HC, STEP_DAYS_SHOWN } from "@app/shared";
import { Button } from "../look/Button";
import { Card } from "../look/Card";
import { artEdgeFade, barGradient, colours, sizes, weekBarGlow } from "../look/colours";
import { Icon } from "../look/Icon";
import { pictures } from "../look/pictures";
import { Sheet } from "../look/Sheet";
import { fonts, Txt } from "../look/Txt";
import { Shown } from "../look/Waiting";
import { count } from "../screens/dashboard/words";
import { connectedIn, othersWatchedHere, stepsFile, watchFile } from "../screens/food/fileStore";
import type { TextStore } from "../screens/food/outbox";
import { phoneTimeZone } from "../session/phoneTimeZone";
import { useSession } from "../session/SessionProvider";
import { healthNative } from "./healthNative";
import { createSteps, lastDays, stepsSender, type Steps, type StepsView } from "./stepsSync";

const StepsContext = createContext<Steps | null>(null);

/** Made again for each person who signs in, and stopped when they leave: one person's steps are never read for another. */
export function StepsProvider({ store = stepsFile, children }: { store?: (userId: string) => TextStore; children: ReactNode }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [steps, setSteps] = useState<Steps | null>(null);

  useEffect(() => {
    if (me === null) return undefined;
    const made = createSteps({
      native: healthNative,
      store: store(me),
      send: stepsSender(session, me),
      timeZone: phoneTimeZone,
      othersHere: () => othersWatchedHere(me),
      alsoUsed: () => connectedIn(watchFile(me)),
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
  }, [me, session, store]);

  return <StepsContext.Provider value={steps}>{children}</StepsContext.Provider>;
}

const LOADING: StepsView = { phase: "loading", days: null, failed: false, othersHere: false, alsoUsed: false };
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

/** The Steps box on the Dashboard. `focused`: the Dashboard is what the person sees, so the steps are read again. */
export function StepsBox({ focused }: { focused: boolean }) {
  const { steps, view } = useSteps();
  const [open, setOpen] = useState(false);
  /** The sheet opens on Disconnect's own step (the box's Disconnect, where Steps is turned off in Health Connect). */
  const [toDisconnect, setToDisconnect] = useState(false);
  /** Android said no to its box: pressed again, it may show nothing, so Health Connect's own page is offered too. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (focused) void steps?.read(false);
  }, [focused, steps]);

  const connect = () => {
    if (steps === null) return;
    setBusy(true);
    void steps.connect().then((answer) => {
      setBusy(false);
      setRefused(answer === "refused");
    });
  };
  const openSettings = () => {
    healthNative?.openSettings();
  };
  const sheet = (
    <StepsSheet
      open={open}
      startAt={toDisconnect ? "disconnect" : "main"}
      onClose={() => {
        setOpen(false);
        setToDisconnect(false);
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

  if (view.phase === "on" && view.days !== null) {
    const now = new Date();
    const week = lastDays(view.days, now, STEP_DAYS_SHOWN);
    const today = week[week.length - 1]?.[1] ?? 0;
    const most = Math.max(...week.map(([, n]) => n));
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Steps. ${stepsWords(today)} today.`}
          accessibilityHint="Shows your steps for each of the last seven days"
          onPress={() => {
            setOpen(true);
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
          {view.phase === "loading" || (view.phase === "on" && !view.failed) ? (
            <Shown kind="h1" width={96} value={null} />
          ) : view.phase === "on" ? (
            <>
              <Txt kind="small" style={styles.narrow}>
                {"Your steps couldn't load."}
              </Txt>
              <Button kind="link" label="Try again" style={styles.start} onPress={() => void steps?.read(true)} />
            </>
          ) : view.phase === "none" ? (
            <Txt kind="small" style={styles.narrow}>
              {Platform.OS === "ios" ? "Coming soon." : "Step counting needs Android 14 or later."}
            </Txt>
          ) : view.phase === "update" ? (
            <>
              <Txt kind="small" style={styles.narrow}>{`To count your steps, update ${HC}.`}</Txt>
              <Button label="Update" small style={styles.start} onPress={() => { healthNative?.openStore(); }} />
            </>
          ) : view.phase === "off" ? (
            <>
              <Txt kind="body" style={styles.narrow}>
                Track your daily steps from your phone and watch.
              </Txt>
              {view.othersHere ? (
                <Txt kind="small" colour="orange" style={styles.narrow}>{`Another account on this phone has connected ${HC}, so the steps in it may be theirs.`}</Txt>
              ) : null}
              {refused ? (
                <Txt kind="small" colour="badText" style={styles.narrow}>{`To see your steps, allow Steps in ${HC}.`}</Txt>
              ) : null}
              <View style={styles.actions}>
                {/* Google asks apps never to offer "Connect" to Health Connect itself, and to say "Set up". */}
                <Button label={refused ? "Try again" : "Set up"} small busy={busy} onPress={connect} />
                {refused ? <Button kind="link" label={`Open ${HC}`} onPress={openSettings} /> : null}
              </View>
            </>
          ) : (
            <>
              <Txt kind="small" colour="badText" style={styles.narrow}>{`KWAZO isn't allowed to read your steps in ${HC}.`}</Txt>
              <View style={styles.actions}>
                <Button label="Allow" small busy={busy} onPress={connect} />
                {refused ? (
                  <Button kind="link" label={`Open ${HC}`} onPress={openSettings} />
                ) : (
                  <Button
                    kind="dangerLink"
                    label="Disconnect"
                    say="Disconnect steps"
                    onPress={() => {
                      setToDisconnect(true);
                      setOpen(true);
                    }}
                  />
                )}
              </View>
            </>
          )}
        </View>
      </Card>
      {sheet}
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

type Step = "main" | "disconnect" | "disconnected";

/** The sheet: each of the last seven days, newest first; Health Connect's settings; Disconnect, which asks first. */
export function StepsSheet({ open, startAt = "main", onClose }: { open: boolean; startAt?: "main" | "disconnect"; onClose: () => void }) {
  const { steps, view } = useSteps();
  const [step, setStep] = useState<Step>("main");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setStep(startAt);
  }, [open, startAt]);

  const now = new Date();
  const week = view.days === null ? [] : [...lastDays(view.days, now, STEP_DAYS_SHOWN)].reverse();
  const today = week[0]?.[0] ?? "";

  return (
    <Sheet open={open} title="Steps" onClose={onClose}>
      {step === "disconnect" ? (
        <View style={styles.step}>
          <Txt kind="body">
            {view.alsoUsed
              ? "KWAZO will stop reading your steps. Steps already saved stay in your account."
              : view.othersHere
                ? `KWAZO will stop reading ${HC} for every account on this phone. Steps already saved stay in your account.`
                : `KWAZO will stop reading your steps from ${HC}. Steps already saved stay in your account.`}
          </Txt>
          <Button
            kind="danger"
            label="Disconnect"
            wide
            busy={busy}
            onPress={() => {
              if (steps === null) return;
              setBusy(true);
              void steps.disconnect().then(() => {
                setBusy(false);
                setStep("disconnected");
              });
            }}
          />
          <Button kind="link" label="Keep connected" style={styles.centred} onPress={() => { setStep("main"); }} />
        </View>
      ) : step === "disconnected" ? (
        <View style={styles.step}>
          <Txt kind="body">Disconnected. Steps already saved stay in your account.</Txt>
          <Button kind="link" label="Done" style={styles.centred} onPress={onClose} />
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
          <Button kind="link" label={`${HC} settings`} say={`Open ${HC} settings`} style={styles.centred} onPress={() => { healthNative?.openSettings(); }} />
          <Button kind="dangerLink" label="Disconnect" say="Disconnect steps" style={styles.centred} onPress={() => { setStep("disconnect"); }} />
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
