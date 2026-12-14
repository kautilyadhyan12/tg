// The lock on what only KWAZO Pro has (ROADMAP Stage 5 21e-iii): in the place of the thing itself, a lock, one line
// that says what it is, and See KWAZO Pro, which opens the KWAZO Pro page over the screen. The same box in every place.
import { StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { Card } from "../../look/Card";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { useProState, type ProNow } from "./ProState";

/** The button's words: the same as Settings' Subscription part. */
export const SEE_PRO = "See KWAZO Pro";

/** What each lock says, one line a place (Kd's list, rulings/2026-12-05-21e-plan.md). */
export const LOCK_WORDS = {
  eat: "Meal plans and meal ideas come with KWAZO Pro.",
  ownNumbers: "Your own daily numbers come with KWAZO Pro.",
  nutrients: "The full list of nutrients comes with KWAZO Pro.",
  runPlan: "Run plans come with KWAZO Pro.",
  pace: "The pace chart comes with KWAZO Pro.",
  predictions: "Predictions come with KWAZO Pro.",
} as const;
export type LockPlace = keyof typeof LOCK_WORDS;

/** Whether the person has what only KWAZO Pro has, as the server says it. */
export const useProNow = (): ProNow => useProState().now;

export function ProLock({ place, bare = false }: { place: LockPlace; bare?: boolean }) {
  const { open } = useProState();
  const inside = (
    <>
      <View style={styles.row}>
        <View style={styles.badge}>
          <Icon name="lock" size={18} colour="orange" />
        </View>
        <Txt kind="small" colour="text" style={styles.words}>
          {LOCK_WORDS[place]}
        </Txt>
      </View>
      <Button label={SEE_PRO} onPress={open} style={styles.button} />
    </>
  );
  return bare ? (
    <View testID={`pro-lock-${place}`} style={styles.bare}>
      {inside}
    </View>
  ) : (
    <Card testID={`pro-lock-${place}`} style={styles.card}>
      {inside}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  bare: { gap: 14, paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: {
    width: 36,
    height: 36,
    borderRadius: sizes.round,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.orangeFill,
    borderWidth: 1,
    borderColor: colours.orangeLine,
  },
  words: { flex: 1 },
  button: { alignSelf: "flex-start" },
});
