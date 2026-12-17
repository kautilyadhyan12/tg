import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Button } from "../../look/Button";
import { useProState } from "./ProState";
import { SEE_PRO } from "./ProTeaser";

/** See KWAZO Pro under a line that names one of the free plan's limits (21e-iv-b: 2 saved workouts of 5 exercises, the
 *  camera on the starter exercises): the dim button, never the glowing main one (Kd, 2026-12-14), so the page's own main
 *  button stays the brightest thing; centred under its centred line. It opens the KWAZO Pro page. */
export function SeeProButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { open } = useProState();
  return <Button label={SEE_PRO} kind="soft" compact onPress={open} style={[styles.centre, style]} />;
}

const styles = StyleSheet.create({
  centre: { alignSelf: "center" },
});
