import { StyleSheet, View } from "react-native";
import { boardLook, colours, medalShades } from "../../look/colours";
import { fonts, Txt } from "../../look/Txt";
import { Wreath } from "../../look/Wreath";

export type CircleTone = "plain" | "gold" | "silver" | "bronze" | "mine";

/** A person in their circle, by their letters (44c), wherever a board or a challenge shows them: the metal of their place,
 *  orange for the person holding the phone. One piece, so that a person's own picture (44d) goes in here alone. */
export function PersonCircle({ person, size, tone = "plain", glow = false, wreath = false }: { person: { userId: string; initials: string }; size: number; tone?: CircleTone; glow?: boolean; wreath?: boolean }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  // The wreath's leaves stand round a circle 54 across in a box of 78.
  const leaves = Math.round((size * 78) / 54);
  const letters = Math.round(size * 0.36);
  return (
    <View testID={`person-${person.userId}`} style={[styles.circle, round, styles[tone], glow && tone === "gold" ? styles.goldGlow : null, glow && tone === "mine" ? styles.mineGlow : null]}>
      {wreath ? (
        <View testID="wreath" style={[styles.wreath, { left: (size - leaves) / 2, top: (size - leaves) / 2 }]} pointerEvents="none">
          <Wreath size={leaves} />
        </View>
      ) : null}
      {/* The circle's whole width: measured to its own letters, a rounded width cut two letters to "L.." on an opened fold. */}
      <Txt colour={tone === "plain" ? "textSoft" : tone === "mine" ? "onOrange" : "onBar"} numberOfLines={1} fit style={{ width: size - 4, textAlign: "center", fontFamily: fonts.bold, fontSize: letters, lineHeight: Math.round(letters * 1.3) }}>
        {person.initials}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
  wreath: { position: "absolute" },
  plain: { backgroundColor: colours.fill },
  gold: { backgroundColor: colours.goldFoil, experimental_backgroundImage: medalShades.gold },
  silver: { backgroundColor: colours.lightLine, experimental_backgroundImage: medalShades.silver },
  bronze: { backgroundColor: boardLook.bronzeNumber, experimental_backgroundImage: medalShades.bronze },
  mine: { backgroundColor: colours.orange },
  goldGlow: { boxShadow: boardLook.goldGlow },
  mineGlow: { boxShadow: boardLook.mineGlow },
});
