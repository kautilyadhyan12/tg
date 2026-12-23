import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { formatMinor, type MyMembership, type MyMembershipResponse, type MyPaysFor } from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Card";
import { colours } from "../../look/colours";
import { BehindCard, HeldCard } from "../../look/HeldCard";
import { LineGroup, LineRow } from "../../look/LineRow";
import { EmptyBox } from "../../look/StickerTop";
import { Txt, WHOLE_LETTERS } from "../../look/Txt";
import { agreementFact } from "./agreementView";
import { BUY_A_MEMBERSHIP } from "./buyView";
import { NOTHING_HERE } from "./cancelView";
import { NotPaidInApp, PayButton, PayLines, SaidBand } from "./PayPart";
import { billKeyStart, billTarget, feeKey, feeTarget } from "./payView";
import type { PayInApp } from "./usePayInApp";
import {
  NO_FEES,
  NO_PAYMENTS,
  NO_PURCHASES,
  THIS_MEMBERSHIP,
  alsoAt,
  behindFact,
  classesText,
  coolingOffAsk,
  datesText,
  dayText,
  feeText,
  feesFact,
  feesOf,
  heldState,
  nonePaid,
  noMembershipText,
  olderMemberships,
  olderPayments,
  olderPurchases,
  owedSplit,
  paidByText,
  paymentText,
  paymentsFact,
  paysForFact,
  personOf,
  purchaseLines,
  purchasePaid,
  receiptSay,
  refundText,
  statusTag,
  termValue,
  termsFact,
  theirNoMembershipText,
  type FeeItem,
  type PaidForPerson,
} from "./membershipView";

// What My membership shows (44b, Kd's drawing of 2026-12-22): one membership's card, what Pay did under it, and lines of one
// shape that each open a page of their own, in two groups: what is this membership's, and what else there is at the business.
// Somebody the reader pays for has the same page under their own name. The server decides every amount and state
// (`membershipView.ts` words them); the page these are drawn in is `Membership.tsx`.

/** What a page of My membership can open. */
export type Screen =
  /** Somebody the reader pays for. */
  | { kind: "person"; who: PaidForPerson }
  | { kind: "payments"; membershipId: string }
  | { kind: "terms"; membershipId: string }
  /** Whose fees: a person's, or null for the reader's own. */
  | { kind: "fees"; who: PaidForPerson | null }
  | { kind: "purchases" }
  | { kind: "card" };

/** What the lines press, and what the last press of a box did. */
export interface MembershipActs {
  open: (screen: Screen) => void;
  receipt: (number: number, refund: boolean) => void;
  agreement: (m: MyMembership) => void;
  cancel: (m: MyMembership) => void;
  keep: (m: MyMembership) => void;
  /** Buy, where the business sells something in the app; null where it does not. */
  buy: (() => void) | null;
  /** The line the last Cancel or Keep left, and its membership. */
  said: { membershipId: string; line: string } | null;
}

/** One person's memberships: the card in front, the others behind it, and its lines. `theirs`: somebody the reader pays for;
 *  null for the reader. `onTop`: nothing is open over this page, so a payment that is about something not shown on it is said
 *  here too, and never missed. */
