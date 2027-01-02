import { kcalPerMinute, type PhoneLibraryEntry } from "@app/shared";
import { useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Button } from "../../look/Button";
import { Segments } from "../../look/Choice";
import { colours, shadows, sizes, stageGlow } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { PictureTop } from "../../look/PictureTop";
import { WHOLE_PICTURE_FOOT, WholePictureTop } from "../../look/WholePictureTop";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { DEEP_UNDER, litMuscles, sideFor, type Sex, type Side } from "../../library/figure";
import { cameraHere, cameraWithPro, coaches, onThisPhone, questionPictureOf } from "../../camera/cameraExercises";
import { countedBy } from "../../library/filters";
import { addPress, type Plan } from "../../library/myWorkout";
import { keptFrom, numbersOf, ownPlanOf, samePlan } from "../../library/ownSets";
import { oneExercise, planLine, startPlan } from "../../library/workoutSetup";
import { exercisePicture } from "../../library/pictures";
import { weightWords, type Units } from "../../library/records";
import {
  cameraWithProWords,
  COUNTED_WORDS,
  EFFORT_FLAMES,
  EFFORT_WORDS,
  effortOf,
  equipmentLine,
  factWords,
  kindWord,
  levelPlates,
  levelWord,
  muscleLabel,
  muscleLine,
  splitMistake,
  targetLine,
} from "../../library/words";
import { useReducedMotion } from "../../look/Motion";
import { ClipOver, useClipReady } from "./ExerciseClip";
import { useKeepMedia, useOwnPicture } from "./ExerciseImage";
import { voiceFiles } from "../../library/store";
import { Flames, KitMark, Plates } from "./Marks";
import { MuscleFigure, MuscleLeader } from "./MuscleFigure";
import { Records } from "./Records";
import { ProgressPage } from "../progress/ProgressPage";
import { KEEPING_LAST } from "../workout/words";
import { useAskFirst } from "../askFirst";
import { useWorkoutLayer } from "../workout/WorkoutLayer";
import { MyWorkoutFull } from "./MyWorkoutFull";
import { SetUpSheet } from "./SetUpSheet";
import { useMyWorkout, type MyWorkoutHook } from "./useLibrary";
import { useCameraReach } from "./useCameraReach";
import { SeeProButton } from "../pro/SeePro";
import { usePageSize } from "../../look/Sides";

type Tab = "muscles" | "howto" | "mistakes";
const TABS = [
  { value: "muscles", label: "Muscles" },
  { value: "howto", label: "Instructions" },
  { value: "mistakes", label: "Mistakes" },
] as const;

/** An exercise's page, opened over the Library (63a, as drawn): its picture, one strip of facts, its cautions
 *  always in sight under it, calories a minute for the person and their records (63c), then Muscles, How to and
 *  Mistakes; Add to workout held at the foot, and Start beside it (63e). Above them the numbers it starts on, the person's
 *  own or the Library's, with Change (63g, as drawn): the same box My Workout uses. `weightKg` is undefined until the
 *  server has said it. */
