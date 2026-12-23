import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { gymEventsResponseSchema, memberGymEventResponseSchema, type GymClockFormat, type GymEventsResponse, type MemberGymEvent } from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Card";
import { boardLook, colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { MOST_TEXT_GROWTH, PAGE_FILL, posterHeight } from "../../look/sizing";
import { Sheet } from "../../look/Sheet";
import { EmptyBox, PinnedBack, StickerTop, ZoneLine, useBackBarHeight, usePinnedRow } from "../../look/StickerTop";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { CopyContext } from "../ThisCopy";
import { newRequestKey } from "./classesView";
import {
  EARLIER_BOOKING_GONE,
  EVENTS_NOT_READ,
  EVENTS_NOT_SHOWN,
  NO_EVENTS,
  eventDateTile,
  eventActions,
  eventIsOn,
  eventRowFacts,
  eventWaitingLine,
  eventWhen,
  eventWhyNot,
  eventsZoneNote,
  givingUpAsks,
  givingUpLine,
  monthHeadings,
  nextEventChangeAt,
  nextEventTimer,
  type EventAct,
} from "./eventsView";
import { photoFiles, type PhotoFiles } from "./photoFiles";
import { SignedPhoto } from "./PostCard";
import { actsUnder } from "./TimeRow";

// A place's events for its member (spec Part 3 §15.4; ROADMAP Stage 5 item 17c-i): every event that has not ended,
// soonest first, with its poster, booking and the waitlist. A page over the Gym tab, read when it opens and when the
// app comes back. The server decides every place; "You're booked" is only ever what its last answer said.

export interface EventsPlace {
  id: string;
  name: string;
  clockFormat: GymClockFormat;
  /** Opened from a notification (18b-ii-a): the event scrolled to once the list is read. */
  eventId?: string;
}

export const eventsPath = (gymId: string) => `/v1/orgs/${encodeURIComponent(gymId)}/events`;
const comingPath = (gymId: string, eventId: string) => `${eventsPath(gymId)}/${encodeURIComponent(eventId)}/coming`;
const posterPath = (gymId: string, eventId: string, posterId: string) => `${eventsPath(gymId)}/${encodeURIComponent(eventId)}/poster/${encodeURIComponent(posterId)}`;

/** Posters are read only for events near the screen: a gym may list 100, at most 1 MB each. */
export const NEAR_THE_SCREEN = 5;
const READ_AGAIN_AFTER_MISSED_MS = 20_000;
/** While the member is on a waitlist the page is told to be checked: every 30 seconds, for at most 15 minutes. */
const WAITLIST_READ_MS = 30_000;
const WAITING_FOR_AT_MOST_MS = 15 * 60_000;

const phoneZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

/** The page over the Gym tab; closed while `place` is null. */
export function EventsPage({ place, onClose }: { place: EventsPlace | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="events-page" accessibilityViewIsModal style={styles.page}>
        {/* On a wide screen the page's insides stay a column in the middle (21h-iii-a). */}
        <View style={PAGE_FILL}>{place === null ? null : <EventsBody key={`${place.id}:${place.eventId ?? ""}`} place={place} onClose={onClose} bottom={insets.bottom} />}</View>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; list: GymEventsResponse; readAt: number };

function EventsBody({ place, onClose, bottom }: { place: EventsPlace; onClose: () => void; bottom: number }) {
  const { session } = useSession();
  const apiUrl = useContext(CopyContext).extra?.apiUrl ?? "";
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyKind, setBusyKind] = useState<EventAct | null>(null);
  // What the server last refused or could not answer, by event, until the next press on it.
  const [said, setSaid] = useState<Record<string, string | undefined>>({});
  const [asking, setAsking] = useState<MemberGymEvent | null>(null);
  // One key an event: kept while a press's answer is unknown, so a second press takes one place.
  const keys = useRef(new Map<string, string>());
  // Reads are numbered as they start: an answer stands only if no later read or press has started.
  const started = useRef(0);
  const live = useRef(true);
  const [missedAt, setMissedAt] = useState<number | null>(null);
  // When reads made by themselves began to fail: they stop trying after 15 minutes, until the app comes back.
  const firstMissed = useRef<number | null>(null);
  const [files] = useState<PhotoFiles>(() => photoFiles(session));
  const [photoRound, setPhotoRound] = useState(0);
  useEffect(
    () => () => {
      files.clear();
    },
    [files],
  );

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: eventsPath(place.id) }, gymEventsResponseSchema);
      if (!live.current) return;
      if (number !== started.current) {
        // A press took this read's place: a retry that was due goes on being due.
        setMissedAt((was) => (was === null ? null : Date.now()));
        return;
      }
      setPhotoRound((round) => round + 1);
      // Another place's events are never shown under this one.
      if (answer.kind === "ok" && answer.data.gymId === place.id) {
        // An event with a place of theirs needs no kept key: its press has plainly been answered.
        for (const e of answer.data.events) if (e.going.mine !== null) keys.current.delete(e.id);
        firstMissed.current = null;
        setMissedAt(null);
        setHeld({ kind: "ok", list: answer.data, readAt: Date.now() });
      } else if (quiet && !(answer.kind === "refused" && answer.status === 404)) {
        // A read made by itself never takes the events away over a lost connection; a 404 does.
        const nowMs = Date.now();
        firstMissed.current ??= nowMs;
        setMissedAt(nowMs - firstMissed.current < WAITING_FOR_AT_MOST_MS ? nowMs : null);
      } else {
        setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
      }
    },
    [session, place.id],
  );

  useEffect(() => {
    live.current = true;
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      firstMissed.current = null;
      void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);

  useEffect(() => {
    if (missedAt === null) return undefined;
    const timer = setTimeout(() => void load(true), READ_AGAIN_AFTER_MISSED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [missedAt, load]);

  const say = (eventId: string, text: string | undefined) => {
    setSaid((all) => ({ ...all, [eventId]: text }));
  };

  const press = async (event: MemberGymEvent, kind: EventAct) => {
    if (busyId !== null) return;
    setBusyId(event.id);
    setBusyKind(kind);
    setAsking(null);
    say(event.id, undefined);
    // A read that started before this press no longer stands: it may not hold what the press does.
    started.current += 1;
    let key: string | null = null;
    if (kind !== "cancel") {
      key = keys.current.get(event.id) ?? newRequestKey();
      keys.current.set(event.id, key);
    }
    const answer = await session.signedIn(
      key === null
        ? { method: "DELETE", path: comingPath(place.id, event.id) }
        : { method: "POST", path: comingPath(place.id, event.id), body: { requestKey: key, joinWaitlist: kind === "wait" } },
      memberGymEventResponseSchema,
    );
    if (!live.current) return;
    setBusyId(null);
    setBusyKind(null);
    if (answer.kind === "no_answer") {
      // No answer keeps its key: pressed again, the server takes one place.
      say(event.id, NO_ANSWER);
      return;
    }
    keys.current.delete(event.id);
    if (answer.kind === "ok") {
      const now = answer.data.event;
      // A key from a press whose place was given up since is answered with no place.
      if (key !== null && now.going.mine === null) say(event.id, EARLIER_BOOKING_GONE);
      started.current += 1;
      setHeld((h) => (h.kind !== "ok" ? h : { ...h, list: { ...h.list, events: h.list.events.map((e) => (e.id === now.id ? now : e)) } }));
      return;
    }
    say(event.id, answer.message);
    // The event is not as this card showed it.
    void load(true);
  };

  const list = held.kind === "ok" ? held.list : null;
  // The event a notification opened the page on: scrolled to once, when the list first holds it.
  const lister = useRef<FlatList<MemberGymEvent>>(null);
  const scrolledTo = useRef(false);
  const retried = useRef(false);
  // Scrolled to under the Back bar, never behind it.
  const barHeight = useBackBarHeight();
  const askedIndex = place.eventId === undefined || list === null ? -1 : list.events.findIndex((e) => e.id === place.eventId);
  useEffect(() => {
    if (askedIndex < 0 || scrolledTo.current) return;
    scrolledTo.current = true;
    lister.current?.scrollToIndex({ index: askedIndex, animated: true, viewOffset: barHeight });
  }, [askedIndex, barHeight]);
  const note = list === null ? null : eventsZoneNote(list.events, place.name, list.timezone, phoneZone());
  const band = usePinnedRow();
  const months = monthHeadings(list?.events ?? []);
  const onWaitlist = list?.events.some((e) => e.going.mine?.status === "waitlisted" && !e.cancelled) ?? false;

  // Told to check back, they need not leave and return: read on while waiting on a place.
  useEffect(() => {
    if (!onWaitlist) return undefined;
    const since = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - since >= WAITING_FOR_AT_MOST_MS) clearInterval(timer);
      else void load(true);
    }, WAITLIST_READ_MS);
    return () => {
      clearInterval(timer);
    };
  }, [onWaitlist, load]);

  // On now, Booking has closed and the list itself change when an event starts or ends.
  useEffect(() => {
    if (list === null) return undefined;
    const nowMs = Date.now();
    const at = nextEventChangeAt(list.events, nowMs);
    if (at === null) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      const next = nextEventTimer(at, Date.now());
      timer = setTimeout(next.read ? () => void load(true) : wait, next.afterMs);
    };
    wait();
    return () => {
      clearTimeout(timer);
    };
  }, [list, load]);

  const empty =
    held.kind === "loading" ? (
      <Txt kind="small">Loading…</Txt>
    ) : held.kind === "failed" ? (
      <View style={styles.failed}>
        <Txt colour="badText">{held.status === 404 ? EVENTS_NOT_SHOWN : EVENTS_NOT_READ}</Txt>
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
    ) : list?.status === "paused" ? (
      <EmptyBox bold={EVENTS_NOT_SHOWN} />
    ) : (
      <EmptyBox bold={NO_EVENTS} />
    );

  return (
    <>
      <PinnedBack title={`Events · ${place.name}`} scrolled={band.scrolled} onClose={onClose} />
      <FlatList
        ref={lister}
        onScrollToIndexFailed={(info) => {
          // Not drawn yet: as near as the drawn ones say, then exactly once it is.
          lister.current?.scrollToOffset({ offset: Math.max(0, info.averageItemLength * info.index - barHeight), animated: false });
          if (retried.current) return;
          retried.current = true;
          requestAnimationFrame(() => lister.current?.scrollToIndex({ index: info.index, animated: true, viewOffset: barHeight }));
        }}
        style={styles.grow}
        contentContainerStyle={{ paddingBottom: bottom + 24 }}
        scrollEventThrottle={32}
        onScroll={band.onScroll}
        data={list === null || list.status === "paused" ? [] : list.events}
        keyExtractor={(e) => e.id}
        initialNumToRender={NEAR_THE_SCREEN}
        maxToRenderPerBatch={NEAR_THE_SCREEN}
        windowSize={NEAR_THE_SCREEN}
        ListEmptyComponent={<View style={styles.edge}>{empty}</View>}
        ListHeaderComponent={
          <View style={styles.head}>
            <StickerTop sticker="topevents" eyebrow={place.name} title="Events" />
            {note === null ? null : (
              <View style={styles.edge}>
                <ZoneLine words={note} />
              </View>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={styles.edge}>
          {months.has(item.id) ? (
            <Txt kind="eyebrow" style={styles.month}>
              {months.get(item.id)}
            </Txt>
          ) : null}
          <EventBox
            event={item}
            first={index === 0 || months.has(item.id)}
            today={list?.today ?? ""}
            readAt={held.kind === "ok" ? held.readAt : 0}
            clock={place.clockFormat}
            posterUrl={(posterId) => `${apiUrl}${posterPath(place.id, item.id, posterId)}`}
            files={files}
            photoRound={photoRound}
            busyKind={busyId === item.id ? busyKind : null}
            blocked={busyId !== null && busyId !== item.id}
            said={said[item.id]}
            onPress={(kind) => {
              if (kind === "cancel" && givingUpAsks(item)) setAsking(item);
              else void press(item, kind);
            }}
          />
          </View>
        )}
      />
      <Sheet
        open={asking !== null}
        title="Cancel your booking?"
        onClose={() => {
          setAsking(null);
        }}
      >
        {asking === null ? null : (
          <View style={styles.ask}>
            <Txt colour="text">{asking.name}</Txt>
            <Txt colour="text">{givingUpLine(asking)}</Txt>
            <Button label="Cancel booking" kind="danger" wide onPress={() => void press(asking, "cancel")} />
            <Button
              label="Keep it"
              kind="quiet"
              style={styles.middle}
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

interface EventBoxProps {
  event: MemberGymEvent;
  /** The first of the list, or under a month's name: no line over it. */
  first: boolean;
  today: string;
  readAt: number;
  clock: GymClockFormat;
  posterUrl: (posterId: string) => string;
  files: PhotoFiles;
  photoRound: number;
  /** What is on its way for this event; null with nothing. */
  busyKind: EventAct | null;
  /** Another event's press is on its way: this one's buttons wait for it. */
  blocked: boolean;
  said: string | undefined;
  onPress: (kind: EventAct) => void;
}

/** An event (44c, Kd's drawing): its poster whole with its day on it, or its day beside its name; when and where; then one row
 *  with what they hold or how full it is, and its button. */
function EventBox({ event, first, today, readAt, clock, posterUrl, files, photoRound, busyKind, blocked, said, onPress }: EventBoxProps) {
  const { height, fontScale } = useWindowDimensions();
  const on = !event.cancelled && eventIsOn(event, readAt);
  const facts = eventRowFacts(event);
  const whyNot = eventWhyNot(event);
  const waiting = eventWaitingLine(event);
  const actions = eventActions(event);
  const { poster } = event;
  const tile = eventDateTile(event.startsOn);
  // The poster's own width: a wide one fills it, and a tall one sits in the middle of its box.
  const [posterWidth, setPosterWidth] = useState<number | null>(null);
  const [rowWide, setRowWide] = useState<number | null>(null);
  const [actsWide, setActsWide] = useState<number | null>(null);
  const stacked = actsUnder(rowWide, actsWide, Math.min(MOST_TEXT_GROWTH, Math.max(1, fontScale)));
  // The date line already says the day: a screen reader skips the mark.
  const date =
    tile === null ? null : (
      <View testID={`date-${event.id}`} accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.tile, poster === null ? null : styles.tileOver]}>
        <Txt kind="eyebrow">{tile.month}</Txt>
        <Txt kind="big">{tile.day}</Txt>
      </View>
    );
  return (
    <View testID={`event-${event.id}`} style={[styles.event, first ? null : styles.line]}>
      {poster === null ? null : (
        <View>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Poster for ${event.name}`}
            onLayout={(layout) => {
              setPosterWidth(layout.nativeEvent.layout.width);
            }}
            style={[styles.poster, { height: posterHeight(posterWidth, poster, height) }, event.cancelled ? styles.faded : null]}
          >
            <SignedPhoto uri={posterUrl(poster.id)} photoId={poster.id} files={files} round={photoRound} fit="contain" testID={`poster-${poster.id}`} />
          </View>
          {date}
        </View>
      )}
      <View style={styles.top}>
        {poster === null ? date : null}
        <View style={styles.grow}>
          <View style={styles.nameRow}>
            <Txt kind="ticket" style={event.cancelled ? styles.struck : null}>
              {event.name}
            </Txt>
            {event.cancelled ? <Pill label="Cancelled" tone="bad" /> : on ? <Pill label="On now" tone="good" /> : null}
          </View>
          <Txt kind="small">{eventWhen(event, today, clock)}</Txt>
          {event.place === "" ? null : <Txt kind="small">{event.place}</Txt>}
        </View>
      </View>
      {facts.first === null && actions.length === 0 ? null : (
        <View
          style={[styles.actRow, stacked ? styles.actRowStacked : null]}
          onLayout={(layout) => {
            setRowWide(Math.round(layout.nativeEvent.layout.width));
          }}
        >
          <View style={stacked ? null : styles.facts}>
            {facts.first === null ? null : (
              <View style={styles.fact}>
                {facts.first.tone === "good" ? <Icon name="check" size={14} colour="goodText" /> : null}
                <Txt kind="h3" colour={facts.first.tone === "good" ? "goodText" : facts.first.tone === "gold" ? "gold" : "text"}>
                  {facts.first.text}
                </Txt>
              </View>
            )}
            {facts.under === null ? null : <Txt kind="small">{facts.under}</Txt>}
          </View>
          {actions.length === 0 ? null : (
            <View
              style={[styles.acts, stacked ? styles.actsStacked : null]}
              onLayout={(layout) => {
                setActsWide(Math.round(layout.nativeEvent.layout.width));
              }}
            >
              {/* Giving a place up is quiet words; the main button is the last in the row, at the thumb. */}
              {[...actions].reverse().map((action) => (
                <Button
                  key={action.label}
                  label={action.label}
                  kind={action.main ? "main" : "quiet"}
                  small
                  busy={busyKind === action.kind}
                  disabled={blocked || busyKind !== null}
                  say={`${action.label}: ${event.name}`}
                  onPress={() => {
                    onPress(action.kind);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      )}
      {waiting === null ? null : <Txt kind="small">{waiting}</Txt>}
      {whyNot === null ? null : <Txt kind="small">{whyNot}</Txt>}
      {said === undefined ? null : (
        <Txt kind="small" colour="badText">
          {said}
        </Txt>
      )}
      {event.details === "" ? null : <Txt kind="small">{event.details}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  head: { gap: 10 },
  edge: { paddingHorizontal: sizes.edge },
  failed: { gap: 12 },
  month: { marginTop: 14 },
  event: { paddingVertical: 18, gap: 10 },
  line: { borderTopWidth: 1, borderTopColor: colours.line },
  poster: { width: "100%", backgroundColor: colours.pictureBlack, borderRadius: 18, overflow: "hidden" },
  faded: { opacity: 0.35 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  nameRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 2 },
  tile: { minWidth: 52, paddingTop: 7, paddingBottom: 6, paddingHorizontal: 8, borderRadius: 14, backgroundColor: colours.track, alignItems: "center" },
  tileOver: { position: "absolute", left: 12, top: 12, backgroundColor: boardLook.posterDate, borderWidth: 1, borderColor: boardLook.posterDateLine },
  actRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  actRowStacked: { flexDirection: "column", alignItems: "stretch" },
  facts: { flex: 1, gap: 1 },
  fact: { flexDirection: "row", alignItems: "center", gap: 5 },
  acts: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 0 },
  actsStacked: { alignSelf: "flex-start" },
  grow: { flex: 1 },
  struck: { textDecorationLine: "line-through", opacity: 0.6 },
  ask: { gap: 12 },
  middle: { alignSelf: "center" },
});
