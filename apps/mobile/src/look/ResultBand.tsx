import { StyleSheet, View } from "react-native";
import { colours, type ColourName } from "./colours";
import { Icon, type IconName } from "./Icon";
import { fonts, Txt, WHOLE_LETTERS } from "./Txt";

export type BandTone = "good" | "plain" | "warn" | "bad";

const TONES: Readonly<Record<BandTone, { fill: ColourName; line: ColourName; mark: ColourName; ink: ColourName; icon: IconName | null }>> = {
  good: { fill: "goodBand", line: "goodBandLine", mark: "goodText", ink: "onGoodMark", icon: "check" },
  plain: { fill: "plainBand", line: "plainBandLine", mark: "plainMark", ink: "onPlainMark", icon: "x" },
  warn: { fill: "warnBand", line: "warnBandLine", mark: "orange", ink: "onWarnMark", icon: null },
  bad: { fill: "badBand", line: "badBandLine", mark: "badText", ink: "onBadMark", icon: null },
};

interface ResultBandProps {
  /** Said large; null where the band is one sentence and nothing larger (a refusal over Pay). */
  title: string | null;
  line?: string | null;
  tone?: BandTone;
  /** What a screen reader reads, in one go: the whole sentence as it was before it was cut in two. */
  say?: string;
  testID?: string;
}

/** How something ended, said large in a band with its mark (Kd, 2026-12-23): "You signed …", "Payment successful". Green once
 *  it is done, grey for one that was cancelled, orange for one still waiting, red for one that failed (44b). */
export function ResultBand({ title, line = null, tone = "good", say, testID }: ResultBandProps) {
  const t = TONES[tone];
  return (
    <View
      testID={testID}
      {...(say === undefined ? {} : { accessible: true, accessibilityLabel: say })}
      style={[styles.band, { backgroundColor: colours[t.fill], borderColor: colours[t.line] }]}
    >
      <View style={[styles.mark, { backgroundColor: colours[t.mark] }]}>
        {t.icon === null ? (
          <Txt colour={t.ink} style={styles.sign}>
            {tone === "warn" && title !== null ? "…" : "!"}
          </Txt>
        ) : (
          <Icon name={t.icon} size={20} colour={t.ink} />
        )}
      </View>
      <View style={styles.grow}>
        {title === null ? null : (
          <Txt kind="h2" style={styles.title}>
            {title}
          </Txt>
        )}
        {line === null ? null : <Txt colour="text">{line}</Txt>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1 },
  mark: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  sign: { fontFamily: fonts.bold, fontSize: 20, ...WHOLE_LETTERS },
  grow: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bold, fontSize: 17, ...WHOLE_LETTERS, letterSpacing: 0 },
});