export function Holdings({
  view,
  theirs,
  front,
  onFront,
  cardLine,
  pay,
  payingFor,
  acts,
  onTop,
}: {
  view: MyMembershipResponse;
  theirs: MyPaysFor | null;
  front: MyMembership | null;
  onFront: (membershipId: string) => void;
  cardLine: { text: string; waits: boolean } | null;
  pay: PayInApp;
  /** What the payment on its way, or the last one, is for, in words. */
  payingFor: string | null;
  acts: MembershipActs;
  onTop: boolean;
}) {
  const gym = view.gym.name;
  const today = view.today;
  const { memberships, earlierNotShown: earlier } = theirs ?? view;
  const paidBy = theirs === null ? view.paidBy : null;
  const fees = feesOf(memberships);
  const card = cardLine === null ? null : (
    <LineRow
      key="card"
      testID="card-line"
      name="Card"
      fact={cardLine.text}
      waits={cardLine.waits}
      say="Card on file"
      onPress={() => {
        acts.open({ kind: "card" });
      }}
    />
  );
  // A payment about a bill or fee that is not on this page: said here, with what it was for.
  const key = payingKey(pay);
  const elsewhere = onTop && key !== null && (front === null || !key.startsWith(billKeyStart(front.id)));
  return (
    <>
      {elsewhere ? <PaidElsewhere what={payingFor} pay={pay} /> : null}
      {front === null ? (
        theirs === null ? (
          <EmptyBox bold={noMembershipText(gym)} button={paidBy === null && acts.buy !== null ? { label: BUY_A_MEMBERSHIP, say: `Buy a membership or pack at ${gym}`, onPress: acts.buy } : null} />
        ) : (
          <Txt>{theirNoMembershipText(theirs.name, gym)}</Txt>
        )
      ) : (
        <InFront m={front} others={memberships.filter((m) => m.id !== front.id)} gym={gym} paidBy={paidBy} today={today} pay={pay} acts={acts} card={paidBy === null ? card : null} onFront={onFront} />
      )}
      <LineGroup heading={alsoAt(gym)} testID="also-at">
        {front === null && paidBy === null ? card : null}
        {/* Where somebody else pays, the fees are theirs to read: the server sends none, which is not "None" (round one, H4). */}
        {(theirs === null ? paidBy === null : fees.length > 0) ? (
          <LineRow
            key="fees"
            testID="fees-line"
            name="Fees"
            fact={feesFact(fees, earlier > 0).text}
            waits={feesFact(fees, earlier > 0).waits}
            onPress={() => {
              acts.open({ kind: "fees", who: theirs === null ? null : personOf(theirs) });
            }}
          />
        ) : null}
        {theirs === null ? (
          <LineRow
            key="purchases"
            testID="purchases-line"
            name="Purchases"
            fact={view.purchases.length + view.purchasesNotShown === 0 ? "None" : String(view.purchases.length + view.purchasesNotShown)}
            onPress={() => {
              acts.open({ kind: "purchases" });
            }}
          />
        ) : null}
        {theirs === null
          ? view.paysFor.map((one, i) => {
              const fact = paysForFact(one.memberships, today);
              return (
                <LineRow
                  key={`person-${String(i)}`}
                  testID={`pays-for-${String(i)}`}
                  name={one.name}
                  fact={fact.text}
                  waits={fact.waits}
                  onPress={() => {
                    acts.open({ kind: "person", who: personOf(one) });
                  }}
                />
              );
            })
          : null}
        {theirs === null && acts.buy !== null && front !== null ? <LineRow key="buy" name={BUY_A_MEMBERSHIP} say={`Buy a membership or pack at ${gym}`} onPress={acts.buy} /> : null}
      </LineGroup>
      {paidBy === null ? null : <Txt kind="small">{paidByText(paidBy, gym)}</Txt>}
      {earlier > 0 ? <Txt kind="small">{olderMemberships(gym)}</Txt> : null}
    </>
  );
}

/** What the payment on its way, or the last one that ended, is about; null for none. */
export const payingKey = (pay: PayInApp): string | null => pay.busy?.key ?? pay.said?.key ?? null;

/** A payment whose bill or fee is not on the page being looked at: what it was for (`what`), and how it goes or ended. */
export function PaidElsewhere({ what, pay }: { what: string | null; pay: PayInApp }) {
  if (payingKey(pay) === null) return null;
  return (
    <View testID="pay-elsewhere" style={styles.section}>
      {what === null ? null : <Txt kind="strong">{what}</Txt>}
      <PayLines testID="pay-elsewhere" mine={() => true} check={false} pay={pay} />
    </View>
  );
}

/** How many of the others look out behind the card before one line opens the rest. */
const BEHIND = 2;

