import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MEMBER_PT_WEEKS,
  PT_LATE_CANCEL_ERROR,
  memberPtResponseSchema,
  memberPtSessionResponseSchema,
  type GymClockFormat,
  type MemberPtResponse,
  type MemberPtSession,
} from "@app/shared";
import { Button } from "../../look/Button";
import { boardLook, colours, sizes } from "../../look/colours";
import { MOST_TEXT_GROWTH, PAGE_FILL, PAGE_MOST } from "../../look/sizing";
import { Sheet } from "../../look/Sheet";
import { usePageSize } from "../../look/Sides";
import { EmptyBox, PinnedBack, StickerTop, ZoneLine, usePinnedRow } from "../../look/StickerTop";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { SignToBook } from "./Agreement";
import { clockParts, newRequestKey } from "./classesView";
import { DayRow } from "./DayRow";
import { TimeRow } from "./TimeRow";
import {
  askedLate,
  bookedText,
  couldNotRead,
  emptyText,
  hasSessionOn,
  historyText,
  initialsOf,
  lateFee,
  ptBookAsk,
  ptCancelAsk,
  ptCancelledText,
  ptDay,
  ptDays,
  ptFeeText,
  ptZoneNote,
  sessionFeeLines,
  sessionRow,
  sessionText,
  timesAcross,
  type BookTime,
  type Pay,
} from "./ptView";

// A place's personal training for its member (spec Part 3 §13.5; ROADMAP Stage 5 item 16b): their own sessions
// with Cancel, the ones over or cancelled with what happened, and the trainers' free times a week at a time, a day
// at a time. The old website's screen (its PersonalTraining.jsx, deleted 2026-12-07), as a page over the Gym tab. A
// pressed time asks first, with what it uses and what a late cancel and a no-show cost. The server decides every
// one. Read when it opens, on a new week, after each answer and when the app comes back.

export interface PtPlace {
  id: string;
  name: string;
  orgType: string;
  clockFormat: GymClockFormat;
}

export const ptPath = (gymId: string) => `/v1/orgs/${encodeURIComponent(gymId)}/member-pt`;

const phoneZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

