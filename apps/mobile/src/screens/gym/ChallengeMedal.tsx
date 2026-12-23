import { Image, StyleSheet, View } from "react-native";
import { boardLook } from "../../look/colours";
import { medalPicture } from "../../look/medals";
import { Wreath } from "../../look/Wreath";
import type { Medal, MedalCoin } from "./challengesView";

// A challenge as a medal to win (44c, Kd's drawing): his coin for what it counts, grey until it is won. Where there is a number
// to reach the wreath stands round it and its leaves turn gold; where the most wins, the coin takes the metal of the place.

const COIN_PICTURE: Readonly<Record<MedalCoin, string>> = {
  flame: "coin_kcal_burned",
  dumbbell: "coin_training_days",
  stopwatch: "coin_training_minutes",
  figure: "coin_form_80_workouts",
};

/** What the page says in words says it all: a screen reader skips the medal. */
export function ChallengeMedal({ medal, size }: { medal: Medal; size: number }) {
  const picture = medalPicture(`${COIN_PICTURE[medal.coin]}_${medal.metal ?? "gold_grey"}`);
  const coin = Math.round(size * (medal.leaves === null ? 0.86 : 0.66));
  return (
    <View testID={`medal-${medal.coin}-${medal.metal ?? "grey"}-${medal.leaves === null ? "none" : String(medal.leaves)}`} accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.medal, { width: size, height: size }]}>
      {medal.leaves === null ? null : (
        <View style={styles.wreath}>
          <Wreath size={size} lit={medal.leaves} />
        </View>
      )}
      <View style={[{ borderRadius: coin / 2 }, medal.won ? styles.won : null]}>{picture === null ? null : <Image source={picture} accessible={false} style={{ width: coin, height: coin }} />}</View>
    </View>
  );
}

/** The medal on its ribbon, hanging from the top of the challenge's box; the ribbon is grey while nothing of it is won. */
export function HangingMedal({ medal }: { medal: Medal }) {
  const lit = medal.metal !== null || (medal.leaves ?? 0) > 0;
  return (
    <View style={styles.hang}>
      <View style={styles.ribbon} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={[styles.strip, styles.left, lit ? styles.stripLit : styles.stripGrey]} />
        <View style={[styles.strip, styles.right, lit ? styles.stripLit : styles.stripGrey]} />
      </View>
      <View style={styles.under}>
        <ChallengeMedal medal={medal} size={medal.leaves === null ? 112 : 138} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  medal: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
  wreath: { position: "absolute", left: 0, top: 0 },
  won: { boxShadow: boardLook.goldGlow },
  hang: { alignItems: "center" },
  ribbon: { width: 92, height: 62, overflow: "hidden" },
  strip: { position: "absolute", top: -16, width: 24, height: 92 },
  left: { left: 8, transform: [{ rotate: "-22deg" }] },
  right: { right: 8, transform: [{ rotate: "22deg" }] },
  stripLit: { experimental_backgroundImage: boardLook.ribbon },
  stripGrey: { experimental_backgroundImage: boardLook.ribbonGrey },
  under: { marginTop: -8 },
});
