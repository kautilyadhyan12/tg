import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AppState, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WAIVER_NAME_MAX_CHARS, AGREEMENT_AGREE_LABEL, PROMO_CODE_WORDS, cardName, cleanSignedName, forSaleResponseSchema, formatMinor, waiverReadyToSign, type DeskSigner, type ForSaleLine, type ForSaleResponse } from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Choice";
import { colours, sizes } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { ResultBand } from "../../look/ResultBand";
import { PageBox, underBox } from "../../look/Sheet";
import { Tick } from "../../look/Tick";
import { BackOver, StickerTop, useBandScrolled } from "../../look/StickerTop";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { AddCardPage, type CardPlace } from "./AddCard";
import { useBankCheck, type BankCheckAsk, type BankCheckOutcome } from "./BankCheck";
import { termsHeading } from "./agreementView";
import { AgreementWords, FactRows, InTheBag, LineInItsLight, LineOnShelf, PageHeading, QuietBox } from "./BuyLook";
import { ADD_CARD, UPDATE_CARD } from "./cardView";
import {
  BUY,
  BUY_SECURE,
  FACTS_HEADING,
  GUARDIAN_LINE,
  PAID_WITH,
  CANCELLED_TITLE,
  CONFIRMING_TITLE,
  MY_PURCHASES,
  NOT_COMPLETED_TITLE,
  NOT_FOR_SALE_IN_APP,
  PAID_TITLE,
  PASS_LINE,
  PAY_SECURE,
  PENDING_TITLE,
  PROMO_APPLY,
  PROMO_CHECKING,
  PROMO_INSTEAD,
  PROMO_LABEL,
  PROMO_MAX,
  PROMO_NOT_CHECKED,
  PROMO_PRESS_APPLY,
  PROMO_REMOVE,
  SHOW_PASS,
  SIGNER_LABELS,
  TODAY_TITLE,
  TO_MEMBERSHIP,
  VIEW_MEMBERSHIP,
  WHO_SIGNS,
  agreeAndChargeWords,
  buyBody,
  chargedThrough,
  codeOf,
  couldNotLoadForSale,
  forSaleListPath,
  notReadyLine,
  paidHow,
  type PaidHow,
  nameLabel,
  nothingForSale,
  notSoldNow,
  paidShortLine,
  payLabel,
  promoApplied,
  promoLine,
  saidLine,
  sellsHere,
  shelvesOf,
  signerOf,
  thingOf,
  todayParts,
  WHAT_YOU_GET,
  whatYouGet,
} from "./buyView";
import { SaidBand } from "./PayPart";
import { CHECK_AGAIN, NOT_PAID, NOT_PAID_IN_APP, PAY_WAITING, splitSaid } from "./payView";
import { RESUMED, useBuyInApp, type BuyInApp } from "./useBuyInApp";
import { PAY_AWAY } from "./usePayInApp";

// Buy in the app (ROADMAP Stage 5 item 20g; spec Part 3 §14.8; Kd's drawing of 2026-11-12, `reviews/20g-mock.png`). The
// Gym tab's Buy, where the place sells something in the app, opens what it sells: its packs, day passes and memberships
// paid once, each with its price and until when it lasts. Buy on a line opens its page: what they pay today, every detail
// in the agreement's own words, the gym's agreement with their name and the tick where it asks for one, and Pay held at
// the foot. Pay opens Square's own page in a tab; back in the app, how it ended is said on that page, and once paid the
// line is theirs and on My membership. The server works out every line and refuses anything but what was shown. A
// repeating membership (20i-i) is paid with the card saved in the app: its page names the card, asks for the card's own
// tick, word for word the server's, and Pay charges the card; with no card, or an expired one, Add card or Update card
// opens over the page and the list is read again once it closes. A promo code (20j) is typed on a line's page, under what
// they pay today, as checkouts ask for one: Apply reads the list again with it, the page says what it takes off or why
// not, and Pay waits while that read is on its way or while a code is typed and not applied. Closing the page drops it.
// How it looks (44b) is `BuyLook.tsx`: each line is the thing itself on a shelf.

export interface BuyPlace {
  id: string;
  name: string;
  /** A purchase kept from before Android closed the app behind Square's page: ended as Buy opens. */
  resume?: string | null;
}

/** Which of these places sell something in the app now, read with the places. A read that fails leaves a place as it was.
 *  On an iPhone a line Apple's rule keeps out of the app is not counted (41l-ii): with none left, the place shows no Buy. */
