import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  INBOX_NOTE,
  contactGymLabel,
  gymContactWays,
  gymInboxResponseSchema,
  gymMessageSwitchResponseSchema,
  inboxPinnedNote,
  markGymInboxReadResponseSchema,
  memberMessageSwitches,
  memberSwitchesHeading,
  pausedInboxLine,
  type GymCheer,
  type GymInboxResponse,
  type GymMessageMemberSwitchGroup,
  type GymNudge,
} from "@app/shared";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { MOST_TEXT_GROWTH, PAGE_FILL } from "../../look/sizing";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { Sheet } from "../../look/Sheet";
import { EmptyBox, PinnedBack, StickerTop, usePinnedRow } from "../../look/StickerTop";
import { fonts, Txt } from "../../look/Txt";
import { clearGym, setInboxOpen } from "../../notifications/phone";
import { useSession } from "../../session/SessionProvider";
import { ADD_CARD } from "./cardView";
import { NO_ANSWER } from "../SignIn";
import { CHOOSE_WHAT, INBOX_NOT_READ, LINK_NOT_OPENED, NO_MESSAGES, MORE_WIDE, SWITCH_NOT_SAVED, cutToLines, emptyInboxSoft, inboxPath, inboxReadPath, inboxRow, inboxSwitchPath, whenParts, type LaidLine } from "./inboxView";
import { TimeRow } from "./TimeRow";

// A place's messages to its member (spec Part 3 §16.1; ROADMAP Stage 5 item 18a): the place's pinned note, then its
// messages, newest first, each when it came, what it is about and its words (44c, Kd's drawing), Contact the gym, and the
// member's two switches. A page over the Gym tab, read when it opens
// and when the app comes back. Opening it tells the server the messages shown were seen; the New marks stay until it
// is read again. A switch shows only what the server's last answer said. A place's ask for a card has Add card under it,
// which opens My membership at that same place, on Add card (20l).

export interface InboxPlace {
  id: string;
  name: string;
  orgType: string;
  latestCheer: GymCheer | null;
  latestNudge: GymNudge | null;
}

/** The page over the Gym tab; closed while `place` is null. `onUnread`: the place's count of new messages, as the server last said it.
 *  `onAddCard`: a card request's Add card pressed, with the place whose inbox it is. */
