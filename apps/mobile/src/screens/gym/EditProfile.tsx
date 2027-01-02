import { useEffect, useRef, useState } from "react";
import { Image, Keyboard, StyleSheet, View } from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";
import { AI_PHOTOS_NOT_AGREED, displayNameSchema, leaderboardVisibilitySchema, myOrgsResponseSchema, userProfileResponseSchema } from "@app/shared";
import { Button } from "../../look/Button";
import { colours } from "../../look/colours";
import { Field } from "../../look/Field";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { AskAiPhotos, mayShareAiPhotos, turnedOffElsewhere } from "../aiPhotos";
import { OptionRow } from "./ByLine";
import { newRequestKey } from "./classesView";
import { drawnForCircle, removeMyPicture, sendPicture, useMyPicture } from "./myPicture";
import { useMyPictureFile } from "./MyPictureCircle";
import { PostCamera } from "./PostCamera";
import { removeSourcePhoto } from "./postDraftFiles";
import { initialsOf } from "./ptView";

// Edit profile (38b, Kd's drawing of 2026-12-26): the person's own photo (44d, 44e) and name in one box with one Save. A photo
// taken or chosen is shown in the circle and kept here; nothing goes to the server before Save. What did not save is said
// here, with the photo kept to be sent again, or sent to the staff where the check refused it. Somebody who has not agreed to
// share photos is asked here, under the photo, before anything of this Save goes (41n).

/** Who sees what, for somebody who belongs to a place; nobody else has anyone to be seen by. Staff see more than members
 *  do (Settings, "What the place can see"), so each has its own true sentence. */
/** `training`: whether other members are shown it. Somebody hidden from the leaderboards (Hide me, or under 18 until they
 *  choose otherwise) is told they are not; somebody who is staff wherever they belong is on no member's page, and is told
 *  nothing about it. */
