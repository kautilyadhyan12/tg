import type { ScanPacksView } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { pictures } from "../../look/pictures";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { usePurchaseStore, type PackPriceAnswer } from "../../purchases/port";
import { askStoreId } from "../../purchases/storeId";
import { packStoreWords, sellerName, sellerOfPhone } from "../../purchases/words";
import { useSession } from "../../session/SessionProvider";
import { PACK_WORDS, addedWords, afterOwnWords, buyWords, mostADayWords, packTitle, readPacksAfterPaying, throughWords, wholePrice, type PackWaiting } from "./scanPack";

// The box that sells extra photo scans (ROADMAP Stage 5 21i-ii; Kd's drawing of 2026-12-15, rulings/2026-12-15-21i-ii.md),
// opened from the camera's "Get 150 more photo scans" or its shutter once the day's scans are used. The store takes the
// payment (Google Play, or the App Store on an iPhone, 41l); the server asks RevenueCat itself (`POST /v1/subscription/check`) and only its count of extra scans says they were
// added. The phone's word that it bought is never believed, and nothing is bought, or shown, for anybody but the person
// signed in when it was pressed.

type Stage = { kind: "offer" } | { kind: "added"; left: number } | { kind: "received" } | { kind: "pending" } | { kind: "test" };
type Price = { kind: "loading" } | PackPriceAnswer;

interface ScanPackBoxProps {
  open: boolean;
  /** The person's own scans a day, as the server says; null while not known. */
  ownADay: number | null;
  /** A member of a business on its free trial (4a-i): the trial's own scans, used before the extra ones. */
  trialScans?: number | null;
  mostADay: number;
  /** What the server says is on sale; null while not read, when the box opens only on a payment on its way. */
  onSale: ScanPacksView["onSale"] | null;
  /** The extra scans the person has now: a purchase is told by the server's count growing past it. */
  before: number;
  /** A payment of this person's on its way: the box opens on it, with Check again, never on a second Buy (round one, H1). */
  waiting: PackWaiting | null;
  onClose: () => void;
  /** The server's count, read after paying: the camera's line is drawn from it. */
  onChanged: (view: ScanPacksView) => void;
  onWaiting: (waiting: PackWaiting | null) => void;
  /** The store's own price, read for this person: the camera's button says it too (round one, L3). */
  onPrice: (priceText: string) => void;
  /** The store sells this person nothing: the camera stops offering it (round one, L2). */
  onUnsold: () => void;
}

