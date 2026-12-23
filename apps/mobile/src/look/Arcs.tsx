import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colours } from "./colours";

/** The faint circles in a card's top corner: a place's (44a) and a membership's (44b), as far past it as each is drawn. */
export function Arcs({ past }: { past: number }) {
  return (
    <View style={[styles.arcs, { right: -past, top: -past - 10 }]} pointerEvents="none">
      <Svg width={260} height={260} viewBox="0 0 260 260" fill="none" stroke={colours.placeArcs} strokeWidth={1}>
        <Circle cx="130" cy="130" r="128" />
        <Circle cx="150" cy="120" r="84" />
        <Circle cx="172" cy="106" r="46" />
        <Path d="M130 0v260M0 130h260" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  arcs: { position: "absolute" },
});