function InFront({
  m,
  others,
  gym,
  paidBy,
  today,
  pay,
  acts,
  card,
  onFront,
}: {
  m: MyMembership;
  others: readonly MyMembership[];
  gym: string;
  paidBy: string | null;
  today: string;
  pay: PayInApp;
  acts: MembershipActs;
  card: ReactNode;
  onFront: (membershipId: string) => void;
}) {
  const target = billTarget(m, today);
  const keptOut = m.notOnIphone === true;
  const classes = classesText(m);
  const said = acts.said?.membershipId === m.id ? acts.said.line : null;
  const payments = paymentsFact(m, paidBy);
  const terms = termsFact(m);
  const agreement = m.agreement === null ? null : agreementFact(m.agreement, dayText);
  const c = m.cancel;
  return (
    <View testID={`membership-${m.id}`} style={styles.section}>
      <View>
        <Behind others={others} today={today} onFront={onFront} />
        <HeldCard
          business={gym}
          name={m.name}
          state={heldState(m, today)}
          tag={statusTag(m)}
          dates={datesText(m)}
          left={classes === null || m.classesLeft === null || m.packClasses === null || m.packClasses === 0 ? null : { words: classes, share: m.classesLeft / m.packClasses }}
        >
          <Owed m={m} today={today} />
        </HeldCard>
      </View>
      {said === null ? null : <SaidBand testID={`cancel-said-${m.id}`} tone="good" line={said} />}
      <PayButton wide target={target} pay={pay} keptOut={keptOut} />
      <NotPaidInApp testID={`not-paid-${m.id}`} target={target} pay={pay} keptOut={keptOut} />
      {/* What Pay did stays under the membership once the bill it paid is gone from it. */}
      <PayLines testID={`pay-${m.id}`} mine={(k) => k.startsWith(billKeyStart(m.id))} check={m.owed?.check === true} pay={pay} buttonSays={target !== null && !keptOut && pay.inApp && pay.busy?.key === target.key} />
      <LineGroup heading={THIS_MEMBERSHIP} testID={`this-membership-${m.id}`}>
        {payments === null ? null : (
          <LineRow
            key="payments"
            testID="payments-line"
            name="Payments"
            fact={payments.text}
            say={`Payments for ${m.name}`}
            onPress={() => {
              acts.open({ kind: "payments", membershipId: m.id });
            }}
          />
        )}
        {card}
        {agreement === null ? null : (
          <LineRow
            key="agreement"
            testID={`agreement-row-${m.id}`}
            name="Agreement"
            fact={agreement.text}
            waits={agreement.waits}
            say={`${agreement.opens ?? ""} the agreement for ${m.name}`}
            onPress={
              agreement.opens === null
                ? null
                : () => {
                    acts.agreement(m);
                  }
            }
          />
        )}
        {terms === null ? null : (
          <LineRow
            key="terms"
            testID="terms-line"
            name="Terms"
            fact={terms.text}
            say={`Terms of ${m.name}`}
            onPress={() => {
              acts.open({ kind: "terms", membershipId: m.id });
            }}
          />
        )}
        {c?.state === "can" ? (
          <LineRow
            key="cancel"
            name={c.button}
            say={`${c.button}: ${m.name}`}
            onPress={() => {
              acts.cancel(m);
            }}
          />
        ) : null}
        {c?.state === "cancelled" && c.keep !== null ? (
          <LineRow
            key="keep"
            name={c.keep}
            fact={c.line}
            say={`${c.keep}: ${m.name}`}
            onPress={() => {
              acts.keep(m);
            }}
          />
        ) : null}
      </LineGroup>
      {/* Who can cancel it instead, or that it was cancelled in the app and cannot be kept. */}
      {c?.state === "elsewhere" || (c?.state === "cancelled" && c.keep === null && said === null) ? <Txt kind="small">{c.line}</Txt> : null}
    </View>
  );
}

/** The others, looking out behind the card, the newest nearest to it; past two, one line opens them all. */
function Behind({ others, today, onFront }: { others: readonly MyMembership[]; today: string; onFront: (membershipId: string) => void }) {
  const [all, setAll] = useState(false);
  const waiting = others.filter((m) => behindFact(m, today)?.waits === true);
  // What waits for the person is never behind the line that opens the rest.
  const first = [...waiting, ...others.filter((m) => !waiting.includes(m))];
  const shown = all ? first : first.slice(0, Math.max(BEHIND, waiting.length));
  const rest = first.length - shown.length;
  return (
    <>
      {rest <= 0 ? null : (
        <BehindCard
          name={`${String(rest)} more membership${rest === 1 ? "" : "s"}`}
          fact={null}
          waits={false}
          say={`Show ${String(rest)} more membership${rest === 1 ? "" : "s"}`}
          onPress={() => {
            setAll(true);
          }}
        />
      )}
      {[...shown].reverse().map((m) => (
        <One key={m.id} m={m} today={today} onFront={onFront} />
      ))}
    </>
  );
}

