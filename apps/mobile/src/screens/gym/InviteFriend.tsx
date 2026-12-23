import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { memberReferralResponseSchema, referralLineWords, referralShareMessage, type ReferralTickets } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, objects, shadows, sizes } from "../../look/colours";
import { Envelope } from "../../look/Envelope";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { Rise } from "../../look/Motion";
import { PictureTop } from "../../look/PictureTop";
import { MOST_TEXT_GROWTH, READABLE, READABLE_MOST, pictureTopHeight } from "../../look/sizing";
import { fonts, Txt } from "../../look/Txt";
import { Rosette, Voucher } from "../../look/Voucher";
import { useSession } from "../../session/SessionProvider";
import { CopyContext } from "../ThisCopy";
import { SHARE_NOT_OPENED, inviteLink, inviteNotRead, inviteOff, invitePath, type InviteHeld } from "./inviteView";
import { usePageSize } from "../../look/Sides";

// Invite a friend (ROADMAP Stage 5 item 20a; drawn again in 44a): a small voucher under a business's shelves on the Gym
// tab, where it has switched Refer a friend on, and the page it opens: what the member gets and what their friend gets,
// each on a voucher, the link on a card in its envelope, and Share link held at the foot.
//
// Each line and each page belongs to ONE business, and shows an answer only when that answer names
// the business it asked about: one member's link is never shown, or shared, under another business.

export interface InvitePlace {
  id: string;
  name: string;
  /** What the Gym tab's line last read, so the page opens with it while it reads again. */
  first: InviteHeld;
}

type Read = (gymId: string) => Promise<InviteHeld>;

/** One read of a business's invite, kept only if it answers for that business. */
function useInviteRead(): Read {
  const { session } = useSession();
  const webUrl = useContext(CopyContext).extra?.webUrl;
  return useCallback(
    async (gymId: string): Promise<InviteHeld> => {
      const answer = await session.signedIn({ method: "GET", path: invitePath(gymId) }, memberReferralResponseSchema);
      if (answer.kind !== "ok") return { kind: "failed", status: answer.kind === "refused" ? answer.status : null };
      if (answer.data.gymId !== gymId) return { kind: "failed", status: null };
      if (answer.data.status === "off") return { kind: "off" };
      // A copy that does not know its website has no link to give.
      if (webUrl === undefined) return { kind: "failed", status: null };
      return { kind: "on", invite: answer.data, link: inviteLink(webUrl, answer.data.path) };
    },
    [session, webUrl],
  );
}

interface InviteLineProps {
  gymId: string;
  gymName: string;
  /** Changed by the Gym tab when its places are read again. */
  read: number;
  onOpen: (first: InviteHeld) => void;
}

/** The voucher under a business's shelves: shown only while its offer is on. */
export function InviteLine({ gymId, gymName, read, onOpen }: InviteLineProps) {
  const readInvite = useInviteRead();
  const [held, setHeld] = useState<InviteHeld>({ kind: "loading" });
  const started = useRef(0);
  useEffect(() => {
    let live = true;
    started.current += 1;
    const number = started.current;
    void readInvite(gymId).then((now) => {
      if (!live || number !== started.current) return;
      // A read that fails keeps what the last one showed (a lost connection, too many reads, the server
      // down); the next read of the places tries again. A 404, no longer theirs, takes the line away.
      setHeld((was) => (now.kind === "failed" && now.status !== 404 && was.kind !== "loading" ? was : now));
    });
    return () => {
      live = false;
    };
  }, [readInvite, gymId, read]);

  if (held.kind !== "on") return null;
  const gift = referralLineWords(held.invite.memberGift);
  return (
    <Pressable
      testID={`invite-line-${gymId}`}
      accessibilityRole="button"
      accessibilityLabel={`Invite a friend to ${gymName}${gift === null ? "" : `. ${gift}`}`}
      onPress={() => {
        onOpen(held);
      }}
      style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
    >
      <View style={styles.lineFrame} pointerEvents="none" />
      <View style={styles.grow}>
        <Txt kind="h3">Invite a friend</Txt>
        {gift === null ? null : (
          <Txt kind="small" colour="text">
            {gift}
          </Txt>
        )}
      </View>
      <Rosette />
    </Pressable>
  );
}

