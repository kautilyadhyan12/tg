import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { CAMERA_OFF } from "../../look/cameraWords";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { PAGE_COLUMN, READABLE_MOST } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { CameraPrivacy } from "./CameraPrivacy";

// Before the camera is turned on the first time (ROADMAP Stage 5 53a; spec Part 2 §11.8 step 7; Kd's drawing of 2026-11-26,
// board 1): what stays private, said once, on the screen before the phone first asks for the camera (Kd: "user should be
// informed of this to increase trust"). Turned off in the phone's own settings, the camera is said to be off, with the
// one button that opens them.

export const FIRST_TITLE = "Count with the camera";

export function CameraFirst({ off, onTurnOn, onByHand, onBack }: { off: boolean; onTurnOn: () => void; onByHand: () => void; onBack: () => void }) {
  return (
    <View style={styles.page}>
      <PictureTop
        picture="squat"
        tall={1.775}
        band={1.25}
        title={off ? CAMERA_OFF.title : FIRST_TITLE}
        above={
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back} hitSlop={4}>
            <Icon name="back" size={24} colour="text" />
          </Pressable>
        }
      />
      <View style={styles.words}>
        {off ? (
          <Txt kind="body" colour="text">
            {CAMERA_OFF.line}
          </Txt>
        ) : (
          <CameraPrivacy />
        )}
        <View style={styles.row}>
          <Button label={off ? "Open settings" : "Turn on the camera"} raised onPress={off ? () => void Linking.openSettings() : onTurnOn} style={styles.grow} />
          <Button label="Count myself" kind="link" onPress={onByHand} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  back: { width: 54, height: 54, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.overPicture, alignItems: "center", justifyContent: "center" },
  // On a wide screen the words and the buttons stay a column in the middle, as a tab page's boxes do (21h-iii-a).
  words: { ...PAGE_COLUMN, paddingHorizontal: sizes.edge, gap: 10, paddingTop: 4 },
  // Its buttons stay a phone's width, never a bar across a tablet.
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, maxWidth: READABLE_MOST },
  grow: { flex: 1 },
});
