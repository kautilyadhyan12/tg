import { useEffect, useRef, useState } from "react";
import { Image, Keyboard, StyleSheet, View } from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";
import { displayNameSchema, userProfileResponseSchema } from "@app/shared";
import { Button } from "../../look/Button";
import { colours } from "../../look/colours";
import { Field } from "../../look/Field";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { OptionRow } from "./ByLine";
import { newRequestKey } from "./classesView";
import { drawnForCircle, removeMyPicture, sendPicture, useMyPicture } from "./myPicture";
import { useMyPictureFile } from "./MyPictureCircle";
import { PostCamera } from "./PostCamera";
import { removeSourcePhoto } from "./postDraftFiles";
import { initialsOf } from "./ptView";

// Edit profile (38b, Kd's drawing of 2026-12-26): the person's own photo (44d, 44e) and name in one box with one Save. A photo
// taken or chosen is shown in the circle and kept here; nothing goes to the server before Save. What did not save is said
// here, with the photo kept to be sent again, or sent to the staff where the check refused it.

const WHO_SEES = "Members and staff of the places you belong to see your photo, your first name and the first letter of your last name. Your email is never shown to them.";
const ASKING = "The staff at the places you belong to will see it. Other members see your initials until they allow it.";
const ASKED = "Sent to the staff. Other members see your initials until they allow it.";
const NO_ANSWER = "Can't connect. Check your internet and try again.";
type Photo = { pictureKey: string; contentBase64: string };
/** What Save will do about the photo: nothing, send this one, or take theirs away. */
type Picked = { kind: "same" } | { kind: "new"; photo: Photo } | { kind: "none" };

