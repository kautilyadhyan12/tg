import { useRef, useState } from "react";
import { Image, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { Modal } from "../../look/Modal";
import { CameraView, useCameraPermissions } from "expo-camera";
import { CAMERA_OFF } from "../../look/cameraWords";
import { usePhonesQuestion } from "../../look/phonesQuestion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../look/Button";
import { colours, orangeGradient, shadows, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { pictures } from "../../look/pictures";
import { Txt } from "../../look/Txt";

// A photo for a post, taken in the app (ROADMAP Stage 5 17b). The phone's own camera app is not used: on Kd's phone
// Android closed this app to make room while it was open, and the photo was lost (seen 2026-10-30, the low memory killer).

/** A post's photo; also a run's share card's (39a) and the person's own (44d): `why` is the line under "Allow camera access".
 *  `forPost`: asked with Updates' own sticker, and the photo framed (Kd's drawing, 44d). */
export function PostCamera({ open, onPhoto, onClose, why = "Take a photo to share in your gym’s Updates.", forPost = false }: { open: boolean; onPhoto: (uri: string) => void; onClose: () => void; why?: string; forPost?: boolean }) {
  return (
    <Modal visible={open} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open ? <Lens onPhoto={onPhoto} onClose={onClose} why={why} forPost={forPost} /> : null}
    </Modal>
  );
}

function Lens({ onPhoto, onClose, why, forPost }: { onPhoto: (uri: string) => void; onClose: () => void; why: string; forPost: boolean }) {
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const prompting = usePhonesQuestion(permission, ask);
  const lens = useRef<CameraView | null>(null);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  // The main camera to start with; the button beside the shutter changes to the selfie camera and back.
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [failed, setFailed] = useState<string | null>(null);


  const take = async () => {
    if (lens.current === null || !ready || taking) return;
    setTaking(true);
    setFailed(null);
    try {
      const picture = await lens.current.takePictureAsync({ quality: 0.9, exif: false });
      onPhoto(picture.uri);
    } catch {
      setFailed("Couldn't take the photo. Try again.");
    } finally {
      setTaking(false);
    }
  };

  const allowed = permission?.granted === true;
  return (
    <View testID="post-camera" style={styles.page}>
      {allowed ? (
        <CameraView
          ref={lens}
          // A new view for each lens on an iPhone, which says a view is ready only once. Never on Android: there the old
          // view's closing also closed the new one's camera, and the selfie camera never became ready (Kd's phone, 39a).
          key={Platform.OS === "ios" ? facing : "lens"}
          style={StyleSheet.absoluteFill}
          facing={facing}
          // A post's photo turns with the phone, so one taken sideways is a wide photo: as Android always
          // did, and now on an iPhone too, whose own default kept the screen's picture (the meal camera
          // keeps the screen's picture on both: patches/expo-camera@57.0.6.patch).
          responsiveOrientationWhenOrientationLocked
          onCameraReady={() => {
            setReady(true);
          }}
          onMountError={() => {
            setFailed("The camera couldn't start. Choose a photo instead.");
          }}
        />
      ) : prompting ? null : (
        <View style={[styles.allow, forPost ? styles.allowMiddle : { paddingTop: insets.top + 80 }]}>
          {forPost ? <Image source={pictures.topupdates} resizeMode="contain" accessible={false} style={styles.sticker} /> : <Icon name="camera" size={34} colour="orange" />}
          <Txt kind="h2" style={styles.centre}>
            {permission?.canAskAgain === false ? CAMERA_OFF.title : "Allow camera access"}
          </Txt>
          <Txt kind="small" style={styles.centre}>
            {permission?.canAskAgain === false ? CAMERA_OFF.line : why}
          </Txt>
          {permission === null ? null : (
            <Button
              label={permission.canAskAgain ? "Allow camera" : "Open settings"}
              onPress={() => {
                if (permission.canAskAgain) void ask();
                else void Linking.openSettings();
              }}
              {...(forPost ? { wide: true, middle: true } : { style: styles.centreSelf })}
            />
          )}
        </View>
      )}
      {forPost && allowed ? <View testID="post-camera-frame" pointerEvents="none" style={[styles.frame, { top: insets.top + sizes.press + 40 }]} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Close camera" onPress={onClose} style={[styles.close, { top: insets.top + 12 }]}>
        <Icon name="x" size={20} />
      </Pressable>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 28 }]}>
        {failed === null ? null : (
          <View style={styles.notice} accessibilityLiveRegion="polite">
            <Txt kind="small" colour="text" style={styles.centre}>
              {failed}
            </Txt>
          </View>
        )}
        <View style={styles.shutterRow}>
          <View style={styles.sideEmpty} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            accessibilityState={{ disabled: !allowed || !ready || taking }}
            disabled={!allowed || !ready || taking}
            onPress={() => void take()}
            style={[styles.shutter, !allowed || !ready ? styles.dim : null]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
          {allowed ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={facing === "back" ? "Switch to the selfie camera" : "Switch to the main camera"}
              disabled={taking}
              onPress={() => {
                // An iPhone's new view says when it is ready; Android's own view stays ready as it changes lens.
                if (Platform.OS === "ios") setReady(false);
                setFacing((now) => (now === "back" ? "front" : "back"));
              }}
              style={styles.side}
            >
              <Icon name="switchcamera" size={22} />
            </Pressable>
          ) : (
            <View style={styles.sideEmpty} />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  allow: { alignItems: "center", gap: 12, paddingHorizontal: sizes.edge },
  // Over the shutter's own row, in the middle of what is left.
  allowMiddle: { flex: 1, justifyContent: "center", paddingBottom: 140, backgroundColor: colours.pictureBlack },
  sticker: { width: 150, height: 150 },
  frame: { position: "absolute", left: 22, right: 22, bottom: 190, borderRadius: 24, borderWidth: 2, borderColor: colours.cameraFrame },
  centre: { textAlign: "center" },
  centreSelf: { alignSelf: "center" },
  close: {
    position: "absolute",
    left: sizes.edge,
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.round,
    backgroundColor: colours.scrim,
    alignItems: "center",
    justifyContent: "center",
  },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: sizes.edge, gap: 18, alignItems: "center" },
  shutterRow: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  sideEmpty: { width: 52, height: 52 },
  side: { width: 52, height: 52, borderRadius: sizes.round, backgroundColor: colours.scrim, alignItems: "center", justifyContent: "center" },
  notice: { padding: 12, borderRadius: 16, backgroundColor: colours.scrim },
  shutter: { width: 78, height: 78, borderRadius: sizes.round, borderWidth: 3, borderColor: colours.text, alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 62, height: 62, borderRadius: sizes.round, backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient, boxShadow: shadows.button },
  dim: { opacity: 0.45 },
});
