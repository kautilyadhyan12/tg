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
const ASKING = "The staff at the places you belong to will see it. Other members see your initials until they allow it.";
const ASKED = "Sent to the staff. Other members see your initials until they allow it.";
type Photo = { pictureKey: string; contentBase64: string };

/** Your photo (44d): taken, chosen or taken away, from the person's own page and from Settings. What happened is seen in the
 *  circle; what did not is said here, and the photo is kept in the box to be sent again, or to be sent to the staff where the
 *  check refused it (44e). */
export function MyPictureBox({ open, has, onClose }: { open: boolean; has: boolean; onClose: () => void }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [camera, setCamera] = useState(false);
  const [doing, setDoing] = useState<"saving" | "removing" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<{ photo: Photo; next: "again" | "ask" } | null>(null);
  const [asked, setAsked] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = open;
    if (open) return;
    setFailed(null);
    setUnsent(null);
    setAsked(false);
    setCamera(false);
  }, [open]);

  const send = async (photo: Photo, askStaff: boolean) => {
    if (me === null) return;
    setDoing("saving");
    setFailed(null);
    const saved = await sendPicture(session, me, photo, askStaff);
    setDoing(null);
    if (!live.current) return;
    if (saved.ok) {
      setUnsent(null);
      if (saved.waiting) setAsked(true);
      else onClose();
      return;
    }
    if (saved.next === "another") setUnsent(null);
    else if (saved.next === "anew") setUnsent({ photo: { ...photo, pictureKey: newRequestKey() }, next: "again" });
    else setUnsent({ photo, next: saved.next });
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
    await send({ pictureKey: newRequestKey(), contentBase64: drawn.base64 }, false);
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

  if (asked) {
    return (
      <Sheet open={open} title="Your photo" onClose={onClose}>
        <Txt colour="text">{ASKED}</Txt>
        <Button label="Done" wide onPress={onClose} />
      </Sheet>
    );
  }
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
          {unsent === null ? null : unsent.next === "again" ? (
            <Button label="Try again" kind="plain" small onPress={() => void send(unsent.photo, false)} />
          ) : (
            <>
              <Button label="Ask the staff to check it" kind="plain" small onPress={() => void send(unsent.photo, true)} />
              <Txt kind="small">{ASKING}</Txt>
            </>
          )}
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