export function ExercisePage({
  entry,
  sex,
  units,
  weightKg,
  onWeighed,
  onOpenMine,
  onClose,
  howTo = false,
}: {
  entry: PhoneLibraryEntry;
  sex: Sex | null;
  units: Units;
  weightKg: number | null | undefined;
  /** Progress, opened from Add your weight, has closed: the weight may have changed. */
  onWeighed: () => void;
  /** Opens My Workout, this page closed. */
  onOpenMine: () => void;
  onClose: () => void;
  /** Opened from a workout already done, to read how the exercise is done (its form report, 65i-c): on its instructions, before the person's
   *  own records, with nothing to start or add at its foot. */
  howTo?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(howTo ? "howto" : "muscles");
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [weighing, setWeighing] = useState(false);
  const mine = useMyWorkout();
  const layer = useWorkoutLayer();
  const [full, setFull] = useState(false);
  // An iPhone opens no window of the tabs' (the workout's screen, the questions before a first Start) while this page, a window
  // too, is up: Start only turned into Open workout until the page was closed by hand (41p, seen on GitHub's iPhone). There
  // the page leaves first, and what was pressed goes on once it has gone. Android opens it over the page, as before.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const over = (go: () => void) => {
    if (Platform.OS === "ios") setLeaving(() => go);
    else go();
  };
  // The person's own numbers for this exercise (63g): only theirs, only this exercise's, in its unit; else the Library's.
  const ownSets = layer?.ownSets ?? null;
  const held = ownSets?.view.byExercise.get(entry.id);
  const yours = ownPlanOf(entry, held);
  const numbers = numbersOf(entry, held);
  const start = startPlan(entry);
  // Change's box: what it opened on, and what it holds now (read as it closes, after the box's last change is kept).
  const [draft, setDraft] = useState<Plan | null>(null);
  const opened = useRef<Plan | null>(null);
  const latest = useRef<Plan | null>(null);
  const openSets = () => {
    if (numbers === null) return;
    opened.current = numbers;
    latest.current = numbers;
    setDraft(numbers);
  };
  const changeSets = (plan: Plan) => {
    latest.current = plan;
    setDraft(plan);
  };
  const closeSets = () => {
    const from = opened.current;
    const to = latest.current;
    opened.current = null;
    latest.current = null;
    setDraft(null);
    if (from === null || to === null || ownSets === null) return;
    const kept = keptFrom(entry, from, to, yours !== null);
    if (kept.keep) void ownSets.store.set(entry.id, kept.plan);
  };
  const en = entry.text.en;
  const reach = useCameraReach();
  const countedWay = countedBy(entry, reach);
  const counted = COUNTED_WORDS[countedWay];

  // Its own picture (62a), shown whole, the name under it: its plain wall and floor until it has come, never another
  // exercise's photo (21o). An exercise with none keeps the app's picture of its kind with the name over its foot.
  const ownUri = useOwnPicture(entry.picture);
  // Its voice (53k), and its camera question's picture where the camera counts it (53m-i), asked for as its page opens: Start is on
  // this page. One the camera does not count never opens the question, so its picture is never downloaded (53m-i's review, D3).
  const question = questionPictureOf(entry);
  useKeepMedia(question === null ? voiceFiles(entry.voice) : [...voiceFiles(entry.voice), question]);
  const own = entry.picture === null ? null : { ...entry.picture, uri: ownUri };
  // Its clip (62b), once it has come, plays over the picture, looping with no sound; the button at the band's corner
  // stops and starts it. With the phone's Remove animations on it waits for that button.
  const clipReady = useClipReady(entry.clip);
  const reduced = useReducedMotion();
  const [clipChoice, setClipChoice] = useState<boolean | null>(null);
  // Not moving until the phone has said whether Remove animations is on.
  const clipPlaying = clipChoice ?? reduced === false;
  const tag = (
    <View style={styles.tagRow}>
      <View style={styles.tag}>
        <Icon name={countedWay === "hand" ? "timer" : "camera"} size={13} colour="textSoft" />
        {/* The space after the words: measured a hair too narrow on a small phone, Android put "count" on a line of its own, out of sight (65g). */}
        <Txt kind="tiny" colour="textSoft" style={styles.tagWords}>
          {`${counted} `}
        </Txt>
      </View>
    </View>
  );
  const titles = (
    <View style={[styles.titles, own === null ? styles.titlesOver : null]}>
      <Txt kind="hero">{en.name}</Txt>
      {en.otherNames.length === 0 ? null : <Txt kind="small">{en.otherNames.join(" · ")}</Txt>}
    </View>
  );
  const hero =
    own === null ? (
      <PictureTop picture={exercisePicture(entry.id, entry.kind)} tall={0.9} above={tag} eyebrow={kindWord(entry.kind)} foot={titles} />
    ) : (
      <WholePictureTop
        testID={`page-picture-${entry.id}`}
        uri={own.uri}
        width={own.width}
        height={own.height}
        ground={own.ground}
        wall={own.wall}
        floor={own.floor}
        above={tag}
        over={(above) => <ClipOver id={entry.id} clip={entry.clip} playing={clipPlaying} ground={own.ground} above={above} below={WHOLE_PICTURE_FOOT} />}
        // The button keeps to the side away from KWAZO.
        cornerSide={entry.clip?.mark === "right" ? "left" : "right"}
        {...(clipReady
          ? {
              corner: (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={clipPlaying ? "Pause the clip" : "Play the clip"}
                  onPress={() => {
                    setClipChoice(!clipPlaying);
                  }}
                  hitSlop={6}
                  style={({ pressed }) => [styles.clipButton, pressed ? styles.clipPressed : null]}
                >
                  <Icon name={clipPlaying ? "pause" : "play"} size={18} colour="text" filled />
                </Pressable>
              ),
            }
          : {})}
      />
    );
  // The person's own: calories a minute and their records. Then the exercise's three parts; opened to read how it is done, those first.
  const theirs = (
    <>
      {entry.met === null || weightKg === undefined ? null : (
        <KcalLine met={entry.met} weightKg={weightKg} units={units} onWeight={() => { setWeighing(true); }} />
      )}
      <Records entry={entry} units={units} />
    </>
  );
  const parts = (
    <>
      <Segments options={TABS} selected={tab} onPick={setTab} />
      {tab === "muscles" ? <Muscles entry={entry} sex={sex} /> : tab === "howto" ? <HowTo entry={entry} /> : <Mistakes entry={entry} />}
    </>
  );
  return (
    <CoverPage
      open={leaving === null}
      onGone={() => {
        onClose();
        leaving?.();
      }}
      title={en.name}
      onClose={onClose}
      hero={hero}
      foot={
        howTo || (mine === null && layer === null) ? undefined : (
          <Foot
            entry={entry}
            mine={mine}
            numbers={numbers}
            yours={yours}
            sets={
              ownSets === null || numbers === null
                ? null
                : {
                    line: planLine(numbers, units, entry.set),
                    said: yours !== null && (start === null || !samePlan(yours, start)) ? "Your sets" : ownSets.view.known ? "Suggested" : "To start",
                    onChange: openSets,
                  }
            }
            onOpenMine={onOpenMine}
            over={over}
            onFull={() => {
              setFull(true);
            }}
          />
        )
      }
    >
      {own === null ? null : (
        <View style={styles.under}>
          <Txt kind="eyebrow">{kindWord(entry.kind)}</Txt>
          {titles}
        </View>
      )}
      <Strip entry={entry} over={own === null} yours={yours} />
      <Safety cautions={en.cautions} />
      {howTo ? (
        <>
          {parts}
          {theirs}
        </>
      ) : (
        <>
          {theirs}
          {parts}
        </>
      )}
      {entry.sources.length === 0 ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sources"
          onPress={() => {
            setSourcesOpen(true);
          }}
          style={styles.sourcesLink}
          hitSlop={8}
        >
          <Icon name="info" size={16} colour="textFaint" />
          <Txt kind="tiny">Sources</Txt>
        </Pressable>
      )}
      <Sheet
        open={sourcesOpen}
        title="Sources"
        onClose={() => {
          setSourcesOpen(false);
        }}
      >
        <View style={styles.sources}>
          {entry.sources.map((s) => (
            <Txt key={s.name} kind="small">
              {s.name}
            </Txt>
          ))}
        </View>
      </Sheet>
      {draft === null ? null : (
        <SetUpSheet
          entry={entry}
          plan={draft}
          units={units}
          onChange={changeSets}
          {...(start !== null && !samePlan(draft, start)
            ? {
                onSuggested: () => {
                  changeSets(start);
                },
              }
            : {})}
          onClose={closeSets}
        />
      )}
      <MyWorkoutFull
        open={full}
        onClose={() => {
          setFull(false);
        }}
        onOpenMine={onOpenMine}
      />
      <ProgressPage
        open={weighing}
        first="body"
        onClose={() => {
          setWeighing(false);
          onWeighed();
        }}
      />
    </CoverPage>
  );
}

