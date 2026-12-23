import { useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { formatMinor, type ForSaleLine } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, objects } from "../../look/colours";
import { InItsLight, OnShelf, type Thing } from "../../look/ForSale";
import { Icon } from "../../look/Icon";
import { pictures } from "../../look/pictures";
import { StandLight } from "../../look/Shelves";
import { fonts, Txt } from "../../look/Txt";
import { BUY, NOT_FOR_SALE_IN_APP, buySay, lineSummary, sellsHere, todayLine } from "./buyView";

// How Buy looks (44b, Kd's drawing of 2026-12-23): a shop's shelves, a thing alone in its light, the agreement with More, and
// the bag of a payment that went through. What is for sale, what it costs and what Pay sends are Buy's (`Buy.tsx`,
// `buyView.ts`); nothing is worked out here.

const DETAILS = "See details";

/** A thing for sale on its shelf: the object with its price, then its name, what it gives, and See details beside Buy. */
export function LineOnShelf({ item, thing, business, turn, canBuy, onOpen }: { item: ForSaleLine; thing: Thing; business: string; turn: number; canBuy: boolean; onOpen: () => void }) {
  const summary = lineSummary(item);
  const price = formatMinor(item.priceMinor, item.currency);
  // On an iPhone, a line Apple's rule keeps out of the app (41l-ii): its details read, and where Buy was, it says so.
  const sells = sellsHere(item);
  const today = sells ? todayLine(item) : null;
  return (
    <Pressable
      testID={`for-sale-${item.typeId}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${price}.${sells ? "" : ` ${NOT_FOR_SALE_IN_APP}`} ${DETAILS}`}
      onPress={onOpen}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
    >
      <OnShelf thing={thing} price={price} business={business} turn={turn}>
        <Txt style={styles.name}>{item.name}</Txt>
        <View style={styles.lines}>
          {item.includes.map((one) => (
            <Txt key={one} kind="small" colour="text">
              {one}
            </Txt>
          ))}
          <Txt kind="small">{summary.price}</Txt>
          {summary.until === null ? null : <Txt kind="small">{summary.until}</Txt>}
          {item.description === null || item.description.trim() === "" ? null : <Txt kind="small">{item.description}</Txt>}
          {today === null ? null : (
            <Txt kind="small" colour="orangeLight" style={styles.today}>
              {today}
            </Txt>
          )}
          {item.promoWords === null ? null : <Txt kind="small">{item.promoWords}</Txt>}
          {sells ? null : (
            <View testID={`not-for-sale-${item.typeId}`}>
              <Txt kind="small" colour="text">
                {NOT_FOR_SALE_IN_APP}
              </Txt>
            </View>
          )}
        </View>
        <View style={styles.acts}>
          <View style={styles.details}>
            <Txt kind="small" colour="orange" style={styles.detailsWords}>
              {DETAILS}
            </Txt>
            <Icon name="go" size={14} colour="orange" />
          </View>
          {sells && canBuy ? <Button label={BUY} compact say={buySay(item)} onPress={onOpen} /> : null}
        </View>
      </OnShelf>
    </Pressable>
  );
}

/** The thing alone at the top of its own page, its name and what it gives under it. */
export function LineInItsLight({ item, thing, business }: { item: ForSaleLine; thing: Thing; business: string }) {
  return (
    <InItsLight thing={thing} price={formatMinor(item.priceMinor, item.currency)} business={business}>
      <Txt kind="h2" style={styles.centre}>
        {item.name}
      </Txt>
      {item.includes.length === 0 ? null : (
        <Txt kind="small" colour="text" style={styles.centre}>
          {item.includes.join(" · ")}
        </Txt>
      )}
    </InItsLight>
  );
}

/** A heading of a line's page. */
export function PageHeading({ children }: { children: string }) {
  return <Txt kind="eyebrow">{children}</Txt>;
}

/** The agreement's own lines, a rule between them. */
export function FactRows({ facts, testID }: { facts: readonly { label: string; value: string }[]; testID: string }) {
  return (
    <View testID={testID}>
      {facts.map((fact, i) => (
        <View key={fact.label} style={[styles.fact, i === 0 ? null : styles.rule]}>
          <Txt kind="small" style={styles.factLabel}>
            {fact.label}
          </Txt>
          <Txt colour="text" style={styles.factValue}>
            {fact.value}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const MORE = "More";
/** What a screen reader calls it. */
export const MORE_SAY = "Read the whole agreement";
/** How many of the agreement's lines show before More. */
const FIRST_LINES = 4;

/** The gym's own words before its tick (Kd, 2026-12-23: "if they want can clik more"): the first four lines and More, which
 *  opens the rest where they are. The whole of it shows until the phone has drawn it and counted its lines, so words are never
 *  left out without a More to press. Other words, read again, are cut afresh. */
export function AgreementWords({ words }: { words: string }) {
  const [counted, setCounted] = useState<{ words: string; long: boolean } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const cut = counted !== null && counted.words === words && counted.long && opened !== words;
  return (
    <View testID="buy-agreement" style={styles.agreement}>
      <Txt
        colour="text"
        style={styles.words}
        {...(cut ? { numberOfLines: FIRST_LINES } : {})}
        onTextLayout={(event) => {
          // Counted once, while the whole of it is drawn: cut to four, it would count four.
          if (counted?.words !== words) setCounted({ words, long: event.nativeEvent.lines.length > FIRST_LINES });
        }}
      >
        {words}
      </Txt>
      {cut ? (
        <Button
          label={MORE}
          kind="link"
          small
          style={styles.more}
          say={MORE_SAY}
          onPress={() => {
            setOpened(words);
          }}
        />
      ) : null}
    </View>
  );
}

/** What was bought, in its bag: Kd's sticker in a warm light, at the top of the box that says it is paid. */
export function InTheBag() {
  return (
    <View testID="in-the-bag" style={styles.bag} pointerEvents="none">
      <Image source={pictures.topbuy} resizeMode="contain" accessible={false} style={styles.bagPicture} />
      <View style={styles.bagLight}>
        <StandLight round />
      </View>
    </View>
  );
}

/** A row of one thing at the left and what may be done about it at the right, in a quiet box. */
export function QuietBox({ testID, children }: { testID: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.quiet}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  name: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colours.text },
  lines: { gap: 2, paddingTop: 4 },
  today: { fontFamily: fonts.semibold, paddingTop: 2 },
  // On a narrow phone with the largest text the button goes under the words, never over them.
  acts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 8 },
  details: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 34 },
  detailsWords: { fontFamily: fonts.semibold },
  centre: { textAlign: "center" },
  fact: { flexDirection: "row", gap: 14, paddingVertical: 9 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  // The label and its value side by side, as the agreement lists them; each grows with the largest text.
  factLabel: { flex: 2 },
  factValue: { flex: 3 },
  agreement: { gap: 2, borderRadius: 16, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.field, paddingHorizontal: 15, paddingVertical: 13 },
  words: { lineHeight: 21 },
  // Level with the words over it: words alone keep a little room at their sides.
  more: { marginLeft: -5 },
  bag: { alignSelf: "stretch", alignItems: "center", marginTop: -16, marginHorizontal: -16, paddingTop: 14, paddingBottom: 36, marginBottom: -14, experimental_backgroundImage: objects.bagWall },
  bagPicture: { width: 170, height: 170 },
  bagLight: { position: "absolute", top: 0, bottom: 0, width: 260 },
  quiet: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.field, paddingHorizontal: 15, paddingVertical: 10 },
});