export function useSellsInApp(gymIds: readonly string[], read: unknown): ReadonlySet<string> {
  const { session } = useSession();
  const [sells, setSells] = useState<ReadonlySet<string>>(new Set());
  const ids = gymIds.join(",");
  useEffect(() => {
    const run = { live: true };
    const asked = ids === "" ? [] : ids.split(",");
    void Promise.all(
      asked.map(async (id) => {
        const answer = await session.signedIn({ method: "GET", path: forSaleListPath(id, "", Platform.OS === "ios") }, forSaleResponseSchema);
        // Only "not found" means the place sells nothing to this reader; a refusal for too many asks or a failing server keeps
        // what was known.
        return { id, sells: answer.kind === "ok" ? answer.data.items.some(sellsHere) : answer.kind === "refused" && answer.status === 404 ? false : null };
      }),
    ).then((answers) => {
      if (!run.live) return;
      setSells((before) => new Set(answers.filter((a) => a.sells === true || (a.sells === null && before.has(a.id))).map((a) => a.id)));
    });
    return () => {
      run.live = false;
    };
  }, [session, ids, read]);
  return sells;
}

/** The page over the Gym tab; closed while `place` is null. */
export function BuyPage({ place, onClose, onMembership, onPass }: { place: BuyPlace | null; onClose: () => void; onMembership: (place: BuyPlace) => void; onPass: (place: BuyPlace) => void }) {
  const insets = useSafeAreaInsets();
  // The phone's own back button closes the box over the list first, where one is up.
  const boxBack = useRef<(() => void) | null>(null);
  return (
    <Modal
      visible={place !== null}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (boxBack.current === null) onClose();
        else boxBack.current();
      }}
    >
      <View testID="buy-page" accessibilityViewIsModal style={styles.page}>
        {place === null ? null : <BuyBody key={place.id} place={place} onClose={onClose} onMembership={onMembership} onPass={onPass} bottom={insets.bottom} boxBack={boxBack} />}
      </View>
    </Modal>
  );
}

/** `code`: the promo code the list shown was read with and that takes something off; "" for none (20j). */
type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; view: ForSaleResponse; code: string };
type Read = "ok" | "failed" | "stale";