/** An exercise's cautions in one Safety box that drops down (65b, Kd's drawing of 2026-12-05: *"make it drop down kind of
 *  thing"*; a red box and a triangle for each read as many triangles). Folded as the page opens, its row still shows the
 *  warning sign and how many there are, on every tab, so none is hidden without a word; pressed, they open under it, each
 *  whole and as strong as its source says it (CLAUDE.md §4), and pressed again they fold away. None, no box. */
function Safety({ cautions }: { cautions: readonly string[] }) {
  const [open, setOpen] = useState(false);
  if (cautions.length === 0) return null;
  const count = cautions.length;
  return (
    <View style={styles.safety}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Safety, ${String(count)} ${count === 1 ? "caution" : "cautions"}`}
        onPress={() => {
          setOpen((was) => !was);
        }}
        style={styles.safetyHead}
      >
        <Icon name="warn" size={16} colour="badText" />
        <Txt kind="h3" style={styles.grow}>
          Safety
        </Txt>
        <View style={styles.safetyCount}>
          <Txt kind="small" colour="badText" style={styles.safetyCountWords}>
            {String(count)}
          </Txt>
        </View>
        <Icon name={open ? "up" : "down"} size={18} colour="textSoft" />
      </Pressable>
      {open ? (
        <View style={styles.safetyLines}>
          {cautions.map((c, i) => (
            <View key={`${String(i)}-${c}`} style={[styles.safetyLine, i === 0 ? null : styles.safetyRule]} accessible accessibilityLabel={`Caution: ${c}`}>
              <View style={styles.safetyDot} />
              <Txt kind="body" colour="text" style={styles.grow}>
                {c}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Calories a minute for the person's own weight, reckoned as a saved workout's are; where their weight is not
 *  known, at the weight the server uses then, with the button that opens the place to add it. */
function KcalLine({ met, weightKg, units, onWeight }: { met: number; weightKg: number | null; units: Units; onWeight: () => void }) {
  const k = kcalPerMinute(met, weightKg);
  const at = weightWords(Math.round(k.weightKg * 1000), units);
  return (
    <View style={styles.kcal}>
      <View style={styles.kcalMark}>
        <Icon name="flame" size={16} colour="orange" />
      </View>
      <Txt kind="small" style={styles.grow}>
        {k.known ? `About ${String(k.kcal)} kcal a minute for you, at ${at}` : `About ${String(k.kcal)} kcal a minute at ${at}`}
      </Txt>
      {k.known ? null : <Button label="Add your weight" kind="link" small onPress={onWeight} />}
    </View>
  );
}

/** The page's foot. Above its buttons the numbers it starts on and Change (63g): Suggested, or Your sets once the person
 *  set their own. Add to workout: added once, pressed again it comes out, a full My Workout says so (`onFull`), and the
 *  person's own numbers copied into it as they are now; how many My Workout holds, and the way there. Beside it Start
 *  (63e): this exercise alone, at once, on those numbers, on the workout's own screen, My Workout untouched; while a
 *  workout goes on, Open workout opens that one instead, so a second never starts over it. */
function Foot({
  entry,
  mine,
  numbers,
  yours,
  sets,
  onOpenMine,
  over,
  onFull,
}: {
  entry: PhoneLibraryEntry;
  mine: MyWorkoutHook | null;
  /** The numbers it starts on: the person's own, else the Library's. */
  numbers: Plan | null;
  /** The person's own numbers, which Add to workout copies; null: the workout follows the Library's. */
  yours: Plan | null;
  /** The line above the buttons and its word: "Your sets" (the person's own), "Suggested" (the Library's, the account known to
   *  hold none), or "To start" (the Library's, before the account's list was ever heard on this phone). */
  sets: { line: string; said: "Your sets" | "Suggested" | "To start"; onChange: () => void } | null;
  onOpenMine: () => void;
  /** Does what opens a window of the tabs': at once, or on an iPhone once this page has left. */
  over: (go: () => void) => void;
  onFull: () => void;
}) {
  const layer = useWorkoutLayer();
  // Start asks the training questions first while they are not given (14f).
  const askFirst = useAskFirst();
  // Start pressed while the last workout is still being kept on the phone, as My Workout's Start workout says it: that
  // workout's id, said only while it is still being kept (review L3).
  const [busyFor, setBusyFor] = useState<string | null>(null);
  const id = entry.id;
  const added = mine?.list.includes(id) ?? false;
  const going = layer?.run ?? null;
  const reach = useCameraReach();
  // The workout asks how it is counted wherever the phone's camera counts it; on the free plan, choosing the camera for one
  // that is not one of the 20 free says it comes with KWAZO Pro (Kd's click-through).
  const one = layer === null ? null : oneExercise(entry, (x, measuredIn) => cameraHere(onThisPhone(reach), { id: x, starter: entry.starter }, measuredIn) !== null, numbers);
  // The free plan's camera counts the 20 free exercises alone (63h): another is counted by hand, and a line over Start says
  // that the camera comes with KWAZO Pro. The page's label says what the camera can do on every plan (65f).
  const withPro = cameraWithPro(reach, entry, numbers?.measuredIn ?? entry.set.measuredIn);
  return (
    <View style={styles.foot}>
      {sets === null ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${sets.said}: ${sets.line}. Change`}
          onPress={sets.onChange}
          style={({ pressed }) => [styles.sets, pressed ? styles.setsPressed : null]}
        >
          <View style={styles.grow}>
            <Txt kind="eyebrow" colour={sets.said === "Your sets" ? "orangeLight" : "textSoft"}>
              {sets.said}
            </Txt>
            <Txt kind="strong">{partsTogether(sets.line)}</Txt>
          </View>
          <View style={styles.change}>
            <Icon name="pen" size={16} colour="orangeLight" />
            <Txt kind="strong" colour="orangeLight">
              Change
            </Txt>
          </View>
        </Pressable>
      )}
      {going === null && busyFor !== null && busyFor === (layer?.keeping ?? null) ? (
        <Txt kind="small" colour="text" style={styles.centre}>
          {KEEPING_LAST}
        </Txt>
      ) : null}
      {withPro !== null ? (
        <View style={styles.proLine} testID="camera-pro-line">
          <Txt kind="small" style={styles.grow}>
            {cameraWithProWords(coaches(withPro) ? "camera_coaches" : "camera_counts")}
          </Txt>
          <SeeProButton />
        </View>
      ) : null}
      <View style={styles.footRow}>
        {mine === null ? null : (
          <Button
            label={added ? "Added to workout" : "Add to workout"}
            icon={added ? "check" : "plus"}
            kind={added ? "soft" : "main"}
            say={added ? "Added to workout. Press to take it out" : "Add to workout"}
            style={styles.footAdd}
            onPress={() => {
              const does = addPress(mine.list, id);
              if (does === "remove") mine.remove(id);
              else if (does === "add") mine.add(id, yours);
              else onFull();
            }}
          />
        )}
        {one === null ? null : going === null ? (
          <Button
            label="Start"
            kind="plain"
            icon="play"
            say={`Start ${entry.text.en.name} now`}
            onPress={() => {
              const start = askFirst("training", "Start", () => {
                const result = layer?.start(one.name, one.exercises);
                setBusyFor(result === "busy" ? (layer?.keeping ?? null) : null);
              });
              // The last workout still being kept: said on this page, which stays.
              if ((layer?.keeping ?? null) !== null) start();
              else over(start);
            }}
          />
        ) : (
          <Button
            label="Open workout"
            kind="plain"
            say="Open the workout in progress"
            onPress={() => {
              over(() => layer?.open());
            }}
          />
        )}
      </View>
      {added && mine !== null ? (
        <View style={styles.footLine}>
          <Txt kind="small">{`${String(mine.list.length)} in My Workout`}</Txt>
          <Button label="Open" kind="link" small say="Open My Workout" onPress={onOpenMine} />
        </View>
      ) : null}
    </View>
  );
}

