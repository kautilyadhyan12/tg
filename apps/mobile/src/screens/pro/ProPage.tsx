// KWAZO Pro (ROADMAP Stage 5 21e-ii; Kd's drawing of 2026-12-13, reviews/21e-ii-drawing): what it gives, Monthly and
// Yearly with nothing picked until one is tapped, Continue through the store's own box (Google Play's, or the App Store's
// on an iPhone, 41l), and Restore purchases, all on
// one screen under Settings' own picture. Once the store says paid, the server is asked to read the person's plan
// itself (`POST /v1/subscription/check`); only its answer says "You have KWAZO Pro".
import { subscriptionCheckSchema, type SubscriptionView } from "@app/shared";
import { useContext, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { Card } from "../../look/Card";
import { colours, sizes } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { usePurchaseStore, type Interval, type PricesAnswer, type PurchaseStore, type StorePrice } from "../../purchases/port";
import { askStoreId } from "../../purchases/storeId";
import { PRO, PRO_GIVES, continueLabel, haveLine, proStoreWords, renewsLine, savingPercent, sellerOfPhone, subscriptionLines } from "../../purchases/words";
import { useSession } from "../../session/SessionProvider";
import { legalUrl, type LegalPage } from "../legalLinks";
import { CopyContext } from "../ThisCopy";

/** The picture's share of the screen, so the list, both prices and Continue fit under it on Kd's phone (432 × 960). */
export const PRO_PICTURE_SHARE = 0.2;

type Prices = { kind: "loading" } | PricesAnswer;
type Result = { kind: "pro"; view: SubscriptionView } | { kind: "received" } | { kind: "pending" } | null;
type Busy = "buy" | "restore" | "check" | null;

export const PRO_WORDS = {
  pick: "Pick Monthly or Yearly.",
  restore: "Restore purchases",
  loading: "Loading prices…",
  none: "Not available on this phone yet.",
  offline: "You’re offline. Connect and try again.",
  failed: "Couldn’t load the prices. Try again.",
  tryAgain: "Try again",
  buyFailed: "The purchase didn’t go through. Try again.",
  notAllowed: "Purchases aren’t allowed on this phone.",
  restoreFailed: "Couldn’t restore your purchases. Try again.",
  pageFailed: "Couldn’t open the page. Try again.",
  haveTitle: "You have KWAZO Pro",
  receivedTitle: "Payment received",
  testTitle: "Test purchase",
  testText: "This was RevenueCat's Test Store, which sells for nothing. KWAZO Pro is not given for it.",
  checkAgain: "Check again",
  pendingTitle: "Payment pending",
} as const;

export function ProPage({
  open,
  view,
  onClose,
  onChanged,
  waiting,
  onWaiting,
}: {
  open: boolean;
  view: SubscriptionView | null;
  onClose: () => void;
  onChanged: (view: SubscriptionView) => void;
  /** Paid, and the server does not hold it yet: said on the page and in Settings, with Check again, until it does. */
  waiting: boolean;
  onWaiting: (waiting: boolean) => void;
}) {
  const store = usePurchaseStore();
  // The words that name the store: this phone's own where nothing is sold here.
  const storeWords = proStoreWords(store?.seller ?? sellerOfPhone(Platform.OS));
  const { session, state } = useSession();
  const webUrl = useContext(CopyContext).extra?.webUrl;
  const userId = state.kind === "in" ? state.user.id : null;
  const own = view?.own ?? null;
  /** Who is selling, to whom: null where nothing is sold here (a plan already held, no store, nobody signed in). */
  const seller = own === null && store !== null && userId !== null ? { store, userId } : null;
  const sellingStore = seller?.store ?? null;
  const sellingTo = seller?.userId ?? null;
  const [prices, setPrices] = useState<Prices>({ kind: "loading" });
  const [picked, setPicked] = useState<Interval | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [tries, setTries] = useState(0);
  const opened = useRef(0);

  // Each opening starts with nothing picked, and asks the store for its prices in the person's own money.
  useEffect(() => {
    if (!open) return;
    setPicked(null);
    setBusy(null);
    setSaid(null);
    setResult(null);
  }, [open]);
  useEffect(() => {
    if (!open || sellingStore === null || sellingTo === null) return;
    const mine = ++opened.current;
    setPrices({ kind: "loading" });
    void (async () => {
      const ready = await sellingStore.prepare(sellingTo, () => askStoreId(session, sellingTo));
      const answer: PricesAnswer = ready ? await sellingStore.prices(sellingTo) : { kind: "offline" };
      if (opened.current === mine) setPrices(answer);
    })();
    return () => {
      opened.current += 1;
    };
  }, [open, sellingStore, sellingTo, session, tries]);

  /** The server reads the person's plan at RevenueCat itself; only its answer says they have KWAZO Pro. */
  const check = async (): Promise<SubscriptionView | null> => {
    const answer = await session.signedIn({ method: "POST", path: "/v1/subscription/check" }, subscriptionCheckSchema);
    if (answer.kind !== "ok") return null;
    onChanged(answer.data.view);
    if (answer.data.view.own === null) return null;
    onWaiting(false);
    return answer.data.view;
  };

  const buy = async (now: PurchaseStore, id: string, price: StorePrice) => {
    if (busy !== null) return;
    setBusy("buy");
    setSaid(null);
    const bought = await now.buy(id, price.interval);
    if (bought.kind === "bought") {
      const pro = await check();
      if (pro === null) onWaiting(true);
      setResult(pro === null ? { kind: "received" } : { kind: "pro", view: pro });
    } else if (bought.kind === "pending") setResult({ kind: "pending" });
    else if (bought.kind === "already") setSaid(storeWords.already);
    else if (bought.kind === "not_allowed") setSaid(PRO_WORDS.notAllowed);
    else if (bought.kind === "offline") setSaid(PRO_WORDS.offline);
    else if (bought.kind === "failed") setSaid(PRO_WORDS.buyFailed);
    setBusy(null);
  };

  const restore = async (now: PurchaseStore, id: string) => {
    if (busy !== null) return;
    setBusy("restore");
    setSaid(null);
    const restored = await now.restore(id);
    if (restored.kind === "restored") {
      const pro = await check();
      if (pro === null) setSaid(storeWords.restoredNone);
      else setResult({ kind: "pro", view: pro });
    } else setSaid(restored.kind === "offline" ? PRO_WORDS.offline : PRO_WORDS.restoreFailed);
    setBusy(null);
  };

  const checkAgain = async () => {
    if (busy !== null) return;
    setBusy("check");
    const pro = await check();
    if (pro !== null) setResult({ kind: "pro", view: pro });
    setBusy(null);
  };

  const openPage = (page: LegalPage) => {
    const url = legalUrl(webUrl, page);
    setSaid(null);
    if (url === null) setSaid(PRO_WORDS.pageFailed);
    else void Linking.openURL(url).catch(() => { setSaid(PRO_WORDS.pageFailed); });
  };

  const chosen = prices.kind === "ok" && picked !== null ? (picked === "year" ? prices.yearly : prices.monthly) : null;
  const manage = own === null ? null : subscriptionLines({ own, businesses: [] }).action;

  // Paid and not yet held, once its box is closed: the page says it where Continue was, with Check again.
  const afterBox = waiting && result === null;
  // The foot: the one main button, Restore purchases beside it, and what a press did, in that same place.
  const foot =
    own !== null ? (
      manage !== null && manage.kind === "manage" ? (
        <Button label={manage.label} kind="soft" icon="shareUp" wide onPress={() => void Linking.openURL(manage.url).catch(() => undefined)} />
      ) : undefined
    ) : seller === null ? undefined : (
      <View style={styles.foot}>
        {afterBox && said === null ? (
          <Txt kind="small" colour={seller.store.test ? "textSoft" : "goodText"} style={styles.centre}>
            {seller.store.test ? PRO_WORDS.testText : storeWords.receivedText}
          </Txt>
        ) : said !== null ? (
          <Txt kind="small" colour="badText" style={styles.centre}>
            {said}
          </Txt>
        ) : chosen === null && prices.kind === "ok" ? (
          <Txt kind="small" style={styles.centre}>
            {PRO_WORDS.pick}
          </Txt>
        ) : null}
        {afterBox ? (
          <Button label={PRO_WORDS.checkAgain} wide busy={busy === "check"} disabled={busy !== null && busy !== "check"} onPress={() => void checkAgain()} />
        ) : (
        <Button
          label={chosen === null ? "Continue" : continueLabel(chosen)}
          kind={chosen === null ? "plain" : "main"}
          wide
          disabled={chosen === null || (busy !== null && busy !== "buy")}
          busy={busy === "buy"}
          onPress={() => {
            if (chosen !== null) void buy(seller.store, seller.userId, chosen);
          }}
        />
        )}
        <Button
          label={PRO_WORDS.restore}
          kind="link"
          busy={busy === "restore"}
          disabled={busy !== null && busy !== "restore"}
          style={styles.middle}
          onPress={() => void restore(seller.store, seller.userId)}
        />
      </View>
    );

  return (
    <CoverPage open={open} title={PRO} whole="fitnessflow" wholeMost={PRO_PICTURE_SHARE} titleOnPicture={false} fade="light" onClose={onClose} {...(foot === undefined ? {} : { foot })}>
      {!open ? null : (
        <View testID="pro-page" style={styles.body}>
          {/* Under the picture, on the page's own ground (Kd: the word over the light picture was not visible). */}
          <Txt kind="h1">{PRO}</Txt>
          {own !== null ? <Have own={own} /> : null}
          <Card glass style={styles.gives}>
            {PRO_GIVES.map((give) => (
              <View key={give.words} accessible accessibilityLabel={give.words} style={styles.give}>
                <Icon name={give.icon} size={20} colour="orange" />
                <View style={styles.grow}>
                  <Txt kind="strong">{give.lead}</Txt>
                  {give.rest === null ? null : <Txt kind="small">{give.rest}</Txt>}
                </View>
              </View>
            ))}
          </Card>
          {own !== null ? null : seller === null ? (
            <Txt kind="small" style={styles.centre}>
              {PRO_WORDS.none}
            </Txt>
          ) : (
            <Choices
              prices={prices}
              picked={picked}
              storeName={seller.store.name}
              onPick={(interval) => {
                setPicked(interval);
                setSaid(null);
              }}
              onAgain={() => {
                setTries((n) => n + 1);
              }}
              onPage={openPage}
            />
          )}
          <Sheet
            open={result !== null}
            place="middle"
            title={result?.kind === "pro" ? PRO_WORDS.haveTitle : result?.kind === "pending" ? PRO_WORDS.pendingTitle : store?.test === true ? PRO_WORDS.testTitle : PRO_WORDS.receivedTitle}
            onClose={() => {
              setResult(null);
            }}
          >
            <ResultBox
              result={result}
              receivedText={store?.test === true ? PRO_WORDS.testText : storeWords.receivedText}
              pendingText={storeWords.pendingText}
              busy={busy === "check"}
              onDone={() => {
                setResult(null);
                onClose();
              }}
              onCheckAgain={() => void checkAgain()}
              onClose={() => {
                setResult(null);
              }}
            />
          </Sheet>
        </View>
      )}
    </CoverPage>
  );
}

function Have({ own }: { own: NonNullable<SubscriptionView["own"]> }) {
  const lines = subscriptionLines({ own, businesses: [] });
  return (
    <View testID="pro-have" style={styles.have}>
      <View style={styles.haveHead}>
        <Icon name="crown" size={20} colour="orangeLight" />
        <Txt kind="strong">{PRO_WORDS.haveTitle}</Txt>
      </View>
      <Txt kind="small">{haveLine(own)}</Txt>
      {lines.problem === null ? null : (
        <Txt kind="small" colour="badText">
          {lines.problem}
        </Txt>
      )}
    </View>
  );
}

function Choices({
  prices,
  picked,
  storeName,
  onPick,
  onAgain,
  onPage,
}: {
  prices: Prices;
  picked: Interval | null;
  storeName: string;
  onPick: (interval: Interval) => void;
  onAgain: () => void;
  onPage: (page: LegalPage) => void;
}) {
  if (prices.kind === "loading") {
    return (
      <Txt kind="small" style={styles.centre}>
        {PRO_WORDS.loading}
      </Txt>
    );
  }
  if (prices.kind !== "ok") {
    return (
      <View style={styles.problem}>
        <Txt kind="small" colour={prices.kind === "none" ? "textSoft" : "badText"} style={styles.centre}>
          {prices.kind === "none" ? PRO_WORDS.none : prices.kind === "offline" ? PRO_WORDS.offline : PRO_WORDS.failed}
        </Txt>
        {prices.kind === "none" ? null : <Button label={PRO_WORDS.tryAgain} kind="link" style={styles.middle} onPress={onAgain} />}
      </View>
    );
  }
  const saving = savingPercent(prices.monthly.price, prices.yearly.price);
  return (
    <>
      <View style={styles.choices} accessibilityRole="radiogroup">
        <Choice
          name="Monthly"
          price={prices.monthly.priceText}
          per="a month"
          picked={picked === "month"}
          onPress={() => {
            onPick("month");
          }}
        />
        <Choice
          name="Yearly"
          price={prices.yearly.priceText}
          per={prices.yearly.perMonthText === null ? "a year" : `a year · ${prices.yearly.perMonthText} a month`}
          picked={picked === "year"}
          badge={saving === null ? null : `SAVE ${String(saving)}%`}
          onPress={() => {
            onPick("year");
          }}
        />
      </View>
      <Txt kind="small">
        {renewsLine(storeName)}{" "}
        <Txt kind="small" colour="orange" onPress={() => { onPage("terms"); }}>
          Terms of Use
        </Txt>
        {" · "}
        <Txt kind="small" colour="orange" onPress={() => { onPage("privacy"); }}>
          Privacy Policy
        </Txt>
      </Txt>
    </>
  );
}

function Choice({ name, price, per, picked, badge = null, onPress }: { name: string; price: string; per: string; picked: boolean; badge?: string | null; onPress: () => void }) {
  return (
    <Pressable
      testID={`pro-choice-${name.toLowerCase()}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={`${name}, ${price} ${per}`}
      onPress={onPress}
      style={[styles.choice, picked ? styles.choicePicked : null]}
    >
      {badge === null ? null : (
        <View style={styles.badge}>
          <Txt kind="tiny" colour="onBar" style={styles.badgeWords}>
            {badge}
          </Txt>
        </View>
      )}
      <View style={[styles.mark, picked ? styles.markPicked : null]}>{picked ? <Icon name="check" size={14} colour="onOrange" /> : null}</View>
      <Txt kind="strong" colour={picked ? "orangeLight" : "text"}>
        {name}
      </Txt>
      <Txt kind="big">{price}</Txt>
      <Txt kind="small">{per}</Txt>
    </Pressable>
  );
}

function ResultBox({
  result,
  receivedText,
  pendingText,
  busy,
  onDone,
  onCheckAgain,
  onClose,
}: {
  result: Result;
  receivedText: string;
  pendingText: string;
  busy: boolean;
  onDone: () => void;
  onCheckAgain: () => void;
  onClose: () => void;
}) {
  if (result === null) return null;
  if (result.kind === "pro") {
    const own = result.view.own;
    return (
      <View style={styles.result}>
        <View style={styles.tick}>
          <Icon name="check" size={30} colour="goodText" />
        </View>
        {own === null ? null : <Txt style={styles.centre}>{haveLine(own)}</Txt>}
        <Button label="Done" wide onPress={onDone} />
      </View>
    );
  }
  if (result.kind === "pending") {
    return (
      <View style={styles.result}>
        <Txt style={styles.centre}>{pendingText}</Txt>
        <Button label="OK" wide onPress={onClose} />
      </View>
    );
  }
  return (
    <View testID="pro-received" style={styles.result}>
      <Txt style={styles.centre}>{receivedText}</Txt>
      <Button label={PRO_WORDS.checkAgain} wide busy={busy} onPress={onCheckAgain} />
      <Button label="Close" kind="quiet" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  // Kd, at the drawing: "keep some gap for the feature list where users see what they get".
  gives: { gap: 6, paddingVertical: 8 },
  give: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 38 },
  grow: { flex: 1 },
  choices: { flexDirection: "row", gap: 10, marginTop: 6 },
  choice: {
    flex: 1,
    minHeight: 96,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 2,
    borderRadius: sizes.boxRadius,
    borderWidth: 1.5,
    borderColor: colours.lineStrong,
    backgroundColor: colours.overPicture,
  },
  choicePicked: { borderColor: colours.orange, backgroundColor: colours.orangeFill },
  mark: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 22,
    height: 22,
    borderRadius: sizes.round,
    borderWidth: 1.5,
    borderColor: colours.grab,
    alignItems: "center",
    justifyContent: "center",
  },
  markPicked: { borderColor: colours.orange, backgroundColor: colours.orange },
  badge: { position: "absolute", top: -10, right: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: sizes.round, backgroundColor: colours.gold, zIndex: 1 },
  badgeWords: { letterSpacing: 0.6 },
  have: { gap: 4, padding: 14, borderRadius: sizes.boxRadius, borderWidth: 1.5, borderColor: colours.orange, backgroundColor: colours.orangeFill },
  haveHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  problem: { gap: 4, alignItems: "center" },
  foot: { gap: 6 },
  centre: { textAlign: "center" },
  middle: { alignSelf: "center" },
  result: { gap: 12, alignItems: "stretch" },
  tick: { alignSelf: "center", width: 64, height: 64, borderRadius: sizes.round, alignItems: "center", justifyContent: "center", backgroundColor: colours.goodFill, borderWidth: 1, borderColor: colours.goodLine },
});
