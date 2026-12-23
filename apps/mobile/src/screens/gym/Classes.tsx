import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CLASS_LATE_CANCEL_ERROR,
  MEMBER_CLASSES_WEEKS,
  addDays,
  classBookingResponseSchema,
  memberClassesResponseSchema,
  type ClassBookingView,
  type GymClockFormat,
  type MemberClassesResponse,
} from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { PAGE_FILL } from "../../look/sizing";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { EmptyBox, PinnedBack, StickerTop, ZoneLine, usePinnedRow } from "../../look/StickerTop";
import { fonts, Txt } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { SignToBook } from "./Agreement";
import { DayRow } from "./DayRow";
import { TimeRow } from "./TimeRow";
import {
  BUSY_DAY,
  EARLIER_CANCELLED,
  actionsOf,
  askedLate,
  cancelAsk,
  cancelledText,
  classFact,
  clockParts,
  couldNotRead,
  dayGroups,
  dayHeading,
  dayLine,
  emptyWeek,
  hasPlaceOn,
  mineLine,
  noClassesTitle,
  bookAsk,
  feeLines,
  lateFee,
  newRequestKey,
  nextReadAt,
  onlineText,
  openingDay,
  weekDays,
  whenText,
  whyText,
  zoneNote,
  type Take,
} from "./classesView";

// A place's classes for its member (spec Part 3 §13.4 and §13.6; ROADMAP Stage 5 item 16a): the coming
// classes a day at a time (44c, Kd's drawing), the week's seven days in a row to pick from, with Book, Join waitlist, Claim place and Cancel. The
// old website's screen (its Classes.jsx, deleted 2026-12-07), as a page over the Gym tab; what a late
// cancel and a no-show cost is said before Book, and Book asks first where a late cancel fee would be due. The server
// decides every one; a class shows what the server last said about it. Read when it opens, on a new
// week, after each answer, when the app comes back, and when an online class's link is due or ends.

export interface ClassesPlace {
  id: string;
  name: string;
  clockFormat: GymClockFormat;
  /** Opened from a notification (18b-ii-a): the week that holds the class, and the class, scrolled to. */
  week?: number;
  sessionId?: string;
}

export const classesPath = (gymId: string, week: number) => `/v1/orgs/${encodeURIComponent(gymId)}/member-classes?week=${String(week)}`;
export const bookingPath = (gymId: string, sessionId: string) =>
  `/v1/orgs/${encodeURIComponent(gymId)}/class-sessions/${encodeURIComponent(sessionId)}/booking`;

const phoneZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

