import type { ReactNode } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { PR_WORDS } from "../../library/records";
import { colours, shadows, sizes, type ColourName } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { useGlimmer } from "../../look/Motion";
import { fonts, Txt } from "../../look/Txt";
import { ExerciseThumb } from "../library/ExerciseImage";
import { useNamed } from "../library/useLibrary";
import { Led } from "../library/Records";
import { setsHeading, type ExerciseBlock, type RecordRow } from "./afterWords";
import { cameraFileOf } from "../../camera/cameraExercises";
import { gradeLight, mistakeFrom, type FormBoxWords, type FormRow, type MistakeOf } from "./formWords";
import type { Named } from "./pastWords";

// The pieces a workout's last screen (64a-iii) and a workout's page in History (64a-v) both draw, so the two show one
// workout the same way: the wall timer's tiles, the new records and every set, exercise by exercise.

/** One number on the wall timer: its label over its LED digits. */
export function Tile({ label, text, colour, say }: { label: string; text: string; colour: ColourName; say?: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}, ${say ?? text}`}>
      <Txt kind="tiny" style={styles.label}>
        {label.toUpperCase()}
      </Txt>
      <Led text={text} colour={colour} height={26} />
    </View>
  );
}

/** A workout's average and highest heart rate (64a-v, 64a-vi): the same words on its last screen and in History. */
export const heartWords = (avg: number, max: number | null): string =>
  max === null ? `Heart rate ${String(avg)} average` : `Heart rate ${String(avg)} average · ${String(max)} highest`;

export function HeartLine({ avg, max }: { avg: number; max: number | null }) {
  return (
    <View style={styles.row}>
      <Icon name="heart" size={18} colour="badText" />
      <Txt kind="body" colour="text" style={styles.grow}>
        {heartWords(avg, max)}
      </Txt>
    </View>
  );
}

/** The wall timer holding its tiles in a row. */
export function Wall({ children }: { children: ReactNode }) {
  return <View style={[styles.wall, styles.tiles]}>{children}</View>;
}

/** The new records under the bell, each with its gold PR. */
export function RecordsBox({ rows }: { rows: readonly RecordRow[] }) {
  return (
    <View style={styles.records}>
      <View style={styles.row}>
        <Icon name="bell" size={22} colour="gold" />
        <Txt kind="eyebrow" colour="gold" style={styles.grow}>
          {`New records · ${String(rows.length)}`}
        </Txt>
      </View>
      {rows.map((row) => (
        <View key={row.key} style={styles.recordRow} accessible accessibilityLabel={`New record, ${row.kind}, ${row.where}, ${row.value}`}>
          <View style={styles.medal}>
            <Txt kind="tiny" style={styles.medalWords}>
              PR
            </Txt>
          </View>
          <View style={styles.grow}>
            <Txt kind="strong">{row.kind}</Txt>
            <Txt kind="small">{row.where}</Txt>
          </View>
          <Txt kind="strong" colour="gold" style={styles.digits}>
            {row.value}
          </Txt>
        </View>
      ))}
      <PrLine />
    </View>
  );
}

/** A mistake named as the app's camera files name it, on the screen after a workout and in History alike. */
export const appMistake: MistakeOf = (exercise, mistake) => mistakeFrom(cameraFileOf(exercise), mistake);

/** The workout's form score (64b-ii-b, Kd's drawing of 2026-11-29): its lit number and grade, and, since 65i-c (Kd's drawing
 *  `docs/design/phone/pages/form-report.webp`), a row for each exercise the camera judged, pressed for its report (`onOpen`). A workout
 *  kept without its reps' numbers says what the camera saw, as before. Drawn only for a workout the camera judged. */
export function FormBox({ form, onOpen }: { form: FormBoxWords; onOpen: (exercise: string) => void }) {
  const named = useNamed();
  return (
    <View testID="form-box" style={styles.box}>
      <Txt kind="eyebrow">Form score</Txt>
      <View style={styles.row} accessible accessibilityLabel={`Form score ${String(form.score)}, ${form.grade}${form.line === null ? "" : `, ${form.line}`}`}>
        <Led text={String(form.score)} colour={gradeLight(form.score)} height={36} />
        <View style={styles.grow}>
          <Txt kind="strong">{form.grade}</Txt>
          {form.line === null ? null : <Txt kind="small">{form.line}</Txt>}
        </View>
      </View>
      {form.rows?.map((r, i) => (
        <FormRowLine key={r.exercise} row={r} own={named(r.exercise)} delay={900 + i * 160} onOpen={onOpen} />
      ))}
      {form.feedback === null ? null : (
        <View style={styles.feedback}>
          {form.feedback.kind === "none" ? (
            <Txt kind="body">{form.feedback.words}</Txt>
          ) : (
            <>
              <Txt kind="eyebrow" colour="textSoft">
                Feedback
              </Txt>
              {form.feedback.rows.map((m) => (
                <View key={m.key} style={styles.mistake} accessible accessibilityLabel={`${m.name}, ${m.reps}${m.line === null ? "" : `. ${m.line}`}`}>
                  <View style={styles.grow}>
                    <Txt kind="strong">{m.name}</Txt>
                    {m.line === null ? null : <Txt kind="small">{m.line}</Txt>}
                  </View>
                  <Txt kind="body" style={styles.digits}>
                    {m.reps}
                  </Txt>
                </View>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
}

/** An exercise in the Form box: its picture, reps and score, and "See report", which a press anywhere on it opens. It glows softly as
 *  the box comes up, three times, each fainter, so nobody misses that there is more behind it (Kd at 65i-c's click-through); the words
 *  say the same to whoever looked later. */
function FormRowLine({ row, own, delay, onOpen }: { row: FormRow; own: ReturnType<Named>; delay: number; onOpen: (exercise: string) => void }) {
  const light = useGlimmer(delay);
  return (
    <Pressable
      testID={`form-row-${row.exercise}`}
      accessibilityRole="button"
      accessibilityLabel={`${row.name}, ${row.line}${row.score === null ? "" : `, form score ${String(row.score)}`}. Open its form report`}
      onPress={() => {
        onOpen(row.exercise);
      }}
      style={({ pressed }) => [styles.formRow, pressed ? styles.pressed : null]}
    >
      <Animated.View testID={`form-row-light-${row.exercise}`} pointerEvents="none" style={[styles.formLight, { opacity: light }]} />
      <ExerciseThumb id={row.exercise} kind={own.kind} picture={own.picture} fit="cover" style={styles.thumb} />
      <View style={styles.grow}>
        <Txt kind="strong">{row.name}</Txt>
        <Txt kind="small">{row.line}</Txt>
      </View>
      <View style={styles.formEnd}>
        {row.score === null ? null : (
          <Txt kind="strong" colour={gradeLight(row.score)} style={styles.digits}>
            {String(row.score)}
          </Txt>
        )}
        <View style={styles.formSee}>
          <Txt kind="small" colour="orange" style={styles.formSeeWords}>
            See report
          </Txt>
          <Icon name="go" size={14} colour="orange" />
        </View>
      </View>
    </Pressable>
  );
}

/** What the gold PR beside it means, where one is shown. */
function PrLine() {
  return (
    <Txt kind="small" style={styles.prLine}>
      {PR_WORDS}
    </Txt>
  );
}

/** "3 exercises · 9 sets", then every set, exercise by exercise, a gold PR on the set that made a record. `prSaid`: the new records
 *  lie on the same page, over these, and say what PR is already. */
export function SetBlocks({ blocks, prSaid = false }: { blocks: readonly ExerciseBlock[]; prSaid?: boolean }) {
  // Each exercise's own picture (62a), from the Library kept on the phone.
  const named = useNamed();
  return (
    <View style={styles.part}>
      <View>
        <Txt kind="body">{setsHeading(blocks)}</Txt>
        {!prSaid && blocks.some((b) => b.sets.some((s) => s.pr)) ? <PrLine /> : null}
      </View>
      {blocks.map((b) => (
        <View key={b.key} style={styles.box}>
          <View style={[styles.row, styles.blockTop]}>
            <ExerciseThumb id={b.exercise} kind={b.kind} picture={named(b.exercise).picture} fit="cover" style={styles.thumb} />
            <View style={styles.grow}>
              <Txt kind="strong">{b.name}</Txt>
              <Txt kind="small">{b.line}</Txt>
            </View>
          </View>
          {b.sets.map((s) => (
            <View key={s.key} style={styles.setRow} accessible accessibilityLabel={`Set ${s.n}, ${s.done} ${s.of} ${s.weight}${s.form === "" ? "" : `, form score ${s.form}`}${s.pr ? ", a new record" : ""}`}>
              <View style={styles.setNumber}>
                <Txt kind="tiny" colour="text">
                  {s.n}
                </Txt>
              </View>
              <Txt kind="strong" style={[styles.grow, styles.digits]}>
                {s.done}
                {s.of === "" ? null : <Txt kind="body">{` ${s.of}`}</Txt>}
              </Txt>
              {s.weight === "" ? null : (
                <Txt kind="body" colour="text" style={styles.digits}>
                  {s.weight}
                </Txt>
              )}
              {s.form === "" ? null : (
                <View style={styles.setForm}>
                  <Txt kind="small">Form</Txt>
                  <Txt kind="strong" colour={gradeLight(Number(s.form))} style={styles.digits}>
                    {s.form}
                  </Txt>
                </View>
              )}
              {s.pr ? (
                <View style={styles.prTag}>
                  <Txt kind="tiny" style={styles.medalWords}>
                    PR
                  </Txt>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  digits: { fontVariant: ["tabular-nums"] },
  part: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  wall: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 22, borderWidth: 1, borderColor: colours.timerEdge, backgroundColor: colours.timerFace },
  tiles: { flexDirection: "row", paddingVertical: 14 },
  tile: { flex: 1, alignItems: "center", gap: 10 },
  label: { fontFamily: fonts.bold, letterSpacing: 1.1, color: colours.timerWords },
  box: { gap: 10, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.raised },
  records: { gap: 8, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colours.goldLine, backgroundColor: colours.goldFill },
  recordRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  medal: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colours.gold },
  medalWords: { fontFamily: fonts.bold, color: colours.onLight },
  blockTop: { paddingBottom: 4 },
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colours.box },
  setRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colours.line },
  setNumber: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colours.fill },
  setForm: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  formRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: sizes.press, paddingTop: 10, borderTopWidth: 1, borderTopColor: colours.line },
  // Round the row's own insides, just clear of the line over it and of the box's sides.
  formLight: { position: "absolute", top: 4, bottom: -6, left: -8, right: -8, borderRadius: 16, borderWidth: 1, borderColor: colours.orange, backgroundColor: colours.orangeFill, boxShadow: shadows.rowGlow },
  formEnd: { alignItems: "flex-end", gap: 2 },
  formSee: { flexDirection: "row", alignItems: "center", gap: 2 },
  formSeeWords: { fontFamily: fonts.semibold },
  prLine: { marginTop: 2 },
  pressed: { opacity: 0.8 },
  feedback: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colours.line },
  mistake: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  prTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: sizes.round, backgroundColor: colours.gold },
});
