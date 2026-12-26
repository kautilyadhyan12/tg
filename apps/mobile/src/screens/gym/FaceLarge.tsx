import { Image, StyleSheet } from "react-native";
import { PhotoPages } from "./PhotoPages";

/** A person's own photo, the whole screen (38b; Kd: "taping the profile or the pic does not open the pic"): opened by a
 *  press on their circle where they have one, and closed by its own Close photo. The file is the one the circle draws. */
export function FaceLarge({ uri, open, onClose }: { uri: string | null; open: boolean; onClose: () => void }) {
  return (
    <PhotoPages
      viewing={open && uri !== null ? { listKey: uri, ids: [uri], index: 0 } : null}
      photo={(id) => <Image testID="face-large" source={{ uri: id }} resizeMode="contain" accessible={false} style={styles.fill} />}
      onIndex={() => undefined}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  fill: { width: "100%", height: "100%" },
});