function One({ m, today, onFront }: { m: MyMembership; today: string; onFront: (membershipId: string) => void }) {
  const fact = behindFact(m, today);
  return (
    <BehindCard
      name={m.name}
      fact={fact?.text ?? null}
      waits={fact?.waits ?? false}
      say={`Show ${m.name}${fact === null ? "" : `, ${fact.text}`}`}
      onPress={() => {
        onFront(m.id);
      }}
    />
  );
}

/** What is to pay, at the card's foot: what it is and when at the left, the amount at the right. */
function Owed({ m, today }: { m: MyMembership; today: string }) {
  const owed = owedSplit(m, today);
  if (owed === null) return null;
  const tone = owed.tone === "bad" ? "badText" : owed.tone === "orange" ? "orange" : "text";
  return (
    // Read out as one sentence: "Next payment: ₹1,500.00 on 4 Nov 2026".
    <View testID={`owed-${m.id}`} accessible accessibilityLabel={owed.say} style={styles.owed}>
      <View style={styles.grow}>
        <Txt kind="small" colour={tone}>
          {owed.label}
        </Txt>
        {owed.when === null ? null : <Txt kind="strong">{owed.when}</Txt>}
      </View>
      <Txt kind="big" style={styles.amount}>
        {owed.amount}
      </Txt>
    </View>
  );
}

const Receipt = ({ number, what, refund = false, acts }: { number: number; what: string; refund?: boolean; acts: MembershipActs }) => (
  <Button
    label="Receipt"
    kind="quiet"
    small
    say={receiptSay(number, what, refund)}
    onPress={() => {
      acts.receipt(number, refund);
    }}
  />
);

interface Refund {
  receiptNumber: number;
  amountMinor: number;
  method: Parameters<typeof refundText>[0]["method"];
  refundedOn: string;
  pending: boolean;
}

/** Each refund under the payment or purchase it gives back for, set in. */
function Refunds({ refunds, currency, what, acts }: { refunds: readonly Refund[]; currency: string; what: string; acts: MembershipActs }) {
  return refunds.map((r) => {
    const t = refundText(r, currency);
    return (
      <View key={r.receiptNumber} style={[styles.row, styles.under]}>
        <View style={styles.grow}>
          <Txt colour="text">{t.title}</Txt>
          <Txt kind="small">{t.line}</Txt>
        </View>
        <Receipt number={r.receiptNumber} what={what} refund acts={acts} />
      </View>
    );
  });
}

/** Every payment of one membership, newest first. */
export function PaymentsList({ m, gym, paidBy, acts }: { m: MyMembership | null; gym: string; paidBy: string | null; acts: MembershipActs }) {
  if (paidBy !== null) return <Txt colour="text">{paidByText(paidBy, gym)}</Txt>;
  if (m === null) return <Txt colour="text">{NOTHING_HERE}</Txt>;
  return (
    <View testID="payments-list">
      {m.payments.map((p, i) => {
        const t = paymentText(p, m.currency);
        return (
          <View key={p.receiptNumber} style={i === 0 ? null : styles.rule}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Txt kind="strong">{t.title}</Txt>
                <Txt kind="small">{t.line}</Txt>
              </View>
              <Receipt number={p.receiptNumber} what={m.name} acts={acts} />
            </View>
            <Refunds refunds={p.refunds} currency={m.currency} what={m.name} acts={acts} />
          </View>
        );
      })}
      {nonePaid(m) ? <Txt colour="text">{NO_PAYMENTS}</Txt> : null}
      {m.olderPeriodsNotShown > 0 ? (
        <Txt kind="small" style={styles.last}>
          {olderPayments(gym)}
        </Txt>
      ) : null}
    </View>
  );
}