function BuyBody({
  place,
  onClose,
  onMembership,
  onPass,
  bottom,
  boxBack,
}: {
  place: BuyPlace;
  onClose: () => void;
  onMembership: (place: BuyPlace) => void;
  onPass: (place: BuyPlace) => void;
  bottom: number;
  boxBack: RefObject<(() => void) | null>;
}) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  // The line whose page is open, by its type id: read from the newest list each time.
  const [openLine, setOpenLine] = useState<string | null>(null);
  // Add card or Update card, over a repeating membership's page.
  const [addingCard, setAddingCard] = useState<CardPlace | null>(null);
  const started = useRef(0);
  const live = useRef(true);
  // The promo code every read of the list is asked with (20j): "" for none. `wanted` is the same, for the screen: while it
  // differs from the code of the list shown, the list with it is on its way and Pay waits.
  const code = useRef("");
  // The code of the list shown, and whether the read on its way drops the code (the page closed): a read with no answer
  // goes back to the list shown, or, for a dropped code, to no list at all, never to a code the member left behind.
  const shown = useRef("");
  const dropping = useRef(false);
  const [wanted, setWanted] = useState("");
  const [typed, setTyped] = useState("");
  // Why the code typed takes nothing off, or could not be checked: said under the box.
  const [codeSaid, setCodeSaid] = useState<string | null>(null);

  const load = useCallback(
    async (quiet: boolean, asked: string = code.current): Promise<Read> => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: forSaleListPath(place.id, asked, Platform.OS === "ios") }, forSaleResponseSchema);
      if (!live.current || number !== started.current) return "stale";
      if (answer.kind === "ok") {
        const takes = asked !== "" && answer.data.promo?.applied === true;
        if (asked !== "" && !takes) {
          // It takes nothing off, or no longer does: why is said under the box, and the list is read without it from now on.
          if (code.current === asked) {
            code.current = "";
            setWanted("");
          }
          setTyped(asked);
          setCodeSaid(answer.data.promo?.words ?? PROMO_CODE_WORDS.fits_nothing);
        }
        shown.current = takes ? asked : "";
        dropping.current = false;
        setHeld({ kind: "ok", view: answer.data, code: shown.current });
        return "ok";
      }
      // No answer for a read with another code than the list shown (Apply, Remove, or one that overtook them): the screen
      // goes back to the list shown and says so, so Pay never waits on a read nobody is making any more (round one, H1).
      if (asked !== shown.current && code.current === asked) {
        if (dropping.current) {
          // The page that held the code is closed: the list is shown again only once it is read without it.
          dropping.current = false;
          shown.current = "";
          setHeld({ kind: "failed", status: null });
          return "failed";
        }
        code.current = shown.current;
        setWanted(shown.current);
        setCodeSaid(PROMO_NOT_CHECKED);
      }
      if (!quiet || (answer.kind === "refused" && answer.status === 404)) {
        shown.current = "";
        setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
      }
      return "failed";
    },
    [session, place.id],
  );
  const readAgain = useCallback(() => void load(true), [load]);
  // Apply and Remove: the list read again with the code, or without one; `drop` when the page that held it closes.
  const readWith = useCallback(
    async (next: string, drop = false) => {
      code.current = next;
      dropping.current = drop;
      setWanted(next);
      setCodeSaid(null);
      await load(true, next);
    },
    [load],
  );
  const buy = useBuyInApp(place.id, readAgain);
  // The bank's check before a repeating membership is charged (20i-ii): Square's page, held here while it works.
  const bank = useBankCheck();
  const { resume } = buy;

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

  // A purchase kept from before the app was closed is ended as Buy opens, once.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || place.resume === undefined || place.resume === null) return;
    resumed.current = true;
    resume(place.resume);
  }, [place.resume, resume]);

  // Bought: the box in the middle says so, on the line's page, which closes with it.
  const boughtNow = buy.paid !== null;
  useEffect(() => {
    if (!boughtNow) return;
    // A code goes with one purchase: the list is read again without it.
    setTyped("");
    setCodeSaid(null);
    if (code.current === "") return;
    code.current = "";
    setWanted("");
    void load(true, "");
  }, [boughtNow, load]);

  const view = held.kind === "ok" ? held.view : null;
  const shownCode = held.kind === "ok" ? held.code : "";
  // The list with another code (or none) is on its way: Pay waits for it.
  const codeBusy = held.kind === "ok" && wanted !== shownCode;
  const apply = () => {
    const next = codeOf(typed);
    if (next === "" || codeBusy) return;
    void readWith(next);
  };
  const line = view === null || openLine === null ? null : (view.items.find((one) => one.typeId === openLine) ?? null);
  // My membership or the pass, from a line's page: that page leaves first, by itself, then Buy. An iPhone asked to close
  // both at once leaves Buy on the screen (round one, H5).
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const leave = (to: (place: BuyPlace) => void) => {
    if (openLine === null) to(place);
    else
      setLeaving(() => () => {
        to(place);
      });
  };
  const toMembership = () => {
    leave(onMembership);
  };
  const open = (typeId: string) => {
    // A line opened while another's page is still leaving is what they want now.
    setLeaving(null);
    buy.dismiss();
    setOpenLine(typeId);
  };
  const promo: PromoControl = {
    typed,
    shown: shownCode,
    busy: codeBusy,
    said: codeSaid,
    onType: (text) => {
      setTyped(text.toUpperCase());
      setCodeSaid(null);
    },
    onApply: apply,
    onRemove: () => {
      setTyped("");
      void readWith("");
    },
  };
  const band = useBandScrolled();
  const closeResult = () => {
    // A line just bought is not offered again behind its box: its page closes too.
    if (buy.paid !== null && buy.paid.at === openLine) setOpenLine(null);
    setLeaving(null);
    buy.dismiss();
  };
  // Drawn on whichever page is on top: the line's while one is open, or else the list's.
  const result = hasEnded(buy) ? (
    <ResultBox
      gym={place.name}
      buy={buy}
      onClose={closeResult}
      onMembership={toMembership}
      onPass={() => {
        leave(onPass);
      }}
    />
  ) : null;
  const overList = openLine === null ? result : null;
  boxBack.current = overList === null ? null : closeResult;

  return (
    <>
      <View style={styles.grow} {...underBox(overList !== null)}>
      <BackOver title={BUY} scrolled={band.scrolled} onClose={onClose} />
      <ScrollView style={styles.grow} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]} scrollEventThrottle={32} onScroll={band.onScroll}>
        <StickerTop sticker="topbuy" eyebrow={place.name} title={BUY} bleed />
        {buy.busy?.at === RESUMED ? <Txt kind="small">{buy.busy.line}</Txt> : null}
        {held.kind === "loading" ? (
          <Txt kind="small">Loading…</Txt>
        ) : held.kind === "failed" ? (
          <View style={styles.alone}>
            <Txt colour="badText">{couldNotLoadForSale(held.status, place.name)}</Txt>
            {held.status === 404 ? null : (
              <Button
                label="Try again"
                kind="plain"
                small
                onPress={() => {
                  setHeld({ kind: "loading" });
                  void load(false);
                }}
              />
            )}
          </View>
        ) : held.view.items.length === 0 ? (
          <Txt colour="text">{nothingForSale(held.view.gym.name)}</Txt>
        ) : (
          <View style={styles.section}>
            {shelvesOf(held.view.items).map((shelf, s) => (
              <View key={shelf.heading}>
                <PageHeading>{shelf.heading}</PageHeading>
                {/* Never above lines that are all kept out of the iPhone app (41l-ii): it names the front desk. */}
                {s === 0 && held.view.record === "shared" && held.view.items.some(sellsHere) ? (
                  <Txt colour="orangeLight" style={styles.shared}>
                    {SHARED_LINE}
                  </Txt>
                ) : null}
                {shelf.lines.map(({ line: item, thing }, i) => (
                  <LineOnShelf
                    key={item.typeId}
                    item={item}
                    thing={thing}
                    business={held.view.gym.name}
                    turn={i + s}
                    canBuy={held.view.record !== "shared"}
                    onOpen={() => {
                      open(item.typeId);
                    }}
                  />
                ))}
              </View>
            ))}
            {/* Under a list nobody here can buy from, nothing is paid. */}
            {held.view.record === "shared" ? null : (
              <Txt kind="small" style={styles.centre}>
                {BUY_SECURE}
              </Txt>
            )}
          </View>
        )}
        {held.kind === "ok" ? <Button label={MY_PURCHASES} kind="link" icon="folder" small say={`${MY_PURCHASES} at ${place.name}`} style={styles.middle} onPress={toMembership} /> : null}
      </ScrollView>
      </View>
      {overList}
      {openLine === null ? null : (
      <LinePage
        key={openLine}
        place={place}
        line={line}
        view={view}
        buy={buy}
        typeId={openLine}
        promo={promo}
        open={leaving === null}
        onGone={leaving ?? undefined}
        box={result}
        onClose={() => {
          if (result !== null) {
            closeResult();
            return;
          }
          setOpenLine(null);
          buy.clear();
          // A code goes with the page it was typed on: the list is read without it again.
          setTyped("");
          setCodeSaid(null);
          if (code.current !== "" || shownCode !== "") void readWith("", true);
        }}
        onMembership={toMembership}
        onCard={() => {
          setAddingCard({ id: place.id, name: place.name });
        }}
        check={bank.run}
        over={
          <>
            {bank.view}
            <AddCardPage
              place={addingCard}
              // Saving closes the page, and closing reads the list again.
              onSaved={() => undefined}
              onClose={() => {
                setAddingCard(null);
                // The card saved, or what the page learnt meanwhile: the list names the card and the tick again.
                readAgain();
              }}
            />
          </>
        }
      />
      )}
    </>
  );
}

