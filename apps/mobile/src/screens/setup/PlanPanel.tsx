import { StyleSheet, View } from "react-native";
import { flagLines, kcalText, type PlanNumbers, type Units } from "@app/shared";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { fonts, Txt } from "../../look/Txt";

// The daily number on "Your plan" (Me), from the moment the server has one: one slim line, and under it every sanity rule
// the server raised, in a sentence each. "How it's worked out" is gone from every screen (Kd, 2026-12-20). Until the server
// has a number the line is not drawn at all; no number is ever built from a default. Every figure here is the server's.

interface PlanProps {
  plan: PlanNumbers | null;
  direction: "lose" | "maintain" | "gain" | null;
  units: Units;
  /** The target as setup shows it, which the healthy-weight line is held against. */
  targetShown: number | null;
}

export function PlanBar({ plan, direction, units, targetShown }: PlanProps) {
  if (plan === null) return null;
  const flags = flagLines(plan, direction, units, targetShown);
  return (
    <View style={styles.box}>
      <View accessible accessibilityLabel={`Your daily number, ${kcalText(plan.targetKcal)} kcal a day`} style={styles.bar}>
        <Icon name="flame" size={16} colour="orange" />
        <Txt style={styles.number}>{kcalText(plan.targetKcal)}</Txt>
        <Txt style={styles.unit}>kcal a day</Txt>
      </View>
      {flags.map((line) => (
        <View key={line} style={styles.flag}>
          <Icon name="warn" size={14} colour="gold" />
          <Txt style={styles.flagWords}>{line}</Txt>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    minHeight: sizes.press,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: sizes.round,
    backgroundColor: colours.orangeFill,
    borderWidth: 1,
    borderColor: colours.orangeLine,
    alignSelf: "flex-start",
  },
  number: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: colours.orangeLight },
  unit: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 18, color: colours.textSoft },
  flag: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  flagWords: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colours.gold },
});