export function InboxPage({
  place,
  onClose,
  onUnread,
  onAddCard,
}: {
  place: InboxPlace | null;
  onClose: () => void;
  onUnread: (gymId: string, unread: number) => void;
  onAddCard: (place: InboxPlace) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="inbox-page" accessibilityViewIsModal style={styles.page}>
        {/* On a wide screen the page's insides stay a column in the middle (21h-iii-a). */}
        <View style={PAGE_FILL}>{place === null ? null : <InboxBody key={place.id} place={place} onClose={onClose} onUnread={onUnread} onAddCard={onAddCard} bottom={insets.bottom} />}</View>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed" } | { kind: "ok"; inbox: GymInboxResponse; readAt: number };
type Switches = { off: readonly string[]; groupMessages: boolean };

function InboxBody({
  place,
  onClose,
  onUnread,
  onAddCard,
  bottom,
}: {
  place: InboxPlace;
  onClose: () => void;
  onUnread: (gymId: string, unread: number) => void;
  onAddCard: (place: InboxPlace) => void;
  bottom: number;
}) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  // The switches as the server last said them; null until the inbox is read.
  const [switches, setSwitches] = useState<Switches | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [switchesOpen, setSwitchesOpen] = useState(false);
  const [busyGroup, setBusyGroup] = useState<GymMessageMemberSwitchGroup | null>(null);
  const [switchSaid, setSwitchSaid] = useState<string | null>(null);
  // A link no app on the phone could open, said where it was pressed: a message's id, or "contact".
  const [notOpened, setNotOpened] = useState<string | null>(null);
  // Reads are numbered as they start: an answer stands only if no later read has started.
  const started = useRef(0);
  // Switch presses so far: a read begun before a press never shows its older switches over the press.
  const presses = useRef(0);
  const live = useRef(true);
  // Read through a call: after a wait the page may have closed, which a plain read narrowed before the wait hides.
  const isLive = useCallback(() => live.current, []);

  // Open, this gym's notification comes off the phone, and a new one shows here instead.
  useEffect(() => {
    setInboxOpen(place.id);
    void clearGym(place.id);
    return () => {
      setInboxOpen(null);
    };
  }, [place.id]);

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const pressesBefore = presses.current;
      const answer = await session.signedIn({ method: "GET", path: inboxPath(place.id) }, gymInboxResponseSchema);
      if (!live.current || number !== started.current) return;
      // Another place's messages are never shown under this one.
      if (answer.kind === "ok" && answer.data.gymId === place.id) {
        const inbox = answer.data;
        setHeld({ kind: "ok", inbox, readAt: Date.now() });
        // A switch pressed while this read was on its way: the press's own answer is newer.
        if (presses.current === pressesBefore) setSwitches({ off: inbox.off, groupMessages: inbox.groupMessages });
        onUnread(place.id, inbox.unread);
        if (inbox.unread === 0) return;
        // Seen: the messages this read showed. One that came after it, or was saved after it, stays new.
        const seen = await session.signedIn(
          { method: "POST", path: inboxReadPath(place.id), body: { upTo: inbox.asOf, ids: inbox.messages.map((m) => m.id) } },
          markGymInboxReadResponseSchema,
        );
        if (seen.kind === "ok" && isLive()) onUnread(place.id, seen.data.unread);
      } else if (!quiet || answer.kind === "refused") {
        // A read made by itself never takes the messages away over a lost connection.
        setHeld({ kind: "failed" });
      }
    },
    [session, place.id, onUnread, isLive],
  );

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

  const change = async (group: GymMessageMemberSwitchGroup, on: boolean) => {
    if (busyGroup !== null) return;
    setBusyGroup(group);
    setSwitchSaid(null);
    presses.current += 1;
    const answer = await session.signedIn({ method: "PUT", path: inboxSwitchPath(place.id), body: { group, on } }, gymMessageSwitchResponseSchema);
    if (!live.current) return;
    setBusyGroup(null);
    if (answer.kind === "ok") {
      // What the server holds now, never what was pressed.
      setSwitches((was) => ({ off: answer.data.off, groupMessages: answer.data.groupMessages ?? was?.groupMessages ?? true }));
      return;
    }
    setSwitchSaid(answer.kind === "no_answer" ? NO_ANSWER : SWITCH_NOT_SAVED);
  };

  const open = (url: string, where: string) => {
    setNotOpened(null);
    Linking.openURL(url).catch(() => {
      if (isLive()) setNotOpened(where);
    });
  };

  const inbox = held.kind === "ok" ? held.inbox : null;
  const paused = inbox?.status === "paused";
  const pinned = inbox === null || paused ? null : inboxPinnedNote(place.latestCheer, place.latestNudge, held.kind === "ok" ? held.readAt : 0);
  const rows = inbox === null || paused ? [] : inbox.messages.map((m) => inboxRow(m, held.kind === "ok" ? held.readAt : 0));
  const contact = gymContactWays(inbox?.contact, place.name);
  const switchRows = switches === null ? [] : memberMessageSwitches(place.name, place.orgType, switches.off, switches.groupMessages);
  const band = usePinnedRow();

  const empty = rows.length === 0 && pinned === null;
  const openSwitches = () => {
    setSwitchesOpen(true);
  };

  return (
    <>
      <PinnedBack title={`Inbox · ${place.name}`} scrolled={band.scrolled} onClose={onClose} />
      <ScrollView style={styles.grow} contentContainerStyle={{ paddingBottom: bottom + 24 }} scrollEventThrottle={32} onScroll={band.onScroll}>
        <StickerTop sticker="topinbox" eyebrow={place.name} title="Inbox" />
        <View style={styles.list}>
          {held.kind === "loading" ? <Txt kind="small">Loading…</Txt> : null}
          {held.kind === "failed" ? (
            <View style={styles.failed}>
              <Txt colour="badText">{INBOX_NOT_READ}</Txt>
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
          ) : null}
          {paused ? <Txt>{pausedInboxLine(place.name)}</Txt> : null}
          {inbox === null || paused ? null : (
            <>
              {/* What can be done here, in one row under the page's name; an empty inbox has the switches in its own box. */}
              {contact.none !== null && empty ? null : (
                <View style={styles.pair}>
                  {contact.none === null ? (
                    <Button
                      label={contactGymLabel(place.orgType)}
                      kind="plain"
                      small
                      style={styles.pairButton}
                      onPress={() => {
                        setContactOpen(true);
                      }}
                    />
                  ) : null}
                  {empty ? null : <Button label={CHOOSE_WHAT} kind="plain" small say={memberSwitchesHeading(place.name)} style={styles.pairButton} onPress={openSwitches} />}
                </View>
              )}
              {contact.none === null ? null : <Txt kind="small">{contact.none}</Txt>}
              {notOpened === "contact" ? (
                <Txt kind="small" colour="badText">
                  {LINK_NOT_OPENED}
                </Txt>
              ) : null}
              {pinned === null ? null : (
                <TimeRow testID="inbox-pinned" when="" mark={<Icon name="pushpin" size={20} colour="orange" filled />} wide={WHEN_WIDE} bar="gold" first long>
                  <Txt kind="h3">{pinned.text}</Txt>
                  <Txt kind="body">{pinned.when === null ? "Pinned" : `Pinned · ${pinned.when}`}</Txt>
                </TimeRow>
              )}
              {empty ? <EmptyBox bold={NO_MESSAGES} soft={emptyInboxSoft(place.name)} button={{ label: CHOOSE_WHAT, say: memberSwitchesHeading(place.name), onPress: openSwitches }} /> : null}
              {rows.map((row, n) => {
                const when = whenParts(row.when);
                return (
                  <TimeRow key={row.id} testID={`message-${row.id}`} when={when?.big ?? ""} under={when?.small ?? null} wide={WHEN_WIDE} bar={row.isNew ? "orange" : "grey"} first={n === 0 && pinned === null} quiet={!row.isNew} long>
                    <View style={styles.about}>
                      <Txt kind="h3" colour={row.isNew ? "text" : "textSoft"}>
                        {row.about}
                      </Txt>
                      {row.isNew ? (
                        <Txt colour="orange" style={styles.new}>
                          New
                        </Txt>
                      ) : null}
                    </View>
                    <MessageWords body={row.body} />
                    {row.link === null ? null : (
                      <Button
                        label="Leave a review"
                        kind="plain"
                        small
                        style={styles.under}
                        onPress={() => {
                          if (row.link !== null) open(row.link, row.id);
                        }}
                      />
                    )}
                    {row.addCard ? (
                      <Button
                        label={ADD_CARD}
                        kind="plain"
                        small
                        say={`${ADD_CARD} at ${place.name}`}
                        style={styles.under}
                        onPress={() => {
                          // The place whose inbox this is: the message was read from its own inbox alone.
                          onAddCard(place);
                        }}
                      />
                    ) : null}
                    {notOpened === row.id ? (
                      <Txt kind="small" colour="badText">
                        {LINK_NOT_OPENED}
                      </Txt>
                    ) : null}
                  </TimeRow>
                );
              })}
              {empty ? null : (
                <Txt kind="small" style={styles.note}>
                  {INBOX_NOTE}
                </Txt>
              )}
            </>
          )}
        </View>
      </ScrollView>
      <Sheet
        open={contactOpen}
        title={contactGymLabel(place.orgType)}
        onClose={() => {
          setContactOpen(false);
        }}
      >
        <View style={styles.sheet}>
          {contact.ways.map((way) => (
            <Button
              key={way.kind}
              label={way.label}
              kind="plain"
              icon={way.kind === "phone" ? "phone" : "mail"}
              wide
              onPress={() => {
                setContactOpen(false);
                open(way.href, "contact");
              }}
            />
          ))}
        </View>
      </Sheet>
      <Sheet
        open={switchesOpen}
        title={memberSwitchesHeading(place.name)}
        onClose={() => {
          setSwitchesOpen(false);
          setSwitchSaid(null);
        }}
      >
        <View style={styles.sheet}>
          {switchRows.map((row) => (
            <View key={row.group} testID={`switch-${row.group}`} style={styles.switchRow}>
              <View style={styles.grow}>
                <Txt kind="strong">{row.label}</Txt>
                <Txt kind="small">{row.line}</Txt>
              </View>
              <Switch
                accessibilityLabel={row.label}
                value={row.on}
                disabled={busyGroup !== null}
                onValueChange={(on) => void change(row.group, on)}
                trackColor={{ false: colours.switchOff, true: colours.orange }}
                thumbColor={colours.text}
              />
            </View>
          ))}
          {switchSaid === null ? null : (
            <Txt kind="small" colour="badText">
              {switchSaid}
            </Txt>
          )}
        </View>
      </Sheet>
    </>
  );
}

