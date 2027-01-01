import { useMemo, type ReactNode } from "react";
import { Dimensions, Platform, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { ipadButtons } from "./sizing";

/** Keeps the top of every page clear of the buttons an iPad draws on the iPhone app's window (`ipadButtons`): each page reads
 *  its top from here. On a phone it changes nothing. */
export function IpadTop({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const lower = ipadButtons(Platform.OS === "ios" ? Platform.constants.systemName : undefined, width, Dimensions.get("screen").width);
  const kept = useMemo(() => (lower === 0 ? insets : { ...insets, top: insets.top + lower }), [insets, lower]);
  return <SafeAreaInsetsContext.Provider value={kept}>{children}</SafeAreaInsetsContext.Provider>;
}