/** The facts strip: target, level, effort, equipment. Over the foot of the app's picture; under an own picture's name.
 *  The target is the numbers the exercise starts on: the person's own (`yours`) where they set them (63g). */
function Strip({ entry, over, yours }: { entry: PhoneLibraryEntry; over: boolean; yours: Plan | null }) {
  const target = targetLine(entry, true, yours);
  const effort = effortOf(entry.met);
  const level = levelWord(entry.level);
  const kit = equipmentLine(entry);
  return (
    <View style={[styles.strip, over ? styles.stripOver : null]}>
      {target === null ? null : (
        <View style={styles.fact} accessible accessibilityLabel={`To start, ${targetLine(entry, false, yours) ?? target}`}>
          <Txt style={styles.factBig} numberOfLines={1} fit>
            {factWords(target)}
          </Txt>
          <Txt kind="tiny" numberOfLines={1} fit>
            {entry.set.measuredIn === "reps" ? "Sets × reps" : "Sets × time"}
          </Txt>
        </View>
      )}
      <View style={[styles.fact, styles.factLine]} accessible accessibilityLabel={`Level, ${level}`}>
        <View style={styles.factArt}>
          <Plates lit={levelPlates(entry.level)} scale={1.25} />
        </View>
        {/* One word: it grows smaller on a narrow phone, never broken in two ("Intermediat / e"). */}
        <Txt kind="tiny" numberOfLines={1} fit>
          {level}
        </Txt>
      </View>
      {effort === null ? null : (
        <View style={[styles.fact, styles.factLine]} accessible accessibilityLabel={EFFORT_WORDS[effort]}>
          <View style={styles.factArt}>
            <Flames lit={EFFORT_FLAMES[effort]} size={17} />
          </View>
          <Txt kind="tiny" numberOfLines={2} style={styles.centre}>
            {EFFORT_WORDS[effort]}
          </Txt>
        </View>
      )}
      <View style={[styles.fact, styles.factLine]} accessible accessibilityLabel={kit}>
        <View style={styles.factArt}>
          <KitMark item={entry.equipment[0]} size={0.8} />
        </View>
        <Txt kind="tiny" numberOfLines={2} style={styles.centre}>
          {kit}
        </Txt>
      </View>
    </View>
  );
}