const SHARED_LINE = "Two app accounts share your record here, so buy at the front desk.";

/** A payment ended, or its page did: the box says how. A refusal at Pay is said beside Pay instead. */
const hasEnded = (buy: BuyInApp): boolean => buy.paid !== null || buy.said?.said.ended === true;

/** How a page ended, in a box in the middle of the page that is on top (`PageBox`): bought, with Show my pass and My
 *  membership; cancelled, pending, or not answered yet with Check status. */
function ResultBox({ gym, buy, onClose, onMembership, onPass }: { gym: string; buy: BuyInApp; onClose: () => void; onMembership: () => void; onPass: () => void }) {
  const paid = buy.paid?.purchase ?? null;
  const said = buy.said?.said.ended === true ? buy.said.said : null;
  const busy = buy.busy !== null && said !== null ? buy.busy.line : null;
  const cancelled = said?.line === NOT_PAID;
  const title = paid !== null ? PAID_TITLE : said === null ? "" : said.again === true ? CONFIRMING_TITLE : cancelled ? CANCELLED_TITLE : said.tone === "warn" ? PENDING_TITLE : NOT_COMPLETED_TITLE;
  const tone = paid !== null ? "good" : said?.tone === "bad" ? "bad" : cancelled ? "plain" : "warn";
  // "Payment pending. The front desk will confirm it." under its own title says its first part once.
  const parts = said === null ? null : splitSaid(said.line);
  const words = paid !== null ? `${paidShortLine(paid)} ${PASS_LINE}` : said === null ? "" : cancelled ? NOT_CHARGED : parts?.title === title ? (parts.line ?? "") : said.line;
  return (
    <PageBox title={title} onClose={onClose}>
      <View testID={paid !== null ? "buy-paid" : "buy-ended"} style={styles.result}>
        {paid === null ? null : <InTheBag />}
        <ResultBand tone={tone} title={title} line={words === "" ? null : words} />
        {busy === null ? null : (
          <Txt kind="small" style={styles.centre}>
            {busy}
          </Txt>
        )}
      </View>
      {paid !== null ? (
        <View style={styles.resultButtons}>
          <Button label={SHOW_PASS} icon="qr" wide say={`${SHOW_PASS} at ${gym}`} onPress={onPass} />
          <Button label={VIEW_MEMBERSHIP} kind="link" icon="folder" style={styles.middle} onPress={onMembership} />
          <Button label="Done" kind="quiet" style={styles.middle} onPress={onClose} />
        </View>
      ) : (
        <View style={styles.resultButtons}>
          {said?.again === true ? <Button label={CHECK_AGAIN} wide busy={busy !== null} onPress={buy.checkAgain} /> : null}
          {said?.again === true ? <Button label="Close" kind="quiet" style={styles.middle} onPress={onClose} /> : <Button label="OK" kind="plain" wide onPress={onClose} />}
        </View>
      )}
    </PageBox>
  );
}