/** The time column: "3" over "hours ago". */
const WHEN_WIDE = 66;

/** A message's words: a long one's first three lines with More, the whole of it with Less, opened in its place. The phone
 *  lays the words out once whole to learn where its lines end and how wide each is, at this width and this text size. */
function MessageWords({ body }: { body: string }) {
  const [lines, setLines] = useState<readonly LaidLine[] | null>(null);
  const [box, setBox] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const textScale = Math.min(MOST_TEXT_GROWTH, Math.max(1, useWindowDimensions().fontScale));
  const cut = lines === null || box === null ? null : cutToLines(lines, box, MORE_WIDE * textScale);
  const short = cut !== null && !open;
  return (
    <View
      onLayout={(event) => {
        setBox(event.nativeEvent.layout.width);
      }}
    >
      <Txt
        kind="body"
        {...(cut === null
          ? {
              onTextLayout: (event) => {
                setLines(event.nativeEvent.lines.map(({ text, width }) => ({ text, width })));
              },
            }
          : {
              // Anywhere on the words, not only the small word at their end.
              onPress: () => {
                setOpen((was) => !was);
              },
            })}
      >
        {short ? `${cut}… ` : cut === null ? body : `${body} `}
        {cut === null ? null : (
          <Txt colour="orange" style={styles.more}>
            {short ? "More" : "Less"}
          </Txt>
        )}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  list: { paddingHorizontal: sizes.edge },
  failed: { gap: 12 },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 6 },
  pairButton: { paddingHorizontal: 14 },
  about: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 },
  new: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: "uppercase" },
  more: { fontFamily: fonts.semibold },
  grow: { flex: 1 },
  under: { alignSelf: "flex-start", marginTop: 8 },
  note: { borderTopWidth: 1, borderTopColor: colours.line, paddingTop: 14 },
  sheet: { gap: 12 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.press },
});
