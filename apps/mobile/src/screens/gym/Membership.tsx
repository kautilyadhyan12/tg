import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, ScrollView, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { Modal } from "../../look/Modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMinor, myCardResponseSchema, myMembershipResponseSchema, receiptSchema, type MyCardView, type MyMembership, type MyMembershipAgreement, type MyMembershipResponse, type Receipt } from "@app/shared";
import { Button } from "../../look/Button";
import { Card, Pill } from "../../look/Card";
import { colours } from "../../look/colours";
import { PAGE_FILL } from "../../look/sizing";
import { Sheet } from "../../look/Sheet";
import { RECEIPT_MOST } from "../../look/sizing";
import { BackOver, EmptyBox, StickerTop, gymPage, useBackBarHeight, useBandScrolled } from "../../look/StickerTop";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { AddCardPage, type CardPlace } from "./AddCard";
import { AgreementPage, type AgreementPlace } from "./Agreement";
import { membershipAgreementRow } from "./agreementView";
import { CancelBox, KeepBox, type BoxFor } from "./CancelBox";
import { CardNotHere, CardOnFile } from "./CardOnFile";
import { CARD_NOT_IN_APP, CARD_NOT_READ, askedCardStep, cardBox, cardRemovedLine, cardSavedLine, cardsNotSavedLine, myCardReadPath, myCardRemovePath, removeRefusalLine } from "./cardView";
import { RemoveCardAsk, type RemoveAsk } from "./RemoveCardAsk";
import { BUY_A_MEMBERSHIP } from "./buyView";
import { NotPaidInApp, PayButton, PayLines } from "./PayPart";
import { billKeyStart, billTarget, feeKey, feeTarget } from "./payView";
import { usePayInApp, type PayInApp } from "./usePayInApp";
import {
  NO_MEMBERSHIP_LINKED,
  NO_PAYMENTS,
  askToLink,
  cancelledLine,
  classesText,
  coolingOffAsk,
  couldNotOpenReceipt,
  couldNotRead,
  datesText,
  feeText,
  feesOf,
  myMembershipReadPath,
  myReceiptPath,
  noMembershipText,
  noRecordText,
  olderMemberships,
  olderPayments,
  olderPurchases,
  owedSplit,
  paidByText,
  paymentText,
  paysForText,
  purchaseLines,
  purchasePaid,
  receiptHead,
  receiptLines,
  receiptNotes,
  receiptSay,
  receiptTitle,
  refundText,
  statusTag,
  termValue,
  theirNoMembershipText,
  type FeeItem,
  type Tone,
} from "./membershipView";

// A place's My membership for its member (spec Part 3 §14.2; ROADMAP Stage 5 item 16c), laid out as Kd asked
// (`rulings/2026-10-15-18m.md`, `rulings/2026-10-29-16b.md`): Memberships (each with when it renews, what is owed and
// each payment with its refunds under it), Fees (every late cancel, no-show and freeze fee), Purchases (what they
// bought at the desk), and the people they pay for. Every payment, refund, purchase and paid fee opens its receipt
// in the middle box; none is emailed. Each membership shows its terms as its agreement says them (16d). Read when it opens and when the app comes back; the server decides whose
// money is shown.

export interface MembershipPlace {
  id: string;
  name: string;
  /** Opened from the place's card request (20l): Add card opens once the card is read, where it can be added. */
  addCard?: boolean;
}

/** The page over the Gym tab; closed while `place` is null. `onBuy` opens the place's Buy where it sells something in the
 *  app (20g): offered where they hold no membership there. */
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

const PILL_TONES: Readonly<Record<Tone, "good" | "orange" | "bad" | "plain">> = { good: "good", orange: "orange", bad: "bad", plain: "plain" };
const TEXT_TONES: Readonly<Record<Tone, "goodText" | "orange" | "badText" | "textSoft">> = { good: "goodText", orange: "orange", bad: "badText", plain: "textSoft" };

