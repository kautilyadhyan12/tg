import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from "react-native-svg";
import mark from "../../assets/notification-icon.png";
import { colours, objects, shadows } from "./colours";

// An envelope with its card standing out of it (44a, Kd's drawings): an invitation from a business, and a member's own
// invite link. Its seal is the app's own mark pressed in orange wax. The card grows with its words, out of the envelope.

const FRONT = 112;
const SEAL = 54;
/** How much of the card's foot stays inside the envelope. */
const INSIDE = 26;

export function Envelope({ testID, children }: { testID?: string; children: ReactNode }) {
  return (
    <View testID={testID}>
      <View style={styles.card}>{children}</View>
      <View style={styles.front} pointerEvents="none">
        <Svg width="100%" height={FRONT} style={StyleSheet.absoluteFill}>
          <Line x1="0" y1="0" x2="100%" y2="100%" stroke={colours.envelopeCrease} strokeWidth={1.5} />
          <Line x1="100%" y1="0" x2="0" y2="100%" stroke={colours.envelopeCrease} strokeWidth={1.5} />
          <Line x1="0" y1="1.5" x2="100%" y2="1.5" stroke={colours.envelopeCrease} strokeWidth={3} />
        </Svg>
        <View style={styles.seal}>
          <Svg width={SEAL} height={SEAL} viewBox="0 0 54 54" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="wax" cx="0.36" cy="0.3" r="0.75">
                <Stop offset="0" stopColor={colours.waxLight} />
                <Stop offset="0.5" stopColor={colours.orange} />
                <Stop offset="1" stopColor={colours.waxDeep} />
              </RadialGradient>
            </Defs>
            <Circle cx="27" cy="27" r="27" fill="url(#wax)" />
          </Svg>
          <Image source={mark} resizeMode="contain" tintColor={colours.waxMark} style={styles.mark} accessible={false} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 14 + INSIDE, borderRadius: 10, backgroundColor: colours.paperWhite, boxShadow: shadows.slip },
  front: {
    marginTop: -INSIDE,
    height: FRONT,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    experimental_backgroundImage: objects.envelope,
  },
  seal: { width: SEAL, height: SEAL, borderRadius: SEAL / 2, alignItems: "center", justifyContent: "center", boxShadow: shadows.wax },
  mark: { width: 40, height: 40 },
});