/** One membership's terms, as its agreement says them. */
export function TermsList({ m, gym }: { m: MyMembership | null; gym: string }) {
  if (m === null) return <Txt colour="text">{NOTHING_HERE}</Txt>;
  return (
    <View testID={`terms-${m.id}`}>
      {m.terms.map((t, i) => (
        <View key={t.key} style={[styles.block, i === 0 ? null : styles.rule]}>
          <Txt kind="strong">{t.label}</Txt>
          <Txt colour="text">{termValue(t.value)}</Txt>
          {t.key === "cooling_off" ? <Txt kind="small">{coolingOffAsk(gym)}</Txt> : null}
        </View>
      ))}
    </View>
  );
}

/** Each fee with its state, what happens next, its receipt or Pay, and how Pay ended under it. `older`: memberships were left
 *  off the answer, and their fees with them. */
export function FeesList({ fees, older, gym, today, pay, acts }: { fees: readonly FeeItem[]; older: boolean; gym: string; today: string; pay: PayInApp; acts: MembershipActs }) {
  if (fees.length === 0) return <Txt colour="text">{older ? olderMemberships(gym) : NO_FEES}</Txt>;
  return (
    <View testID="fees-list">
      {fees.map((item, i) => {
        const t = feeText(item, gym);
        const key = feeKey(item.fee.id);
        return (
          <View key={`${item.fee.id}-${String(i)}`} testID={`fee-${item.fee.id}`} style={[styles.block, i === 0 ? null : styles.rule]}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <View style={styles.titled}>
                  <Txt kind="strong">{t.title}</Txt>
                  <Pill label={t.tag.label} tone={t.tag.tone} />
                </View>
                <Txt kind="small">{t.line}</Txt>
                {t.note === null ? null : <Txt kind="small">{t.note}</Txt>}
              </View>
              {t.receipt === null ? null : <Receipt number={t.receipt} what={t.title} acts={acts} />}
              <PayButton target={feeTarget(item, today)} pay={pay} />
            </View>
            <PayLines testID={`pay-${item.fee.id}`} mine={(k) => k === key} check={item.fee.check} pay={pay} />
          </View>
        );
      })}
      {older ? (
        <Txt kind="small" style={styles.last}>
          {olderMemberships(gym)}
        </Txt>
      ) : null}
    </View>
  );
}

/** What was bought at the desk or in the app: each with its lines, its total, how it was paid and its receipt. */
export function PurchasesList({ view, acts }: { view: MyMembershipResponse; acts: MembershipActs }) {
  const gym = view.gym.name;
  if (view.purchases.length === 0 && view.purchasesNotShown === 0) return <Txt colour="text">{NO_PURCHASES}</Txt>;
  return (
    <View testID="purchases-list">
      {view.purchases.map((p, i) => {
        const what = `your purchase of ${p.lines.map((l) => l.name).join(", ")}`;
        return (
          <View key={p.receiptNumber} testID={`purchase-${String(p.receiptNumber)}`} style={[styles.block, i === 0 ? null : styles.rule]}>
            {purchaseLines(p).map((line, j) => (
              <View key={`${line.label}-${String(j)}`} style={styles.amounts}>
                <Txt colour="text" style={styles.grow}>
                  {line.label}
                </Txt>
                <Txt colour="text">{line.amount}</Txt>
              </View>
            ))}
            <View style={styles.row}>
              <View style={styles.grow}>
                <Txt kind="strong">{formatMinor(p.totalMinor, p.currency)}</Txt>
                <Txt kind="small">{purchasePaid(p)}</Txt>
              </View>
              <Receipt number={p.receiptNumber} what={what} acts={acts} />
            </View>
            <Refunds refunds={p.refunds} currency={p.currency} what={what} acts={acts} />
          </View>
        );
      })}
      {view.purchasesNotShown > 0 ? (
        <Txt kind="small" style={styles.last}>
          {olderPurchases(gym)}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  owed: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: 14 },
  amount: { fontSize: 26, ...WHOLE_LETTERS },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  block: { gap: 4, paddingVertical: 10 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  under: { marginLeft: 4, paddingLeft: 16, borderLeftWidth: 2, borderLeftColor: colours.lineStrong },
  titled: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, rowGap: 2 },
  amounts: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  grow: { flex: 1 },
  last: { paddingTop: 14, borderTopWidth: 1, borderTopColor: colours.line },
});
