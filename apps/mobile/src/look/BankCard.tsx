import { StyleSheet, View } from "react-native";
import { Pill } from "./Card";
import { colours, objects, shadows } from "./colours";
import { fonts, Txt, WHOLE_LETTERS } from "./Txt";

/** The card saved for payments, drawn as a bank card (44b): its brand, its last four numbers and when it ends, and nothing
 *  else; red at its edge once it has expired. */
export function BankCard({ brand, last4, expiry, expired, say }: { brand: string; last4: string; expiry: string; expired: boolean; say: string }) {
  return (
    <View testID="card-face" accessible accessibilityLabel={`${say}. ${expiry}`} style={[styles.card, expired ? styles.expired : null]}>
      <View style={styles.row}>
        <View style={styles.chip} />
        <Txt kind="h3" numberOfLines={1} style={styles.brand}>
          {brand}
        </Txt>
      </View>
      <Txt numberOfLines={1} fit style={styles.number}>
        {`••••  ••••  ••••  ${last4}`}
      </Txt>
      <View style={styles.row}>
        <Txt kind="small" colour={expired ? "badText" : "textSoft"}>
          {expiry}
        </Txt>
        {expired ? <Pill label="Expired" tone="bad" /> : null}
      </View>
    </View>
  );
}

/** Where a card would be: an empty outline, with what it says. */
export function NoBankCard({ words }: { words: string }) {
  return (
    <View testID="card-face" style={[styles.card, styles.none]}>
      <Txt kind="h3">{words}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 190,
    padding: 20,
    gap: 12,
    justifyContent: "space-between",
    borderRadius: 20,
    borderWidth: 1,
    // Said outright: Android keeps a dashed border once set, after No card on file turns into a card.
    borderStyle: "solid",
    borderColor: colours.memberEdge,
    backgroundColor: colours.box,
    experimental_backgroundImage: objects.bank,
    boxShadow: shadows.object,
    // A phone's card is a card on a tablet too, never a bar across it.
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
  },
  expired: { borderColor: colours.memberOverdueEdge },
  none: { borderStyle: "dashed", borderColor: colours.placeEdgeDashed, backgroundColor: "transparent", experimental_backgroundImage: [], boxShadow: [], alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  chip: { width: 44, height: 32, borderRadius: 7, experimental_backgroundImage: objects.chip },
  brand: { flex: 1, textAlign: "right" },
  number: { fontFamily: fonts.semibold, fontSize: 19, ...WHOLE_LETTERS, letterSpacing: 2, color: colours.text },
});
