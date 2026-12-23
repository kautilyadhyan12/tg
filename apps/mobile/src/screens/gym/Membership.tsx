import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { myCardResponseSchema, myMembershipResponseSchema, receiptSchema, type MyCardView, type MyMembership, type MyMembershipResponse, type MyPaysFor, type Receipt } from "@app/shared";
import { Button } from "../../look/Button";
import { colours } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { PAGE_FILL } from "../../look/sizing";
import { Sheet } from "../../look/Sheet";
import { RECEIPT_MOST } from "../../look/sizing";
import { BackOver, EmptyBox, StickerTop, gymPage, useBandScrolled } from "../../look/StickerTop";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { AddCardPage, type CardPlace } from "./AddCard";
import { AgreementPage, type AgreementPlace } from "./Agreement";
import { CancelBox, KeepBox, useLostPress, type BoxFor } from "./CancelBox";
import { CardOnFile } from "./CardOnFile";
import { CARD_NOT_IN_APP, CARD_NOT_READ, CARD_TITLE, askedCardStep, cardFact, cardRemovedLine, cardSavedLine, cardsNotSavedLine, myCardReadPath, myCardRemovePath, removeRefusalLine } from "./cardView";
import { FeesList, Holdings, PaidElsewhere, PaymentsList, PurchasesList, TermsList, payingKey, type MembershipActs, type Screen } from "./MembershipParts";
import { RemoveCardAsk, type RemoveAsk } from "./RemoveCardAsk";
import { BUY_A_MEMBERSHIP } from "./buyView";
import { usePayInApp } from "./usePayInApp";
import {
  NO_MEMBERSHIP_LINKED,
  PAGE_CHANGED,
  askToLink,
  cancelledLine,
  couldNotOpenReceipt,
  couldNotRead,
  feesOf,
  frontAmong,
  myMembershipReadPath,
  myReceiptPath,
  noRecordText,
  paidByText,
  paidFor,
  paysForText,
  receiptHead,
  receiptLines,
  receiptNotes,
  receiptTitle,
  stillThere,
} from "./membershipView";

// A place's My membership for its member (spec Part 3 §14.2; ROADMAP Stage 5 item 16c), laid out since 44b as Kd drew it
// (`rulings/2026-12-24-44-places-redesign-plan.md`): one membership's card at a time, and lines that each open a page of their
// own: Payments (each with its refunds under it), Card, Agreement, Terms, Cancel; Fees, Purchases and each person they pay
// for. Every payment, refund, purchase and paid fee opens its receipt in the middle box; none is emailed. Read when it opens
// and when the app comes back; the server decides whose money is shown.

export interface MembershipPlace {
  id: string;
  name: string;
  /** Opened from the place's card request (20l): Card on file is open over it, and Add card over that once the card is read,
   *  where it can be added. */
  addCard?: boolean;
}

/** The page over the Gym tab; closed while `place` is null. `onBuy` opens the place's Buy where it sells something in the
 *  app (20g). */
export function MembershipPage({ place, onClose, onBuy = null }: { place: MembershipPlace | null; onClose: () => void; onBuy?: (() => void) | null }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="membership-page" accessibilityViewIsModal style={styles.page}>
        {/* On a wide screen the page's insides stay a column in the middle (21h-iii-a). */}
        <View style={PAGE_FILL}>{place === null ? null : <MembershipBody key={`${place.id}:${place.addCard === true ? "add-card" : ""}`} place={place} onClose={onClose} onBuy={onBuy} bottom={insets.bottom} />}</View>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; view: MyMembershipResponse };
type Opened = { number: number; refund: boolean } & ({ kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; receipt: Receipt });

