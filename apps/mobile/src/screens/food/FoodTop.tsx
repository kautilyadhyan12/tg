import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { colours, floatFade, sizes } from "../../look/colours";
import { pictures } from "../../look/pictures";
import { columnSide, pictureTopHeight } from "../../look/sizing";
import { FadesAtTop, OnPicture } from "../../look/TopStrip";
import { Txt } from "../../look/Txt";
import { usePageSize } from "../../look/Sides";

// The Food tab's own picture (32c-i, Kd's drawing of 2026-11-14): his floating bowl, its ingredients flying
// up out of it, in warm light on the page's black; joyful, never gloomy, as food should be. Edge to edge
// from the top of the phone and into the page under it; the page's first words lie over its foot.

const BOWL = { width: 481, height: 700 };
const TALL = 0.95;

export function FoodTop({ eyebrow, title, foot }: { eyebrow: string; title: string; foot: ReactNode }) {
  const { width, height } = usePageSize();
  const tall = pictureTopHeight(width, height, TALL);
  const bowlHigh = tall * 0.94;
  const bowlWide = (bowlHigh * BOWL.width) / BOWL.height;
  // On a wide screen the words stand in line with the page's column and the bowl beside it, as on a phone (21h-iii-a).
  const side = columnSide(width);
  return (
    <View style={{ height: tall }}>
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="foodSun" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={colours.foodSun} stopOpacity={0.62} />
              <Stop offset="0.55" stopColor={colours.orange} stopOpacity={0.24} />
              <Stop offset="1" stopColor={colours.orange} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="foodLeaf" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={colours.foodLeaf} stopOpacity={0.2} />
              <Stop offset="1" stopColor={colours.foodLeaf} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="foodTomato" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={colours.foodTomato} stopOpacity={0.22} />
              <Stop offset="1" stopColor={colours.foodTomato} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={width * 0.86} cy={tall * 0.22} r={width * 0.7} fill="url(#foodSun)" />
          <Circle cx={width * 0.02} cy={tall * 0.3} r={width * 0.45} fill="url(#foodLeaf)" />
          <Circle cx={width * 0.72} cy={tall * 0.96} r={width * 0.34} fill="url(#foodTomato)" />
        </Svg>
        {/* Still: the bowl never moves (Kd, 2026-11-14). */}
        <View style={[styles.bowl, { width: bowlWide, height: bowlHigh, top: tall * 0.08, right: side - sizes.edge - bowlWide * 0.07 }]}>
          <Image source={pictures.foodfloat} resizeMode="contain" style={styles.fill} accessible={false} />
        </View>
      </View>
      <View style={[StyleSheet.absoluteFill, styles.fade]} />
      {/* Scrolled, the words and then the buttons fade as each nears the phone's clock, and take no press there (21j's round
          one, H1). */}
      <OnPicture testID="food-words" style={[styles.words, { left: side, right: side }]}>
        <FadesAtTop testID="food-title" style={styles.titleLines}>
          <Txt kind="eyebrow">{eyebrow}</Txt>
          <Txt kind="h1" style={styles.title}>
            {title}
          </Txt>
        </FadesAtTop>
        <FadesAtTop testID="food-foot">{foot}</FadesAtTop>
      </OnPicture>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  bowl: { position: "absolute" },
  fill: { width: "100%", height: "100%" },
  fade: { experimental_backgroundImage: floatFade },
  words: { position: "absolute", bottom: 10, gap: 8 },
  titleLines: { gap: 8 },
  title: { maxWidth: 220, textShadowColor: colours.wordShadow, textShadowRadius: 14 },
});