function Muscles({ entry, sex }: { entry: PhoneLibraryEntry; sex: Sex | null }) {
  const { width } = usePageSize();
  const lit = litMuscles(entry.muscles);
  const figure = Math.min(150, Math.floor((width - sizes.edge * 2 - 32 - 26) / 2));
  // The back figure's tag ends 4 short of the box round the two figures, which stand in its middle (`figures`).
  const tagReach = figure + (width - sizes.edge * 2 - (figure * 2 + 26)) / 2 - 4;
  const labelled = entry.muscles.main[0];
  const labelSide: Side = sideFor(entry.muscles.main);
  const rows = [
    { key: "main", title: "Primary", swatch: styles.swMain, words: entry.muscles.main },
    { key: "also", title: "Secondary", swatch: styles.swAlso, words: entry.muscles.also },
    { key: "steady", title: "Stabilisers", swatch: styles.swSteady, words: entry.muscles.steady },
  ].filter((r) => r.words.length > 0);
  return (
    <>
      {/* The person's own figure only: none until their setup answer is known, never the other one. */}
      {sex === null ? null : (
        <View style={styles.stage}>
          <View style={styles.stageHead}>
            <Txt kind="eyebrow">Muscles worked</Txt>
          </View>
          <View style={styles.figures}>
            {(["front", "back"] as const).map((side) => (
              <View key={side} style={styles.figureCol}>
                <View style={{ width: figure }}>
                  <MuscleFigure sex={sex} side={side} lit={lit} width={figure} />
                  {labelled !== undefined && side === labelSide ? <MuscleLeader sex={sex} side={side} muscle={DEEP_UNDER[labelled] ?? labelled} name={muscleLabel(labelled).name} width={figure} reach={side === "back" ? tagReach : null} /> : null}
                </View>
                <Txt kind="tiny">{side === "front" ? "FRONT" : "BACK"}</Txt>
              </View>
            ))}
          </View>
        </View>
      )}
      <View style={styles.legend}>
        {rows.map((r) => (
          <View key={r.key} style={styles.legendRow}>
            <View style={[styles.swatch, r.swatch]} />
            <View style={styles.grow}>
              <Txt kind="tiny">{r.title}</Txt>
              <Txt kind="strong">{muscleLine(r.words)}</Txt>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function HowTo({ entry }: { entry: PhoneLibraryEntry }) {
  const { width } = usePageSize();
  const steps = entry.text.en.steps;
  const card = width - sizes.edge * 2 - 44;
  const step = card + 12;
  const [at, setAt] = useState(0);
  const landed = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setAt(Math.max(0, Math.min(steps.length - 1, Math.round(e.nativeEvent.contentOffset.x / step))));
  };
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        onMomentumScrollEnd={landed}
        style={styles.steps}
        contentContainerStyle={styles.stepsInner}
      >
        {steps.map((s, i) => (
          <View key={s} style={[styles.stepCard, { width: card }, i === at ? null : styles.stepAway]} accessible accessibilityLabel={`Step ${String(i + 1)} of ${String(steps.length)}. ${s}`}>
            <Txt style={styles.stepNumber}>{String(i + 1).padStart(2, "0")}</Txt>
            <Txt kind="tiny">{`Step ${String(i + 1)} of ${String(steps.length)}`}</Txt>
            <Txt kind="strong" style={styles.stepWords}>
              {s}
            </Txt>
            <View style={styles.dots}>
              {steps.map((_, d) => (
                <View key={d} style={[styles.dot, d === i ? styles.dotOn : null]} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.about}>
        <Txt kind="eyebrow">About</Txt>
        <Txt>{entry.text.en.about}</Txt>
      </View>
    </>
  );
}

/** Each mistake as what goes wrong (its first sentence) above how to put it right (the rest). */
function Mistakes({ entry }: { entry: PhoneLibraryEntry }) {
  return (
    <View style={styles.mistakes}>
      {entry.text.en.mistakes.map((m) => {
        const { wrong, fix } = splitMistake(m.says);
        return (
          <View key={m.id} style={styles.mistake}>
            <View style={styles.wrong}>
              <View style={[styles.mark, styles.markBad]}>
                <Icon name="x" size={13} colour="badText" />
              </View>
              <Txt kind="strong" style={styles.grow}>
                {wrong}
              </Txt>
            </View>
            {fix === null ? null : (
              <View style={styles.fix}>
                <View style={[styles.mark, styles.markGood]}>
                  <Icon name="check" size={13} colour="goodText" />
                </View>
                <Txt kind="small" style={styles.grow}>
                  {fix}
                </Txt>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** A numbers line that breaks only between its parts ("4 × 10 reps · 20 kg ·" over "rest 1:00"), never inside one
 *  ("rest" over "1:00"): each number is held to the word beside it. */
function partsTogether(line: string): string {
  return line
    .replace(/ × /g, "\u00A0×\u00A0")
    .replace(/(\d) (?=[a-z])/g, "$1\u00A0")
    .replace(/\b(rest|sets?) (?=\d)/g, "$1\u00A0");
}

const styles = StyleSheet.create({
  // The clip's pause button, on its own see-through backing at the band's corner, as the page's top buttons are.
  clipButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colours.overWords, borderWidth: 1, borderColor: colours.lineStrong },
  clipPressed: { opacity: 0.85 },
  grow: { flex: 1 },
  centre: { textAlign: "center" },
  kcal: { flexDirection: "row", alignItems: "center", gap: 10 },
  kcalMark: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  foot: { gap: 10 },
  // The numbers it starts on, above the foot's buttons; the whole box opens Change, its words wrapping at the largest text.
  sets: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, borderRadius: 18, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.raised },
  setsPressed: { backgroundColor: colours.box },
  change: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: sizes.press, paddingHorizontal: 14, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  // One line where both fit; at the largest text on a small phone Start goes under Add to workout, in the middle.
  footRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 10 },
  footAdd: { flexGrow: 1 },
  footLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  // The line and its button side by side: one row less in the foot, which stays on screen (21e-iv-b's walk, a small phone).
  proLine: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 },
  // Clear of the close button beside it (44 and a gap of 8): on a closed folding phone's narrow front the words take two lines (65f).
  tagRow: { alignItems: "flex-end", paddingLeft: 52 },
  tagWords: { flexShrink: 1 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 30, paddingHorizontal: 12, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.overPicture },
  titles: { gap: 4 },
  // Over the app's picture the strip comes up over the picture's foot, under the name.
  titlesOver: { paddingBottom: 44 },
  stripOver: { marginTop: -44 },
  under: { gap: 8 },
  strip: {
    flexDirection: "row",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.overWords,
    boxShadow: shadows.lift,
  },
  fact: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 4 },
  factLine: { borderLeftWidth: 1, borderLeftColor: colours.line },
  factBig: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: colours.text },
  factArt: { minHeight: 26, alignItems: "center", justifyContent: "center" },
  safety: { borderRadius: sizes.boxRadius, borderWidth: 1, borderColor: colours.lineStrong, backgroundColor: colours.box, overflow: "hidden" },
  safetyHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 12, paddingHorizontal: 16 },
  safetyCount: { minWidth: 26, paddingHorizontal: 8, paddingVertical: 1, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.badLine, backgroundColor: colours.badFill, alignItems: "center" },
  safetyCountWords: { fontFamily: fonts.semibold },
  safetyLines: { paddingHorizontal: 16, paddingBottom: 6, borderTopWidth: 1, borderTopColor: colours.line },
  safetyLine: { flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 10 },
  safetyRule: { borderTopWidth: 1, borderTopColor: colours.line },
  safetyDot: { width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: colours.badText },
  stage: { borderRadius: 24, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box, experimental_backgroundImage: stageGlow, paddingBottom: 10 },
  stageHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 14, paddingTop: 12 },
  sourcesLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: sizes.press },
  sources: { gap: 10 },
  figures: { flexDirection: "row", justifyContent: "center", gap: 26, paddingTop: 22 },
  figureCol: { alignItems: "center", gap: 8 },
  legend: { gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box },
  legendRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  swatch: { width: 14, height: 14, borderRadius: 4, marginTop: 2 },
  swMain: { backgroundColor: colours.orange, boxShadow: `0 0 8px ${colours.orange}` },
  swAlso: { backgroundColor: colours.muscleAlso },
  swSteady: { backgroundColor: colours.muscleSteady, borderWidth: 1.5, borderStyle: "dashed", borderColor: colours.orangeLight },
  steps: { marginHorizontal: -sizes.edge },
  stepsInner: { gap: 12, paddingHorizontal: sizes.edge },
  stepCard: { minHeight: 230, gap: 8, padding: 20, borderRadius: 24, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.raised },
  stepAway: { opacity: 0.5, borderColor: colours.line },
  stepNumber: { fontFamily: fonts.bold, fontSize: 56, lineHeight: 60, color: colours.orangeLight },
  stepWords: { marginTop: 4 },
  dots: { flexDirection: "row", gap: 6, marginTop: "auto", paddingTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colours.lineStrong },
  dotOn: { width: 22, backgroundColor: colours.orange },
  about: { gap: 6, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box },
  mistakes: { gap: 10 },
  mistake: { borderRadius: 18, borderWidth: 1, borderColor: colours.line, overflow: "hidden" },
  wrong: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colours.badFill },
  fix: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 11, paddingHorizontal: 14, backgroundColor: colours.goodFill, borderTopWidth: 1, borderTopColor: colours.line },
  mark: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  markBad: { backgroundColor: colours.badFill },
  markGood: { backgroundColor: colours.goodFill },
});