const NOT_CHARGED = "You weren’t charged.";

/** What a line's page needs for its promo code box (20j): what is typed, the code the list shown was read with, whether
 *  another read is on its way, and why the code takes nothing off. */
interface PromoControl {
  typed: string;
  shown: string;
  busy: boolean;
  said: string | null;
  onType: (text: string) => void;
  onApply: () => void;
  onRemove: () => void;
}

/** On a line's page, under what they pay today (20j): the Promo code box with Apply, and why a code takes nothing off;
 *  once it takes something off this line, the code with Remove. */
function PromoBox({
  applied,
  typed,
  busy,
  checking,
  said,
  onType,
  onApply,
  onRemove,
}: {
  applied: string;
  typed: string;
  busy: boolean;
  /** The list with the code is on its way: said under the box, as Pay says it at the foot. */
  checking: boolean;
  said: string | null;
  onType: (text: string) => void;
  onApply: () => void;
  onRemove: () => void;
}) {
  if (applied !== "")
    return (
      <View testID="promo-applied" style={styles.said}>
        <View style={styles.row}>
          <View style={styles.applied}>
            <Txt kind="strong">{promoApplied(applied)}</Txt>
          </View>
          <Button label={PROMO_REMOVE} kind="link" small disabled={busy} say={`${PROMO_REMOVE} the code ${applied}`} onPress={onRemove} />
        </View>
        {said === null ? null : (
          <Txt kind="small" colour="badText">
            {said}
          </Txt>
        )}
      </View>
    );
  return (
    <View testID="promo-box" style={styles.said}>
      <View style={styles.promoRow}>
        <View style={styles.grow}>
          <Field label={PROMO_LABEL} bare placeholder={PROMO_LABEL} value={typed} onChange={onType} maxLength={PROMO_MAX} disabled={busy} onDone={onApply} />
        </View>
        <Button label={PROMO_APPLY} kind="plain" busy={busy} disabled={busy || codeOf(typed) === ""} say={`${PROMO_APPLY} the promo code`} onPress={onApply} />
      </View>
      {said === null ? (
        checking ? (
          <Txt kind="small">{PROMO_CHECKING}</Txt>
        ) : null
      ) : (
        <Txt kind="small" colour="badText">
          {said}
        </Txt>
      )}
    </View>
  );
}

/** A line's page: what they pay today, its details, the agreement to sign where the gym asks for one, and Pay. `line` is the
 *  newest list's; null where the gym no longer sells it. */