/** The page over the Gym tab; closed while `place` is null. */
export function ClassesPage({ place, onClose, onSignAgreement = null, readAgain = 0 }: { place: ClassesPlace | null; onClose: () => void; onSignAgreement?: (() => void) | null; readAgain?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="classes-page" accessibilityViewIsModal style={styles.page}>
        {/* On a wide screen the page's insides stay a column in the middle (21h-iii-a). */}
        <View style={PAGE_FILL}>{place === null ? null : <ClassesBody key={`${place.id}:${place.sessionId ?? ""}`} place={place} onClose={onClose} bottom={insets.bottom} onSignAgreement={onSignAgreement} readAgain={readAgain} />}</View>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; list: MemberClassesResponse };
type Said = { text: string; bad: boolean; sign?: boolean };

function ClassesBody({ place, onClose, bottom, onSignAgreement, readAgain }: { place: ClassesPlace; onClose: () => void; bottom: number; onSignAgreement: (() => void) | null; readAgain: number }) {
  const { session } = useSession();
  const [week, setWeek] = useState(place.week ?? 0);
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  // The day on screen; null until the week is read, and then the asked class's, or the first with a class.
  const [picked, setPicked] = useState<string | null>(null);
  // The first day of the week this phone last read, and which week it was: the days beside it are known from it.
  const lastRead = useRef<{ week: number; from: string } | null>(null);
  // The class a notification opened the page on: scrolled to once its day and its box are laid out.
  const scroller = useRef<ScrollView>(null);
  const dayAt = useRef<number | null>(null);
  // Each measured from the one round it: the class from its part of the day, that part from the day, the day from the list.
  const partAt = useRef<number | null>(null);
  const boxAt = useRef<{ y: number; first: boolean } | null>(null);
  const scrolledTo = useRef(false);
  const top = usePinnedRow();
  // Scrolled to under the Back bar and the row of days it holds, never behind them.
  const covered = useRef(top.covered);
  covered.current = top.covered;
  const toAsked = useCallback(() => {
    const box = boxAt.current;
    const day = dayAt.current;
    // The first class of its day keeps the day's heading above it on the screen, so its part of the day is not asked for.
    const down = box?.first === true ? 0 : box === null || partAt.current === null ? null : partAt.current + box.y - 8;
    if (scrolledTo.current || day === null || down === null) return;
    scrolledTo.current = true;
    scroller.current?.scrollTo({ y: Math.max(0, day + down - covered.current()), animated: true });
  }, []);
  const [busyId, setBusyId] = useState<string | null>(null);
  // What the server last said about a class, by its id, over the list as it was read.
  const [said, setSaid] = useState<Record<string, Said | undefined>>({});
  // The class the box asks about, as it will be cancelled: its fee is the one the request says yes to.
  const [asking, setAsking] = useState<ClassBookingView | null>(null);
  // The class and the press that Book's own box asks about, before anything is sent.
  const [confirming, setConfirming] = useState<{ c: ClassBookingView; action: Take } | null>(null);
  // One key a tap: kept while its answer is unknown, so a second press books once.
  const keys = useRef(new Map<string, string>());
  // Reads are numbered as they start: an answer stands only if no later read has started.
  const started = useRef(0);
  const live = useRef(true);
  // When a read the page made by itself last failed; null once a read has answered.
  const [missedAt, setMissedAt] = useState<number | null>(null);

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: classesPath(place.id, week) }, memberClassesResponseSchema);
      if (!live.current || number !== started.current) return;
      if (answer.kind === "ok") {
        // A class with a booking of theirs on it, of any status, needs no kept key: the press it was for
        // has plainly been answered, and a booking cancelled since must not be answered to the next press.
        for (const c of answer.data.classes) if (c.mine !== null) keys.current.delete(c.sessionId);
        setMissedAt(null);
        lastRead.current = { week, from: answer.data.from };
        // The day stays the one on screen when the list is read again: only a day no longer in the week gives way.
        setPicked((was) => (was !== null && weekDays(answer.data.from).includes(was) ? was : openingDay(answer.data, place.sessionId)));
        setHeld({ kind: "ok", list: answer.data });
      } else if (quiet && !(answer.kind === "refused" && answer.status === 404)) {
        // A read made by itself never takes the classes away over a lost connection; it is tried again. A place
        // that no longer shows them (a 404) takes them away.
        setMissedAt(Date.now());
      } else {
        setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
      }
    },
    [session, place.id, place.sessionId, week],
  );

  // The read for the week on screen now: a press answered after Earlier or Later reads that week, not its own.
  const loadNow = useRef(load);
  useEffect(() => {
    loadNow.current = load;
  }, [load]);

  // The membership agreement opened from here was closed (20c): what a class says now is read again, and what the
  // last press was told is stale.
  // Only a closing while this page is open: the count it opened with is already in the first read.
  const openedWith = useRef(readAgain);
  useEffect(() => {
    if (readAgain === openedWith.current) return;
    setSaid({});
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

  // Read again when an online class's link is due, and when a class with a link ends.
  const list = held.kind === "ok" ? held.list : null;
  useEffect(() => {
    const at = missedAt !== null ? missedAt + 20_000 : nextReadAt(list?.classes ?? [], Date.now());
    if (at === null) return undefined;
    const timer = setTimeout(() => void load(true), Math.max(0, at - Date.now()));
    return () => {
      clearTimeout(timer);
    };
  }, [list, missedAt, load]);

  const put = (c: ClassBookingView) => {
    setHeld((h) => (h.kind !== "ok" ? h : { ...h, list: { ...h.list, classes: h.list.classes.map((x) => (x.sessionId === c.sessionId ? c : x)) } }));
  };
  const say = (sessionId: string, next: Said | undefined) => {
    setSaid((all) => ({ ...all, [sessionId]: next }));
  };

  const take = async (c: ClassBookingView, action: Take) => {
    if (busyId !== null) return;
    const key = keys.current.get(c.sessionId) ?? newRequestKey();
    keys.current.set(c.sessionId, key);
    setBusyId(c.sessionId);
    say(c.sessionId, undefined);
    const answer = await session.signedIn(
      { method: "POST", path: bookingPath(place.id, c.sessionId), body: { requestKey: key, joinWaitlist: action.joinWaitlist } },
      classBookingResponseSchema,
    );
    if (!live.current) return;
    setBusyId(null);
    if (answer.kind === "no_answer") {
      // No answer keeps its key: pressed again, the server books once.
      say(c.sessionId, { text: NO_ANSWER, bad: true });
      return;
    }
    keys.current.delete(c.sessionId);
    if (answer.kind === "ok") {
      put(answer.data.booking);
      // A key kept from a press whose booking was cancelled since is answered with that cancelled booking.
      const status = answer.data.booking.mine?.status;
      if (status === undefined || status === "cancelled" || status === "late_cancelled") say(c.sessionId, { text: EARLIER_CANCELLED, bad: true });
    } else say(c.sessionId, { text: answer.message, bad: true, sign: answer.error === "agreement_not_signed" });
    // One booking changes what the others say (a week's bookings, a pack's last class).
    void loadNow.current(true);
  };

  const give = async (c: ClassBookingView) => {
    if (busyId !== null) return;
    const late = c.can.cancel === "late";
    setBusyId(c.sessionId);
    say(c.sessionId, undefined);
    // A late cancel says yes to the fee the box showed, so the server charges no other.
    const body = late ? { lateOk: true, feeMinor: lateFee(c) } : { lateOk: false };
    const answer = await session.signedIn({ method: "POST", path: `${bookingPath(place.id, c.sessionId)}/cancel`, body }, classBookingResponseSchema);
    if (!live.current) return;
    setBusyId(null);
    if (answer.kind === "refused" && answer.error === CLASS_LATE_CANCEL_ERROR) {
      // The free time ran out while the box was open, or the fee changed: asked again, with the fee the
      // server says it costs now.
      setAsking(askedLate(c, answer.body));
      return;
    }
    setAsking(null);
    if (answer.kind === "ok") {
      put(answer.data.booking);
      say(c.sessionId, { text: cancelledText(answer.data.booking), bad: false });
    } else {
      say(c.sessionId, { text: answer.kind === "refused" ? answer.message : NO_ANSWER, bad: true });
    }
    void loadNow.current(true);
  };

  const go = (to: number) => {
    setHeld({ kind: "loading" });
    setSaid({});
    setPicked(null);
    setWeek(to);
  };

  const note = list === null ? null : zoneNote(list.classes, place.name, phoneZone());
  const ask = asking === null ? null : cancelAsk(asking, place.clockFormat, place.name);
  const bookBox = confirming === null ? null : bookAsk(confirming.c, confirming.action, place.clockFormat, Date.now(), place.name);
  const last = week === MEMBER_CLASSES_WEEKS - 1;
  // The week on its way is seven days on from the one last read.
  const from = list?.from ?? (lastRead.current === null ? null : addDays(lastRead.current.from, (week - lastRead.current.week) * 7));
  const today = week === 0 ? from : null;
  const classes = list?.classes ?? [];
  const onDay = picked === null ? [] : classes.filter((c) => c.localDate === picked);
  const under = list === null || picked === null ? null : dayLine(list, picked);
  const week7 = (
    <DayRow
      days={from === null ? null : weekDays(from).map((day) => ({ day, say: dayHeading(day, today), mine: hasPlaceOn(classes, day) }))}
      picked={picked}
      onPick={setPicked}
      onEarlier={
        week === 0
          ? null
          : () => {
              go(week - 1);
            }
      }
      onLater={
        last
          ? null
          : () => {
              go(week + 1);
            }
      }
    />
  );

  return (
    <>
      <PinnedBack title={`Classes · ${place.name}`} scrolled={top.scrolled} onClose={onClose}>
        {week7}
      </PinnedBack>
      <ScrollView ref={scroller} style={styles.grow} contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]} scrollEventThrottle={32} onScroll={top.onScroll}>
        <StickerTop sticker="topclasses" eyebrow={place.name} title="Classes" bleed />
        <View onLayout={top.onRow}>{week7}</View>
        {held.kind === "loading" ? (
          <View style={styles.waiting}>
            <SoftBar width="62%" />
            <SoftBar width="80%" />
            <SoftBar width="48%" />
          </View>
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
        ) : classes.length === 0 ? (
          <EmptyBox
            bold={noClassesTitle(week)}
            soft={emptyWeek(week, place.name)}
            button={
              last
                ? null
                : {
                    label: "Next week",
                    onPress: () => {
                      go(week + 1);
                    },
                  }
            }
          />
        ) : picked === null ? null : (
          <>
            {note === null ? null : <ZoneLine words={note} />}
            <View
              key={picked}
              testID={`day-${picked}`}
              onLayout={(e) => {
                dayAt.current = e.nativeEvent.layout.y;
                toAsked();
              }}
            >
              <Txt kind="eyebrow" style={styles.heading}>
                {`${dayHeading(picked, today)}${onDay.length < BUSY_DAY ? "" : ` · ${String(onDay.length)} classes`}`}
              </Txt>
              {dayGroups(onDay).map((group) => (
                <View
                  key={group.part ?? "day"}
                  {...(group.classes.some((c) => c.sessionId === place.sessionId)
                    ? {
                        onLayout: (e: LayoutChangeEvent) => {
                          partAt.current = e.nativeEvent.layout.y;
                          toAsked();
                        },
                      }
                    : {})}
                >
                  {group.part === null ? null : (
                    <Txt kind="strong" colour="textSoft" style={styles.part}>
                      {group.part}
                    </Txt>
                  )}
                  {group.classes.map((c, n) => (
                    <View
                      key={c.sessionId}
                      {...(c.sessionId === place.sessionId
                        ? {
                            testID: "classes-asked",
                            onLayout: (e: LayoutChangeEvent) => {
                              boxAt.current = { y: e.nativeEvent.layout.y, first: c === onDay[0] };
                              toAsked();
                            },
                          }
                        : {})}
                    >
                      <ClassBox
                        c={c}
                        first={n === 0}
                        clock={place.clockFormat}
                        gym={place.name}
                        busy={busyId === c.sessionId}
                        blocked={busyId !== null && busyId !== c.sessionId}
                        said={said[c.sessionId]}
                        onSignAgreement={onSignAgreement}
                        onTake={(action) => {
                          if (bookAsk(c, action, place.clockFormat, Date.now(), place.name) === null) void take(c, action);
                          else setConfirming({ c, action });
                        }}
                        onGive={() => {
                          setAsking(c);
                        }}
                      />
                    </View>
                  ))}
                </View>
              ))}
              {under === null ? null : (
                <Txt kind="body" style={styles.under}>
                  {under}
                </Txt>
              )}
            </View>
          </>
        )}
      </ScrollView>
      <Sheet
        open={bookBox !== null}
        title={bookBox?.title ?? ""}
        onClose={() => {
          setConfirming(null);
        }}
      >
        {bookBox === null || confirming === null ? null : (
          <View style={styles.ask}>
            {bookBox.lines.map((line) => (
              <Txt key={line} colour="text">
                {line}
              </Txt>
            ))}
            <Button
              label={bookBox.yes}
              wide
              onPress={() => {
                const { c, action } = confirming;
                setConfirming(null);
                void take(c, action);
              }}
            />
            <Button
              label={bookBox.no}
              kind="quiet"
              style={styles.middle}
              onPress={() => {
                setConfirming(null);
              }}
            />
          </View>
        )}
      </Sheet>
      <Sheet
        open={ask !== null}
        title={ask?.title ?? ""}
        onClose={() => {
          if (busyId === null) setAsking(null);
        }}
      >
        {ask === null || asking === null ? null : (
          <View style={styles.ask}>
            {ask.lines.map((line) => (
              <Txt key={line} colour="text">
                {line}
              </Txt>
            ))}
            <Button label={ask.yes} kind="danger" wide busy={busyId !== null} onPress={() => void give(asking)} />
            <Button
              label={ask.no}
              kind="quiet"
              style={styles.middle}
              disabled={busyId !== null}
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

interface ClassBoxProps {
  c: ClassBookingView;
  /** The first of its list: no line over it. */
  first: boolean;
  clock: GymClockFormat;
  gym: string;
  busy: boolean;
  /** Another class's press is on its way: this one's buttons wait for it. */
  blocked: boolean;
  said: Said | undefined;
  /** Opens the membership agreement, where the business stops bookings until it is signed and it can be signed here. */
  onSignAgreement: (() => void) | null;
  onTake: (action: Take) => void;
  onGive: () => void;
}

/** The time column: "6:30 PM" is wider than "18:30". */
const TIME_WIDE = { "12h": 78, "24h": 58 } as const;

function ClassBox({ c, first, clock, gym, busy, blocked, said, onSignAgreement, onTake, onGive }: ClassBoxProps) {
  const { take, give } = actionsOf(c);
  const now = Date.now();
  const fact = classFact(c, now);
  const held = mineLine(c, now);
  const why = whyText(c, clock, Platform.OS === "ios");
  const fees = feeLines(c, clock, now, gym);
  const online = onlineText(c, now);
  const link = online?.link ?? null;
  const when = whenText(c, clock);
  const { time, half } = clockParts(c.localStartMinute, clock);
  // The business stops bookings until the agreement is signed, and it can be signed here: one line and its button.
  const signHere = onSignAgreement !== null && (c.can.why === "agreement_not_signed" || said?.sign === true) ? onSignAgreement : null;
  const reason = signHere !== null && c.can.why === "agreement_not_signed" ? null : why;
  const answer = said === undefined || (signHere !== null && said.sign === true) ? null : said;
  // The class's one main button; giving the place up is quiet words under it, or a button of its own where it is alone.
  const main = link !== null || take !== null;
  return (
    <TimeRow
      testID={`class-${c.sessionId}`}
      when={time}
      half={half}
      under={`${String(c.minutes)} min`}
      wide={TIME_WIDE[clock]}
      bar={c.cancelled ? "grey" : "orange"}
      first={first}
      quiet={c.cancelled}
      acts={
        !main && give === null ? null : (
          <>
            {link === null ? null : (
              <Button
                label="Join class"
                icon="play"
                small
                say={`Join class: ${c.className}, ${when}`}
                onPress={() => {
                  void Linking.openURL(link);
                }}
              />
            )}
            {take === null ? null : (
              <Button
                label={take.label}
                kind={take.kind === "waitlist" ? "plain" : "main"}
                small
                busy={busy}
                disabled={blocked}
                say={`${take.label}: ${c.className}, ${when}`}
                onPress={() => {
                  onTake(take);
                }}
              />
            )}
            {give === null ? null : <Button label={give.label} kind={main ? "quiet" : "plain"} small disabled={busy || blocked} say={`${give.label}: ${c.className}, ${when}`} onPress={onGive} />}
          </>
        )
      }
      below={
        held === null && online === null && reason === null && signHere === null && answer === null && fees.length === 0 ? null : (
          <>
            {held === null ? null : <Txt kind="small">{held}</Txt>}
            {online === null ? null : (
              <Txt kind="small" colour={link === null ? "textSoft" : "goodText"}>
                {online.line}
              </Txt>
            )}
            {reason === null ? null : <Txt kind="small">{reason}</Txt>}
            {signHere === null ? null : <SignToBook onSign={signHere} />}
            {answer === null ? null : (
              <Txt kind="small" colour={answer.bad ? "badText" : "goodText"}>
                {answer.text}
              </Txt>
            )}
            {fees.map((line) => (
              <Txt key={line} kind="small">
                {line}
              </Txt>
            ))}
          </>
        )
      }
    >
      <Txt kind="h3" style={c.cancelled ? styles.struck : null}>
        {c.className}
      </Txt>
      {fact === null ? null : (
        <View style={styles.fact}>
          {fact.tone === "good" ? <Icon name="check" size={13} colour="goodText" /> : null}
          <Txt kind="small" colour={fact.tone === "good" ? "goodText" : fact.tone === "gold" ? "gold" : "textSoft"} style={[styles.factWords, fact.tone === "plain" ? null : styles.held]}>
            {fact.text}
            {fact.after === null ? null : <Txt kind="small">{` · ${fact.after}`}</Txt>}
          </Txt>
        </View>
      )}
    </TimeRow>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  list: { paddingHorizontal: sizes.edge, gap: 10 },
  waiting: { gap: 12, paddingTop: 10 },
  failed: { gap: 12, paddingTop: 8 },
  heading: { marginTop: 8 },
  part: { marginTop: 16 },
  under: { paddingVertical: 16 },
  fact: { flexDirection: "row", alignItems: "center", gap: 4 },
  factWords: { flexShrink: 1 },
  held: { fontFamily: fonts.semibold },
  struck: { textDecorationLine: "line-through", opacity: 0.6 },
  ask: { gap: 12 },
  middle: { alignSelf: "center" },
});
