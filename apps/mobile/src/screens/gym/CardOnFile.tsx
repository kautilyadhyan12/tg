import { StyleSheet, View } from "react-native";
import { cardName, type MyCardView } from "@app/shared";
import { BankCard, NoBankCard } from "../../look/BankCard";
import { Button } from "../../look/Button";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { SaidBand } from "./PayPart";
import { CARD_BY_SQUARE, NO_CARD, REMOVE_CARD, cardBox } from "./cardView";

// Card on file, the page My membership's Card line opens (ROADMAP Stage 5 item 20d; its look 44b): the card the business
// charges, drawn as a card, with Update card; or an empty outline with Add card; or who pays for them. What was just saved or
// removed is said in a band under it (`said`). Remove card (20e) is words under Update card while nothing can be charged to the
// card; otherwise a line says why it stays.

export function CardOnFile({ view, said, off, onAdd, onRemove }: { view: MyCardView; said: string | null; off: string | null; onAdd: () => void; onRemove: () => void }) {
  const box = cardBox(view, said !== null);
  // Opened from the place's card request (20l) where it takes no cards in the app now: the line says so. "No card on file"
  // only where there is none: one saved with an earlier Square account is not that.
  if (box === null)
    return (
      <View testID="card-not-here" style={styles.page}>
        {view.earlierCard === null ? <NoBankCard words={NO_CARD} /> : null}
        {off === null ? null : <Txt colour="text">{off}</Txt>}
      </View>
    );
  if (box.kind === "paid_by")
    return (
      <View testID="card-on-file" style={styles.page}>
        <Txt colour="text">{box.line}</Txt>
      </View>
    );
  const main = box.kind === "card" ? box.expired : true;
  return (
    <View testID="card-on-file" style={styles.page}>
      {box.kind === "card" ? <BankCard brand={box.brand} last4={box.last4} expiry={box.expiry} expired={box.expired} say={box.name} /> : <NoBankCard words={NO_CARD} />}
      {said === null ? null : <SaidBand testID="card-said" tone="good" line={said} />}
      {box.line === null ? null : <Txt colour="text">{box.line}</Txt>}
      {box.kind === "card" ? <BySquare /> : null}
      {box.button === null ? null : <Button label={box.button} kind={main ? "main" : "plain"} wide middle say={box.kind === "card" && view.card !== null ? `${box.button}, ${cardName(view.card)}` : box.button} onPress={onAdd} />}
      {box.kind === "card" && box.remove ? <Button label={REMOVE_CARD} kind="dangerLink" onPress={onRemove} style={styles.remove} /> : null}
    </View>
  );
}

/** Who keeps the card: said under the card, and on Add card. */
export function BySquare() {
  return (
    <View testID="card-by-square" style={styles.bySquare}>
      <Icon name="lock" size={14} colour="textSoft" />
      <Txt kind="small" colour="textSoft" style={styles.grow}>
        {CARD_BY_SQUARE}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  grow: { flex: 1 },
  remove: { alignSelf: "center" },
  bySquare: { flexDirection: "row", alignItems: "center", gap: 6 },
});