function LinePage({
  place,
  line,
  view,
  buy,
  typeId,
  promo,
  onClose,
  onMembership,
  onCard,
  check,
  over,
  box,
  open,
  onGone,
}: {
  place: BuyPlace;
  line: ForSaleLine | null;
  view: ForSaleResponse | null;
  buy: BuyInApp;
  typeId: string;
  /** The promo code box (20j). */
  promo: PromoControl;
  onClose: () => void;
  onMembership: () => void;
  onCard: () => void;
  /** The bank's check before a repeating membership is charged (20i-ii). */
  check: (ask: BankCheckAsk) => Promise<BankCheckOutcome>;
  /** The windows that open over this page: the bank's check and Add card. */
  over: ReactNode;
  /** How a payment ended, drawn on this page; null for nothing. */
  box: ReactNode;
  /** False once it is leaving for another page; `onGone` once it has left. */
  open: boolean;
  onGone: (() => void) | undefined;
}) {
  const known = view === null ? null : signerOf(view.signer);
  const [picked, setPicked] = useState<DeskSigner | null>(null);
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  // The card's own tick, on a repeating membership.
  const [cardAgreed, setCardAgreed] = useState(false);
  const how: PaidHow = line === null || view === null ? { kind: "page" } : paidHow(line, view);
  const signer = known ?? picked;
  const busy = buy.busy?.at === typeId ? buy.busy.line : null;
  // What Pay was refused with is said beside it; how a page ended is the box in the middle.
  const said = buy.said?.at === typeId && buy.said.said.ended !== true ? buy.said.said : null;
  // What they read changed (the details, the wording or who signs): the tick is given again on what is shown now.
  const agreementId = line?.agreement?.id ?? null;
  const factsKey = line?.factsKey ?? null;
  const [readKey, setReadKey] = useState(`${agreementId ?? ""}:${factsKey ?? ""}:${known ?? ""}`);
  const nowKey = `${agreementId ?? ""}:${factsKey ?? ""}:${known ?? ""}`;
  if (nowKey !== readKey) {
    setReadKey(nowKey);
    setAgreed(false);
    setCardAgreed(false);
  }
  // The card's tick names the card and the amounts: another card, or other amounts, take that tick alone away.
  const chargeWords = how.kind === "card" ? how.words : "";
  const [readWords, setReadWords] = useState(chargeWords);
  if (chargeWords !== readWords) {
    setReadWords(chargeWords);
    setCardAgreed(false);
  }
  // A card charge Square has not answered yet: said here, with Check status, in place of Pay.
  const charging = buy.waiting === typeId && busy === null && said === null;
  // A record two app accounts share buys at the front desk: its page reads, with nothing to sign or pay.
  const shared = view?.record === "shared";
  // On an iPhone, a line Apple's rule keeps out of the app (41l-ii): its details read, with nothing to sign or pay, and the
  // foot says so in Pay's place. Before the shared record's line, which would name the front desk.
  const keptOut = line !== null && !sellsHere(line);
  // A card saved now would pay for what Apple's rule keeps out of the iPhone app (41l-ii): no Add card or Update card.
  const cardKeptOff = view?.cardNotOnIphone === true;
  // The promo code (20j): the code this line was worked out with; why the code typed takes nothing off here (the list's
  // reason, or this line's where it fits another); and a code typed and not applied, which Pay waits for.
  const codeBusy = promo.busy;
  const lineCode = line?.firstPayment.promo?.code ?? "";
  const typedCode = codeOf(promo.typed);
  const codeSaid = promo.said ?? (promo.shown !== "" && lineCode === "" && typedCode === promo.shown ? (line?.promoWords ?? null) : null);
  const unapplied = !codeBusy && typedCode !== "" && typedCode !== lineCode && codeSaid === null;
  const ready =
    line !== null &&
    !keptOut &&
    !shared &&
    !codeBusy &&
    !unapplied &&
    (how.kind === "page" || (how.kind === "card" && cardAgreed)) &&
    (line.agreement === null || (signer !== null && waiverReadyToSign(name, agreed)));

  const pay = () => {
    if (line === null || !ready || busy !== null) return;
    const sign = line.agreement === null || signer === null ? null : { signer, name: cleanSignedName(name) };
    // The card's bank checks exactly what Pay charges: the saved card the tick names, for today's amount (20i-ii).
    const card = view?.card ?? null;
    const form = card?.form ?? null;
    const ask = how.kind === "card" && card !== null && form !== null ? { form, cardId: card.id, amountMinor: line.firstPayment.amountMinor, currency: line.currency } : null;
    buy.pay(line.typeId, buyBody(line, sign), ask === null ? undefined : () => check(ask));
  };

  // What Pay is doing is said on the button; the long line while Square's page is open is said under it.
  const onButton = busy !== null && busy !== PAY_AWAY ? busy : null;
  const foot =
    line === null ? undefined : keptOut ? (
      <View testID="buy-not-for-sale">
        <Txt colour="text" style={styles.centre}>
          {NOT_FOR_SALE_IN_APP}
        </Txt>
      </View>
    ) : shared ? (
      <View testID="buy-shared">
        <Txt colour="orangeLight" style={styles.centre}>
          {SHARED_LINE}
        </Txt>
      </View>
    ) : (
      <>
        {said === null || busy !== null ? null : (
          <View style={styles.said}>
            <SaidBand whole testID="buy-said" tone={said.tone} line={saidLine(said, cardKeptOff)} />
            {said.again === true ? <Button label={CHECK_AGAIN} kind="link" small style={styles.middle} onPress={buy.checkAgain} /> : null}
          </View>
        )}
        {said?.updateCard === true && how.kind === "card" && !cardKeptOff ? <Button label={UPDATE_CARD} kind="link" icon="card" small style={styles.middle} onPress={onCard} /> : null}
        {charging ? (
          <View testID="buy-charging" style={styles.said}>
            <SaidBand whole testID="buy-charging-said" tone="warn" line={PAY_WAITING} />
            <Button label={CHECK_AGAIN} wide onPress={buy.checkAgain} />
          </View>
        ) : how.kind === "no_record" || how.kind === "changed" ? (
          <Txt colour="orangeLight" style={styles.centre}>
            {how.line}
          </Txt>
        ) : (how.kind === "add_card" || how.kind === "update_card") && cardKeptOff ? (
          <View testID="buy-card-not-in-app">
            <Txt colour="text" style={styles.centre}>
              {NOT_PAID_IN_APP}
            </Txt>
          </View>
        ) : how.kind === "add_card" || how.kind === "update_card" ? (
          <View testID="buy-card-first" style={styles.said}>
            <Txt colour="orangeLight" style={styles.centre}>
              {how.line}
            </Txt>
            <Button label={how.kind === "add_card" ? ADD_CARD : UPDATE_CARD} icon="card" wide onPress={onCard} />
          </View>
        ) : said?.toMembership === true ? (
          <Button label={TO_MEMBERSHIP} icon="folder" wide onPress={onMembership} />
        ) : (
          <Button label={onButton ?? payLabel(line)} icon="shield" wide greyOff disabled={busy !== null || !ready} say={`${payLabel(line)} for ${line.name}`} onPress={pay} />
        )}
        {busy !== null && onButton === null ? (
          <Txt kind="small" colour="text" style={styles.centre}>
            {busy}
          </Txt>
        ) : charging || busy !== null || said?.toMembership === true || (how.kind !== "page" && how.kind !== "card") ? null : (
          <Txt kind="small" colour={ready || codeBusy ? "textSoft" : "orangeLight"} style={styles.centre}>
            {codeBusy ? PROMO_CHECKING : unapplied ? PROMO_PRESS_APPLY : ready ? (how.kind === "card" ? chargedThrough(how.card) : PAY_SECURE) : notReadyLine(line.agreement !== null, signer !== null)}
          </Txt>
        )}
      </>
    );

  const parts = line === null ? null : todayParts(line);
  const off = line === null ? null : promoLine(line);
  // The same foil as on its shelf: its place among the list's memberships.
  const among = line === null || view === null ? 0 : view.items.filter((one) => one.kind !== "pack").findIndex((one) => one.typeId === line.typeId);
  return (
    <CoverPage open={open} under={null} title={line?.name ?? ""} onClose={onClose} foot={foot} box={box} onGone={onGone}>
      {line === null ? (
        <View testID="buy-gone" style={styles.alone}>
          {said === null ? null : <SaidBand whole testID="buy-said" tone={said.tone} line={saidLine(said, cardKeptOff)} />}
          <Txt colour="text">{view === null ? couldNotLoadForSale(null, place.name) : view.items.length === 0 ? nothingForSale(view.gym.name) : notSoldNow(view.gym.name)}</Txt>
        </View>
      ) : (
        <View testID="buy-line" style={styles.line}>
          <LineInItsLight item={line} thing={thingOf(line, Math.max(0, among))} business={place.name} />
          <View testID="buy-what" style={styles.what}>
            <PageHeading>{WHAT_YOU_GET}</PageHeading>
            {whatYouGet(line).map((one) => (
              <View key={one} style={styles.whatRow}>
                <Icon name="check" size={16} colour="goodText" />
                <Txt colour="text" style={styles.grow}>
                  {one}
                </Txt>
              </View>
            ))}
          </View>
          {keptOut ? null : (
            <View testID="buy-today" style={styles.today}>
              <View style={styles.grow}>
                <Txt kind="strong">{TODAY_TITLE}</Txt>
                {parts === null ? null : <Txt kind="small">{parts}</Txt>}
                {off === null ? null : (
                  <Txt kind="small" colour="goodText">
                    {off}
                  </Txt>
                )}
                {line.firstPayment.promo?.instead == null ? null : <Txt kind="small">{PROMO_INSTEAD}</Txt>}
              </View>
              <Txt kind="big" style={styles.amount}>
                {formatMinor(line.firstPayment.amountMinor, line.currency)}
              </Txt>
            </View>
          )}
          {shared || keptOut ? null : (
            <PromoBox applied={lineCode} typed={promo.typed} busy={codeBusy || busy !== null} checking={codeBusy} said={codeSaid} onType={promo.onType} onApply={promo.onApply} onRemove={promo.onRemove} />
          )}
          <View>
            <PageHeading>{FACTS_HEADING}</PageHeading>
            <FactRows testID="buy-facts" facts={line.facts} />
          </View>
          {line.agreement === null || shared || keptOut ? null : (
            <>
              <View style={styles.agreement}>
                <PageHeading>{termsHeading(place.name, line.agreement.name)}</PageHeading>
                <AgreementWords words={line.agreement.text} />
              </View>
              {known === null ? (
                <View style={styles.who}>
                  <Txt kind="small" colour="text">
                    {WHO_SIGNS}
                  </Txt>
                  <View style={styles.whoRow}>
                    {(["person", "guardian"] as const).map((value) => (
                      <Pill
                        key={value}
                        label={SIGNER_LABELS[value]}
                        selected={picked === value}
                        disabled={busy !== null}
                        style={styles.whoPill}
                        onPress={() => {
                          setPicked(value);
                          setAgreed(false);
                        }}
                      />
                    ))}
                  </View>
                </View>
              ) : known === "guardian" ? (
                <Txt colour="orangeLight">{GUARDIAN_LINE}</Txt>
              ) : null}
              <Field label={nameLabel(signer)} placeholder={nameLabel(signer)} value={name} onChange={setName} fills="name" name maxLength={WAIVER_NAME_MAX_CHARS} disabled={busy !== null} />
              {/* With a card to charge, the agreement is agreed to in the card's one tick, below. */}
              {how.kind === "card" ? null : (
                <Tick
                  label={AGREEMENT_AGREE_LABEL}
                  ticked={agreed}
                  disabled={busy !== null}
                  onPress={() => {
                    setAgreed((now) => !now);
                  }}
                />
              )}
            </>
          )}
          {how.kind !== "card" || shared || keptOut ? null : (
            <>
              <QuietBox testID="buy-card">
                <View style={styles.grow}>
                  <Txt kind="small">{PAID_WITH}</Txt>
                  <Txt kind="strong">{cardName(how.card)}</Txt>
                </View>
                {cardKeptOff ? null : <Button label={UPDATE_CARD} kind="link" small disabled={busy !== null} say={`${UPDATE_CARD}, ${cardName(how.card)}`} onPress={onCard} />}
              </QuietBox>
              {/* One tick (Kd, 43g): with the gym's agreement, its sentence agrees to both, and ticks both; another card or
                  other amounts take it away, as does a change to what is signed. */}
              <Tick
                testID="buy-card-tick"
                label={line.agreement === null ? how.words : agreeAndChargeWords(place.name, line.agreement.name, how.words)}
                ticked={cardAgreed && (line.agreement === null || agreed)}
                disabled={busy !== null}
                onPress={() => {
                  const now = !(cardAgreed && (line.agreement === null || agreed));
                  setCardAgreed(now);
                  if (line.agreement !== null) setAgreed(now);
                }}
              />
            </>
          )}
        </View>
      )}
      {over}
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  list: { paddingHorizontal: sizes.edge, gap: sizes.gap },
  section: { gap: 14 },
  shared: { paddingTop: 6 },
  alone: { gap: 14, alignItems: "flex-start" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  promoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  said: { gap: 6 },
  middle: { alignSelf: "center" },
  line: { gap: 18 },
  today: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colours.todayEdge,
    backgroundColor: colours.orangeFill,
  },
  amount: { fontFamily: fonts.bold, fontSize: 24, ...WHOLE_LETTERS },
  agreement: { gap: 8 },
  who: { gap: 8 },
  whoRow: { flexDirection: "row", gap: 8 },
  whoPill: { flex: 1, borderRadius: 14, paddingHorizontal: 8 },
  applied: { flex: 1, minHeight: sizes.press, justifyContent: "center", paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.field },
  centre: { textAlign: "center" },
  what: { gap: 8 },
  whatRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  result: { gap: 12 },
  resultButtons: { gap: 4, alignItems: "center", alignSelf: "stretch" },
});
