import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CLASS_LATE_CANCEL_ERROR,
  MEMBER_CLASSES_WEEKS,
  classBookingResponseSchema,
  memberClassesResponseSchema,
  type ClassBookingView,
  type GymClockFormat,
  type MemberClassesResponse,
} from "@app/shared";
import { Button } from "../../look/Button";
import { Card, Pill } from "../../look/Card";
import { colours, sizes } from "../../look/colours";
import { PAGE_FILL } from "../../look/sizing";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { BackOver, EmptyBox, StickerTop, ZoneLine, gymPage, useBandScrolled } from "../../look/StickerTop";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { SignToBook } from "./Agreement";
import {
  EARLIER_CANCELLED,
  MORE_CLASSES,
  NO_CLASSES,
  actionsOf,
  askedLate,
  byDay,
  cancelAsk,
  cancelledText,
  couldNotRead,
  dayHeading,
  emptyWeek,
  bookAsk,
  feeLines,
  lateFee,
  mineText,
  newRequestKey,
  nextReadAt,
  onlineText,
  placesText,
  weekText,
  whenText,
  whyText,
  zoneNote,
  type Take,
} from "./classesView";

// A place's classes for its member (spec Part 3 §13.4 and §13.6; ROADMAP Stage 5 item 16a): the coming
// classes a week at a time, under their days, with Book, Join waitlist, Claim place and Cancel. The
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
  // The class a notification opened the page on: scrolled to once its day and its box are laid out.
  const scroller = useRef<ScrollView>(null);
  const dayAt = useRef(new Map<string, number>());
  // Where the list starts under the page's band and its week: a day's place is measured inside it.
  const listAt = useRef(0);
  const boxAt = useRef<{ day: string; y: number; first: boolean } | null>(null);
  const scrolledTo = useRef(false);
  const toAsked = useCallback(() => {
    const box = boxAt.current;
    const day = box === null ? undefined : dayAt.current.get(box.day);
    if (scrolledTo.current || box === null || day === undefined) return;
    scrolledTo.current = true;
    // The first class of its day keeps the day's heading above it on the screen.
    scroller.current?.scrollTo({ y: Math.max(0, listAt.current + (box.first ? day : day + box.y - 8)), animated: true });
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
        setHeld({ kind: "ok", list: answer.data });
      } else if (quiet && !(answer.kind === "refused" && answer.status === 404)) {
        // A read made by itself never takes the classes away over a lost connection; it is tried again. A place
        // that no longer shows them (a 404) takes them away.
        setMissedAt(Date.now());
      } else {
        setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
      }
    },
    [session, place.id, week],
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
    setWeek(to);
  };

  const days = list === null ? [] : byDay(list.classes);
  const note = list === null ? null : zoneNote(list.classes, place.name, phoneZone());
  const ask = asking === null ? null : cancelAsk(asking, place.clockFormat, place.name);
  const bookBox = confirming === null ? null : bookAsk(confirming.c, confirming.action, place.clockFormat, Date.now(), place.name);
  const last = week === MEMBER_CLASSES_WEEKS - 1;
  const band = useBandScrolled();

  return (
    <>
      <ScrollView ref={scroller} style={styles.grow} contentContainerStyle={{ paddingBottom: bottom + 24 }} scrollEventThrottle={32} onScroll={band.onScroll}>
        <StickerTop sticker="topclasses" eyebrow={place.name} title="Classes" />
        <View style={styles.weekWrap}>
          <View style={[gymPage.box, styles.weekRow]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Earlier"
              accessibilityState={{ disabled: week === 0 }}
              disabled={week === 0}
              onPress={() => {
                go(week - 1);
              }}
              style={[styles.arrow, week === 0 ? styles.off : null]}
            >
              <Icon name="back" size={16} />
            </Pressable>
            <Txt kind="strong" style={styles.weekWords}>
              {list === null ? " " : week === 0 ? `Next 7 days · ${weekText(list)}` : weekText(list)}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Later"
              accessibilityState={{ disabled: last }}
              disabled={last}
              onPress={() => {
                go(week + 1);
              }}
              style={[styles.arrow, last ? styles.off : null]}
            >
              <Icon name="go" size={16} />
            </Pressable>
          </View>
        </View>
        <View
          style={gymPage.list}
          onLayout={(e) => {
            listAt.current = e.nativeEvent.layout.y;
          }}
        >
        {held.kind === "loading" ? (
          <Txt kind="small">Loading…</Txt>
        ) : held.kind === "failed" ? (
          <Card style={styles.box}>
            <Txt colour="badText">{couldNotRead(held.status, place.name)}</Txt>
            <Button
              label="Try again"
              kind="soft"
              small
              onPress={() => {
                setHeld({ kind: "loading" });
                void load(false);
              }}
            />
          </Card>
        ) : days.length === 0 ? (
          <EmptyBox
            bold={NO_CLASSES}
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
        ) : (
          <>
            {note === null ? null : <ZoneLine words={note} />}
            {days.map((d) => (
              <View
                key={d.day}
                style={styles.day}
                onLayout={(e) => {
                  dayAt.current.set(d.day, e.nativeEvent.layout.y);
                  toAsked();
                }}
              >
                <Txt kind="eyebrow">
                  {dayHeading(d.day, week === 0 ? held.list.from : null)}
                </Txt>
                {d.classes.map((c, n) => (
                  <View
                    key={c.sessionId}
                    {...(c.sessionId === place.sessionId
                      ? {
                          testID: "classes-asked",
                          onLayout: (e: LayoutChangeEvent) => {
                            boxAt.current = { day: d.day, y: e.nativeEvent.layout.y, first: n === 0 };
                            toAsked();
                          },
                        }
                      : {})}
                  >
                  <ClassBox
                    c={c}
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
            {held.list.more ? <Txt kind="small">{MORE_CLASSES}</Txt> : null}
          </>
        )}
        </View>
      </ScrollView>
      <BackOver title="Classes" scrolled={band.scrolled} onClose={onClose} />
      <Sheet
        open={bookBox !== null}
        place="middle"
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
        place="middle"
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

function ClassBox({ c, clock, gym, busy, blocked, said, onSignAgreement, onTake, onGive }: ClassBoxProps) {
  const { take, give } = actionsOf(c);
  const mine = mineText(c, Date.now());
  const places = placesText(c);
  const why = whyText(c, clock, Platform.OS === "ios");
  const fees = feeLines(c, clock, Date.now(), gym);
  const online = onlineText(c, Date.now());
  const when = whenText(c, clock);
  // A class with no place left says so beside its name; a waitlist or a place going to the first in line stays in its line.
  const full = places === "Full";
  // The business stops bookings until the agreement is signed, and it can be signed here: one line and its button.
  const signHere = onSignAgreement !== null && (c.can.why === "agreement_not_signed" || said?.sign === true) ? onSignAgreement : null;
  return (
    <View testID={`class-${c.sessionId}`} style={gymPage.box}>
      <View style={styles.row}>
        <View style={[styles.stripe, c.cancelled ? styles.stripeOff : null]} />
        <View style={styles.grow}>
          <View style={styles.nameRow}>
            <Txt kind="h3" style={c.cancelled ? styles.struck : null}>
              {c.className}
            </Txt>
            {full ? <Pill label="Full" /> : null}
            {mine === null ? null : mine.tone === "good" ? <Pill label={mine.pill} tone="good" icon="check" /> : <Pill label={mine.pill} tone={mine.tone} />}
          </View>
          <Txt kind="small">{places === null || full ? when : `${when} · ${places}`}</Txt>
        </View>
        {take === null && give === null ? null : (
          <View style={styles.acts}>
            {take === null ? null : (
              <Button
                label={take.label}
                kind={take.kind === "waitlist" ? "soft" : "main"}
                small
                busy={busy}
                disabled={blocked}
                say={`${take.label}: ${c.className}, ${when}`}
                onPress={() => {
                  onTake(take);
                }}
              />
            )}
            {give === null ? null : (
              <Button label={give.label} kind="plain" small disabled={busy || blocked} say={`${give.label}: ${c.className}, ${when}`} onPress={onGive} />
            )}
          </View>
        )}
      </View>
      {mine?.line == null ? null : <Txt kind="small">{mine.line}</Txt>}
      {online === null ? null : (
        <Txt kind="small" colour={online.link === null ? "textSoft" : "goodText"}>
          {online.line}
        </Txt>
      )}
      {online?.link == null ? null : (
        <Button
          label="Join class"
          icon="play"
          small
          wide
          say={`Join class: ${c.className}, ${when}`}
          onPress={() => {
            if (online.link !== null) void Linking.openURL(online.link);
          }}
        />
      )}
      {why === null || (signHere !== null && c.can.why === "agreement_not_signed") ? null : <Txt kind="small">{why}</Txt>}
      {signHere === null ? null : <SignToBook onSign={signHere} />}
      {said === undefined || (signHere !== null && said.sign === true) ? null : (
        <Txt kind="small" colour={said.bad ? "badText" : "goodText"}>
          {said.text}
        </Txt>
      )}
      {fees.map((line) => (
        <Txt key={line} kind="small">
          {line}
        </Txt>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  weekWrap: { paddingHorizontal: sizes.edge, paddingBottom: 10 },
  weekRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 8 },
  arrow: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  off: { opacity: 0.35 },
  weekWords: { flex: 1, textAlign: "center" },
  day: { gap: 10 },
  box: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  nameRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  acts: { alignItems: "flex-end", gap: 8, flexShrink: 0, maxWidth: "50%" },
  grow: { flex: 1 },
  stripe: { width: 4, alignSelf: "stretch", borderRadius: 999, backgroundColor: colours.orange },
  stripeOff: { backgroundColor: colours.textFaint },
  struck: { textDecorationLine: "line-through", opacity: 0.6 },
  ask: { gap: 12 },
  middle: { alignSelf: "center" },
});
