import { useEffect, useRef, useState } from "react";
import { Image, Keyboard, StyleSheet, View } from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";
import { displayNameSchema, myOrgsResponseSchema, userProfileResponseSchema } from "@app/shared";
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

/** Who sees what, for somebody who belongs to a place; nobody else has anyone to be seen by. Staff see more than members
 *  do (Settings, "What the place can see"), so each has its own true sentence. */
const membersSee = (photo: boolean): string =>
  `Other members of the places you belong to see ${photo ? "your photo, " : ""}your first name, the first letter of your last name, and your training numbers and badges. They never see your email address.`;
const STAFF_SEE = "The staff there see your full name and email address.";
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
  /** What the name could not do, and what the photo could not: each stays until its own thing changes, so typing a name
   *  never takes a refused photo's reason, or the way to its staff, off the screen. */
  const [nameFailed, setNameFailed] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState<{ words: string; canAsk: boolean } | null>(null);
  const canAsk = photoFailed?.canAsk === true;
  const [belongs, setBelongs] = useState(false);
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
    setNameFailed(null);
    setPhotoFailed(null);
    setAsked(false);
    setLeaving(false);
    // Whether anybody sees them: read as it opens, and until it answers nothing is claimed.
    void session.signedIn({ method: "GET", path: "/v1/orgs/mine" }, myOrgsResponseSchema).then((answer) => {
      if (live.current && answer.kind === "ok") setBelongs(answer.data.orgs.some((org) => org.isMember));
    });
    // Only as it opens: a name saved from here must not empty what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const has = mine !== null && mine.pictureId !== null;
  const mayHave = mine !== null && (mine.mayAdd || has);
  const typed = displayNameSchema.safeParse(name);
  const nameChanged = typed.success && typed.data !== now;
  const photoChanged = picked.kind === "new" || (picked.kind === "none" && has);
  const dirty = nameChanged || photoChanged;
  // A photo the check refused would only be refused again, and each refusal counts against the day's: Save sends it no more.
  // It goes to the staff, or another is chosen; a changed name is still saved.
  const canSave = typed.success && (nameChanged || (photoChanged && !canAsk));
  const shows = picked.kind === "new" ? `data:image/jpeg;base64,${picked.photo.contentBase64}` : picked.kind === "none" ? null : file;

  const take = async (uri: string) => {
    setPhotoFailed(null);
    setBusy(true);
    const drawn = await drawnForCircle(uri).catch(() => ({ ok: false, problem: "unreadable" }) as const);
    removeSourcePhoto(uri);
    setBusy(false);
    if (!live.current) return;
    if (!drawn.ok) {
      setPhotoFailed({ words: drawn.problem === "too_big" ? "This photo is too large. Choose a smaller one." : "This photo couldn't be opened. Choose another one.", canAsk: false });
      return;
    }
    setPicked({ kind: "new", photo: { pictureKey: newRequestKey(), contentBase64: drawn.base64 } });
    setChoosing(false);
  };
  const choose = async () => {
    try {
      const got = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: true, aspect: [1, 1] });
      const uri = got.canceled ? undefined : got.assets[0]?.uri;
      if (uri !== undefined) await take(uri);
    } catch {
      setBusy(false);
      setPhotoFailed({ words: "Couldn't open your photos. Close the app, open it again, and try once more.", canAsk: false });
    }
  };

  /** The name first, then the photo: each says here what it could not do, and what was typed or chosen is kept.
   *  `askStaff`: the refused photo goes to the staff. Without it a refused photo is left where it is. */
  const save = async (askStaff: boolean) => {
    if (me === null || busy || !typed.success) return;
    setBusy(true);
    setNameFailed(null);
    setLeaving(false);
    if (nameChanged) {
      const answer = await session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { displayName: typed.data } }, userProfileResponseSchema);
      if (!live.current) return;
      if (answer.kind !== "ok") {
        setBusy(false);
        setNameFailed(answer.kind === "refused" ? answer.message : NO_ANSWER);
        return;
      }
      await session.keepName(answer.data.user.displayName);
      setName(answer.data.user.displayName);
    }
    if (!photoChanged) {
      setBusy(false);
      onClose();
      return;
    }
    if (canAsk && !askStaff) {
      // The name is saved; the refused photo waits here for the staff or for another.
      setBusy(false);
      return;
    }
    const saved = picked.kind === "new" ? await sendPicture(session, me, picked.photo, askStaff) : await removeMyPicture(session, me);
    if (!live.current) return;
    setBusy(false);
    if (saved.ok) {
      setPhotoFailed(null);
      if (saved.waiting) {
        setPicked({ kind: "same" });
        setAsked(true);
      } else onClose();
      return;
    }
    setPhotoFailed({ words: saved.words, canAsk: saved.next === "ask" });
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
                      setPhotoFailed(null);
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
            setNameFailed(null);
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
        {nameFailed === null ? null : (
          <View testID="edit-name-failed">
            <Txt colour="badText">{nameFailed}</Txt>
          </View>
        )}
        {!belongs ? null : (
          <View testID="edit-who-sees" style={styles.who}>
            <Txt kind="small">{membersSee(mayHave)}</Txt>
            <Txt kind="small">{STAFF_SEE}</Txt>
          </View>
        )}
        {photoFailed === null ? null : (
          <View testID="edit-failed" style={styles.failed}>
            <Txt colour="badText">{photoFailed.words}</Txt>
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
            <Button label="Save" wide busy={busy} disabled={!canSave} onPress={() => void save(false)} />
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
          <Button label="Save" wide busy={busy} disabled={!canSave} onPress={() => void save(false)} />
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
  who: { gap: 4 },
});