function MembershipBody({ place, onClose, onBuy, bottom }: { place: MembershipPlace; onClose: () => void; onBuy: (() => void) | null; bottom: number }) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  // The pages open over this one, the last on top (44b): Leo Walker, then his Payments.
  const [screens, setScreens] = useState<readonly Screen[]>(place.addCard === true ? [{ kind: "card" }] : []);
  // The memberships in front, the reader's own and one of each person they pay for. Chosen as the place is read, and kept
  // while it is held: a bill paid never sends its card behind another.
  const [fronts, setFronts] = useState<readonly string[]>([]);
  const [opened, setOpened] = useState<Opened | null>(null);
  // The membership whose agreement page is open over this one (20c), or null.
  const [agreementAt, setAgreementAt] = useState<AgreementPlace | null>(null);
  // Card on file (20d): the server's answer for this place, what was just saved, and the Add card page while open.
  const [card, setCard] = useState<MyCardView | null>(null);
  const [cardSaid, setCardSaid] = useState<string | null>(null);
  const [addingCard, setAddingCard] = useState<CardPlace | null>(null);
  // Remove card (20e): the box from the bottom while it is open.
  const [removing, setRemoving] = useState<RemoveAsk | null>(null);
  // Cancel and Keep (20k): the box open, and what the last one did, said under its membership.
  const [cancelling, setCancelling] = useState<BoxFor | null>(null);
  const [keeping, setKeeping] = useState<BoxFor | null>(null);
  const [cancelSaid, setCancelSaid] = useState<{ membershipId: string; line: string } | null>(null);
  // A Cancel or Keep whose answer was lost, held here so it is the same press after any page was opened in between.
  const cancelLost = useLostPress();
  const keepLost = useLostPress();
  const cardStarted = useRef(0);
  // A card request's Add card (20l), still to act on: the first read of the card that answers acts on it, once.
  const cardAsked = useRef(place.addCard === true);
  // The card could not be read: said on its page, with Try again.
  const [cardFailed, setCardFailed] = useState(false);
  // Reads are numbered as they start: an answer stands only if no later read has started.
  const started = useRef(0);
  const receiptAsked = useRef(0);
  const live = useRef(true);

  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: myMembershipReadPath(place.id, Platform.OS === "ios") }, myMembershipResponseSchema);
      if (!live.current || number !== started.current) return;
      if (answer.kind === "ok") {
        const view = answer.data;
        setHeld({ kind: "ok", view });
        setFronts((before) => [view, ...view.paysFor].flatMap((one) => frontAmong(one.memberships, before, view.today)?.id ?? []));
        return;
      }
      // A read made by itself never takes the page away over a lost connection; a place that no longer shows it does. A page
      // open over it then says so in place of its money (`instead`), and what was held goes: the card, and a receipt.
      const gone = answer.kind === "refused" && answer.status === 404;
      if (!quiet || gone) setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
      if (!gone) return;
      setCard(null);
      setRemoving((r) => (r?.busy === true ? r : null));
      receiptAsked.current += 1;
      setOpened(null);
    },
    [session, place.id],
  );

  // Pay (20f): a page that ended reads the place again, so its payment and receipt show.
  const readAgain = useCallback(() => void load(true), [load]);
  const pay = usePayInApp(place.id, readAgain);

  // The card reads by itself: a read that fails leaves it as it was, and the page stands without its line.
  const loadCard = useCallback(async () => {
    cardStarted.current += 1;
    const number = cardStarted.current;
    const answer = await session.signedIn({ method: "GET", path: myCardReadPath(place.id, Platform.OS === "ios") }, myCardResponseSchema);
    if (!live.current || number !== cardStarted.current) return;
    if (answer.kind !== "ok") {
      if (answer.kind === "refused" && answer.status === 404) setCard(null);
      setCardFailed(true);
      return;
    }
    setCard(answer.data.myCard);
    setCardFailed(false);
    if (!cardAsked.current) return;
    cardAsked.current = false;
    // Only where Card on file itself offers Add card; otherwise its page says how things stand.
    if (askedCardStep(answer.data.myCard) === "add") setAddingCard({ id: place.id, name: place.name });
  }, [session, place.id, place.name]);

  useEffect(() => {
    live.current = true;
    void load(false);
    void loadCard();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void load(true);
        void loadCard();
      }
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load, loadCard]);

  const openReceipt = useCallback(
    async (number: number, refund: boolean) => {
      receiptAsked.current += 1;
      const asked = receiptAsked.current;
      setOpened({ number, refund, kind: "loading" });
      const answer = await session.signedIn({ method: "GET", path: myReceiptPath(place.id, number) }, receiptSchema);
      if (!live.current || asked !== receiptAsked.current) return;
      // Only the receipt pressed is shown under its number: any other answer is no answer.
      if (answer.kind === "ok" && answer.data.number === number) setOpened({ number, refund, kind: "ok", receipt: answer.data });
      else setOpened({ number, refund, kind: "failed", status: answer.kind === "refused" ? answer.status : null });
    },
    [session, place.id],
  );
  // The card the box named goes, or the box says why not; Card on file under it reads again either way.
  const closed = useCallback(() => !live.current, []);
  const removeCard = useCallback(async () => {
    const shown = card?.card ?? null;
    if (shown === null || removing === null || removing.busy) return;
    setRemoving({ ...removing, busy: true, problem: null });
    cardStarted.current += 1;
    const answer = await session.signedIn({ method: "POST", path: myCardRemovePath(place.id, Platform.OS === "ios"), body: { last4: shown.last4, savedAt: shown.savedAt } }, myCardResponseSchema);
    if (!live.current) return;
    const done = (now: MyCardView) => {
      setCard(now);
      setRemoving(null);
      setCardSaid(cardRemovedLine(shown));
    };
    // Gone, and not kept for an earlier Square account: removed. Anything else is shown as it is now.
    const gone = (now: MyCardView): boolean => now.card === null && now.earlierCard === null;
    if (answer.kind === "ok" && gone(answer.data.myCard)) {
      done(answer.data.myCard);
      return;
    }
    if (answer.kind === "ok") {
      setCard(answer.data.myCard);
      setRemoving(null);
      return;
    }
    if (answer.kind === "no_answer") {
      // The press may have gone through before the answer was lost: read the card again.
      const now = await session.signedIn({ method: "GET", path: myCardReadPath(place.id, Platform.OS === "ios") }, myCardResponseSchema);
      // The page may have closed while it read: a ref read again after an await.
      if (closed()) return;
      if (now.kind === "ok" && gone(now.data.myCard)) done(now.data.myCard);
      else setRemoving((r) => (r === null ? null : { ...r, busy: false, problem: NO_ANSWER }));
      return;
    }
    const refused = removeRefusalLine(answer.error, answer.message, place.name);
    setRemoving((r) => (r === null ? null : { ...r, busy: false, problem: refused.line, final: refused.final }));
    void loadCard();
  }, [card, removing, session, place.id, place.name, loadCard, closed]);

  const band = useBandScrolled();
  const view = held.kind === "ok" ? held.view : null;
  // What a payment is for, kept in words from when it was pressed: its bill, or whose it was, may be gone from the place as
  // it ends, and how it ended is never said without it.
  const [paying, setPaying] = useState<{ key: string; what: string } | null>(null);
  const payKey = payingKey(pay);
  const payWhat = payKey === null || view === null ? null : paidFor(payKey, view);
  if (payKey !== null && payWhat !== null && (paying?.key !== payKey || paying.what !== payWhat)) setPaying({ key: payKey, what: payWhat });
  const payingFor = payWhat ?? (paying !== null && paying.key === payKey ? paying.what : null);
  const acts: MembershipActs = {
    open: (screen) => {
      setCardSaid(null);
      setScreens((now) => [...now, screen]);
    },
    receipt: (number, refund) => void openReceipt(number, refund),
    agreement: (m) => {
      setAgreementAt({ id: place.id, name: place.name, membershipId: m.id, membershipName: m.name });
    },
    cancel: (m) => {
      setCancelSaid(null);
      setCancelling({ membershipId: m.id, name: m.name });
    },
    keep: (m) => {
      setCancelSaid(null);
      setKeeping({ membershipId: m.id, name: m.name });
    },
    buy: onBuy,
    said: cancelSaid,
  };
  const holdings = (shown: MyMembershipResponse, theirs: MyPaysFor | null, onTop: boolean) => {
    const list = (theirs ?? shown).memberships;
    return (
      <Holdings
        view={shown}
        theirs={theirs}
        front={frontAmong(list, fronts, shown.today)}
        onFront={(membershipId) => {
          setFronts((now) => [...now.filter((id) => !list.some((m) => m.id === id)), membershipId]);
        }}
        cardLine={card === null ? null : cardFact(card)}
        pay={pay}
        payingFor={payingFor}
        acts={acts}
        onTop={onTop}
      />
    );
  };
  /** A membership the reader holds or pays for, as it is now; null once it is no longer there. */
  const membershipOf = (id: string): MyMembership | null => (view === null ? null : ([...view.memberships, ...view.paysFor.flatMap((p) => p.memberships)].find((m) => m.id === id) ?? null));

  // The boxes and pages that open from any page here, over whichever is on top.
  const boxes = (
    <>
      <ReceiptBox
        opened={opened}
        onAgain={(o) => void openReceipt(o.number, o.refund)}
        onClose={() => {
          receiptAsked.current += 1;
          setOpened(null);
        }}
      />
      <AddCardPage
        place={addingCard}
        onSaved={(_gymId, saved) => {
          cardStarted.current += 1;
          setCard(saved);
          setCardFailed(false);
          if (saved.card !== null) setCardSaid(cardSavedLine(saved.card));
        }}
        onClose={() => {
          setAddingCard(null);
          // What the page learnt meanwhile (somebody now pays, a card saved elsewhere) shows on Card on file under it.
          void loadCard();
        }}
      />
      <RemoveCardAsk
        ask={removing}
        onRemove={() => void removeCard()}
        onClose={() => {
          setRemoving(null);
          void loadCard();
        }}
      />
      <CancelBox
        gymId={place.id}
        open={cancelling}
        lost={cancelLost}
        onDone={(membershipId, line) => {
          setCancelSaid({ membershipId, line });
          void load(true);
        }}
        onClose={() => {
          setCancelling(null);
          void load(true);
        }}
      />
      <KeepBox
        gymId={place.id}
        open={keeping}
        lost={keepLost}
        onDone={(membershipId, line) => {
          setCancelSaid({ membershipId, line });
          void load(true);
        }}
        onClose={() => {
          setKeeping(null);
          void load(true);
        }}
      />
      <AgreementPage
        place={agreementAt}
        onSigned={() => {
          void load(true);
        }}
        onClose={() => {
          setAgreementAt(null);
          void load(true);
        }}
      />
    </>
  );

  /** What an open page says in place of what it showed, once that is not there to show (round one, H1 to H4): the place, the
   *  record or who pays changed while it was open. Said where the person is, and the page stays until they go back: an iPhone
   *  asked to close several windows at once leaves the lowest on the screen. Null while the page has what it is for. */
  const instead = (screen: Screen): string | null => {
    if (held.kind === "failed" && (held.status === 404 || screen.kind !== "card")) return couldNotRead(held.status, place.name);
    const none = view === null ? null : noRecordText(view);
    if (none !== null) return none;
    if (screen.kind === "card") return card === null ? null : noRecordText({ gym: { name: card.gymName }, record: card.record });
    if (view === null || (screen.kind !== "person" && screen.kind !== "fees")) return null;
    if (screen.who !== null) return stillThere(view.paysFor, screen.who) === null ? PAGE_CHANGED : null;
    return view.paidBy === null ? null : paidByText(view.paidBy, view.gym.name);
  };
  /** A page's title, what is said under it, and what it holds. */
  const pageOf = (screen: Screen, onTop: boolean): { title: string; under: string; inside: ReactNode } => {
    if (screen.kind === "card") return { title: CARD_TITLE, under: place.name, inside: cardInside };
    const reading = <Txt kind="small">Loading…</Txt>;
    switch (screen.kind) {
      case "person": {
        const theirs = view === null ? null : stillThere(view.paysFor, screen.who);
        return { title: screen.who.name, under: theirs === null ? place.name : paysForText(theirs.name), inside: view === null || theirs === null ? reading : holdings(view, theirs, onTop) };
      }
      case "payments": {
        const m = membershipOf(screen.membershipId);
        // Who pays is said on the reader's own payments alone.
        const own = view?.memberships.some((one) => one.id === screen.membershipId) === true;
        return { title: "Payments", under: m?.name ?? place.name, inside: view === null ? reading : <PaymentsList m={m} gym={view.gym.name} paidBy={own ? view.paidBy : null} acts={acts} /> };
      }
      case "terms": {
        const m = membershipOf(screen.membershipId);
        return { title: "Terms", under: m?.name ?? place.name, inside: view === null ? reading : <TermsList m={m} gym={view.gym.name} /> };
      }
      case "fees": {
        const of = view === null || screen.who === null ? view : stillThere(view.paysFor, screen.who);
        return {
          title: "Fees",
          under: screen.who?.name ?? place.name,
          inside: view === null || of === null ? reading : <FeesList fees={feesOf(of.memberships)} older={of.earlierNotShown > 0} gym={view.gym.name} today={view.today} pay={pay} acts={acts} />,
        };
      }
      case "purchases":
        return { title: "Purchases", under: place.name, inside: view === null ? reading : <PurchasesList view={view} acts={acts} /> };
    }
  };
  const cardInside = (
    <>
      {card === null ? (
        cardFailed ? (
          <View testID="card-not-here" style={styles.alone}>
            <Txt colour="badText">{CARD_NOT_READ}</Txt>
            <Button
              label="Try again"
              kind="plain"
              small
              onPress={() => {
                setCardFailed(false);
                void loadCard();
              }}
            />
          </View>
        ) : (
          <Txt kind="small">Loading…</Txt>
        )
      ) : (
        <CardOnFile
          view={card}
          said={cardSaid}
          off={askedCardStep(card) !== "off" ? null : card.notOnIphone === true ? CARD_NOT_IN_APP : cardsNotSavedLine(card.gymName)}
          onAdd={() => {
            setCardSaid(null);
            setAddingCard({ id: place.id, name: place.name });
          }}
          onRemove={() => {
            if (card.card === null) return;
            setCardSaid(null);
            setRemoving({ card: card.card, gymName: card.gymName, busy: false, problem: null, final: false });
          }}
        />
      )}
    </>
  );
  // Each page is drawn inside the one under it: an iPhone opens one window over another only from the one on top.
  const over = (at: number): ReactNode => {
    const screen = screens[at];
    if (screen === undefined) return boxes;
    const page = pageOf(screen, at === screens.length - 1);
    const changed = instead(screen);
    return (
      <CoverPage
        open
        back
        title={page.title}
        under={page.under}
        onClose={() => {
          setScreens((now) => now.slice(0, at));
        }}
      >
        <View testID={`page-${screen.kind}`} style={styles.inside}>
          {changed === null ? (
            page.inside
          ) : (
            <>
              <Txt colour="text">{changed}</Txt>
              {at === screens.length - 1 ? <PaidElsewhere what={payingFor} pay={pay} /> : null}
            </>
          )}
        </View>
        {over(at + 1)}
      </CoverPage>
    );
  };

  return (
    <>
      <BackOver title="My membership" scrolled={band.scrolled} onClose={onClose} />
      <ScrollView testID="membership-scroll" style={styles.grow} contentContainerStyle={[gymPage.list, styles.list, { paddingBottom: bottom + 24 }]} scrollEventThrottle={32} onScroll={band.onScroll}>
        <StickerTop sticker="topmembership" eyebrow={place.name} title="My membership" bleed />
        {held.kind === "loading" ? (
          <Txt kind="small">Loading…</Txt>
        ) : held.kind === "failed" ? (
          <View style={styles.alone}>
            <Txt colour="badText">{couldNotRead(held.status, place.name)}</Txt>
            <Button
              label="Try again"
              kind="plain"
              small
              onPress={() => {
                setHeld({ kind: "loading" });
                void load(false);
                void loadCard();
              }}
            />
          </View>
        ) : (
          <Own view={held.view} onBuy={onBuy}>
            {holdings(held.view, null, screens.length === 0)}
          </Own>
        )}
      </ScrollView>
      {over(0)}
    </>
  );
}

