import { StyleSheet, View } from "react-native";
import { CAMERA_PRIVACY } from "../../look/cameraWords";
import { Icon } from "../../look/Icon";
import { Txt, fonts } from "../../look/Txt";

/** What stays private, in Kd's words, the one way on every camera screen: a lock beside it, as bright as the words it stands with.
 *  Kd, 2026-12-17, of it small and grey: "very gloomy like it has no importance". Never said aloud (his decision that day): a voice
 *  that promises privacy before anyone has asked makes them wonder why. */
export function CameraPrivacy() {
  return (
    <View testID="camera-privacy" style={styles.row}>
      <Icon name="lock" size={22} colour="orangeLight" />
      <Txt kind="strong" style={styles.words}>
        {CAMERA_PRIVACY}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  words: { flex: 1, fontFamily: fonts.medium },
});
