import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MY_TRAINING_PATH } from "@app/shared";
import { Button } from "../look/Button";
import { colours, sizes } from "../look/colours";
import { Icon } from "../look/Icon";
import { Modal } from "../look/Modal";
import { fonts, Txt } from "../look/Txt";
import { useSession } from "../session/SessionProvider";
import { AchievementsPage } from "./achievements/AchievementsPage";
import { EditProfile } from "./gym/EditProfile";
import { FaceLarge } from "./gym/FaceLarge";
import { useMyPictureFile } from "./gym/MyPictureCircle";
import { initialsOf } from "./gym/ptView";
import { useMyPicture } from "./gym/myPicture";
import { TrainingPart, useTraining } from "./gym/ProfileTraining";

// Your profile (38b, Kd's drawing of 2026-12-26): the person's own page, whether or not they belong anywhere. Their photo
// and name, their training in one strip and their badges in one row. Opened from the card at the head of the Me tab; only they see it.

const BACK_TOP = 12;

/** A photo the check refused, with the staff (44e). Each place's staff answer for their own members. */
const PHOTO_WAITS = {
  all: "The staff are checking your photo. Other members see your initials until they allow it.",
  some: "Some of the places you belong to are still checking your photo. Members there see your initials until they allow it.",
} as const;

export function MyProfile({ open, since, onClose }: { open: boolean; since: string | null; onClose: () => void }) {
  return (
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="my-profile" accessibilityViewIsModal style={styles.page}>
        {open ? <Body since={since} onClose={onClose} /> : null}
      </View>
    </Modal>
  );
}

function Body({ since, onClose }: { since: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { state } = useSession();
  const mine = useMyPicture(true);
  const training = useTraining(MY_TRAINING_PATH);
  const [photoBox, setPhotoBox] = useState(false);
  const [achievements, setAchievements] = useState(false);
  if (state.kind !== "in") return null;
  const name = state.user.displayName;
  return (
    <>
      <View testID="my-profile-bar" style={[styles.bar, { paddingTop: insets.top + BACK_TOP }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={styles.back}>
          <Icon name="back" size={18} />
        </Pressable>
        <Txt kind="h3" numberOfLines={1} style={styles.grow}>
          {name}
        </Txt>
      </View>
      <ScrollView style={styles.grow} contentContainerStyle={[styles.head, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.faceRow}>
          <Face name={name} />
          <View style={styles.grow}>
            <Txt kind="h2">{name}</Txt>
            {since === null ? null : <Txt kind="small">{`Member since ${since}`}</Txt>}
          </View>
        </View>
        <Button
          label="Edit profile"
          kind="plain"
          small
          wide
          style={styles.photoButton}
          onPress={() => {
            setPhotoBox(true);
          }}
        />
        {mine === null || mine.waiting === null ? null : (
          <Txt kind="small" style={styles.waiting}>
            {PHOTO_WAITS[mine.waiting]}
          </Txt>
        )}
        <TrainingPart
          read={training.read}
          again={training.again}
          name={null}
          onMine={() => {
            setAchievements(true);
          }}
        />
      </ScrollView>
      <EditProfile
        open={photoBox}
        onClose={() => {
          setPhotoBox(false);
        }}
      />
      <AchievementsPage
        open={achievements}
        onClose={() => {
          setAchievements(false);
          // A badge earned or a run removed there shows here at once.
          training.again();
        }}
      />
    </>
  );
}

const FACE = 92;
const INSIDE = FACE - 10;

/** Their own photo in the circle a person's page has, or their letters. */
function Face({ name }: { name: string }) {
  const uri = useMyPictureFile(true);
  const [broken, setBroken] = useState<string | null>(null);
  const [large, setLarge] = useState(false);
  if (uri === null || uri === broken) {
    return (
      <View testID="my-face" style={styles.face}>
        <Txt colour="orange" numberOfLines={1} fit style={styles.faceLetters}>
          {initialsOf(name)}
        </Txt>
      </View>
    );
  }
  return (
    <>
      <Pressable
        testID="my-face"
        accessibilityRole="button"
        accessibilityLabel="See your photo"
        onPress={() => {
          setLarge(true);
        }}
        style={styles.face}
      >
        <Image
          source={{ uri }}
          resizeMode="cover"
          accessible={false}
          onError={() => {
            setBroken(uri);
          }}
          style={styles.facePicture}
        />
      </Pressable>
      <FaceLarge
        uri={uri}
        open={large}
        onClose={() => {
          setLarge(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 2, borderColor: colours.orange, backgroundColor: colours.raised, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  facePicture: { width: INSIDE, height: INSIDE, borderRadius: INSIDE / 2 },
  faceLetters: { width: FACE - 4, textAlign: "center", fontFamily: fonts.bold, fontSize: 28, lineHeight: 36 },
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: sizes.edge, paddingBottom: 8 },
  back: {
    width: sizes.press,
    height: sizes.press,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.box,
    alignItems: "center",
    justifyContent: "center",
  },
  head: { paddingHorizontal: sizes.edge, paddingTop: 8 },
  faceRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  photoButton: { marginTop: 14 },
  waiting: { marginTop: 8 },
});