/** What the reader holds, or the one line saying why the app holds no money for them here. */
function Own({ view, onBuy, children }: { view: MyMembershipResponse; onBuy: (() => void) | null; children: ReactNode }) {
  const none = noRecordText(view);
  if (none === null) return children;
  // Where they hold nothing here and the place sells in the app: Buy, under the line saying so (20g). A shared record buys
  // at the front desk.
  if (view.record === "none")
    return <EmptyBox bold={NO_MEMBERSHIP_LINKED} soft={askToLink(view.gym.name)} button={onBuy === null ? null : { label: BUY_A_MEMBERSHIP, say: `Buy a membership or pack at ${view.gym.name}`, onPress: onBuy }} />;
  return <EmptyBox bold={none} />;
}

function ReceiptBox({ opened, onAgain, onClose }: { opened: Opened | null; onAgain: (o: Opened) => void; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const receipt = opened?.kind === "ok" ? opened.receipt : null;
  const title = receipt !== null ? receiptTitle(receipt) : opened === null ? "" : `${opened.refund ? "Refund receipt" : "Receipt"} #${String(opened.number)}`;
  return (
    <Sheet open={opened !== null} place="middle" title={title} onClose={onClose}>
      {opened === null ? null : opened.kind === "loading" ? (
        <Txt kind="small">Opening the receipt…</Txt>
      ) : opened.kind === "failed" ? (
        <View testID="receipt-failed" style={styles.ask}>
          <Txt colour="badText">{couldNotOpenReceipt(opened.status)}</Txt>
          {opened.status === 404 ? null : (
            <Button
              label="Try again"
              kind="plain"
              small
              onPress={() => {
                onAgain(opened);
              }}
            />
          )}
        </View>
      ) : (
        <ScrollView testID="receipt" style={{ maxHeight: height * RECEIPT_MOST }} contentContainerStyle={styles.receipt}>
          <View>
            <Txt kind="h3">{opened.receipt.gym.name}</Txt>
            {opened.receipt.gym.address === null ? null : <Txt kind="small">{opened.receipt.gym.address}</Txt>}
          </View>
          {cancelledLine(opened.receipt) === null ? null : <Txt colour="badText">{cancelledLine(opened.receipt)}</Txt>}
          <View style={styles.rule}>
            {receiptHead(opened.receipt).map((row) => (
              <View key={row.label} style={styles.amountRow}>
                <Txt kind="small" style={styles.grow}>
                  {row.label}
                </Txt>
                <Txt kind="small" colour="text">
                  {row.value}
                </Txt>
              </View>
            ))}
          </View>
          <View style={styles.rule}>
            {receiptLines(opened.receipt).map((line, i) => (
              <View key={`${line.label}-${String(i)}`} style={styles.amountRow}>
                <Txt kind={line.total === true ? "h3" : "body"} colour={line.total === true || line.strong === true ? "text" : "textSoft"} style={styles.grow}>
                  {line.label}
                </Txt>
                {line.amount === null ? null : (
                  <Txt kind={line.total === true ? "h3" : "body"} colour={line.total === true || line.strong === true ? "text" : "textSoft"}>
                    {line.amount}
                  </Txt>
                )}
              </View>
            ))}
          </View>
          {receiptNotes(opened.receipt).map((note) => (
            <Txt key={note} kind="small">
              {note}
            </Txt>
          ))}
        </ScrollView>
      )}
      {opened === null ? null : <Button label="Done" kind="quiet" style={styles.middle} onPress={onClose} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  list: { gap: 14 },
  inside: { gap: 14 },
  alone: { gap: 12, alignItems: "flex-start" },
  amountRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  grow: { flex: 1 },
  ask: { gap: 12 },
  receipt: { gap: 12 },
  rule: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line },
  middle: { alignSelf: "center" },
});
