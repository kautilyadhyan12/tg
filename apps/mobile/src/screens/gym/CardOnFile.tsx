import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import type { MyCardView } from "@app/shared";
import { Button } from "../../look/Button";
import { Card, Pill } from "../../look/Card";
import { colours } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { CARD_BY_SQUARE, CARD_TITLE, REMOVE_CARD, cardBox } from "./cardView";

// Card on file on My membership (ROADMAP Stage 5 item 20d): the card the gym charges, with Update card; or No card on
// file with Add card; or who pays for them. Nothing where the gym does not take cards in the app. What was just saved
// or removed is said in this box (`said`). Remove card (20e) is words under Update card while nothing can be charged
// to the card; otherwise a line says why it stays.

export function CardOnFile({
  view,
  said,
  onAdd,
  onRemove,
  onLayout,
}: {
  view: MyCardView;
  said: string | null;
  onAdd: () => void;
  onRemove: () => void;
  /** Where the box was drawn on the page (20l). */
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const box = cardBox(view, said !== null);
  if (box === null) return null;
  return (
    <View testID="card-place" style={styles.section} onLayout={onLayout}>
      <Txt kind="eyebrow" colour="textFaint">
        {CARD_TITLE}
      </Txt>
      <Card testID="card-on-file" style={styles.box}>
        {said === null ? null : (
          <View testID="card-said" style={styles.said}>
            <Icon name="check" size={14} colour="goodText" />
            <Txt kind="small" colour="goodText" style={styles.grow}>
              {said}
            </Txt>
          </View>
        )}
        {box.kind === "paid_by" ? (
          <Txt colour="text">{box.line}</Txt>
        ) : box.kind === "card" ? (
          <>
            <View style={styles.row}>
              <View testID="card-face" style={[styles.face, box.expired ? styles.faceBad : null]}>
                <Icon name="card" size={18} colour={box.expired ? "badText" : "textSoft"} />
              </View>
              <View style={styles.grow}>
                <Txt kind="h3">{box.name}</Txt>
                <Txt kind="small" colour={box.expired ? "badText" : "textSoft"}>
                  {box.expiry}
                </Txt>
              </View>
              {box.expired ? <Pill label="Expired" tone="bad" /> : null}
            </View>
            {box.button === null ? null : <Button label={box.button} icon="card" kind={box.expired ? "main" : "soft"} wide onPress={onAdd} />}
            {box.remove ? <Button label={REMOVE_CARD} kind="dangerLink" onPress={onRemove} style={styles.remove} /> : null}
            {box.line === null ? null : (
              <Txt kind="small" colour="textSoft">
                {box.line}
              </Txt>
            )}
            <BySquare />
          </>
        ) : (
          <>
            <View style={styles.row}>
              <View style={[styles.face, styles.faceNone]}>
                <Icon name="card" size={18} colour="textFaint" />
              </View>
              <Txt kind="h3" style={styles.grow}>
                No card on file
              </Txt>
            </View>
            {box.line === null ? null : <Txt colour="text">{box.line}</Txt>}
            {box.button === null ? null : <Button label={box.button} icon="card" kind={box.line === null ? "soft" : "main"} wide onPress={onAdd} />}
            {box.button === null ? null : <BySquare />}
          </>
        )}
      </Card>
    </View>
  );
}

/** Who keeps the card: said under the card, and on Add card. */
export function BySquare() {
  return (
    <View testID="card-by-square" style={styles.bySquare}>
      <Icon name="lock" size={14} colour="textSoft" />
      <Txt kind="small" colour="textSoft">
        {CARD_BY_SQUARE}
      </Txt>
    </View>
  );
}

/** In Card on file's place, where My membership was opened from the place's card request (20l) and there is no box to
 *  show: the place takes no cards in the app now, or the card could not be read (with Try again). */
export function CardNotHere({ line, onAgain, onLayout }: { line: string; onAgain: (() => void) | null; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View testID="card-place" style={styles.section} onLayout={onLayout}>
      <Txt kind="eyebrow" colour="textFaint">
        {CARD_TITLE}
      </Txt>
      <Card testID="card-not-here" style={styles.box}>
        <Txt colour={onAgain === null ? "text" : "badText"}>{line}</Txt>
        {onAgain === null ? null : <Button label="Try again" kind="soft" small onPress={onAgain} />}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  box: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  remove: { alignSelf: "center" },
  bySquare: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  face: {
    width: 52,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    // Said outright: Android keeps a dashed border once set, after No card on file turns into a card.
    borderStyle: "solid",
    borderColor: colours.lineStrong,
    backgroundColor: colours.raised,
    alignItems: "center",
    justifyContent: "center",
  },
  faceNone: { borderStyle: "dashed", backgroundColor: colours.fill },
  faceBad: { borderColor: colours.badLine },
  said: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colours.goodLine,
    backgroundColor: colours.goodFill,
  },
});
