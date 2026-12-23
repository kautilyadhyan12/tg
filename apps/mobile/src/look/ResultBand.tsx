import { StyleSheet, View } from "react-native";
import { colours } from "./colours";
import { Icon } from "./Icon";
import { fonts, Txt, WHOLE_LETTERS } from "./Txt";

/** How something ended, said large in a green band with its mark (Kd, 2026-12-23): "You signed …", "You’re a member of …". */
export function ResultBand({ title, line, testID }: { title: string; line: string; testID?: string }) {
  return (
    <View testID={testID} style={styles.band}>
      <View style={styles.mark}>
        <Icon name="check" size={20} colour="onGoodMark" />
      </View>
      <View style={styles.grow}>
        <Txt kind="h2" style={styles.title}>
          {title}
        </Txt>
        <Txt colour="text">{line}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: colours.goodBandLine, backgroundColor: colours.goodBand },
  mark: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colours.goodText },
  grow: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bold, fontSize: 17, ...WHOLE_LETTERS, letterSpacing: 0 },
});
