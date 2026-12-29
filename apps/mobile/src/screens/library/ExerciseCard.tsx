import type { PhoneLibraryEntry } from "@app/shared";
import { Pressable, StyleSheet, View } from "react-native";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { fonts, Txt } from "../../look/Txt";
import { litMuscles, sideFor, type Sex } from "../../library/figure";
import type { Plan } from "../../library/myWorkout";
import { EFFORT_FLAMES, EFFORT_WORDS, effortOf, kindWord, levelPlates, levelWord, muscleNames, targetLine } from "../../library/words";
import { Flames, Plates } from "./Marks";
import { ExerciseThumb } from "./ExerciseImage";
import { PictureGround } from "../../look/PictureGround";
import { MuscleFigure } from "./MuscleFigure";

/** One exercise in the Library's list, as drawn (63a): its picture with a small body lit where it works, its
 *  name, level as plates, main muscles, the starting target and the effort as flames. Since 63e, a plus in the picture's
 *  top corner adds it to My Workout in one press and shows a tick then; the tick takes it out. `added` is undefined with
 *  no My Workout to add to (nobody signed in). The target is the person's own numbers where they set them (`yours`, 63g). */
export function ExerciseCard({
  entry,
  sex,
  yours = null,
  onOpen,
  added,
  onAdd,
}: {
  entry: PhoneLibraryEntry;
  sex: Sex | null;
  yours?: Plan | null;
  onOpen: () => void;
  added?: boolean;
  onAdd?: () => void;
}) {
  const en = entry.text.en;
  const effort = effortOf(entry.met);
  const target = targetLine(entry, true, yours);
  const level = levelWord(entry.level);
  const muscles = muscleNames(entry.muscles.main);
  // Its own picture (62a) is fitted whole beside the small muscle box, never under it, on the picture's own colour, which is
  // there from the first (21o): the card does not change its shape as the picture comes.
  const own = entry.picture !== null;
  const say = [en.name, level, muscles, target, effort === null ? null : EFFORT_WORDS[effort]].filter((s) => s !== null && s !== "").join(", ");
  return (
    <View style={styles.card}>
      {/* The card and its plus are two buttons side by side, never one inside the other, so a screen reader reaches both. */}
      <Pressable accessibilityRole="button" accessibilityLabel={say} onPress={onOpen} style={({ pressed }) => [styles.open, pressed ? styles.pressed : null]}>
        <View style={styles.top}>
          {entry.picture !== null ? <PictureGround shape={entry.picture} ground={entry.picture.ground} wall={entry.picture.wall} floor={entry.picture.floor} beside={sex === null ? 0 : BESIDE} testID={`card-ground-${entry.id}`} /> : null}
          <ExerciseThumb id={entry.id} kind={entry.kind} picture={entry.picture} style={own && sex !== null ? styles.photoBeside : styles.photo} />
          {/* The person's own figure only: none until their setup answer is known, never the other one. */}
          {sex === null ? null : (
            <View style={[styles.mini, own ? styles.miniOnLight : null]}>
              <MuscleFigure sex={sex} side={sideFor(entry.muscles.main)} lit={litMuscles(entry.muscles)} width={36} />
            </View>
          )}
          <Txt kind="tiny" colour="text" style={[styles.kind, own ? styles.kindBacked : null]}>
            {kindWord(entry.kind)}
          </Txt>
        </View>
        <View style={styles.body}>
          {/* Three lines: a long name ("Standing Dumbbell Calf Raise") is never cut at the phone's largest text. */}
          <Txt kind="strong" numberOfLines={3}>
            {en.name}
          </Txt>
          <View style={styles.level}>
            <Plates lit={levelPlates(entry.level)} />
            <Txt kind="small" colour="gold" style={styles.levelWord}>
              {level}
            </Txt>
          </View>
          {muscles === "" ? null : (
            <Txt kind="small" numberOfLines={1}>
              {muscles}
            </Txt>
          )}
          <View style={styles.meta}>
            {target === null ? <View /> : (
              <View style={styles.target}>
                <Icon name={entry.set.measuredIn === "time" ? "timer" : "clock"} size={12} colour="textFaint" />
                <Txt kind="tiny">{target}</Txt>
              </View>
            )}
            {effort === null ? null : <Flames lit={EFFORT_FLAMES[effort]} size={12} />}
          </View>
        </View>
      </Pressable>
      {added === undefined || onAdd === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={added ? `Remove ${en.name} from My Workout` : `Add ${en.name} to My Workout`}
          onPress={onAdd}
          hitSlop={4}
          style={({ pressed }) => [styles.add, added ? styles.addIn : null, pressed ? styles.addPressed : null]}
        >
          <Icon name={added ? "check" : "plus"} size={20} colour={added ? "onOrange" : "text"} />
        </Pressable>
      )}
    </View>
  );
}

/** What the exercise's own picture leaves free on the right for the small muscle box: 36, its padding, edge and gap. */
const BESIDE = 58;

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: sizes.boxRadius, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box, overflow: "hidden" },
  open: { flexGrow: 1 },
  pressed: { opacity: 0.85 },
  // The plus: drawn 36 across in the picture's top corner, the corner the muscle box and the kind leave free; pressed over
  // 44. On its own dark backing, as the clip's button is, so it reads on a light picture too; lit orange once added.
  add: { position: "absolute", top: 8, left: 8, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.overWords },
  addIn: { borderColor: colours.orange, backgroundColor: colours.orange },
  addPressed: { opacity: 0.85, transform: [{ scale: 0.94 }] },
  // The whole picture fits inside the box (Kd: never cut, never faded). An absolute Image keeps its own height on
  // Android: it is given the box's whole size.
  top: { height: 124, overflow: "hidden" },
  photo: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  // On a light picture's own colour the box is darker, as drawn, so the figure reads.
  miniOnLight: { backgroundColor: colours.overWords },
  photoBeside: { position: "absolute", top: 0, left: 0, bottom: 0, right: BESIDE },
  mini: { position: "absolute", right: 6, top: 6, paddingVertical: 5, paddingHorizontal: 6, borderRadius: 12, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.overPicture },
  // Over the picture with no fade, so the picture keeps its own colours: the word carries its own shadow.
  kind: { position: "absolute", left: 10, bottom: 8, textShadowColor: colours.wordShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  // White words do not read on a light picture's own colour: they get a dark backing there.
  kindBacked: { left: 8, bottom: 7, paddingVertical: 3, paddingHorizontal: 8, borderRadius: sizes.round, overflow: "hidden", backgroundColor: colours.overWords, textShadowRadius: 0 },
  body: { gap: 7, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
  level: { flexDirection: "row", alignItems: "center", gap: 7 },
  levelWord: { fontFamily: fonts.semibold },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colours.line },
  target: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
});