/** The page over the Gym tab; closed while `place` is null. */
export function PersonalTrainingPage({ place, onClose, onSignAgreement = null, readAgain = 0 }: { place: PtPlace | null; onClose: () => void; onSignAgreement?: (() => void) | null; readAgain?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="pt-page" accessibilityViewIsModal style={styles.page}>
        {/* On a wide screen the page's insides stay a column in the middle (21h-iii-a). */}
        <View style={PAGE_FILL}>{place === null ? null : <PtBody key={place.id} place={place} onClose={onClose} bottom={insets.bottom} onSignAgreement={onSignAgreement} readAgain={readAgain} />}</View>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; view: MemberPtResponse };
/** `at`: beside the thing it is about, their sessions or the times to book. */
type Said = { text: string; bad: boolean; at: "sessions" | "times"; sign?: boolean };
type Choosing = BookTime & { trainerId: string; sessionMinutes: number; pay: Pay | null };

function PtBody({ place, onClose, bottom, onSignAgreement, readAgain }: { place: PtPlace; onClose: () => void; bottom: number; onSignAgreement: (() => void) | null; readAgain: number }) {
  const { session } = useSession();
  const [week, setWeek] = useState(0);
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  // The day whose times are shown; null until one is pressed, and then the first with a time.
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  // The time pressed, waiting for the member's yes: nothing is booked by one press.
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  // The session the box asks about, as it will be cancelled: its fee is the one the request says yes to.
  const [asking, setAsking] = useState<MemberPtSession | null>(null);
  // One key a time pressed: kept while its answer is unknown, until a read shows a session of theirs at that time that
  // was not there when the key was made, so a second press books once.
  const keys = useRef(new Map<string, { key: string; known: ReadonlySet<string> }>());
  // Reads are numbered as they start: an answer stands only if no later read has started.
  const started = useRef(0);
  const live = useRef(true);
  const scroll = useRef<ScrollView>(null);
  const timesAt = useRef(0);
  const top = usePinnedRow();

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: `${ptPath(place.id)}?week=${String(week)}` }, memberPtResponseSchema);
      if (!live.current || number !== started.current) return;
      if (answer.kind === "ok") {
        // A press is answered once a session of theirs, of any status, stands at its day and minute that was not there
        // when its key was made: a kept key outliving that would answer a session cancelled since. Any other key stays,
        // as its press may still be on its way: a new key for it would book a second session.
        const theirs = [...answer.data.sessions, ...answer.data.history];
        for (const [id, kept] of [...keys.current]) {
          const slot = id.slice(id.indexOf("|") + 1);
          if (theirs.some((s) => `${s.localDate}|${String(s.localStartMinute)}` === slot && !kept.known.has(s.id))) keys.current.delete(id);
        }
        setHeld({ kind: "ok", view: answer.data });
        // A read made by itself never takes the times away over a lost connection; a place that no longer shows them
        // (a 404) does.
      } else if (!quiet || (answer.kind === "refused" && answer.status === 404)) setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
    },
    [session, place.id, week],
  );

  // The read for the week on screen now: a press answered after Earlier or Later reads that week, not its own.
  const loadNow = useRef(load);
  useEffect(() => {
    loadNow.current = load;
  }, [load]);

  // The membership agreement opened from here was closed (20c): the times are read again, and what the last press
  // was told is stale.
  // Only a closing while this page is open: the count it opened with is already in the first read.
  const openedWith = useRef(readAgain);
  useEffect(() => {
    if (readAgain === openedWith.current) return;
    setSaid(null);
    void loadNow.current(true);
  }, [readAgain]);

  useEffect(() => {
    live.current = true;
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);

  // What happened is said where it happened: a booking made or a session cancelled at the top, over their sessions; a time
  // that could not be booked over the times, where another is picked, under the bar and the row of days it then holds.
  const tell = (next: Said) => {
    setSaid(next);
    scroll.current?.scrollTo({ y: next.at === "sessions" ? 0 : Math.max(0, timesAt.current - top.covered()), animated: true });
  };

  const book = async (c: Choosing) => {
    if (busy) return;
    const id = `${c.trainerId}|${c.localDate}|${String(c.minute)}`;
    const shown = held.kind === "ok" ? [...held.view.sessions, ...held.view.history] : [];
    const kept = keys.current.get(id) ?? { key: newRequestKey(), known: new Set(shown.map((s) => s.id)) };
    keys.current.set(id, kept);
    const key = kept.key;
    setBusy(true);
    setSaid(null);
    const answer = await session.signedIn(
      {
        method: "POST",
        path: `${ptPath(place.id)}/sessions`,
        body: { requestKey: key, trainerId: c.trainerId, localDate: c.localDate, startMinute: c.minute, minutes: c.sessionMinutes },
      },
      memberPtSessionResponseSchema,
    );
    if (!live.current) return;
    setBusy(false);
    setChoosing(null);
    if (answer.kind === "no_answer") {
      // No answer keeps its key: pressed again, the server books once.
      keys.current.set(id, kept);
      tell({ text: NO_ANSWER, bad: true, at: "times" });
      return;
    }
    keys.current.delete(id);
    tell(answer.kind === "ok" ? { ...bookedText(answer.data.session, place.clockFormat), at: "sessions" } : { text: answer.message, bad: true, at: "times", sign: answer.error === "agreement_not_signed" });
    // The times are not as this page showed them: read them again.
    void loadNow.current(true);
  };

  const cancel = async (s: MemberPtSession) => {
    if (busy) return;
    const late = s.cancel === "late";
    setBusy(true);
    setSaid(null);
    // A late cancel says yes to the fee the box showed, so the server charges no other.
    const body = late ? { lateOk: true, feeMinor: lateFee(s) } : { lateOk: false };
    const answer = await session.signedIn(
      { method: "POST", path: `${ptPath(place.id)}/sessions/${encodeURIComponent(s.id)}/cancel`, body },
      memberPtSessionResponseSchema,
    );
    if (!live.current) return;
    setBusy(false);
    if (answer.kind === "refused" && answer.error === PT_LATE_CANCEL_ERROR) {
      // The free time ran out while the box was open, or the fee changed: asked again, with the fee the server
      // says it costs now.
      setAsking(askedLate(s, answer.body));
      // The page under the box says the same.
      void loadNow.current(true);
      return;
    }
    setAsking(null);
    if (answer.kind === "ok") tell({ text: ptCancelledText(answer.data.session), bad: false, at: "sessions" });
    else tell({ text: answer.kind === "refused" ? answer.message : NO_ANSWER, bad: true, at: "sessions" });
    void loadNow.current(true);
  };

  const go = (to: number) => {
    setHeld({ kind: "loading" });
    setPicked(null);
    setSaid(null);
    setWeek(to);
  };

  const view = held.kind === "ok" ? held.view : null;
  const row = view === null ? null : ptDays(view);
  const shown = row === null ? null : row.days.some((d) => d.localDate === picked) ? picked : row.first;
  const day = view === null || shown === null ? null : ptDay(view, shown, place.orgType, place.clockFormat, place.name);
  const shownLabel = row?.days.find((d) => d.localDate === shown)?.label ?? "";
  const empty = view === null ? null : emptyText(view, place.name, place.orgType);
  const note = view === null ? null : ptZoneNote(view.timezone, place.name, phoneZone(), new Date());
  const lastWeek = week === MEMBER_PT_WEEKS - 1 || (view !== null && view.to >= view.lastDay);
  const bookBox = choosing === null || view === null ? null : ptBookAsk(view, choosing, choosing.pay, place.clockFormat, Date.now(), place.name);
  const ask = asking === null || view === null ? null : ptCancelAsk(asking, view.timezone, place.clockFormat, place.name);
  const { width, fontScale } = usePageSize();
  const textScale = Math.min(MOST_TEXT_GROWTH, Math.max(1, fontScale));
  const week7 = (
    <DayRow
      days={row === null ? null : row.days.map((d) => ({ day: d.localDate, say: d.label, mine: hasSessionOn(view?.sessions ?? [], d.localDate), faint: !d.hasTimes }))}
      picked={shown}
      onPick={(d) => {
        setPicked(d);
        // What was said about a time on another day is not about this one.
        setSaid((was) => (was?.at === "times" ? null : was));
      }}
      onEarlier={
        week === 0
          ? null
          : () => {
              go(week - 1);
            }
      }
      onLater={
        lastWeek
          ? null
          : () => {
              go(week + 1);
            }
      }
    />
  );
  const saidHere = (at: Said["at"]) =>
    said?.at !== at ? null : said.sign === true && onSignAgreement !== null ? (
      <SignToBook onSign={onSignAgreement} />
    ) : (
      <Txt colour={said.bad ? "badText" : "goodText"} style={styles.said}>
        {said.text}
      </Txt>
    );
  const times = day === null || day.notOpen !== null ? [] : day.trainers.flatMap((t) => t.times.map((time) => time.text.length));
  const room = Math.min(width, PAGE_MOST) - sizes.edge * 2;
  const across = timesAcross(room, Math.max(0, ...times), textScale);
  const timeWide = { width: Math.floor((room - (across - 1) * TIMES_GAP) / across) };

  return (
    <>
      <PinnedBack title={`Personal training · ${place.name}`} scrolled={top.scrolled} onClose={onClose}>
        {view === null || view.trainers.length === 0 ? null : week7}
      </PinnedBack>
      <ScrollView ref={scroll} style={styles.grow} contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]} scrollEventThrottle={32} onScroll={top.onScroll}>
        <StickerTop sticker="toppt" eyebrow={place.name} title="Personal training" bleed />
        {held.kind === "loading" ? (
          <Txt kind="small">Loading…</Txt>
        ) : held.kind === "failed" ? (
          <View style={styles.failed}>
            <Txt colour="badText">{couldNotRead(held.status, place.name)}</Txt>
            <Button
              label="Try again"
              kind="plain"
              small
              onPress={() => {
                setHeld({ kind: "loading" });
                void load(false);
              }}
            />
          </View>
        ) : (
          <>
            {held.view.sessions.length + held.view.history.length === 0 ? (
              saidHere("sessions")
            ) : (
              <View>
                <Txt kind="eyebrow">Your sessions</Txt>
                {saidHere("sessions")}
                {held.view.sessions.map((s, n) => (
                  <SessionRow key={s.id} s={s} first={n === 0} clock={place.clockFormat} timezone={held.view.timezone} gym={place.name} busy={busy} onCancel={setAsking} />
                ))}
                {held.view.history.map((s, n) => (
                  <SessionRow key={s.id} s={s} past first={n === 0 && held.view.sessions.length === 0} clock={place.clockFormat} timezone={held.view.timezone} gym={place.name} busy={busy} onCancel={setAsking} />
                ))}
              </View>
            )}
            {held.view.trainers.length === 0 ? (
              // Nobody takes sessions here: the one line, with no days to press.
              <EmptyBox bold={empty ?? ""} />
            ) : (
              <>
                <Txt kind="eyebrow" style={styles.section}>
                  Book a session
                </Txt>
                {empty !== null || day === null || day.notOpen !== null || day.pay === null ? null : day.pay.box !== undefined ? (
                  <View testID="pt-pays" accessible accessibilityLabel={day.pay.text} style={styles.pays}>
                    <View style={styles.grow}>
                      <Txt kind="h3">{day.pay.box.name}</Txt>
                      <Txt kind="small">{day.pay.box.line}</Txt>
                    </View>
                    <Txt kind="big">{day.pay.box.fact}</Txt>
                  </View>
                ) : day.pay.unsigned === true && onSignAgreement !== null ? (
                  <SignToBook onSign={onSignAgreement} />
                ) : (
                  <Txt colour={day.pay.can ? "text" : "orange"}>{day.pay.text}</Txt>
                )}
                <View onLayout={top.onRow}>{week7}</View>
                <View
                  style={styles.times}
                  onLayout={(event) => {
                    timesAt.current = event.nativeEvent.layout.y;
                  }}
                >
                  {saidHere("times")}
                  {empty !== null || day === null || shown === null ? (
                    <Txt>{empty ?? ""}</Txt>
                  ) : (
                    <>
                      {note === null ? null : <ZoneLine words={note} />}
                      <Txt kind="eyebrow" style={styles.dayHeading}>
                        {shownLabel}
                      </Txt>
                      {day.notOpen !== null ? <Txt kind="small">{day.notOpen}</Txt> : day.can ? null : <Txt kind="small">Available times.</Txt>}
                      {day.notOpen === null && day.fees !== null ? <Txt kind="small">{day.fees}</Txt> : null}
                      {(day.notOpen === null ? day.trainers : []).map((t, n) => (
                        <View key={t.trainerId} testID={`pt-trainer-${t.trainerId}`} style={[styles.trainer, n === 0 ? null : styles.line]}>
                          <View style={styles.row}>
                            <View style={styles.initials}>
                              <Txt kind="tiny" colour="orange" style={styles.initialsWords}>
                                {initialsOf(t.name)}
                              </Txt>
                            </View>
                            <View style={styles.grow}>
                              <Txt kind="h3">{t.name}</Txt>
                              <Txt kind="small">{day.can && t.times.length > 0 ? `${t.lengthText} · press a time to book it` : t.lengthText}</Txt>
                            </View>
                          </View>
                          {t.times.length === 0 ? (
                            <Txt kind="small">{t.later ?? "No available times on this day."}</Txt>
                          ) : (
                            <View style={styles.timesRow}>
                              {t.times.map((time) =>
                                day.can ? (
                                  <Pressable
                                    key={time.minute}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Book ${time.text} with ${t.name}, ${shownLabel}`}
                                    accessibilityState={{ disabled: busy }}
                                    disabled={busy}
                                    onPress={() => {
                                      setChoosing({
                                        trainerId: t.trainerId,
                                        trainerName: t.name,
                                        sessionMinutes: t.sessionMinutes,
                                        localDate: shown,
                                        dayLabel: shownLabel,
                                        minute: time.minute,
                                        timeText: time.text,
                                        pay: day.pay,
                                      });
                                    }}
                                    style={({ pressed }) => [styles.time, timeWide, pressed ? styles.pressed : null]}
                                  >
                                    <Txt colour="orange" style={styles.timeWords} numberOfLines={1} fit>
                                      {time.text}
                                    </Txt>
                                  </Pressable>
                                ) : (
                                  <View key={time.minute} style={[styles.time, timeWide, styles.timeOff]}>
                                    <Txt colour="textSoft" style={styles.timeWords} numberOfLines={1} fit>
                                      {time.text}
                                    </Txt>
                                  </View>
                                ),
                              )}
                            </View>
                          )}
                          {t.times.length > 0 && t.later !== null ? <Txt kind="small">{t.later}</Txt> : null}
                        </View>
                      ))}
                    </>
                  )}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
      <Sheet
        open={bookBox !== null}
        title={bookBox?.title ?? ""}
        onClose={() => {
          if (!busy) setChoosing(null);
        }}
      >
        {bookBox === null || choosing === null ? null : (
          <View style={styles.ask}>
            {bookBox.lines.map((line) => (
              <Txt key={line} colour="text">
                {line}
              </Txt>
            ))}
            <Button label={bookBox.yes} wide busy={busy} onPress={() => void book(choosing)} />
            <Button
              label={bookBox.no}
              kind="quiet"
              style={styles.middle}
              disabled={busy}
              onPress={() => {
                setChoosing(null);
              }}
            />
          </View>
        )}
      </Sheet>
      <Sheet
        open={ask !== null}
        title={ask?.title ?? ""}
        onClose={() => {
          if (!busy) setAsking(null);
        }}
      >
        {ask === null || asking === null ? null : (
          <View style={styles.ask}>
            {ask.lines.map((line) => (
              <Txt key={line} colour="text">
                {line}
              </Txt>
            ))}
            <Button label={ask.yes} kind="danger" wide busy={busy} onPress={() => void cancel(asking)} />
            <Button
              label={ask.no}
              kind="quiet"
              style={styles.middle}
              disabled={busy}
              onPress={() => {
                setAsking(null);
              }}
            />
          </View>
        )}
      </Sheet>
    </>
  );
}

/** Between two times to press. */
const TIMES_GAP = 8;

/** The time column: "10:00 AM", or "Wed 23 Dec" under it. */
const TIME_WIDE = 80;

/** One of the person's own sessions, coming or over: when, who with, and what it says of it. */
function SessionRow({ s, past = false, first, clock, timezone, gym, busy, onCancel }: { s: MemberPtSession; past?: boolean; first: boolean; clock: GymClockFormat; timezone: string; gym: string; busy: boolean; onCancel: (s: MemberPtSession) => void }) {
  const { day, trainer, span } = sessionRow(s, clock);
  const { time, half } = clockParts(s.localStartMinute, clock);
  const fee = past ? ptFeeText(s) : null;
  const lines = past ? [] : [...(s.packCharged ? ["1 session used from your pack"] : []), ...sessionFeeLines(s, timezone, clock, gym)];
  return (
    <TimeRow
      testID={`pt-session-${s.id}`}
      when={time}
      half={half}
      under={day}
      wide={TIME_WIDE}
      bar={past ? "grey" : "orange"}
      first={first}
      quiet={past}
      acts={
        past || s.cancel === null ? null : (
          <Button
            label="Cancel session"
            kind="plain"
            small
            disabled={busy}
            say={`Cancel session: ${sessionText(s, clock)}`}
            onPress={() => {
              onCancel(s);
            }}
          />
        )
      }
      below={
        fee === null && lines.length === 0 ? null : (
          <>
            {lines.map((line) => (
              <Txt key={line} kind="small">
                {line}
              </Txt>
            ))}
            {fee === null ? null : (
              <Txt kind="small" colour={s.fee?.state === "owed" ? "orange" : "textSoft"}>
                {fee}
              </Txt>
            )}
          </>
        )
      }
    >
      <Txt kind="h3" colour={past ? "textSoft" : "text"}>
        {trainer}
      </Txt>
      <Txt kind="small">{past ? historyText(s) : span}</Txt>
    </TimeRow>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  list: { paddingHorizontal: sizes.edge, gap: 10 },
  failed: { gap: 12 },
  said: { fontFamily: fonts.semibold, paddingTop: 6 },
  section: { marginTop: 8 },
  pays: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 },
  times: { gap: 10 },
  dayHeading: { marginTop: 4 },
  trainer: { gap: 12, paddingVertical: 14 },
  line: { borderTopWidth: 1, borderTopColor: colours.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  initials: {
    minWidth: 36,
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.orangeFill,
    borderWidth: 1,
    borderColor: colours.orangeLine,
  },
  initialsWords: { fontSize: 13, lineHeight: 16 },
  timesRow: { flexDirection: "row", flexWrap: "wrap", gap: TIMES_GAP },
  time: { minHeight: sizes.press, paddingHorizontal: 6, borderRadius: sizes.round, borderWidth: 1, borderColor: boardLook.timeLine, alignItems: "center", justifyContent: "center" },
  timeOff: { borderColor: colours.lineStrong },
  timeWords: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.75 },
  ask: { gap: 12 },
  middle: { alignSelf: "center" },
});
