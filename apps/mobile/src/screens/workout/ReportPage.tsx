import { exerciseFormSchema, type ExerciseForm } from "@app/shared";
import { useMemo, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { placesOf } from "../../camera/bodyParts";
import { cameraFileOf, movementOf } from "../../camera/cameraExercises";
import { exercisePicture } from "../../library/pictures";
import { dayWords, type Units } from "../../library/records";
import { Button } from "../../look/Button";
import { colours, shadows, sizes, type ColourName } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { useCountUp, useGrow } from "../../look/Motion";
import { PictureTop } from "../../look/PictureTop";
import { useColumnSide, usePageSize } from "../../look/Sides";
import { MOST_TEXT_GROWTH } from "../../look/sizing";
import { FadesAtTop, OnPicture } from "../../look/TopStrip";
import { fonts, Txt } from "../../look/Txt";
import { QuestionPicture, type PictureBody, type Room, type Tracked } from "../camera/QuestionPicture";
import { useRead, type Read } from "../dashboard/useRead";
import { useTrackedPicture } from "../library/ExerciseImage";
import { ExercisePage } from "../library/ExercisePage";
import { Led } from "../library/Records";
import { useKeptEntries, useSetupFacts } from "../library/useLibrary";
import { dayKeyOf } from "../progress/progressRules";
import { monotonePath } from "../progress/chartRules";
import { pastScores, REPORT_PARTS, reportOf, type FormReport, type PastScores, type ReportSet, type ReportTag, type StoodRow } from "./formReport";
import { gradeLight, type FormSet } from "./formWords";
import type { Named } from "./pastWords";
import { countsAcross, headOf, PAST, pastPoints, placeTags, REPORT_BAND, reportBand, STRIP, stripsOf, TAG, tagHeight, tagWidth } from "./reportShapes";
import { Wall } from "./WorkoutParts";

// An exercise's form report (ROADMAP Stage 5 65i-c; spec Part 2 §13.10.4; Kd's drawing docs/design/phone/pages/form-report.webp):
// opened from its row in the Form box, after a workout and from History alike. What it says is formReport.ts's; where its
// drawings lie, reportShapes.ts's.

export const exerciseFormPath = (exercise: string): string => `/v1/training/exercises/${encodeURIComponent(exercise)}/form`;

/** Where the workout stands with the server: on it, on its way there, or never to be. */
export type OnServer = "saved" | "waiting" | "refused";

interface ReportPageProps {
  /** The exercise whose report is open; null: closed. */
  exercise: string | null;
  /** Every set of the workout, in the order done. */
  sets: readonly FormSet[];
  named: Named;
  units: Units;
  workoutId: string;
  onServer: OnServer;
  onClose: () => void;
}

/** The page over the workout; nothing while closed. */
export function ReportPage({ exercise, ...rest }: ReportPageProps) {
  // Kept while it slides away, so the page does not empty as it goes.
  const [last, setLast] = useState(exercise);
  if (exercise !== null && exercise !== last) setLast(exercise);
  return last === null ? null : <OneReport key={last} open={exercise !== null} exercise={last} {...rest} />;
}

function OneReport({ open, exercise, sets, named, units, workoutId, onServer, onClose }: Omit<ReportPageProps, "exercise"> & { open: boolean; exercise: string }) {
  const own = named(exercise);
  const report = useMemo(() => reportOf(exercise, sets, { movement: movementOf(exercise), camera: cameraFileOf(exercise) }), [exercise, sets]);
  const { read, again } = useRead(exerciseFormPath(exercise), exerciseFormSchema, 0, !open || onServer !== "saved");
  const past = read.kind === "ok" ? pastScores(read.data, workoutId, report?.score ?? null, dayKeyOf(new Date()), dayWords) : null;
  const [howTo, setHowTo] = useState(false);
  const entry = useKeptEntries(open)?.find((e) => e.id === exercise) ?? null;
  if (report === null) return null;
  return (
    <CoverPage
      open={open}
      title={own.name}
      back="onPicture"
      onClose={onClose}
      hero={<ReportTop exercise={exercise} name={own.name} kind={own.kind} tracked={own.tracked ?? null} room={roomOf(own)} tags={report.tags} oneHand={own.oneHand === true} />}
      foot={
        <View style={styles.foot}>
          {entry === null ? null : (
            <Button
              label="How to do it"
              kind="link"
              say={`How to do ${own.name}`}
              onPress={() => {
                setHowTo(true);
              }}
            />
          )}
          <View style={styles.grow}>
            <Button label="Done" wide onPress={onClose} style={styles.done} />
          </View>
        </View>
      }
    >
      <Score report={report} past={past} />
      <Reps report={report} />
      <Held report={report} />
      <View style={styles.part}>
        <Txt kind="eyebrow">What stood out</Txt>
        <View style={[styles.box, styles.stood]}>
          {report.stood.map((row, i) => (
            <Stood key={row.key} row={row} first={i === 0} />
          ))}
        </View>
      </View>
      {report.next === null ? null : (
        <View style={styles.next}>
          <Txt kind="eyebrow">Next time</Txt>
          <Txt kind="strong">{report.next}</Txt>
        </View>
      )}
      {onServer === "refused" ? null : <LastWorkouts name={own.name} waiting={onServer === "waiting"} read={read} past={past} again={again} />}
      {howTo && entry !== null ? (
        <HowToDoIt
          entry={entry}
          units={units}
          onClose={() => {
            setHowTo(false);
          }}
        />
      ) : null}
    </CoverPage>
  );
}

/** The exercise's own page, on its instructions: what the camera checks of it is marked there. */
function HowToDoIt({ entry, units, onClose }: { entry: Parameters<typeof ExercisePage>[0]["entry"]; units: Units; onClose: () => void }) {
  const facts = useSetupFacts();
  return <ExercisePage entry={entry} sex={facts.sex} units={units} weightKg={facts.weightKg} onWeighed={facts.again} onOpenMine={onClose} onClose={onClose} howTo />;
}

// ── The picture ────────────────────────────────────────────────────────────────────────

/** The room the exercise's clip was filmed in, whose frame the picture is: the clip's own wall and floor, else its picture's. */
function roomOf({ picture, clip }: ReturnType<Named>): Room | null {
  return picture === null ? null : { ground: picture.ground, wall: clip?.wall ?? picture.wall, floor: clip?.floor ?? picture.floor };
}

/** The exercise as the camera sees it, the body's lines on it and a tag at each part it looked at; its room alone until that has come
 *  (21o), and the app's picture of its kind for an exercise with none. */
function ReportTop({ exercise, name, kind, tracked, room, tags, oneHand }: { exercise: string; name: string; kind: string; tracked: Tracked | null; room: Room | null; tags: readonly ReportTag[]; oneHand: boolean }) {
  const uri = useTrackedPicture(tracked);
  const { width, height, fontScale } = usePageSize();
  const clock = useSafeAreaInsets().top;
  const side = useColumnSide();
  if (tracked === null || (uri === null && room === null)) return <PictureTop picture={exercisePicture(exercise, kind)} tall={REPORT_BAND.tall} eyebrow="Form report" title={name} />;
  const band = reportBand(width, height, clock);
  return (
    <View testID="report-top">
      <QuestionPicture
        uri={uri}
        tracked={tracked}
        width={width}
        height={band.height}
        clearTop={band.clearTop}
        clearFoot={band.clearFoot}
        calm
        room={room}
        over={(on) => <Tags on={on} tags={tags} oneHand={oneHand} width={width} band={band} textScale={Math.min(Math.max(1, fontScale), MOST_TEXT_GROWTH)} />}
      />
      <OnPicture style={[styles.heading, { paddingHorizontal: side }]}>
        <FadesAtTop testID="report-title" style={styles.titles}>
          <Txt kind="eyebrow">Form report</Txt>
          <Txt kind="h2">{name}</Txt>
        </FadesAtTop>
      </OnPicture>
    </View>
  );
}

function Tags({ on, tags, oneHand, width, band, textScale }: { on: PictureBody; tags: readonly ReportTag[]; oneHand: boolean; width: number; band: ReturnType<typeof reportBand>; textScale: number }) {
  const tall = tagHeight(textScale);
  // Worked out once for a picture and a phone, not at every drawing of the page.
  const placed = useMemo(
    () =>
      placeTags(
        tags.map((t) => ({ key: t.key, width: tagWidth(t.label, textScale), at: placesOf(t.part, on.points, oneHand).map(on.at) })),
        tall,
        band.room,
        [band.back],
        { ...on.body, head: headOf(on.points, on.at, on.drawn) },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tags, oneHand, on.points, width, band.height, band.clearTop, textScale],
  );
  return (
    <View testID="report-tags" style={StyleSheet.absoluteFill} pointerEvents="none" accessible accessibilityLabel={`The camera looked at: ${tags.map((t) => t.label).join(", ")}`}>
      <Svg width={width} height={band.height} style={StyleSheet.absoluteFill}>
        {placed.map((p) => (
          <Line key={p.key} x1={p.from[0]} y1={p.from[1]} x2={p.to[0]} y2={p.to[1]} stroke={colours.textSoft} strokeWidth={1} strokeDasharray="3 3" />
        ))}
        {placed.map((p) => (
          <Circle key={p.key} testID={`report-at-${p.key}`} cx={p.from[0]} cy={p.from[1]} r={3} fill={colours.text} />
        ))}
      </Svg>
      {placed.map((p) => {
        const tag = tags.find((t) => t.key === p.key);
        return tag === undefined ? null : (
          <View key={p.key} testID={`report-tag-${p.key}`} style={[styles.tag, { left: p.left, top: p.top, width: tagWidth(tag.label, textScale), minHeight: tall }]}>
            <View style={[styles.tagDot, { backgroundColor: tag.good ? colours.ledGreen : colours.ledAmber }]} />
            <Txt kind="small" colour="text" numberOfLines={1} style={styles.tagWords}>
              {tag.label}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

// ── The score ──────────────────────────────────────────────────────────────────────────

function Score({ report, past }: { report: FormReport; past: PastScores | null }) {
  const { score } = report;
  const shown = useCountUp(score ?? 0, 150, 900);
  const change = past?.change ?? null;
  return (
    <View testID="report-score" style={styles.score} accessible accessibilityLabel={`${score === null ? "" : `Form score ${String(score)}, `}${report.grade}, ${report.line}${change === null ? "" : `, ${change.words}`}`}>
      {score === null ? null : <Led text={String(Math.round(shown)).padStart(String(score).length, "0")} colour={gradeLight(score)} height={44} />}
      <View style={styles.grow}>
        <Txt kind="strong">{report.grade}</Txt>
        <Txt kind="small">{report.line}</Txt>
        {change === null ? null : (
          <Txt kind="small" colour={change.less ? "ledAmber" : "goodText"}>
            {change.words}
          </Txt>
        )}
      </View>
    </View>
  );
}

// ── The reps ───────────────────────────────────────────────────────────────────────────

const LEGEND = "Each wave is one rep: as tall as you went, as wide as it took. The dashed line is as far as your best reps went.";
const LEGEND_UNSEEN = "A grey mark is a rep the camera did not see in full.";

function Reps({ report }: { report: FormReport }) {
  const waves = report.sets.some((s) => s.waves !== null);
  return report.score === null ? null : (
    <View style={styles.part}>
      <Txt kind="eyebrow">Your reps</Txt>
      <View style={styles.timer}>
        {report.sets.map((s, k) => (
          <Strip key={s.n} set={s} delay={250 + k * 250} />
        ))}
      </View>
      {waves ? <Txt kind="small">{report.unseen ? `${LEGEND} ${LEGEND_UNSEEN}` : LEGEND}</Txt> : null}
    </View>
  );
}

/** One set as a heart monitor's strip draws a heart: a wave a rep, each in its score's colour, drawn once from the left. */
function Strip({ set, delay }: { set: ReportSet; delay: number }) {
  const [width, setWidth] = useState(0);
  const drawn = useGrow(1, delay, 900);
  const strips = useMemo(() => (set.waves === null ? [] : stripsOf(set.waves, width)), [set.waves, width]);
  const reps = `${String(set.reps)} ${set.reps === 1 ? "rep" : "reps"}`;
  return (
    <View testID={`report-set-${String(set.n)}`} accessible accessibilityLabel={`Set ${String(set.n)}, ${reps}${set.score === null ? "" : `, form score ${String(set.score)}`}`}>
      <View style={styles.setLine}>
        <Txt kind="tiny" colour="timerWords" style={styles.setWords}>
          {`Set ${String(set.n)} · ${reps}`.toUpperCase()}
        </Txt>
        {set.score === null ? null : (
          <Txt kind="strong" colour={gradeLight(set.score)} style={styles.digits}>
            {String(set.score)}
          </Txt>
        )}
      </View>
      <View
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width);
        }}
      >
        {strips.map((strip, i) => (
          <View key={i} style={{ height: STRIP.height }}>
            <Svg width={width} height={STRIP.height} style={StyleSheet.absoluteFill}>
              <Line x1={0} x2={width} y1={STRIP.floor} y2={STRIP.floor} stroke={colours.textFaint} strokeOpacity={0.5} strokeWidth={1} />
              <Line x1={0} x2={width} y1={STRIP.best} y2={STRIP.best} stroke={colours.textSoft} strokeOpacity={0.6} strokeWidth={1} strokeDasharray="2 4" />
            </Svg>
            <Animated.View style={[styles.reveal, { width: drawn.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }]}>
              <Svg width={width} height={STRIP.height}>
                {strip.map((r) =>
                  r.path === null ? (
                    <Line key={r.rep} testID="wave-unseen" x1={r.from + 2} x2={Math.max(r.from + 3, r.to - 2)} y1={STRIP.floor - 3} y2={STRIP.floor - 3} stroke={colours.textSoft} strokeWidth={3} strokeLinecap="round" />
                  ) : (
                    <Path key={r.rep} testID="wave" d={r.path} fill="none" stroke={colours[gradeLight(r.score)]} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                  ),
                )}
              </Svg>
            </Animated.View>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── How they held, and what stood out ──────────────────────────────────────────────────

function Held({ report }: { report: FormReport }) {
  const { fontScale } = usePageSize();
  const [width, setWidth] = useState(0);
  if (report.held.length === 0) return null;
  const across = width === 0 ? report.held.length : countsAcross(report.held.length, width, Math.min(Math.max(1, fontScale), MOST_TEXT_GROWTH));
  return (
    <View style={styles.part}>
      <Txt kind="eyebrow">{report.reps === 1 ? "How your rep held" : `How your ${String(report.reps)} reps held`}</Txt>
      <Wall>
        <View
          style={styles.counts}
          onLayout={(e) => {
            setWidth(e.nativeEvent.layout.width);
          }}
        >
          {report.held.map((h) => {
            const colour: ColourName = h.held === h.of ? "ledGreen" : "ledAmber";
            return (
              <View key={h.part} testID={`report-count-${h.part}`} style={[styles.count, { width: `${String(100 / across)}%` as `${number}%` }]} accessible accessibilityLabel={`${REPORT_PARTS[h.part]}, held in ${String(h.held)} of ${String(h.of)} reps`}>
                <Txt kind="tiny" colour="timerWords" numberOfLines={1} style={styles.countName}>
                  {REPORT_PARTS[h.part].toUpperCase()}
                </Txt>
                <Led text={String(h.held)} colour={colour} height={26} />
                <Txt kind="small">{`of ${String(h.of)}`}</Txt>
              </View>
            );
          })}
        </View>
      </Wall>
    </View>
  );
}

const TONES: Readonly<Record<StoodRow["tone"], ColourName>> = { fault: "ledAmber", note: "textSoft", good: "ledGreen" };

function Stood({ row, first }: { row: StoodRow; first: boolean }) {
  return (
    <View testID={`report-stood-${row.key}`} style={[styles.stoodRow, first ? null : styles.rule]} accessible accessibilityLabel={row.where === "" ? row.what : `${row.what}, ${row.where}`}>
      <View style={[styles.dot, { backgroundColor: colours[TONES[row.tone]] }]} />
      <Txt kind="strong" style={styles.grow}>
        {row.what}
      </Txt>
      {row.where === "" ? null : (
        <Txt kind="small" style={styles.where}>
          {row.where}
        </Txt>
      )}
    </View>
  );
}

// ── The last workouts ──────────────────────────────────────────────────────────────────

function LastWorkouts({ name, waiting, read, past, again }: { name: string; waiting: boolean; read: Read<ExerciseForm>; past: PastScores | null; again: () => void }) {
  if (!waiting && read.kind === "loading") return null;
  const n = past?.scores.length ?? 0;
  const days = read.kind === "ok" ? read.data.limitedToDays : null;
  return (
    <View testID="report-past" style={styles.box}>
      <Txt kind="eyebrow">Your last workouts</Txt>
      {waiting ? (
        <Txt kind="small">Shows here once this workout reaches your account.</Txt>
      ) : read.kind === "failed" ? (
        <View style={styles.failed}>
          <Txt kind="small" style={styles.grow}>
            Your last scores couldn’t load.
          </Txt>
          <Button label="Try again" kind="link" say="Load your last scores again" onPress={again} />
        </View>
      ) : past === null || n === 0 ? (
        <Txt kind="small">{days === null ? "No earlier scores yet." : `No scores in your last ${String(days)} days.`}</Txt>
      ) : (
        <>
          <Txt kind="small">{`${name} · ${String(n)} ${n === 1 ? "workout" : "workouts"}${days === null ? "" : ` · Last ${String(days)} days`}`}</Txt>
          {/* One score makes no line: this workout's own is at the page's top already. */}
          {n === 1 && past.scores[0]?.here === true ? <Txt kind="small">Your next scores for this exercise show here.</Txt> : <PastLine past={past} />}
        </>
      )}
    </View>
  );
}

function PastLine({ past }: { past: PastScores }) {
  const { fontScale } = usePageSize();
  const [width, setWidth] = useState(0);
  const drawn = useGrow(1, 300, 900);
  // "20 Dec", at 12 points.
  const dayWide = Math.ceil(42 * Math.min(Math.max(1, fontScale), MOST_TEXT_GROWTH));
  const points = pastPoints(past.scores, width, dayWide);
  const line = monotonePath(points);
  return (
    <View
      accessible
      accessibilityLabel={past.scores.map((s) => `${s.day}, ${String(s.score)}`).join(". ")}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
      }}
    >
      <View style={{ height: PAST.height }}>
        {width === 0 ? null : (
          <>
            <Animated.View style={[styles.reveal, { width: drawn.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }]}>
              <Svg width={width} height={PAST.height}>
                {points.length < 2 ? null : (
                  <>
                    <Path d={line} fill="none" stroke={colours.orange} strokeOpacity={0.25} strokeWidth={7} strokeLinecap="round" />
                    <Path d={line} fill="none" stroke={colours.orange} strokeWidth={2.5} strokeLinecap="round" />
                  </>
                )}
                {points.map((p, i) => {
                  const here = past.scores[i]?.here === true;
                  return <Circle key={past.scores[i]?.workoutId ?? i} cx={p.x} cy={p.y} r={here ? 5 : 3.5} fill={here ? colours.orange : colours.page} stroke={colours.orange} strokeWidth={2} />;
                })}
              </Svg>
            </Animated.View>
            {points.map((p, i) => {
              const s = past.scores[i];
              return s === undefined ? null : (
                <Txt key={s.workoutId} kind="small" colour={s.here ? "text" : "textSoft"} style={[styles.pastScore, s.here ? styles.pastHere : null, { left: p.x - 20, bottom: PAST.height - p.y + 7 }]}>
                  {String(s.score)}
                </Txt>
              );
            })}
          </>
        )}
      </View>
      <View style={styles.pastDays}>
        {/* One word held in the line gives it its height at every size of the phone's text. */}
        <Txt kind="small" style={styles.held}>
          Today
        </Txt>
        {points.map((p, i) => {
          const s = past.scores[i];
          return s === undefined || !p.dayShown ? null : (
            <Txt key={s.workoutId} kind="small" numberOfLines={1} style={[styles.pastDay, { left: p.x - (dayWide + 8) / 2, width: dayWide + 8 }]}>
              {s.day}
            </Txt>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  digits: { fontVariant: ["tabular-nums"] },
  part: { gap: 8 },
  heading: { marginTop: -REPORT_BAND.words },
  titles: { gap: 4 },
  tag: { position: "absolute", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: TAG.dotGap, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.veil },
  tagDot: { width: TAG.dot, height: TAG.dot, borderRadius: TAG.dot / 2 },
  tagWords: { fontFamily: fonts.semibold, fontSize: TAG.size, lineHeight: TAG.line },
  score: { flexDirection: "row", alignItems: "center", gap: 14 },
  timer: { gap: 10, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10, borderRadius: 22, borderWidth: 1, borderColor: colours.timerEdge, backgroundColor: colours.timerFace },
  setLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2 },
  setWords: { letterSpacing: 1.1 },
  reveal: { position: "absolute", top: 0, left: 0, bottom: 0, overflow: "hidden" },
  counts: { flex: 1, flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  count: { alignItems: "center", gap: 8 },
  countName: { fontFamily: fonts.bold, letterSpacing: 1.1 },
  box: { gap: 6, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.raised },
  stood: { gap: 0, paddingVertical: 2 },
  stoodRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingVertical: 10 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  dot: { width: 8, height: 8, borderRadius: 4 },
  where: { flexShrink: 1, maxWidth: "50%", textAlign: "right" },
  next: { gap: 6, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  failed: { flexDirection: "row", alignItems: "center", gap: 10 },
  pastScore: { position: "absolute", width: 40, textAlign: "center", fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
  pastHere: { fontFamily: fonts.bold },
  pastDays: { overflow: "visible" },
  pastDay: { position: "absolute", top: 0, textAlign: "center", fontSize: 12 },
  held: { opacity: 0, width: 0, height: 18 },
  foot: { flexDirection: "row", alignItems: "center", gap: 16 },
  // The one main button keeps a faint glow, nothing more, as on the workout's last screen.
  done: { boxShadow: shadows.buttonSoft },
});