type TrainingSeen = "shown" | "hidden" | "staff";
const membersSee = (photo: boolean, training: TrainingSeen): string => {
  const named = `Other members of the places you belong to see ${photo ? "your photo, " : ""}your first name`;
  const email = "They never see your email address.";
  // "can see": a business may take a member off its boards, which closes it too, and only the board tells them so.
  if (training === "shown") return `${named} and the first letter of your last name, and can see your training numbers and badges. ${email}`;
  if (training === "hidden") return `${named} and the first letter of your last name. Hide me is on, so they don’t see your training numbers and badges. ${email}`;
  return `${named} and the first letter of your last name. ${email}`;
};
const STAFF_SEE = "The staff there see your full name and email address.";
const ASKING = "The staff at the places you belong to will see it. Other members see your initials until they allow it.";
const ASKED = "Sent to the staff. Other members see your initials until they allow it.";
const NO_ANSWER = "Can't connect. Check your internet and try again.";
type Photo = { pictureKey: string; contentBase64: string };
/** What Save will do about the photo: nothing, send this one, or take theirs away. */
/** `refused`: the check's own words for this photo, which stay with it until another is chosen. */
type Picked = { kind: "same" } | { kind: "new"; photo: Photo; refused: string | null } | { kind: "none" };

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
  const [photoFailed, setPhotoFailed] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);
  /** Who sees them, once both reads have answered; until then nothing is claimed. */
  const [seen, setSeen] = useState<{ belongs: boolean; training: TrainingSeen } | null>(null);
  const [asked, setAsked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** The photo waits for Agree (41n): the Save it goes on with, as it was pressed. */
  const [agreeing, setAgreeing] = useState<{ askStaff: boolean } | null>(null);
  /** Their yes is being saved: the box is held as it is, as while it is saved. */
  const [agreeBusy, setAgreeBusy] = useState(false);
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
    setNameSaved(false);
    setSeen(null);
    setAsked(false);
    setLeaving(false);
    setAgreeing(null);
    // Whether anybody sees them, and what: read as it opens, and until both answer nothing is claimed.
    void Promise.all([
      session.signedIn({ method: "GET", path: "/v1/orgs/mine" }, myOrgsResponseSchema),
      session.signedIn({ method: "GET", path: "/v1/users/me/leaderboard" }, leaderboardVisibilitySchema),
    ]).then(([places, hide]) => {
      if (!live.current || places.kind !== "ok" || hide.kind !== "ok") return;
      const mine = places.data.orgs.filter((org) => org.isMember);
      const staffAtAll = mine.length > 0 && mine.every((org) => org.staffRole !== null);
      setSeen({ belongs: mine.length > 0, training: staffAtAll ? "staff" : hide.data.hidden ? "hidden" : "shown" });
    });
    // Only as it opens: a name saved from here must not empty what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const has = mine !== null && mine.pictureId !== null;
  const mayHave = mine !== null && (mine.mayAdd || has);
  const typed = displayNameSchema.safeParse(name);
  const nameChanged = typed.success && typed.data !== now;
  const refused = picked.kind === "new" ? picked.refused : null;
  const canAsk = refused !== null;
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
      setPhotoFailed(drawn.problem === "too_big" ? "This photo is too large. Choose a smaller one." : "This photo couldn't be opened. Choose another one.");
      return;
    }
    setPicked({ kind: "new", photo: { pictureKey: newRequestKey(), contentBase64: drawn.base64 }, refused: null });
    setChoosing(false);
  };
  const choose = async () => {
    try {
      const got = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: true, aspect: [1, 1] });
      const uri = got.canceled ? undefined : got.assets[0]?.uri;
      if (uri !== undefined) await take(uri);
    } catch {
      setBusy(false);
      setPhotoFailed("Couldn't open your photos. Close the app, open it again, and try once more.");
    }
  };

  /** The name first, then the photo: each says here what it could not do, and what was typed or chosen is kept.
   *  `askStaff`: the refused photo goes to the staff. Without it a refused photo is left where it is. */
  const save = async (askStaff: boolean) => {
    if (me === null || busy || !typed.success) return;
    setBusy(true);
    setNameFailed(null);
    setPhotoFailed(null);
    setNameSaved(false);
    setLeaving(false);
    setAgreeing(null);
    if (picked.kind === "new" && (!canAsk || askStaff)) {
      const may = await mayShareAiPhotos(session, me, "community");
      if (!live.current) return;
      if (may !== "yes") {
        setBusy(false);
        if (may === "no") setAgreeing({ askStaff });
        else setPhotoFailed(NO_ANSWER);
        return;
      }
    }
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
      // The name is saved, and said so; the refused photo waits here for the staff or for another.
      setBusy(false);
      setNameSaved(nameChanged);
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
    // The name went before the photo: where the photo did not go, the name is still said to be saved.
    setNameSaved(nameChanged);
    if (saved.next === "agree") {
      turnedOffElsewhere(session, AI_PHOTOS_NOT_AGREED);
      setAgreeing({ askStaff });
      return;
    }
    if (saved.next === "ask" && picked.kind === "new") {
      setPicked({ ...picked, refused: saved.words });
      return;
    }
    setPhotoFailed(saved.words);
    if (saved.next === "another") setPicked({ kind: "same" });
    else if (saved.next === "anew" && picked.kind === "new") setPicked({ ...picked, photo: { ...picked.photo, pictureKey: newRequestKey() } });
  };

  const close = () => {
    if (busy || agreeBusy) return;
    // The keyboard goes, so the three answers are not under it.
    Keyboard.dismiss();
    setAgreeing(null);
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
              disabled={busy || agreeBusy}
              onPress={() => {
                setChoosing((was) => !was);
              }}
            />
            {!choosing || agreeBusy ? null : (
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
            setNameSaved(false);
          }}
          name
          maxLength={100}
          disabled={busy || agreeBusy}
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
        {!nameSaved ? null : (
          <View testID="edit-name-saved">
            <Txt kind="small" colour="goodText">
              Your name is saved.
            </Txt>
          </View>
        )}
        {seen === null || !seen.belongs ? null : (
          <View testID="edit-who-sees" style={styles.who}>
            <Txt kind="small">{membersSee(mayHave, seen.training)}</Txt>
            <Txt kind="small">{STAFF_SEE}</Txt>
          </View>
        )}
        {photoFailed === null ? null : (
          <View testID="edit-failed">
            <Txt colour="badText">{photoFailed}</Txt>
          </View>
        )}
        {refused === null ? null : (
          <View testID="edit-refused" style={styles.failed}>
            <Txt colour="badText">{refused}</Txt>
            <Button label="Ask the staff to check it" kind="plain" small busy={busy} disabled={!typed.success} onPress={() => void save(true)} />
            <Txt kind="small">{ASKING}</Txt>
          </View>
        )}
        {agreeing !== null && picked.kind === "new" ? (
          <AskAiPhotos
            use="community"
            agree="Agree & Save"
            onBusy={setAgreeBusy}
            onAgreed={() => void save(agreeing.askStaff)}
            onCancel={() => {
              // Their photo is as it was; a name they typed is still here to save.
              setAgreeing(null);
              setPicked({ kind: "same" });
            }}
          />
        ) : leaving ? (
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
