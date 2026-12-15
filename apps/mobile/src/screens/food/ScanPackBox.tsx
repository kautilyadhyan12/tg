import { scanPacksViewSchema, subscriptionCheckSchema, type ScanPacksView } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { pictures } from "../../look/pictures";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { usePurchaseStore, type PackPriceAnswer } from "../../purchases/port";
import { useSession } from "../../session/SessionProvider";
import type { Session } from "../../session/session";
import { PACK_WORDS, addedWords, afterOwnWords, buyWords, mostADayWords, throughWords, wholePrice } from "./scanPack";

// The box that sells 100 extra photo scans (ROADMAP Stage 5 21i-ii; Kd's drawing of 2026-12-15, rulings/2026-12-15-21i-ii.md),
// opened from the camera's "Get 100 more photo scans" or its shutter once the day's scans are used. Google Play takes the
// payment; the server asks RevenueCat itself (`POST /v1/subscription/check`) and only its count of extra scans says they were
// added. The phone's word that it bought is never believed, and nothing is bought, or shown, for anybody but the person
// signed in when it was pressed.

/** Paid, and the server's count has not grown yet: said on the camera, with Check again, until it has. `before` is the
 *  count of extra scans before the purchase. Kept by the scanner, for the person who paid alone. */
export interface PackWaiting {
  userId: string;
  kind: "received" | "pending";
  before: number;
}

/** Asks the server to read the person's purchases at RevenueCat, then reads their extra scans: null where either was not
 *  answered, or somebody else signed in meanwhile. */
export async function readPacksAfterPaying(session: Session, userId: string): Promise<ScanPacksView | null> {
  await session.signedIn({ method: "POST", path: "/v1/subscription/check" }, subscriptionCheckSchema);
  const answer = await session.signedIn({ method: "GET", path: "/v1/nutrition/scan-packs" }, scanPacksViewSchema);
  const now = session.state();
  if (now.kind !== "in" || now.user.id !== userId) return null;
  return answer.kind === "ok" ? answer.data : null;
}

type Stage = { kind: "offer" } | { kind: "added"; left: number } | { kind: "received" } | { kind: "pending" } | { kind: "test" };
type Price = { kind: "loading" } | PackPriceAnswer;

interface ScanPackBoxProps {
  open: boolean;
  /** The person's own scans a day, as the server says; null while not known. */
  ownADay: number | null;
  mostADay: number;
  /** The extra scans the person has now: a purchase is told by the server's count growing past it. */
  before: number;
  onClose: () => void;
  /** The server's count, read after paying: the camera's line is drawn from it. */
  onChanged: (view: ScanPacksView) => void;
  onWaiting: (waiting: PackWaiting | null) => void;
}

export function ScanPackBox({ open, ownADay, mostADay, before, onClose, onChanged, onWaiting }: ScanPackBoxProps) {
  const store = usePurchaseStore();
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [stage, setStage] = useState<Stage>({ kind: "offer" });
  const [price, setPrice] = useState<Price>({ kind: "loading" });
  const [busy, setBusy] = useState<"buy" | "check" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  // The count the purchase is measured against, taken when Buy is pressed.
  const from = useRef(before);
  const opened = useRef(0);

  useEffect(() => {
    if (!open) return;
    setStage({ kind: "offer" });
    setBusy(null);
    setSaid(null);
  }, [open]);
  // Each opening asks the store for the price in the person's own money; RevenueCat is started for them here, by their
  // own id, and not before (21e-ii's rule: only for a person who opened something it sells).
  useEffect(() => {
    if (!open || store === null || me === null) return;
    const mine = ++opened.current;
    setPrice({ kind: "loading" });
    void (async () => {
      const ready = await store.prepare(me);
      const answer: PackPriceAnswer = ready ? await store.packPrice(me) : { kind: "offline" };
      if (opened.current === mine) setPrice(answer);
    })();
    return () => {
      opened.current += 1;
    };
  }, [open, store, me, tries]);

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
    onWaiting({ userId: id, kind: paid, before: from.current });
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
    if (bought.kind === "bought") await confirm(id, "received");
    else if (bought.kind === "pending") await confirm(id, "pending");
    else if (bought.kind === "already") setSaid(PACK_WORDS.finishing);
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
    stage.kind === "added" ? PACK_WORDS.addedTitle : stage.kind === "received" ? PACK_WORDS.receivedTitle : stage.kind === "pending" ? PACK_WORDS.pendingTitle : stage.kind === "test" ? PACK_WORDS.testTitle : PACK_WORDS.title;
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
              <Give icon="camera" words={afterOwnWords(ownADay)} />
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
                {throughWords(store?.name ?? "Google Play")}
              </Txt>
            </>
          ) : price.kind === "loading" ? (
            <Txt kind="body" style={styles.centre}>
              {PACK_WORDS.loading}
            </Txt>
          ) : (
            <>
              <Txt kind="body" style={styles.centre}>
                {price.kind === "none" ? PACK_WORDS.none : price.kind === "offline" ? PACK_WORDS.offline : PACK_WORDS.priceFailed}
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
          <Txt style={styles.centre}>{stage.kind === "pending" ? PACK_WORDS.pendingText : PACK_WORDS.receivedText}</Txt>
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
