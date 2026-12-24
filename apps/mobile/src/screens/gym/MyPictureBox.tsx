import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";
import { Button } from "../../look/Button";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { OptionRow } from "./ByLine";
import { newRequestKey } from "./classesView";
import { drawnForCircle, removeMyPicture, sendPicture } from "./myPicture";
import { PostCamera } from "./PostCamera";
import { removeSourcePhoto } from "./postDraftFiles";

const WHO_SEES = "Shown to the members and staff of the places you belong to.";
type Photo = { pictureKey: string; contentBase64: string };

/** Your photo (44d): taken, chosen or taken away, from the person's own page and from Settings. What happened is seen in the
 *  circle; what did not is said here, and the photo is kept in the box to be sent again. */
export function MyPictureBox({ open, has, onClose }: { open: boolean; has: boolean; onClose: () => void }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [camera, setCamera] = useState(false);
  const [doing, setDoing] = useState<"saving" | "removing" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<Photo | null>(null);
  const live = useRef(false);
  useEffect(() => {
    live.current = open;
    if (open) return;
    setFailed(null);
    setUnsent(null);
    setCamera(false);
  }, [open]);

  const send = async (photo: Photo) => {
    if (me === null) return;
    setDoing("saving");
    setFailed(null);
    const saved = await sendPicture(session, me, photo);
    setDoing(null);
    if (!live.current) return;
    if (saved.ok) {
      onClose();
      return;
    }
    setUnsent(photo);
    setFailed(saved.words);
  };
  const take = async (uri: string) => {
    setUnsent(null);
    setFailed(null);
    setDoing("saving");
    const drawn = await drawnForCircle(uri).catch(() => ({ ok: false, problem: "unreadable" }) as const);
    removeSourcePhoto(uri);
    if (!drawn.ok) {
      setDoing(null);
      setFailed(drawn.problem === "too_big" ? "This photo is too large. Choose a smaller one." : "This photo couldn't be opened. Choose another one.");
      return;
    }
    await send({ pictureKey: newRequestKey(), contentBase64: drawn.base64 });
  };
  const choose = async () => {
    setFailed(null);
    try {
      const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: true, aspect: [1, 1] });
      const uri = picked.canceled ? undefined : picked.assets[0]?.uri;
      if (uri !== undefined) await take(uri);
    } catch {
      setDoing(null);
      setFailed("Couldn't open your photos. Close the app, open it again, and try once more.");
    }
  };
  const remove = async () => {
    if (me === null) return;
    setUnsent(null);
    setFailed(null);
    setDoing("removing");
    const removed = await removeMyPicture(session, me);
    setDoing(null);
    if (!live.current) return;
    if (removed.ok) onClose();
    else setFailed(removed.words);
  };
  const press = (go: () => void) => (doing === null ? go : null);

  return (
    <Sheet
      open={open}
      title="Your photo"
      onClose={() => {
        if (doing === null) onClose();
      }}
    >
      <View testID="my-picture-box">
        <Txt kind="small">{WHO_SEES}</Txt>
        <OptionRow
          first
          icon="camera"
          label="Take a photo"
          onPress={press(() => {
            setFailed(null);
            setCamera(true);
          })}
        />
        <OptionRow icon="image" label="Choose a photo" onPress={press(() => void choose())} />
        {has ? <OptionRow icon="trash" label="Remove photo" colour="badText" onPress={press(() => void remove())} /> : null}
      </View>
      {doing === null ? null : <Txt kind="small">{doing === "saving" ? "Saving your photo…" : "Removing your photo…"}</Txt>}
      {failed === null ? null : (
        <View testID="my-picture-failed" style={styles.failed}>
          <Txt colour="badText">{failed}</Txt>
          {unsent === null ? null : <Button label="Try again" kind="plain" small onPress={() => void send(unsent)} />}
        </View>
      )}
      <PostCamera
        open={camera}
        why="Take a photo of yourself."
        onPhoto={(uri) => {
          setCamera(false);
          void take(uri);
        }}
        onClose={() => {
          setCamera(false);
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  failed: { gap: 10 },
});
