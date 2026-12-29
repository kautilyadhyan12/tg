import { EXERCISE_KINDS, type PhoneLibraryEntry } from "@app/shared";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useAcross } from "../../look/Across";
import { Button } from "../../look/Button";
import { Card } from "../../look/Card";
import { Chip } from "../../look/Chip";
import { colours, sizes, stageGlow } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Page } from "../../look/Page";
import { WholePictureTop } from "../../look/PictureTop";
import { fonts, Txt } from "../../look/Txt";
import type { Lit, Sex } from "../../library/figure";
import { applyFilters, drawnMuscle, FILTER_GROUPS, NO_FILTERS, pickedCount, pickedShapes, toggle, type Filters } from "../../library/filters";
import { orderWords, searchExercises } from "../../library/search";
import { addPress } from "../../library/myWorkout";
import { ownPlanOf, type OwnShown } from "../../library/ownSets";
import { COUNT_SAID_FROM, offered, type LibraryFile } from "../../library/store";
import { kindWord } from "../../library/words";
import { ExerciseCard } from "./ExerciseCard";
import { ExercisePage } from "./ExercisePage";
import { choiceWord, FiltersPage, Tag } from "./Filters";
import { FindByMuscle } from "./FindByMuscle";
import { MuscleFigure } from "./MuscleFigure";
import { MyWorkoutFull } from "./MyWorkoutFull";
import type { Units } from "../../library/records";
import { useWorkoutLayer } from "../workout/WorkoutLayer";
import { useKeeper } from "./useKeeper";
import { useMyWorkoutMedia } from "./useMyWorkoutMedia";
import { useLibrary, useMyWorkout, useSetupFacts, type MyWorkoutHook } from "./useLibrary";
import { useCameraReach } from "./useCameraReach";

const NO_LIST: readonly string[] = [];
const NOTHING_LIT: ReadonlyMap<string, Lit> = new Map<string, Lit>();

/** Workout → Exercises (ROADMAP Stage 5 63a, spec Part 2 §13.6): the Exercise Library kept on the phone,
 *  searched there, narrowed by Filters or Find by muscle (63b) or a kind, each exercise's page opened over the tab
 *  (or over the body). The kind chips and Filters' Kind are one choice. `parts`: Exercises · My Workout · Running,
 *  under the picture. Each card's plus adds its exercise to My Workout (63e). The tabs, the search, Filters, the picked
 *  filters and the kind chips stay at the top while the cards scroll (63f, Kd 2026-12-01); once Find by muscle's card is
 *  out of sight, a small body button beside Filters opens it. Each card says the numbers its exercise starts on, the
 *  person's own where they set them (63g), read again from the account each time the Library opens. */
