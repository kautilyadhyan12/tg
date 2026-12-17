import { StyleSheet, View } from "react-native";
import { CAMERA_PRIVACY } from "../../look/cameraWords";
import { Icon } from "../../look/Icon";
import { Txt, fonts } from "../../look/Txt";

interface Props {
  /** The column the lock stands in, and the room between it and the words, so that they start where the words above them do: the
   *  question's column is as wide as the round picture of its title. */
  column?: number;
  gap?: number;
}

/** What stays private, in Kd's words, the one way on every camera screen: a lock beside it, as bright as the words it stands with.
 *  Kd, 2026-12-17, of it small and grey: "very gloomy like it has no importance". Never said aloud (his decision that day): a voice
 *  that promises privacy before anyone has asked makes them wonder why. */
export function CameraPrivacy({ column = LOCK, gap = 10 }: Props) {
  return (
    <View testID="camera-privacy" style={[styles.row, { columnGap: gap }]}>
      <View style={{ width: column, alignItems: "center" }}>
        <Icon name="lock" size={LOCK} colour="orangeLight" />
      </View>
      <Txt kind="strong" style={styles.words}>
        {CAMERA_PRIVACY}
      </Txt>
    </View>
  );
}

const LOCK = 22;

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start" },
  words: { flex: 1, fontFamily: fonts.medium },
});