/** The page over the Gym tab; closed while `place` is null. */
export function InviteFriendPage({ place, onClose }: { place: InvitePlace | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="invite-page" accessibilityViewIsModal style={styles.page}>
        {place === null ? null : <Body key={place.id} place={place} top={insets.top} bottom={insets.bottom} onClose={onClose} />}
      </View>
    </Modal>
  );
}

function Body({ place, top, bottom, onClose }: { place: InvitePlace; top: number; bottom: number; onClose: () => void }) {
  const readInvite = useInviteRead();
  const [held, setHeld] = useState<InviteHeld>(place.first);
  const [shareFailed, setShareFailed] = useState(false);
  // The page's own picture has gone under the Back button: it gets a bar, so it never sits on the words.
  const [scrolled, setScrolled] = useState(false);
  const { width, height } = usePageSize();
  const started = useRef(0);
  const live = useRef(true);

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const now = await readInvite(place.id);
      if (!live.current || number !== started.current) return;
      // A read made by itself never takes the link away over a lost connection, too many reads or the
      // server down; a 404 (no longer theirs) does.
      setHeld((was) => (quiet && now.kind === "failed" && now.status !== 404 && was.kind === "on" ? was : now));
    },
    [readInvite, place.id],
  );

  useEffect(() => {
    live.current = true;
    void load(true);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);

  const share = async (message: string) => {
    setShareFailed(false);
    try {
      await Share.share({ message });
    } catch {
      if (live.current) setShareFailed(true);
    }
  };

  return (
    <>
      <ScrollView
        testID="invite-scroll"
        style={styles.grow}
        contentContainerStyle={{ paddingBottom: held.kind === "on" ? 24 : bottom + 24 }}
        scrollEventThrottle={32}
        onScroll={(event) => {
          setScrolled(event.nativeEvent.contentOffset.y > pictureTopHeight(width, height, PICTURE_TALL) - top - BACK_BAR - TOP_WORDS);
        }}
      >
        {/* Its words go as the bar comes with the page's name, so it is never said twice. */}
        <PictureTop picture="highfive" tall={PICTURE_TALL} big {...(scrolled ? {} : { eyebrow: place.name, title: "Invite a friend" })} />
        <View style={styles.body}>
          {held.kind === "loading" ? (
            <Txt kind="small">Loading…</Txt>
          ) : held.kind === "failed" ? (
            <View style={styles.plain}>
              <Txt colour="badText">{inviteNotRead(held.status)}</Txt>
              <Button
                label="Try again"
                kind="soft"
                small
                onPress={() => {
                  setHeld({ kind: "loading" });
                  void load(false);
                }}
              />
            </View>
          ) : held.kind === "off" ? (
            <Txt colour="text" style={styles.off}>
              {inviteOff(place.name)}
            </Txt>
          ) : (
            <>
              <Vouchers tickets={held.invite.tickets} />
              <Envelope testID="invite-envelope">
                <Txt kind="printed">Your invite link</Txt>
                <Txt kind="paperSmall" style={styles.joinMe}>
                  Join me at {place.name}
                </Txt>
                <Txt kind="paperStrong" colour="inkPen" style={styles.link}>
                  {held.link}
                </Txt>
              </Envelope>
              <View style={styles.small}>
                {held.invite.tickets.small.map((line) => (
                  <Txt key={line} kind="small" style={styles.centre}>
                    {line}
                  </Txt>
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
      {held.kind === "on" ? (
        <View style={[styles.foot, { paddingBottom: bottom + 12 }]}>
          <View style={styles.footLines}>
            <Button label="Share link" icon="share" wide say={`Share my invite link for ${place.name}`} onPress={() => void share(referralShareMessage(place.name, held.link))} />
            {shareFailed ? (
              <Txt colour="badText" style={styles.centre}>
                {SHARE_NOT_OPENED}
              </Txt>
            ) : null}
          </View>
        </View>
      ) : null}
      {scrolled ? (
        <View testID="invite-bar" style={[styles.bar, { minHeight: top + BACK_BAR }]}>
          <Txt kind="h3" numberOfLines={1}>
            Invite a friend
          </Txt>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[styles.back, { top: top + BACK_TOP }]}>
        <Icon name="back" size={18} />
      </Pressable>
    </>
  );
}

/** Each gift on a voucher; where nobody gets one, a slip of paper says why to send the link anyway. */
function Vouchers({ tickets }: { tickets: ReferralTickets }) {
  return (
    <>
      {tickets.you === null ? null : (
        <Rise>
          <Voucher whose="you" label="You get" gift={tickets.you.gift} notes={tickets.you.notes} />
        </Rise>
      )}
      {tickets.friend === null ? null : (
        <Rise delay={90}>
          <Voucher whose="friend" label="Your friend gets" gift={tickets.friend.gift} notes={[tickets.friend.note]} />
        </Rise>
      )}
      {tickets.plain === null ? null : (
        <View style={styles.letter}>
          <Txt kind="paperStrong">{tickets.plain}</Txt>
        </View>
      )}
    </>
  );
}

/** The picture's height for the phone's width, as Challenges' own page. */
const PICTURE_TALL = 0.5;
/** The Back button's place under the phone's clock, and the bar that holds it once the page has scrolled. */
const BACK_TOP = 12;
const BACK_BAR = BACK_TOP + sizes.press + 8;
/** The page's first words at the picture's foot (its name and the title, at the largest text Txt allows):
 *  the bar comes as they reach the Back button, not once the whole picture has gone. */
const TOP_WORDS = (14 + 32) * MOST_TEXT_GROWTH + 8 + 6;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  body: { paddingHorizontal: sizes.edge, paddingTop: 14, gap: 20 },
  plain: { gap: 12, alignItems: "flex-start" },
  off: { fontSize: 15, lineHeight: 22 },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 20,
    paddingRight: 14,
    paddingVertical: 14,
    minHeight: sizes.press + 20,
    borderRadius: 12,
    backgroundColor: colours.board,
    experimental_backgroundImage: objects.dark,
    boxShadow: shadows.slip,
  },
  lineFrame: { position: "absolute", top: 6, left: 6, right: 6, bottom: 6, borderRadius: 8, borderWidth: 1.5, borderStyle: "dashed", borderColor: colours.goldThread },
  pressed: { opacity: 0.9 },
  letter: { paddingVertical: 18, paddingHorizontal: 20, borderRadius: 12, backgroundColor: colours.paperMiddle, experimental_backgroundImage: objects.paper, boxShadow: shadows.object, transform: [{ rotate: "-1deg" }] },
  joinMe: { marginTop: 3 },
  link: { marginTop: 2, fontFamily: fonts.bold },
  small: { gap: 2 },
  centre: { textAlign: "center" },
  foot: { paddingTop: 12, paddingHorizontal: sizes.edge, borderTopWidth: 1, borderTopColor: colours.lineStrong, backgroundColor: colours.footBar },
  footLines: { ...READABLE, maxWidth: READABLE_MOST - sizes.edge * 2, gap: 8 },
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    justifyContent: "flex-end",
    paddingLeft: sizes.edge + sizes.press + 12,
    paddingRight: sizes.edge,
    paddingBottom: 8 + (sizes.press - 20) / 2,
    backgroundColor: colours.page,
    borderBottomWidth: 1,
    borderBottomColor: colours.lineStrong,
  },
  back: {
    position: "absolute",
    left: sizes.edge,
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.press / 2,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.box,
    alignItems: "center",
    justifyContent: "center",
  },
});