function MembershipBody({ place, onClose, onBuy, bottom }: { place: MembershipPlace; onClose: () => void; onBuy: (() => void) | null; bottom: number }) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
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
  const cardStarted = useRef(0);
  // A card request's Add card (20l), still to act on: the first read of the card that answers acts on it, once.
  const cardAsked = useRef(place.addCard === true);
  // That read failed: said in the box's place, with Try again.
  const [cardFailed, setCardFailed] = useState(false);
  // Opened from a card request, the page is scrolled to Card on file once it is drawn: what Add card did, or why it cannot
  // be added, is in view behind Add card's page and when it closes.
  // The box can be drawn before the page knows how tall it is, and a scroll then stops short: the place to scroll to is
  // kept until the page is tall enough to reach it, or the person scrolls by hand.
  const scroller = useRef<ScrollView>(null);
  const scrolledToCard = useRef(place.addCard !== true);
  const scrollTarget = useRef<number | null>(null);
  const pageTall = useRef({ content: 0, shown: 0 });
  const scrollToCard = useCallback(() => {
    const y = scrollTarget.current;
    if (y === null) return;
    scroller.current?.scrollTo({ y, animated: false });
    if (pageTall.current.content - pageTall.current.shown >= y) scrollTarget.current = null;
  }, []);
  // Where the box is, and whether Add card's page, opened by the request, has yet to close: a scroll made while that page
  // covers this one can be lost on Android, so it is made again as the page closes.
  const cardY = useRef<number | null>(null);
  // Card on file is scrolled to under the Back bar, never behind it.
  const barHeight = useRef(0);
  barHeight.current = useBackBarHeight();
  const againOnAddClose = useRef(place.addCard === true);
  const cardDrawn = useCallback(
    (e: LayoutChangeEvent) => {
      cardY.current = Math.max(0, e.nativeEvent.layout.y - 8 - barHeight.current);
      if (scrolledToCard.current) return;
      scrolledToCard.current = true;
      scrollTarget.current = cardY.current;
      scrollToCard();
    },
    [scrollToCard],
  );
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
      if (answer.kind === "ok") setHeld({ kind: "ok", view: answer.data });
      // A read made by itself never takes the page away over a lost connection; a place that no longer shows it does.
      else if (!quiet || (answer.kind === "refused" && answer.status === 404)) setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
    },
    [session, place.id],
  );

  // Pay (20f): a page that ended reads the place again, so its payment and receipt show.
  const readAgain = useCallback(() => void load(true), [load]);
  const pay = usePayInApp(place.id, readAgain);

  // The box reads by itself: a read that fails leaves it as it was, and the page stands without it.
  const loadCard = useCallback(async () => {
    cardStarted.current += 1;
    const number = cardStarted.current;
    const answer = await session.signedIn({ method: "GET", path: myCardReadPath(place.id, Platform.OS === "ios") }, myCardResponseSchema);
    if (!live.current || number !== cardStarted.current) return;
    if (answer.kind !== "ok") {
      if (cardAsked.current) setCardFailed(true);
      return;
    }
    setCard(answer.data.myCard);
    setCardFailed(false);
    if (!cardAsked.current) return;
    cardAsked.current = false;
    // Only where the box itself offers Add card; otherwise the box, or the line in its place, says how things stand.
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
  // The card the box named goes, or the box says why not; Card on file behind it reads again either way.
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

  const receiptButton = (number: number, what: string, refund = false) => (
    <Button label="Receipt" kind="plain" compact say={receiptSay(number, what, refund)} onPress={() => void openReceipt(number, refund)} />
  );
  const band = useBandScrolled();

  return (
    <>
      <BackOver title="My membership" scrolled={band.scrolled} onClose={onClose} />
      <ScrollView
        ref={scroller}
        testID="membership-scroll"
        style={styles.grow}
        contentContainerStyle={[gymPage.list, { paddingBottom: bottom + 24 }]}
        scrollEventThrottle={32}
        onScroll={band.onScroll}
        onLayout={(e) => {
          pageTall.current.shown = e.nativeEvent.layout.height;
          scrollToCard();
        }}
        onContentSizeChange={(_width, height) => {
          pageTall.current.content = height;
          scrollToCard();
        }}
        // A press of their own anywhere on the page: never scrolled for them after it (a reader's scroll starts with one too).
        onTouchStart={() => {
          scrollTarget.current = null;
        }}
        onScrollBeginDrag={() => {
          scrollTarget.current = null;
        }}
      >
        <StickerTop sticker="topmembership" eyebrow={place.name} title="My membership" bleed />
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
        ) : (
          <Sections
            view={held.view}
            card={
              card === null ? (
                cardFailed ? (
                  <CardNotHere
                    onLayout={cardDrawn}
                    line={CARD_NOT_READ}
                    onAgain={() => {
                      setCardFailed(false);
                      void loadCard();
                    }}
                  />
                ) : null
              ) : place.addCard === true && cardBox(card, cardSaid !== null) === null && askedCardStep(card) === "off" ? (
                <CardNotHere onLayout={cardDrawn} line={card.notOnIphone === true ? CARD_NOT_IN_APP : cardsNotSavedLine(card.gymName)} onAgain={null} />
              ) : (
                <CardOnFile
                  onLayout={cardDrawn}
                  view={card}
                  said={cardSaid}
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
              )
            }
            receiptButton={receiptButton}
            pay={pay}
            onBuy={onBuy}
            cancels={{
              said: cancelSaid,
              onCancel: (m) => {
                setCancelSaid(null);
                setCancelling({ membershipId: m.id, name: m.name });
              },
              onKeep: (m) => {
                setCancelSaid(null);
                setKeeping({ membershipId: m.id, name: m.name });
              },
            }}
            onAgreement={(m) => {
              setAgreementAt({ id: place.id, name: place.name, membershipId: m.id, membershipName: m.name });
            }}
          />
        )}
      </ScrollView>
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
          if (saved.card !== null) setCardSaid(cardSavedLine(saved.card));
        }}
        onClose={() => {
          setAddingCard(null);
          // What the page learnt meanwhile (somebody now pays, a card saved elsewhere) shows in the box behind it.
          void loadCard();
          if (againOnAddClose.current && cardY.current !== null) {
            againOnAddClose.current = false;
            scrollTarget.current = cardY.current;
            scrollToCard();
            // Once, as it closes: what the page does after is the person's.
            scrollTarget.current = null;
          }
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
}

type ReceiptButton = (number: number, what: string, refund?: boolean) => React.JSX.Element;

/** Cancel and Keep (20k): what each membership's buttons open, and the line the last box left under its membership. */
interface Cancels {
  said: { membershipId: string; line: string } | null;
  onCancel: (m: MyMembership) => void;
  onKeep: (m: MyMembership) => void;
}

function Sections({
  view,
  card,
  receiptButton,
  pay,
  onBuy,
  cancels,
  onAgreement,
}: {
  view: MyMembershipResponse;
  card: React.ReactNode;
  receiptButton: ReceiptButton;
  pay: PayInApp;
  onBuy: (() => void) | null;
  cancels: Cancels;
  onAgreement: (m: MyMembership) => void;
}) {
  const gym = view.gym.name;
  const today = view.today;
  const none = noRecordText(view);
  // Where they hold nothing here and the place sells in the app: Buy, under the line saying so (20g). A shared record buys
  // at the front desk.
  const buy = onBuy === null ? null : { label: BUY_A_MEMBERSHIP, say: `Buy a membership or pack at ${gym}`, onPress: onBuy };
  if (none !== null) {
    return view.record === "none" ? <EmptyBox bold={NO_MEMBERSHIP_LINKED} soft={askToLink(gym)} button={buy} /> : <EmptyBox bold={none} />;
  }
  const fees = feesOf(view.memberships);
  return (
    <>
      <View style={styles.section}>
        {view.paidBy === null ? null : (
          <Txt colour="text">
            {paidByText(view.paidBy, gym)}
          </Txt>
        )}
        {view.memberships.length === 0 ? <EmptyBox bold={noMembershipText(gym)} button={view.paidBy === null ? buy : null} /> : null}
        {view.memberships.map((m) => (
          <MembershipCard key={m.id} m={m} gym={gym} paidBy={view.paidBy !== null} receiptButton={receiptButton} pay={pay} today={today} cancels={cancels} onAgreement={onAgreement} />
        ))}
        {view.earlierNotShown > 0 ? <Txt kind="small">{olderMemberships(gym)}</Txt> : null}
      </View>

      {card}

      {fees.length === 0 ? null : (
        <View style={styles.section}>
          <Txt kind="eyebrow">Fees</Txt>
          {fees.map((item, i) => (
            <FeeCard key={`${item.fee.on}-${String(i)}`} item={item} gym={gym} receiptButton={receiptButton} pay={pay} today={today} />
          ))}
        </View>
      )}

      {view.purchases.length === 0 ? null : (
        <View style={styles.section}>
          <Txt kind="eyebrow">Purchases</Txt>
          {view.purchases.map((p) => (
            <Card key={p.receiptNumber} testID={`purchase-${String(p.receiptNumber)}`} style={[gymPage.box, styles.box]}>
              {purchaseLines(p).map((line, i) => (
                <View key={`${line.label}-${String(i)}`} style={styles.amountRow}>
                  <Txt colour="text" style={styles.grow}>
                    {line.label}
                  </Txt>
                  <Txt colour="text">{line.amount}</Txt>
                </View>
              ))}
              <View style={styles.amountRow}>
                <Txt kind="h3" style={styles.grow}>
                  Total
                </Txt>
                <Txt kind="h3">{formatMinor(p.totalMinor, p.currency)}</Txt>
              </View>
              <View style={styles.row}>
                <Txt kind="small" style={styles.grow}>
                  {purchasePaid(p)}
                </Txt>
                {receiptButton(p.receiptNumber, `your purchase of ${p.lines.map((l) => l.name).join(", ")}`)}
              </View>
              {p.refunds.map((r) => {
                const t = refundText(r, p.currency);
                return (
                  <View key={r.receiptNumber} style={[styles.row, styles.under]}>
                    <View style={styles.grow}>
                      <Txt colour="text">{t.title}</Txt>
                      <Txt kind="small">{t.line}</Txt>
                    </View>
                    {receiptButton(r.receiptNumber, `your purchase of ${p.lines.map((l) => l.name).join(", ")}`, true)}
                  </View>
                );
              })}
            </Card>
          ))}
          {view.purchasesNotShown > 0 ? <Txt kind="small">{olderPurchases(gym)}</Txt> : null}
        </View>
      )}

      {view.paysFor.map((person, i) => {
        const theirFees = feesOf(person.memberships);
        return (
          <View key={`${person.name}-${String(i)}`} style={styles.section} testID={`pays-for-${String(i)}`}>
            <Txt kind="eyebrow">{person.name}</Txt>
            <Txt>{paysForText(person.name)}</Txt>
            {person.memberships.length === 0 ? <Txt>{theirNoMembershipText(person.name, gym)}</Txt> : null}
            {person.memberships.map((m) => (
              <MembershipCard key={m.id} m={m} gym={gym} paidBy={false} receiptButton={receiptButton} pay={pay} today={today} cancels={cancels} onAgreement={null} />
            ))}
            {theirFees.map((item, j) => (
              <FeeCard key={`${item.fee.on}-${String(j)}`} item={item} gym={gym} receiptButton={receiptButton} pay={pay} today={today} />
            ))}
            {person.earlierNotShown > 0 ? <Txt kind="small">{olderMemberships(gym)}</Txt> : null}
          </View>
        );
      })}
    </>
  );
}

function MembershipCard({
  m,
  gym,
  paidBy,
  receiptButton,
  pay,
  today,
  cancels,
  onAgreement,
}: {
  m: MyMembership;
  gym: string;
  paidBy: boolean;
  receiptButton: ReceiptButton;
  pay: PayInApp;
  today: string;
  cancels: Cancels;
  onAgreement: ((m: MyMembership) => void) | null;
}) {
  const tag = statusTag(m);
  const dates = datesText(m);
  const classes = classesText(m);
  const owed = owedSplit(m, today);
  return (
    <Card testID={`membership-${m.id}`} style={[gymPage.box, styles.box]}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Txt kind="h3">{m.name}</Txt>
          {dates === null ? null : <Txt kind="small">{dates}</Txt>}
        </View>
        <Pill label={tag.label} tone={PILL_TONES[tag.tone]} />
      </View>
      {classes === null ? null : <Txt kind="small">{classes}</Txt>}
      {owed === null ? null : (
        <View testID={`owed-${m.id}`} style={styles.split}>
          {/* Read out as one sentence: "Next payment: ₹1,500.00 on 4 Nov 2026". */}
          <View accessible accessibilityLabel={owed.say} style={styles.row}>
            <View style={styles.grow}>
              <Txt kind="small" colour={TEXT_TONES[owed.tone]}>
                {owed.label}
              </Txt>
              {owed.when === null ? null : <Txt kind="strong">{owed.when}</Txt>}
            </View>
            <Txt kind="big" colour={owed.tone === "plain" ? "text" : TEXT_TONES[owed.tone]}>
              {owed.amount}
            </Txt>
          </View>
          <View style={styles.pay}>
            <PayButton target={billTarget(m, today)} pay={pay} keptOut={m.notOnIphone === true} />
          </View>
        </View>
      )}
      {owed === null ? null : <NotPaidInApp testID={`not-paid-${m.id}`} target={billTarget(m, today)} pay={pay} keptOut={m.notOnIphone === true} />}
      {/* What Pay did stays under the membership once the bill it paid is gone from it. */}
      <PayLines testID={`pay-${m.id}`} mine={(key) => key.startsWith(billKeyStart(m.id))} check={m.owed?.check === true} pay={pay} />
      {m.payments.map((p) => {
        const t = paymentText(p, m.currency);
        return (
          <View key={p.receiptNumber} style={styles.payment}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Txt colour="text">{t.title}</Txt>
                <Txt kind="small">{t.line}</Txt>
              </View>
              {receiptButton(p.receiptNumber, m.name)}
            </View>
            {p.refunds.map((r) => {
              const rt = refundText(r, m.currency);
              return (
                <View key={r.receiptNumber} style={[styles.row, styles.under]}>
                  <View style={styles.grow}>
                    <Txt colour="text">{rt.title}</Txt>
                    <Txt kind="small">{rt.line}</Txt>
                  </View>
                  {receiptButton(r.receiptNumber, m.name, true)}
                </View>
              );
            })}
          </View>
        );
      })}
      {!paidBy && !m.fromList && m.payments.length === 0 && m.priceMinor !== null && m.priceMinor > 0 ? <Txt kind="small">{NO_PAYMENTS}</Txt> : null}
      {m.olderPeriodsNotShown > 0 ? <Txt kind="small">{olderPayments(gym)}</Txt> : null}
      {m.terms.length === 0 ? null : (
        <View testID={`terms-${m.id}`} style={styles.terms}>
          {m.terms.map((t) => (
            <View key={t.key}>
              <Txt colour="text">{t.label}</Txt>
              <Txt kind="small">{termValue(t.value)}</Txt>
              {t.key === "cooling_off" ? <Txt kind="small">{coolingOffAsk(gym)}</Txt> : null}
            </View>
          ))}
        </View>
      )}
      {m.agreement === null || onAgreement === null ? null : <AgreementRow m={m} agreement={m.agreement} gym={gym} onOpen={onAgreement} />}
      <CancelRow m={m} cancels={cancels} />
    </Card>
  );
}

/** Cancel in the app (20k), as the server says for this membership: the button, who can cancel it instead, or the line
 *  once it was cancelled in the app with Keep my membership while it can still be kept. What the last box did is said
 *  here, under the membership it was about. */
function CancelRow({ m, cancels }: { m: MyMembership; cancels: Cancels }) {
  const said = cancels.said?.membershipId === m.id ? cancels.said.line : null;
  const c = m.cancel;
  if (c === null && said === null) return null;
  return (
    <View testID={`cancel-row-${m.id}`} style={styles.cancelRow}>
      {said === null ? null : <Txt colour="goodText">{said}</Txt>}
      {c === null ? null : c.state === "can" ? (
        <Button label={c.button} kind="plain" small wide say={`${c.button}: ${m.name}`} onPress={() => {
            cancels.onCancel(m);
          }} />
      ) : c.state === "elsewhere" ? (
        <Txt kind="small">{c.line}</Txt>
      ) : (
        <>
          {said === null ? <Txt kind="small">{c.line}</Txt> : null}
          {c.keep === null ? null : <Button label={c.keep} kind="soft" small say={`${c.keep}: ${m.name}`} onPress={() => {
            cancels.onKeep(m);
          }} />}
        </>
      )}
    </View>
  );
}

/** Its agreement (20c): signed, with View; to sign, with Sign; or to sign at the front desk. */
function AgreementRow({ m, agreement, gym, onOpen }: { m: MyMembership; agreement: MyMembershipAgreement; gym: string; onOpen: (m: MyMembership) => void }) {
  const row = membershipAgreementRow(agreement, gym);
  return (
    <View testID={`agreement-row-${m.id}`} style={[styles.row, styles.agreement]}>
      <View style={styles.grow}>
        <Txt colour={row.tone === "warn" ? "orange" : "text"}>{row.title}</Txt>
        {row.line === "" ? null : <Txt kind="small">{row.line}</Txt>}
      </View>
      {row.button === null ? null : (
        <Button
          label={row.button}
          kind="soft"
          small
          say={`${row.button === "Sign" ? "Sign" : "View"} the agreement for ${m.name}`}
          onPress={() => {
            onOpen(m);
          }}
        />
      )}
    </View>
  );
}

function FeeCard({ item, gym, receiptButton, pay, today }: { item: FeeItem; gym: string; receiptButton: ReceiptButton; pay: PayInApp; today: string }) {
  const t = feeText(item, gym);
  const key = feeKey(item.fee.id);
  return (
    <Card style={[gymPage.box, styles.box]}>
      <View style={styles.row}>
        <Txt kind="h3" style={styles.grow}>
          {t.title}
        </Txt>
        <Pill label={t.tag.label} tone={PILL_TONES[t.tag.tone]} />
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Txt kind="small">{t.line}</Txt>
          {t.note === null ? null : <Txt colour={TEXT_TONES[t.tag.tone]}>{t.note}</Txt>}
        </View>
        {t.receipt === null ? null : receiptButton(t.receipt, t.title)}
        <PayButton target={feeTarget(item, today)} pay={pay} />
      </View>
      <PayLines testID={`pay-${item.fee.id}`} mine={(k) => k === key} check={item.fee.check} pay={pay} />
    </Card>
  );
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
              kind="soft"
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
  section: { gap: 10 },
  box: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  split: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line, gap: 8 },
  pay: { alignItems: "flex-end" },
  amountRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  grow: { flex: 1 },
  payment: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line },
  under: { paddingLeft: 14, borderLeftWidth: 2, borderLeftColor: colours.orangeLine },
  ask: { gap: 12 },
  receipt: { gap: 12 },
  terms: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line },
  agreement: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line, gap: 10 },
  cancelRow: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line, gap: 10 },
  rule: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line },
  middle: { alignSelf: "center" },
});