export function LibraryPart({ parts, units, onOpenMine, file, asked = 0 }: { parts: ReactNode; units: Units; onOpenMine: () => void; file?: LibraryFile; asked?: number }) {
  const { state, again } = useLibrary(file);
  const facts = useSetupFacts();
  const sex = facts.sex;
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtering, setFiltering] = useState(false);
  const [finding, setFinding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const mine = useMyWorkout();
  // A change made here, with a card's plus or an exercise's page, saves a named workout by itself too (64c).
  useKeeper(state.kind === "ready" ? state.library : null);
  useMyWorkoutMedia(state.kind === "ready" ? state.library : null, mine?.list ?? NO_LIST);
  const ownSets = useWorkoutLayer()?.ownSets ?? null;
  const ownStore = ownSets?.store ?? null;
  // The person's own numbers as their account holds them now, so a change made on another phone shows here (63g): read when
  // the Library opens and again when the app comes back to it, as My Workout reads its list.
  useEffect(() => {
    if (ownStore === null) return undefined;
    void ownStore.refresh();
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void ownStore.refresh();
    });
    return () => {
      heard.remove();
    };
  }, [ownStore]);
  const [full, setFull] = useState(false);
  const openFull = useCallback(() => {
    setFull(true);
  }, []);
  // The Library asked for from outside (the workout's New workout): its list, never the page a workout was started from.
  const [askedSeen, setAskedSeen] = useState(asked);
  // Find by muscle's card under the bar (63f): where its foot is in the boxes, how far the bar covers them, and so whether
  // it is out of sight. Said only when it changes, so the cards are not drawn again as the page scrolls.
  const cardFoot = useRef<number | null>(null);
  // Pressed into, the search moves to the top of the screen, so what it finds shows over the keyboard as it is typed.
  const barUp = useRef<(() => void) | null>(null);
  const covered = useRef(0);
  const [cardUnder, setCardUnder] = useState(false);
  // Where the picked filters' line and the kinds' line are slid to, the same for the bar in the page and the fixed one.
  const tagsAt = useRef(0);
  const kindsAt = useRef(0);
  const judge = () => {
    const under = cardFoot.current !== null && covered.current >= cardFoot.current;
    setCardUnder((was) => (was === under ? was : under));
  };
  if (askedSeen !== asked) {
    setAskedSeen(asked);
    setOpen(null);
  }

  const library = state.kind === "ready" ? state.library : null;
  const live = useMemo(() => (library === null ? [] : offered(library)), [library]);
  const kinds = useMemo(() => {
    const present = new Set(live.map((e) => e.kind));
    const known: string[] = EXERCISE_KINDS.filter((k) => present.has(k));
    return [...known, ...[...present].filter((k) => !known.includes(k)).sort()];
  }, [live]);
  // What search alone shows: Filters counts within it, so its numbers are the list's.
  const searched = useMemo(() => searchExercises(live, search), [live, search]);
  // Where the camera counts for this person (21e-iv-b): the Camera filter shows what their workout will count.
  const reach = useCameraReach();
  const shown = useMemo(() => {
    const kept = new Set(applyFilters(searched, filters, reach));
    return searched.filter((e) => kept.has(e));
  }, [searched, filters, reach]);
  const opened = library?.exercises.find((e) => e.id === open) ?? null;
  const searching = search.trim() !== "";
  const order = searching ? null : orderWords(shown);
  // The Library's whole number is said once it is a big one (`COUNT_SAID_FROM`).
  const wholeCounted = live.length >= COUNT_SAID_FROM;
  const picked = pickedCount(filters);
  // The choices beside the kind, shown as tags: the kind has its own chips.
  const tags = FILTER_GROUPS.filter((g) => g !== "kind").flatMap((g) => filters[g].map((v) => ({ group: g, value: v })));
  const cardShown = !searching && tags.length === 0 && sex !== null;
  const clearAll = () => {
    setSearch("");
    setFilters(NO_FILTERS);
  };

  const top = (
    <WholePictureTop
      picture="elder"
      fade="lightWords"
      eyebrow="Exercise Library"
      foot={
        <Txt kind="hero" numberOfLines={1}>
          {wholeCounted ? `${String(live.length)} Exercises` : "Exercises"}
        </Txt>
      }
    />
  );

  const ready = state.kind === "ready";
  // Drawn twice by the page, in the page and fixed over it (63f): each sideways line keeps one place for both copies.
  const bar = (shown: boolean) => (
    <>
      {parts}
      {ready ? (
        <>
          <View style={styles.searchRow}>
            <View style={styles.grow}>
              <Field label="Search exercises" bare icon="search" iconBare value={search} onChange={setSearch} placeholder="Search exercises" maxLength={60} onFocus={() => barUp.current?.()} />
            </View>
            {sex === null || (cardShown && !cardUnder) ? null : <BodyButton sex={sex} library={live} onOpen={() => { setFinding(true); }} />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={picked === 0 ? "Filters" : `Filters, ${String(picked)} on`}
              onPress={() => { setFiltering(true); }}
              style={({ pressed }) => [styles.filter, picked === 0 ? null : styles.filterOn, pressed ? styles.pressed : null]}
            >
              <Icon name="sliders" size={20} colour={picked === 0 ? "text" : "orange"} />
              {picked === 0 ? null : (
                <View style={styles.badgeCount}>
                  <Txt kind="tiny" colour="onOrange" style={styles.bold}>
                    {String(picked)}
                  </Txt>
                </View>
              )}
            </Pressable>
          </View>
          {tags.length === 0 ? null : (
            // One line that slides sideways, so the bar never grows with the choices; Clear all always in sight beside it.
            <View style={styles.tagRow}>
              <SideLine testID="tags-line" shown={shown} at={tagsAt} style={styles.tagLine} contentStyle={styles.tags}>
                {tags.map((t) => (
                  <Tag key={`${t.group}-${t.value}`} label={choiceWord(t.group, t.value)} onRemove={() => { setFilters((f) => toggle(f, t.group, t.value)); }} />
                ))}
              </SideLine>
              <Button label="Clear all" kind="link" small onPress={() => { setFilters(NO_FILTERS); }} />
            </View>
          )}
          {kinds.length === 0 ? null : (
            <SideLine testID="kinds-line" shown={shown} at={kindsAt} style={styles.sideways} contentStyle={styles.kinds}>
              <Chip label="All" on={filters.kind.length === 0} onPress={() => { setFilters((f) => ({ ...f, kind: [] })); }} />
              {kinds.map((k) => (
                <Chip
                  key={k}
                  label={kindWord(k)}
                  on={filters.kind.includes(k)}
                  onPress={() => {
                    // A lit kind is let go; another is picked alone, as one chip of a row.
                    setFilters((f) => ({ ...f, kind: f.kind.includes(k) ? f.kind.filter((x) => x !== k) : [k] }));
                  }}
                />
              ))}
            </SideLine>
          )}
        </>
      ) : null}
    </>
  );

  return (
    <Page
      top={top}
      bar={bar}
      barUp={barUp}
      onCovered={(y) => {
        covered.current = y;
        judge();
      }}
    >
      {state.kind === "failed" || state.kind === "none" ? (
        <Card style={styles.middle}>
          <View style={styles.badge}>
            <Icon name={state.kind === "none" ? "dumbbell" : "wifioff"} size={24} colour="orange" />
          </View>
          <Txt kind="h3">{state.kind === "none" ? "Exercises aren’t available yet" : "Couldn’t load the exercises"}</Txt>
          {state.kind === "none" ? null : <Txt kind="small">Check your connection.</Txt>}
          <Button label="Try again" kind="plain" small style={styles.self} onPress={again} />
        </Card>
      ) : state.kind === "loading" ? (
        <Txt kind="small" style={styles.centre}>
          Loading exercises…
        </Txt>
      ) : (
        <>
          {!cardShown ? null : (
            <MuscleCard
              sex={sex}
              library={live}
              onOpen={() => { setFinding(true); }}
              onFoot={(foot) => {
                cardFoot.current = foot;
                judge();
              }}
            />
          )}
          {shown.length === 0 ? (
            <View style={styles.none}>
              {sex === null ? null : (
                <View style={styles.faint}>
                  <MuscleFigure sex={sex} side="front" lit={NOTHING_LIT} width={64} />
                </View>
              )}
              <Txt kind="h3" style={styles.centre}>
                {/* The search's own word only when the search finds nothing; where it finds something the filters hide, it is
                    the filters that leave nothing. */}
                {searching && searched.length === 0 ? `No exercises match “${search.trim()}”` : picked > 0 ? "No exercises match these filters" : "No exercises here yet"}
              </Txt>
              <Txt kind="small" style={styles.centre}>
                Try another word, or clear your search and filters.
              </Txt>
              <Button
                label="Clear search and filters"
                kind="plain"
                small
                style={styles.self}
                onPress={clearAll}
              />
            </View>
          ) : (
            <>
              {wholeCounted || searching || picked > 0 ? (
                <Txt kind="small" colour="textFaint">
                  {`${String(shown.length)} ${shown.length === 1 ? "exercise" : "exercises"}${order === null ? "" : ` · ${order}`}`}
                </Txt>
              ) : null}
              <Cards entries={shown} sex={sex} mine={mine} own={ownSets?.view.byExercise ?? null} onOpen={setOpen} onFull={openFull} />
            </>
          )}
        </>
      )}
      <FiltersPage
        open={filtering}
        list={searched}
        counted={wholeCounted || searching}
        applied={filters}
        sex={sex}
        onShow={(next) => {
          setFilters(next);
          setFiltering(false);
        }}
        onClose={() => {
          setFiltering(false);
        }}
      />
      {sex === null ? null : (
        <FindByMuscle
          open={finding}
          sex={sex}
          list={applyFilters(searched, { ...filters, muscle: [] }, reach)}
          first={null}
          act="Show in Library"
          onAct={(m) => {
            setFilters((f) => ({ ...f, muscle: [m] }));
            setFinding(false);
          }}
          onOpen={setOpen}
          onClose={() => {
            setFinding(false);
          }}
        />
      )}
      <MyWorkoutFull
        open={full}
        onClose={() => {
          setFull(false);
        }}
        onOpenMine={onOpenMine}
      />
      {opened === null || library === null ? null : (
        <ExercisePage
          entry={opened}
          sex={sex}
          units={units}
          weightKg={facts.weightKg}
          onWeighed={facts.again}
          onOpenMine={() => {
            setOpen(null);
            onOpenMine();
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </Page>
  );
}

/** The card that opens Find by muscle (as drawn): the person's own figure, front and back, lit where
 *  the Library's exercises work most. */
function MuscleCard({ sex, library, onOpen, onFoot }: { sex: Sex; library: readonly PhoneLibraryEntry[]; onOpen: () => void; onFoot: (y: number) => void }) {
  const lit = useLit(library);
  return (
    <Pressable
      testID="muscle-card"
      accessibilityRole="button"
      accessibilityLabel="Find by muscle. Tap a muscle on the body."
      onPress={onOpen}
      onLayout={(e) => {
        onFoot(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
      }}
      style={({ pressed }) => [styles.muscleCard, pressed ? styles.pressed : null]}
    >
      <View style={[styles.grow, styles.muscleWords]}>
        <Txt kind="eyebrow">Find by muscle</Txt>
        <Txt kind="strong">Tap a muscle on the body</Txt>
        <Txt kind="small">Front and back</Txt>
      </View>
      <MuscleFigure sex={sex} side="front" lit={lit} width={34} />
      <MuscleFigure sex={sex} side="back" lit={lit} width={34} />
    </Pressable>
  );
}

/** A line that slides sideways, in one copy of the bar: where it is slid to is kept in `at` while it is the copy shown,
 *  and it goes there when it comes into view, so the bar does not jump as the two copies change over (63f review L2). */
function SideLine({
  testID,
  shown,
  at,
  style,
  contentStyle,
  children,
}: {
  testID: string;
  shown: boolean;
  at: RefObject<number>;
  style: StyleProp<ViewStyle>;
  contentStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const line = useRef<ScrollView>(null);
  useEffect(() => {
    if (shown) line.current?.scrollTo({ x: at.current, animated: false });
  }, [shown, at]);
  return (
    <ScrollView
      ref={line}
      testID={testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={(e) => {
        if (shown) at.current = e.nativeEvent.contentOffset.x;
      }}
      style={style}
      contentContainerStyle={contentStyle}
    >
      {children}
    </ScrollView>
  );
}

/** Where the Library's exercises work most, lit on the body. */
function useLit(library: readonly PhoneLibraryEntry[]): ReadonlyMap<string, Lit> {
  return useMemo(() => pickedShapes({ ...NO_FILTERS, muscle: [...new Set(library.flatMap((e) => e.muscles.main).map(drawnMuscle))] }), [library]);
}

/** Find by muscle beside Filters once its card is out of sight (63f): the same body, front and back, small. */
function BodyButton({ sex, library, onOpen }: { sex: Sex; library: readonly PhoneLibraryEntry[]; onOpen: () => void }) {
  const lit = useLit(library);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Find by muscle" onPress={onOpen} style={({ pressed }) => [styles.filter, styles.body, pressed ? styles.pressed : null]}>
      <MuscleFigure sex={sex} side="front" lit={lit} width={15} />
      <MuscleFigure sex={sex} side="back" lit={lit} width={15} />
    </Pressable>
  );
}

/** The cards, drawn again only when what they show changes (65b): every card and its muscle figure was drawn again each
 *  time the bar changed as the page scrolled past Find by muscle, and that kept the app busy long enough to leave the
 *  fixed bar over the Library's picture after a flick back to the top (Kd's "the bar is like stuck"). */
const Cards = memo(Grid);

/** Two cards a row on a phone, three or four on a tablet (21h-iii-a); an unfilled last row keeps each card its share. Each card's plus adds it to My Workout, or takes it out, with the
 *  person's own numbers for it copied as they are now (63g); a full My Workout takes no more and says so (`onFull`). */
function Grid({
  entries,
  sex,
  mine,
  own,
  onOpen,
  onFull,
}: {
  entries: readonly PhoneLibraryEntry[];
  sex: Sex | null;
  mine: MyWorkoutHook | null;
  /** The person's own numbers, by exercise; null with nobody signed in. */
  own: ReadonlyMap<string, OwnShown> | null;
  onOpen: (id: string) => void;
  onFull: () => void;
}) {
  const plus = (e: PhoneLibraryEntry) => {
    if (mine === null) return;
    const does = addPress(mine.list, e.id);
    if (does === "remove") mine.remove(e.id);
    else if (does === "add") mine.add(e.id, ownPlanOf(e, own?.get(e.id)));
    else onFull();
  };
  const across = useAcross(2, 240, 4);
  const rows: PhoneLibraryEntry[][] = [];
  for (let i = 0; i < entries.length; i += across) rows.push(entries.slice(i, i + across));
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row.map((e) => e.id).join("+")} style={styles.row}>
          {row.map((e) => (
            <ExerciseCard
              key={e.id}
              entry={e}
              sex={sex}
              yours={ownPlanOf(e, own?.get(e.id))}
              onOpen={() => {
                onOpen(e.id);
              }}
              {...(mine === null
                ? {}
                : {
                    added: mine.list.includes(e.id),
                    onAdd: () => {
                      plus(e);
                    },
                  })}
            />
          ))}
          {Array.from({ length: across - row.length }, (_, k) => (
            <View key={`room${String(k)}`} style={styles.gap} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.85 },
  bold: { fontFamily: fonts.bold },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  filter: { width: 52, height: 52, alignItems: "center", justifyContent: "center", borderRadius: sizes.round, borderWidth: 1, borderColor: colours.fieldLine, backgroundColor: colours.field },
  filterOn: { borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  badgeCount: { position: "absolute", top: -2, right: -2, minWidth: 20, minHeight: 20, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", borderRadius: sizes.round, backgroundColor: colours.orange },
  muscleCard: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: sizes.boxRadius, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.box, experimental_backgroundImage: stageGlow },
  muscleWords: { gap: 4 },
  body: { flexDirection: "row", gap: 2 },
  tagRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tagLine: { flex: 1, marginLeft: -sizes.edge },
  tags: { alignItems: "center", gap: 8, paddingLeft: sizes.edge, paddingRight: 4 },
  sideways: { marginHorizontal: -sizes.edge },
  kinds: { gap: 10, paddingHorizontal: sizes.edge },
  grid: { gap: 10 },
  row: { flexDirection: "row", gap: 10 },
  gap: { flex: 1 },
  none: { alignItems: "center", gap: 10, paddingTop: 24, paddingHorizontal: 8 },
  faint: { opacity: 0.6 },
  centre: { textAlign: "center" },
  self: { alignSelf: "center" },
  middle: { alignItems: "center", gap: 10 },
  badge: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colours.orangeFill, borderWidth: 1, borderColor: colours.orangeLine },
});