export function ScanPackBox({ open, ownADay, trialScans = null, mostADay, onSale, before, waiting, onClose, onChanged, onWaiting, onPrice, onUnsold }: ScanPackBoxProps) {
  const store = usePurchaseStore();
  // The words that name the store: this phone's own where nothing is sold here.
  const seller = store?.seller ?? sellerOfPhone(Platform.OS);
  const storeWords = packStoreWords(seller);
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [stage, setStage] = useState<Stage>({ kind: "offer" });
  const [price, setPrice] = useState<Price>({ kind: "loading" });
  const [busy, setBusy] = useState<"buy" | "check" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  // The count the purchase is measured against, taken when Buy is pressed, and when it was paid: Check again never
  // makes a payment newer than it is, so the camera's wait still ends when it should (PACK_WAIT_MS).
  const from = useRef(before);
  const paidAt = useRef(0);
  const opened = useRef(0);
  // The camera's own callbacks, the newest of them, for an answer the store gives later.
  const tell = useRef({ onPrice, onUnsold });
  tell.current = { onPrice, onUnsold };

  // Each opening starts on the offer, or on the payment still on its way, measured against the count before it.
  const waitingOnOpen = useRef(waiting);
  waitingOnOpen.current = waiting;
  useEffect(() => {
    if (!open) return;
    const paid = waitingOnOpen.current;
    if (paid !== null) {
      from.current = paid.before;
      paidAt.current = paid.at;
    }
    setStage(paid === null ? { kind: "offer" } : { kind: paid.kind });
    setBusy(null);
    setSaid(null);
  }, [open]);
  // Each opening asks the store for the price in the person's own money; RevenueCat is started for them here, by their
  // store id, and not before (21e-ii's rule: only for a person who opened something it sells).
  const productId = onSale?.productId ?? null;
  useEffect(() => {
    if (!open || store === null || me === null || productId === null) return;
    const mine = ++opened.current;
    setPrice({ kind: "loading" });
    void (async () => {
      const ready = await store.prepare(me, () => askStoreId(session, me));
      const answer: PackPriceAnswer = ready ? await store.packPrice(me, productId) : { kind: "offline" };
      if (opened.current !== mine) return;
      setPrice(answer);
      if (answer.kind === "ok") tell.current.onPrice(answer.priceText);
      if (answer.kind === "none") tell.current.onUnsold();
    })();
    return () => {
      opened.current += 1;
    };
  }, [open, store, session, me, productId, tries]);

  /** Still the person who pressed: otherwise nothing more is done or shown, and the box closes. */
  const stillMe = (id: string): boolean => {
    const now = session.state();
    if (now.kind === "in" && now.user.id === id) return true;
    onClose();
    return false;
  };

  /** The server's count after paying: grown, the scans are the person's; not grown, it is said, never guessed. */
  const confirm = async (id: string, paid: "received" | "pending"): Promise<"added" | "waiting" | "gone"> => {
    const view = await readPacksAfterPaying(session, id);
    if (!stillMe(id)) return "gone";
    if (view !== null) onChanged(view);
    if (view !== null && view.left > from.current) {
      onWaiting(null);
      setStage({ kind: "added", left: view.left });
      return "added";
    }
    if (store?.test === true) {
      setStage({ kind: "test" });
      return "added";
    }
    onWaiting({ userId: id, kind: paid, before: from.current, at: paidAt.current });
    setStage({ kind: paid });
    return "waiting";
  };

  const buy = async () => {
    if (busy !== null || store === null || me === null) return;
    const id = me;
    setBusy("buy");
    setSaid(null);
    from.current = before;
    const bought = await store.buyPack(id);
    if (!stillMe(id)) return;
    paidAt.current = Date.now();
    if (bought.kind === "bought") await confirm(id, "received");
    else if (bought.kind === "pending") await confirm(id, "pending");
    else if (bought.kind === "already") setSaid(storeWords.finishing);
    else if (bought.kind === "not_allowed") setSaid(PACK_WORDS.notAllowed);
    else if (bought.kind === "offline") setSaid(PACK_WORDS.offline);
    else if (bought.kind === "failed") setSaid(PACK_WORDS.buyFailed);
    setBusy(null);
  };

  const checkAgain = async () => {
    if (busy !== null || me === null || (stage.kind !== "received" && stage.kind !== "pending")) return;
    const id = me;
    const was = stage.kind;
    setBusy("check");
    setSaid(null);
    const after = await confirm(id, was);
    if (after === "waiting") setSaid(PACK_WORDS.notYet);
    setBusy(null);
  };

  const title =
    stage.kind === "added" ? PACK_WORDS.addedTitle : stage.kind === "received" ? PACK_WORDS.receivedTitle : stage.kind === "pending" ? PACK_WORDS.pendingTitle : stage.kind === "test" ? PACK_WORDS.testTitle : onSale === null ? "Extra photo scans" : packTitle(onSale.scans);
  const shownPrice = price.kind === "ok" ? wholePrice(price.priceText) : null;
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {stage.kind === "offer" ? (
        <View style={styles.body} testID="scan-pack-offer">
          <View style={styles.offer}>
            <View style={styles.offerWords}>
              <View style={styles.price}>
                <Txt kind="hero">{shownPrice ?? " "}</Txt>
                {shownPrice === null ? null : <Txt kind="body">{PACK_WORDS.paidOnce}</Txt>}
              </View>
              <Give icon="camera" words={afterOwnWords(ownADay, trialScans)} />
              <Give icon="infinity" words={PACK_WORDS.noExpiry} />
              <Give icon="calendar" words={mostADayWords(mostADay)} />
            </View>
            <Image source={pictures.foodfloat} resizeMode="contain" accessible={false} style={styles.picture} />
          </View>
          {price.kind === "ok" ? (
            <>
              <Button label={buyWords(wholePrice(price.priceText))} wide raised busy={busy === "buy"} onPress={() => void buy()} />
              {said === null ? null : (
                <Txt kind="body" colour="badText" style={styles.centre}>
                  {said}
                </Txt>
              )}
              <Button label={PACK_WORDS.notNow} kind="link" onPress={onClose} style={styles.middle} />
              <Txt kind="body" style={styles.centre}>
                {throughWords(store?.name ?? sellerName(seller))}
              </Txt>
            </>
          ) : price.kind === "loading" ? (
            <Txt kind="body" style={styles.centre}>
              {PACK_WORDS.loading}
            </Txt>
          ) : (
            <>
              <Txt kind="body" style={styles.centre}>
                {price.kind === "none" ? storeWords.none : price.kind === "offline" ? PACK_WORDS.offline : PACK_WORDS.priceFailed}
              </Txt>
              {price.kind === "none" ? (
                <Button label="Close" wide onPress={onClose} />
              ) : (
                <Button label={PACK_WORDS.tryAgain} wide onPress={() => { setTries((n) => n + 1); }} />
              )}
            </>
          )}
        </View>
      ) : stage.kind === "added" ? (
        <View style={styles.result} testID="scan-pack-added">
          <View style={styles.tick}>
            <Icon name="check" size={30} colour="goodText" />
          </View>
          <Txt style={styles.centre}>{addedWords(stage.left)}</Txt>
          <Button label={PACK_WORDS.scanMeal} wide raised onPress={onClose} />
        </View>
      ) : stage.kind === "test" ? (
        <View style={styles.result} testID="scan-pack-test">
          <Txt style={styles.centre}>{PACK_WORDS.testText}</Txt>
          <Button label="Close" wide onPress={onClose} />
        </View>
      ) : (
        <View style={styles.result} testID="scan-pack-waiting">
          <Txt style={styles.centre}>{stage.kind === "pending" ? storeWords.pendingText : storeWords.receivedText}</Txt>
          {said === null ? null : (
            <Txt kind="body" style={styles.centre}>
              {said}
            </Txt>
          )}
          <Button label={PACK_WORDS.checkAgain} wide busy={busy === "check"} onPress={() => void checkAgain()} />
          <Button label="Close" kind="quiet" onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

function Give({ icon, words }: { icon: IconName; words: string }) {
  return (
    <View style={styles.give}>
      <Icon name={icon} size={20} colour="orange" />
      <Txt kind="strong" style={styles.grow}>
        {words}
      </Txt>
    </View>
  );
}

/** The bowl beside the price, as drawn: a fixed size, as a picture in React Native needs its own. */
const PICTURE = { width: 112, height: 163 };

const styles = StyleSheet.create({
  body: { gap: 12 },
  offer: { flexDirection: "row", alignItems: "center", gap: 8 },
  offerWords: { flex: 1, gap: 10 },
  price: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  give: { flexDirection: "row", alignItems: "center", gap: 10 },
  grow: { flex: 1 },
  picture: { width: PICTURE.width, height: PICTURE.height },
  centre: { textAlign: "center" },
  middle: { alignSelf: "center" },
  result: { gap: 12, alignItems: "stretch" },
  tick: {
    alignSelf: "center",
    width: 64,
    height: 64,
    borderRadius: sizes.round,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.goodFill,
    borderWidth: 1,
    borderColor: colours.goodLine,
  },
});