export function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const now = state.kind === "in" ? state.user.displayName : "";
  const mine = useMyPicture(open);
  const file = useMyPictureFile(open);
  const [name, setName] = useState(now);
  const [picked, setPicked] = useState<Picked>({ kind: "same" });
  const [choosing, setChoosing] = useState(false);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [canAsk, setCanAsk] = useState(false);
  const [asked, setAsked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = open;
    if (!open) return;
    setName(now);
    setPicked({ kind: "same" });
    setChoosing(false);
    setCamera(false);
    setFailed(null);
    setCanAsk(false);
    setAsked(false);
    setLeaving(false);
    // Only as it opens: a name saved from here must not empty what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const has = mine !== null && mine.pictureId !== null;
  const mayHave = mine !== null && (mine.mayAdd || has);
  const typed = displayNameSchema.safeParse(name);
  const nameChanged = typed.success && typed.data !== now;
  const dirty = nameChanged || picked.kind === "new" || (picked.kind === "none" && has);
  const shows = picked.kind === "new" ? `data:image/jpeg;base64,${picked.photo.contentBase64}` : picked.kind === "none" ? null : file;

  const take = async (uri: string) => {
    setFailed(null);
    setCanAsk(false);
    setBusy(true);
    const drawn = await drawnForCircle(uri).catch(() => ({ ok: false, problem: "unreadable" }) as const);
    removeSourcePhoto(uri);
    setBusy(false);
    if (!live.current) return;
    if (!drawn.ok) {
      setFailed(drawn.problem === "too_big" ? "This photo is too large. Choose a smaller one." : "This photo couldn't be opened. Choose another one.");
      return;
    }
    setPicked({ kind: "new", photo: { pictureKey: newRequestKey(), contentBase64: drawn.base64 } });
    setChoosing(false);
  };
  const choose = async () => {
    setFailed(null);
    try {
      const got = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: true, aspect: [1, 1] });
      const uri = got.canceled ? undefined : got.assets[0]?.uri;
      if (uri !== undefined) await take(uri);
    } catch {
      setBusy(false);
      setFailed("Couldn't open your photos. Close the app, open it again, and try once more.");
    }
  };

  /** The name first, then the photo: each says here what it could not do, and what was typed or chosen is kept. */
  const save = async (askStaff: boolean) => {
    if (me === null || busy || !typed.success) return;
    setBusy(true);
    setFailed(null);
    setLeaving(false);
    if (nameChanged) {
      const answer = await session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { displayName: typed.data } }, userProfileResponseSchema);
      if (!live.current) return;
      if (answer.kind !== "ok") {
        setBusy(false);
        setFailed(answer.kind === "refused" ? answer.message : NO_ANSWER);
        return;
      }
      await session.keepName(answer.data.user.displayName);
      setName(answer.data.user.displayName);
    }
    if (picked.kind === "same" || (picked.kind === "none" && !has)) {
      setBusy(false);
      onClose();
      return;
    }
    const saved = picked.kind === "new" ? await sendPicture(session, me, picked.photo, askStaff) : await removeMyPicture(session, me);
    if (!live.current) return;
    setBusy(false);
    if (saved.ok) {
      if (saved.waiting) {
        setPicked({ kind: "same" });
        setAsked(true);
      } else onClose();
      return;
    }
    setFailed(saved.words);
    setCanAsk(saved.next === "ask");
    if (saved.next === "another") setPicked({ kind: "same" });
    else if (saved.next === "anew" && picked.kind === "new") setPicked({ kind: "new", photo: { ...picked.photo, pictureKey: newRequestKey() } });
  };

  const close = () => {
    if (busy) return;
    // The keyboard goes, so the three answers are not under it.
    Keyboard.dismiss();
    if (dirty && !leaving) setLeaving(true);
    else onClose();
  };

  if (asked) {
    return (
      <Sheet open={open} title="Edit profile" onClose={onClose}>
        <Txt colour="text">{ASKED}</Txt>
        <Button label="Done" wide onPress={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet open={open} title="Edit profile" onClose={close}>
      <View testID="edit-profile" style={styles.box}>
        {!mayHave ? null : (
          <View style={styles.photo}>
            <View testID="edit-face" style={styles.face}>
              {shows === null ? (
                <Txt colour="orange" numberOfLines={1} fit style={styles.letters}>
                  {initialsOf(typed.success ? typed.data : now)}
                </Txt>
              ) : (
                <Image testID="edit-picture" source={{ uri: shows }} resizeMode="cover" accessible={false} style={styles.picture} />
              )}
            </View>
            <Button
              label={shows === null ? "Add a photo" : "Change photo"}
              kind="link"
              style={styles.centred}
              disabled={busy}
              onPress={() => {
                setChoosing((was) => !was);
              }}
            />
            {!choosing ? null : (
              <View testID="photo-options" style={styles.options}>
                <OptionRow
                  first
                  icon="camera"
                  label="Take a photo"
                  onPress={() => {
                    setFailed(null);
                    setCamera(true);
                  }}
                />
                <OptionRow icon="image" label="Choose a photo" onPress={() => void choose()} />
                {shows === null ? null : (
                  <OptionRow
                    icon="trash"
                    label="Remove photo"
                    colour="badText"
                    onPress={() => {
                      setPicked({ kind: "none" });
                      setFailed(null);
                      setCanAsk(false);
                      setChoosing(false);
                    }}
                  />
                )}
              </View>
            )}
          </View>
        )}
        <Field
          label="Name"
          placeholder="First and last name"
          value={name}
          onChange={(v) => {
            setName(v);
            setFailed(null);
          }}
          name
          maxLength={100}
          disabled={busy}
        />
        {typed.success ? null : (
          <Txt kind="small" colour="badText">
            Enter your name.
          </Txt>
        )}
        <Txt kind="small">{WHO_SEES}</Txt>
        {failed === null ? null : (
          <View testID="edit-failed" style={styles.failed}>
            <Txt colour="badText">{failed}</Txt>
            {!canAsk ? null : (
              <>
                <Button label="Ask the staff to check it" kind="plain" small busy={busy} onPress={() => void save(true)} />
                <Txt kind="small">{ASKING}</Txt>
              </>
            )}
          </View>
        )}
        {leaving ? (
          <View testID="edit-leaving" style={styles.failed}>
            <Txt kind="strong">Save your changes?</Txt>
            <Button label="Save" wide busy={busy} disabled={!typed.success} onPress={() => void save(false)} />
            <Button label="Don't save" kind="plain" wide onPress={onClose} />
            <Button
              label="Cancel"
              kind="quiet"
              wide
              onPress={() => {
                setLeaving(false);
              }}
            />
          </View>
        ) : (
          // A photo the check refused would only be refused again: it goes to the staff, or another is chosen.
          <Button label="Save" wide busy={busy} disabled={!dirty || !typed.success || (canAsk && !nameChanged)} onPress={() => void save(false)} />
        )}
      </View>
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

const FACE = 92;
const INSIDE = FACE - 10;

const styles = StyleSheet.create({
  box: { gap: 12 },
  photo: { alignItems: "center", gap: 4 },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 2, borderColor: colours.orange, backgroundColor: colours.raised, alignItems: "center", justifyContent: "center" },
  picture: { width: INSIDE, height: INSIDE, borderRadius: INSIDE / 2 },
  letters: { width: FACE - 4, textAlign: "center", fontFamily: fonts.bold, fontSize: 28, lineHeight: 36 },
  centred: { alignSelf: "center" },
  options: { alignSelf: "stretch" },
  failed: { gap: 10 },
});
