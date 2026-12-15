import { PLANNED_WORKOUT_LIMITS, type PhoneLibraryEntry } from "@app/shared";
import { useEffect, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Button } from "../../look/Button";
import { colours, sizes } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import type { KeepLine } from "../../library/keeper";
import { fromSaved, NAME_MOST, nameOf as cleanName } from "../../library/myWorkout";
import { ExerciseThumb } from "./ExerciseImage";
import { deleteToSave, freeLimit, fullWords, rebased, savedState, tooLongWords, type Planned, type ShownSaved } from "../../library/savedWorkouts";
import { planOf } from "../../library/workoutSetup";
import type { KeeperHook } from "./useKeeper";
import type { MyWorkoutHook } from "./useLibrary";
import { useWorkoutLayer } from "../workout/WorkoutLayer";
import { SeeProButton } from "../pro/SeePro";
import { useProState } from "../pro/ProState";

// Saved workouts on My Workout (ROADMAP Stage 5 64a-iv, 64c as drawn): under Start workout, a line that says whether My
// Workout is saved, which it is by itself once it has a name (64c), with Create workout and Make a copy; the person's saved
// workouts under it, the newest three and See all; a press loads one, asking first only where My Workout holds what
// nothing keeps; the bin deletes one, asking first.

/** Shown on the page; the rest are under See all. */
export const SAVED_SHOWN = 3;
const SETS_MOST = PLANNED_WORKOUT_LIMITS.setsMost;

const plural = (n: number, one: string): string => `${String(n)} ${n === 1 ? one : `${one}s`}`;
/** A full list, said where a new workout waits for room: the free plan's 2 said as its own (21e-iv-b). */
const fullToSave = (most: number, kept: number): string => `${fullWords(most, kept, freeLimit(most, "savedMost"))} ${deleteToSave(most, kept, "save this one")}`;
/** More exercises than the person's plan saves in one (21e-iv-b). */
const tooLongToSave = (most: number, count: number): string => tooLongWords(most, count, freeLimit(most, "exercisesMost"));
const LOST_WORDS = "This workout couldn't be saved.";
const WAITING_WORDS = "Not saved yet. Connect to the internet.";

/** `leave`: My Workout holds what nothing keeps, and the person pressed a saved workout (`to`, its id) or Create workout
 *  (`to` null): save it first, or not. `new`: the name of a new workout. `copy`: the name of a copy. */
type Box = { kind: "leave"; to: string | null } | { kind: "new" } | { kind: "copy" } | { kind: "delete"; id: string } | { kind: "all"; asking: string | null };
/** `holds`: the saved workout an "is in My Workout" line is about; the line goes once My Workout holds another, or none. */
type Said = { text: string; bad: boolean; holds?: string } | null;

interface Props {
  mine: MyWorkoutHook;
  planned: Planned;
  entryOf: (id: string) => PhoneLibraryEntry | null;
  keeper: KeeperHook;
  /** Opens the workout's name, at the top of My Workout, for typing. */
  onName: () => void;
}

/** The line under Start workout, the saved workouts under it, and their boxes. */
export function SavedPart({ mine, planned, entryOf, keeper, onName }: Props) {
  const saved = useWorkoutLayer()?.saved ?? null;
  const { height } = useWindowDimensions();
  const [box, setBox] = useState<Box | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [boxSaid, setBoxSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  // The person's list is read when My Workout opens and when the app comes back to it, and again whenever their plan changes:
  // the limits it says are the plan's, so a person who has just paid is never left with the free plan's (21e-iv-b round one,
  // H1: Google Play's box brings the app back before the purchase reaches the server).
  const reading = saved?.store ?? null;
  const plan = useProState().now;
  useEffect(() => {
    if (reading === null) return undefined;
    void reading.refresh();
    const heard = AppState.addEventListener("change", (next) => {
      if (next === "active") void reading.refresh();
    });
    return () => {
      heard.remove();
    };
  }, [reading, plan]);
  // My Workout takes the time the account keeps for this phone's own save (re-check, L3).
  const moved = saved === null ? null : rebased(mine.workout, saved.view.list);
  useEffect(() => {
    if (moved !== null && mine.workout.from !== null) mine.link(mine.workout.from, moved);
  }, [moved, mine]);
  if (saved === null) return null;
  const { view, store } = saved;
  const list = view.list;
  const count = mine.workout.items.length;
  const startOf = (id: string) => planOf({ id, plan: null }, entryOf(id));
  const { linked, same, newer } = savedState(mine.workout, list, startOf);
  const line = keeper.line;
  const full = view.most > 0 && list.length >= view.most;
  // A copy is a new saved workout: never of more exercises than the person's plan saves (21e-iv-b).
  const copyTooLong = view.exercisesMost > 0 && planned.exercises.length > view.exercisesMost;
  const nameOf = (id: string) => list.find((e) => e.id === id)?.name ?? "This workout";

  const close = () => {
    setBox(null);
    setBoxSaid(null);
  };

  /** A new, empty workout: its name asked first. */
  const askName = () => {
    setNewName("");
    setBoxSaid(null);
    setBox({ kind: "new" });
  };

  const load = async (id: string) => {
    const name = nameOf(id);
    setBusy(true);
    const got = await store.whole(id);
    // A change made while it was read is kept first, under the workout it belongs to.
    await keeper.flush();
    setBusy(false);
    close();
    if (got.kind === "ok") {
      mine.load(fromSaved(id, got.name, got.exercises, got.editedAt));
      setSaid({ text: `${got.name} is in My Workout.`, bad: false, holds: id });
    } else if (got.kind === "gone") setSaid({ text: `${name} is no longer in your saved workouts.`, bad: true });
    else setSaid({ text: `Couldn't load ${name}. Check your internet connection and try again.`, bad: true });
  };

  const goTo = (to: string | null) => {
    if (to === null) askName();
    else void load(to);
  };

  /** Before another workout takes My Workout's place, what waits for its pause is kept; only what is still not saved after
   *  that is asked about, as any app asks (64a-iv; round one H1): a named workout is saved by then (64c). */
  const leaveFor = async (to: string | null) => {
    if (count === 0) {
      goTo(to);
      return;
    }
    setBusy(true);
    const after = await keeper.flush();
    setBusy(false);
    if (after.kind === "saved") goTo(to);
    else setBox({ kind: "leave", to });
  };

  const pressRow = (id: string) => {
    if (linked?.id === id && same) setSaid({ text: `${nameOf(id)} is in My Workout.`, bad: false, holds: id });
    else void leaveFor(id);
  };

  const pressNew = () => {
    setSaid(null);
    void leaveFor(null);
  };

  const create = () => {
    const name = cleanName(newName).trim();
    if (name === "") return;
    mine.load({ name, items: [], from: null, base: null });
    // The empty workout's own box now says what to do next, under its name (63f); no second line far below it.
    close();
  };

  const askCopy = () => {
    setSaid(null);
    setNewName(cleanName(`Copy of ${mine.workout.name.trim()}`));
    setBoxSaid(null);
    setBox({ kind: "copy" });
  };

  /** A copy of the saved workout My Workout holds, as a saved workout of its own; My Workout then holds the copy. */
  const makeCopy = async () => {
    const name = cleanName(newName).trim();
    if (name === "" || full || copyTooLong) return;
    setBusy(true);
    await keeper.flush();
    const result = await store.save({ savedId: null, name, exercises: planned.exercises });
    setBusy(false);
    if (result.kept === "lost") {
      setBoxSaid("The copy couldn't be saved on this phone. Try again in a moment.");
      return;
    }
    mine.load(fromSaved(result.savedId, name, planned.exercises, result.editedAt));
    close();
    setSaid({ text: `${name} is in My Workout.`, bad: false, holds: result.savedId });
  };

  const remove = async (id: string) => {
    const name = nameOf(id);
    setBusy(true);
    const kept = await store.remove(id);
    setBusy(false);
    const inAll = box?.kind === "all";
    if (kept === "lost") {
      setSaid({ text: `${name} couldn't be deleted on this phone. Try again in a moment.`, bad: true });
    } else {
      // Its exercises stay, without its name, so it never saves itself back (64c).
      if (mine.workout.from === id) mine.forget();
      setSaid({ text: `${name} was deleted.`, bad: false });
    }
    if (inAll) setBox({ kind: "all", asking: null });
    else close();
  };

  const rows = (shown: readonly ShownSaved[]) => (
    <View style={styles.rows}>
      {shown.map((e) => (
        <SavedRow key={e.id} entry={e} inMine={linked?.id === e.id} entryOf={entryOf} busy={busy} onLoad={() => { pressRow(e.id); }} onDelete={() => { setBox(box?.kind === "all" ? { kind: "all", asking: e.id } : { kind: "delete", id: e.id }); }} />
      ))}
    </View>
  );

  // Cleared, or another workout taken in: a line saying what My Workout holds is no longer true.
  const shownSaid: Said = said?.holds !== undefined && said.holds !== mine.workout.from ? null : said;
  const saidLine = (s: Said) =>
    s === null ? null : (
      <View style={[styles.said, s.bad ? styles.saidBad : null]}>
        <Txt kind="body" colour={s.bad ? "badText" : "text"}>
          {s.text}
        </Txt>
      </View>
    );

  return (
    <>
      {count === 0 ? (
        <Button label="Create workout" kind="link" icon="plus" style={styles.self} onPress={pressNew} />
      ) : (
        <KeepArea
          line={line}
          linked={linked}
          same={same}
          newer={newer}
          held={view.held}
          left={planned.left.length}
          onName={onName}
          onNew={pressNew}
          onCopy={askCopy}
          onNewer={() => {
            if (linked !== null) void load(linked.id);
          }}
          onSeeAll={() => {
            setSaid(null);
            setBox({ kind: "all", asking: null });
          }}
          onRetry={() => {
            void keeper.retry();
          }}
        />
      )}
      {view.refused.map((r) => (
        <View key={r.id} style={styles.refused}>
          <Icon name="warn" size={18} colour="badText" />
          <Txt kind="body" colour="badText" style={styles.grow}>
            {`${r.name === "" ? "A workout" : r.name} couldn't be saved. ${r.message === "This workout couldn't be saved." ? "" : r.message}`.trim()}
          </Txt>
          <Button label="OK" kind="link" onPress={() => { store.dismiss(r.id); }} />
        </View>
      ))}
      {list.length === 0 && shownSaid === null ? null : (
        <View style={styles.section}>
          {list.length === 0 ? null : (
            <View style={styles.head}>
              <Txt kind="h3">Saved workouts</Txt>
              {list.length > SAVED_SHOWN ? <Button label={`See all ${String(list.length)}`} kind="link" onPress={() => { setSaid(null); setBox({ kind: "all", asking: null }); }} /> : null}
            </View>
          )}
          {saidLine(shownSaid)}
          {rows(list.slice(0, SAVED_SHOWN))}
        </View>
      )}

      <Sheet open={box?.kind === "leave"} title={box?.kind === "leave" ? leaveTitle(linked, mine.workout.name) : ""} onClose={close}>
        {box?.kind === "leave" ? (
          <LeaveAsk
            mine={mine}
            planned={planned}
            linked={linked}
            line={line}
            to={box.to === null ? null : nameOf(box.to)}
            busy={busy}
            said={boxSaid}
            onSave={(name) => {
              const to = box.to;
              if (name !== null) mine.rename(name);
              setBusy(true);
              void keeper.retry().then((after) => {
                setBusy(false);
                if (after.kind !== "saved") {
                  setBoxSaid(LOST_WORDS);
                  return;
                }
                close();
                goTo(to);
              });
            }}
            onDontSave={() => {
              const to = box.to;
              close();
              goTo(to);
            }}
            onCancel={close}
          />
        ) : null}
      </Sheet>

      <Sheet open={box?.kind === "new"} title="Create workout" onClose={close}>
        {box?.kind === "new" ? (
          <View style={styles.boxBody}>
            <Field label="Name" value={newName} onChange={setNewName} placeholder="Push day, Legs, Full body" maxLength={NAME_MOST} ready onDone={create} />
            <Button label="Create" wide raised disabled={newName.trim() === "" || busy} onPress={create} />
          </View>
        ) : null}
      </Sheet>

      <Sheet open={box?.kind === "copy"} title="Make a copy" onClose={close}>
        {box?.kind === "copy" ? (
          <View style={styles.boxBody}>
            <Field label="Name" value={newName} onChange={setNewName} maxLength={NAME_MOST} ready onDone={() => { void makeCopy(); }} />
            <Txt kind="body">{`${plural(planned.exercises.length, "exercise")} · ${plural(planned.sets, "set")}`}</Txt>
            {full ? <Txt kind="small">{`${fullWords(view.most, list.length, freeLimit(view.most, "savedMost"))} ${deleteToSave(view.most, list.length, "make a copy")}`}</Txt> : null}
            {copyTooLong ? <Txt kind="small">{tooLongToSave(view.exercisesMost, planned.exercises.length)}</Txt> : null}
            {boxSaid === null ? null : <Txt kind="small" colour="badText">{boxSaid}</Txt>}
            <Button label="Make a copy" wide raised disabled={newName.trim() === "" || full || copyTooLong || busy} onPress={() => { void makeCopy(); }} />
            {full ? <Button label="See saved workouts" kind="link" style={styles.self} onPress={() => { setBox({ kind: "all", asking: null }); }} /> : null}
            {(full && freeLimit(view.most, "savedMost")) || (copyTooLong && freeLimit(view.exercisesMost, "exercisesMost")) ? <SeeProButton style={styles.self} /> : null}
          </View>
        ) : null}
      </Sheet>

      <Sheet open={box?.kind === "delete"} title={box?.kind === "delete" ? `Delete ${nameOf(box.id)}?` : ""} onClose={close}>
        {box?.kind === "delete" ? <DeleteAsk id={box.id} inMine={mine.workout.from === box.id} busy={busy} onKeep={close} onDelete={() => { void remove(box.id); }} /> : null}
      </Sheet>

      <Sheet
        open={box?.kind === "all"}
        title={box?.kind === "all" && box.asking !== null ? `Delete ${nameOf(box.asking)}?` : "Saved workouts"}
        onClose={close}
        onBack={() => {
          if (box?.kind !== "all" || box.asking === null) return false;
          setBox({ kind: "all", asking: null });
          return true;
        }}
      >
        {box?.kind !== "all" ? null : box.asking !== null ? (
          <DeleteAsk
            id={box.asking}
            inMine={mine.workout.from === box.asking}
            busy={busy}
            onKeep={() => { setBox({ kind: "all", asking: null }); }}
            onDelete={() => { void remove(box.asking ?? ""); }}
          />
        ) : (
          <ScrollView style={{ maxHeight: height * 0.7 }} contentContainerStyle={styles.boxBody}>
            {saidLine(shownSaid)}
            {rows(list)}
            <Txt kind="small" style={styles.centre}>{listCountWords(list.length, view.most)}</Txt>
            {freeLimit(view.most, "savedMost") ? <SeeProButton style={styles.self} /> : null}
          </ScrollView>
        )}
      </Sheet>
    </>
  );
}

interface KeepAreaProps {
  line: KeepLine;
  linked: ShownSaved | null;
  same: boolean;
  newer: boolean;
  held: boolean;
  /** Exercises no longer in the Library, which a save leaves out. */
  left: number;
  onName: () => void;
  onNew: () => void;
  onCopy: () => void;
  onNewer: () => void;
  onSeeAll: () => void;
  onRetry: () => void;
}

/** Under Start workout (64c): whether My Workout is saved, which it is by itself once it has a name; Create workout, and
 *  Make a copy of the saved workout it holds. */
function KeepArea({ line, linked, same, newer, held, left, onName, onNew, onCopy, onNewer, onSeeAll, onRetry }: KeepAreaProps) {
  // Untouched here, and changed on another device since: the newer one can be loaded (64a-iv round one H1).
  if (linked !== null && same && newer) {
    return (
      <View style={styles.saveArea}>
        <Txt kind="small" style={styles.centre}>{`${linked.name} was changed on another device.`}</Txt>
        <View style={styles.saveRow}>
          <Button label="Load the newer one" kind="link" onPress={onNewer} />
          <Button label="Create workout" kind="link" icon="plus" onPress={onNew} />
        </View>
      </View>
    );
  }
  const onPhone = line.kind === "saved" && linked !== null && linked.onPhone && held;
  const holdsSaved = linked !== null && (line.kind === "saved" || line.kind === "saving");
  return (
    <View style={styles.saveArea}>
      <Status line={line} onPhone={onPhone} onName={onName} onSeeAll={onSeeAll} onRetry={onRetry} />
      {left > 0 && holdsSaved ? <Txt kind="small" style={styles.centre}>{`${plural(left, "exercise")} no longer in the Library ${left === 1 ? "isn't" : "aren't"} saved.`}</Txt> : null}
      <View style={styles.saveRow}>
        <Button label="Create workout" kind="link" icon="plus" onPress={onNew} />
        {holdsSaved ? <Button label="Make a copy" kind="link" icon="copy" onPress={onCopy} /> : null}
      </View>
    </View>
  );
}

function Status({ line, onPhone, onName, onSeeAll, onRetry }: { line: KeepLine; onPhone: boolean; onName: () => void; onSeeAll: () => void; onRetry: () => void }) {
  switch (line.kind) {
    case "saved":
      return (
        <View style={styles.status}>
          <View style={styles.savedRow} accessible accessibilityLabel={onPhone ? "Saved on this phone. It goes to your account as soon as it can." : "Saved"}>
            <Icon name="check" size={15} colour="good" />
            <Txt kind="small" colour="good" style={styles.bold}>
              {onPhone ? "Saved on this phone." : "Saved"}
            </Txt>
          </View>
          {onPhone ? <Txt kind="small" style={styles.centre}>It goes to your account as soon as it can.</Txt> : null}
        </View>
      );
    case "saving":
      return (
        <View style={styles.status} accessible accessibilityLabel="Saving">
          <Txt kind="small" style={styles.bold}>
            Saving…
          </Txt>
        </View>
      );
    case "waiting":
      return (
        <View style={styles.status}>
          <Txt kind="small" style={styles.centre}>{WAITING_WORDS}</Txt>
        </View>
      );
    case "unnamed":
      return (
        <View style={styles.status}>
          <Button label="Name this workout to save it" kind="link" icon="pen" style={styles.self} onPress={onName} />
        </View>
      );
    case "full":
      return (
        <View style={styles.status}>
          <Txt kind="small" style={styles.centre}>{fullToSave(line.most, line.kept)}</Txt>
          <Button label="See saved workouts" kind="link" style={styles.self} onPress={onSeeAll} />
          {freeLimit(line.most, "savedMost") ? <SeeProButton /> : null}
        </View>
      );
    case "tooLong":
      return (
        <View style={styles.status}>
          <Txt kind="small" style={styles.centre}>{`${tooLongToSave(line.most, line.count)} You can still start it.`}</Txt>
          {freeLimit(line.most, "exercisesMost") ? <SeeProButton /> : null}
        </View>
      );
    case "tooMany":
      return (
        <View style={styles.status}>
          <Txt kind="small" colour="badText" style={styles.centre}>{`A saved workout holds up to ${String(SETS_MOST)} sets. This one has ${String(line.sets)}.`}</Txt>
        </View>
      );
    case "lost":
      return (
        <View style={styles.status}>
          <Txt kind="small" colour="badText" style={styles.centre}>{LOST_WORDS}</Txt>
          <Button label="Try again" kind="link" style={styles.self} onPress={onRetry} />
        </View>
      );
    case "none":
      return null;
  }
}

/** The title of the question asked before what nothing keeps gives way. */
/** Under See all: how many the person keeps of what their plan keeps, the free plan's said as its own (21e-iv-b), and more
 *  than it keeps where they saved them while they paid. */
export function listCountWords(kept: number, most: number): string {
  const free = freeLimit(most, "savedMost");
  if (kept > most) return `${plural(kept, "saved workout")}. ${free ? "The free plan keeps" : "You can keep"} ${String(most)}.`;
  return `${plural(kept, "saved workout")} of ${String(most)}${free ? " on the free plan" : ""}`;
}

function leaveTitle(linked: ShownSaved | null, name: string): string {
  if (linked !== null) return `Save changes to ${linked.name}?`;
  return name.trim() === "" ? "Save this workout?" : `Save ${name.trim()}?`;
}

interface LeaveProps {
  mine: MyWorkoutHook;
  planned: Planned;
  linked: ShownSaved | null;
  line: KeepLine;
  /** The name of the saved workout pressed; null for Create workout. */
  to: string | null;
  busy: boolean;
  said: string | null;
  /** Saves it; with the name typed in this box where it had none. */
  onSave: (name: string | null) => void;
  onDontSave: () => void;
  onCancel: () => void;
}

/** My Workout holds what nothing keeps and is about to give way: save it first, don't, or cancel, as any app asks. A name
 *  typed here is the workout's only once Save is pressed, so Don't save never leaves a saved workout behind. */
function LeaveAsk({ mine, planned, linked, line, to, busy, said, onSave, onDontSave, onCancel }: LeaveProps) {
  const [typed, setTyped] = useState("");
  const name = mine.workout.name.trim();
  const unnamed = line.kind === "unnamed";
  const what = linked !== null ? `Your changes to ${linked.name} aren't saved.` : name === "" ? "This workout isn't saved." : `${name} isn't saved.`;
  const then = to === null ? "A new workout then takes its place in My Workout." : `${to} then takes its place in My Workout.`;
  const can = !busy && planned.exercises.length > 0 && (unnamed ? typed.trim() !== "" : line.kind === "lost");
  return (
    <View style={styles.boxBody}>
      <Txt kind="body">{`${what} ${then}`}</Txt>
      {unnamed ? <Field label="Name" value={typed} onChange={(t) => { setTyped(cleanName(t)); }} placeholder="Name this workout" maxLength={NAME_MOST} /> : null}
      {line.kind === "full" ? <Txt kind="small">{fullToSave(line.most, line.kept)}</Txt> : null}
      {line.kind === "tooLong" ? <Txt kind="small">{tooLongToSave(line.most, line.count)}</Txt> : null}
      {line.kind === "waiting" ? <Txt kind="small">{WAITING_WORDS}</Txt> : null}
      {line.kind === "tooMany" ? <Txt kind="small" colour="badText">{`A saved workout holds up to ${String(SETS_MOST)} sets. This one has ${String(line.sets)}.`}</Txt> : null}
      {planned.left.length === 0 ? null : (
        <Txt kind="small">{`${plural(planned.left.length, "exercise")} no longer in the Library ${planned.left.length === 1 ? "isn't" : "aren't"} saved.`}</Txt>
      )}
      {said === null ? null : <Txt kind="small" colour="badText">{said}</Txt>}
      <Button label={to === null ? "Save and create workout" : `Save and load ${to}`} wide raised disabled={!can} onPress={() => { onSave(unnamed ? typed : null); }} />
      <Button label="Don't save" kind="plain" wide disabled={busy} onPress={onDontSave} />
      <Button label="Cancel" kind="link" style={styles.self} onPress={onCancel} />
    </View>
  );
}

function DeleteAsk({ inMine, busy, onKeep, onDelete }: { id: string; inMine: boolean; busy: boolean; onKeep: () => void; onDelete: () => void }) {
  return (
    <View style={styles.boxBody}>
      <Txt kind="body">{`It's removed from your saved workouts.${inMine ? " My Workout keeps its exercises." : ""}`}</Txt>
      <View style={styles.two}>
        <Button label="Keep it" kind="plain" style={styles.half} onPress={onKeep} />
        <Button label="Delete" kind="danger" icon="trash" style={styles.half} disabled={busy} onPress={onDelete} />
      </View>
    </View>
  );
}

interface RowProps {
  entry: ShownSaved;
  inMine: boolean;
  entryOf: (id: string) => PhoneLibraryEntry | null;
  busy: boolean;
  onLoad: () => void;
  onDelete: () => void;
}

/** One saved workout: its first exercise's picture, its name, how many exercises and sets, their names. A press loads
 *  it; the one My Workout holds says so. */
function SavedRow({ entry, inMine, entryOf, busy, onLoad, onDelete }: RowProps) {
  const first = entry.exercises[0] === undefined ? null : entryOf(entry.exercises[0]);
  const names = entry.exercises.map((id) => entryOf(id)?.text.en.name ?? id).join(", ");
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Load ${entry.name}, ${plural(entry.exercises.length, "exercise")}, ${plural(entry.setsCount, "set")}${inMine ? ", in My Workout" : ""}`}
        disabled={busy}
        onPress={onLoad}
        style={({ pressed }) => [styles.rowMain, pressed ? styles.pressed : null]}
      >
        <View style={styles.thumb}>
          {first === null ? (
            <Icon name="dumbbell" size={20} colour="textFaint" />
          ) : (
            <ExerciseThumb id={first.id} kind={first.kind} picture={first.picture} style={styles.thumbPicture} />
          )}
        </View>
        <View style={styles.grow}>
          <Txt kind="strong" numberOfLines={1}>
            {entry.name}
          </Txt>
          <Txt kind="small" numberOfLines={1}>
            {`${plural(entry.exercises.length, "exercise")} · ${plural(entry.setsCount, "set")}`}
          </Txt>
          {/* The one My Workout holds says so under its words, never beside them, so a small phone keeps them whole; its
              exercises are just above, in My Workout. */}
          {inMine ? (
            <View style={styles.tag}>
              <Txt kind="tiny" colour="orange" style={styles.bold}>
                In My Workout
              </Txt>
            </View>
          ) : (
            <Txt kind="small" colour="textFaint" numberOfLines={1}>
              {names}
            </Txt>
          )}
        </View>
        {inMine ? null : (
          <Txt kind="body" colour="orange" style={styles.bold}>
            Load
          </Txt>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${entry.name}`} onPress={onDelete} style={styles.icon} hitSlop={6}>
        <Icon name="trash" size={18} colour="textSoft" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.85 },
  bold: { fontFamily: fonts.semibold },
  centre: { textAlign: "center" },
  self: { alignSelf: "center" },
  // Under Start workout, closer to it than the page's own gap.
  saveArea: { alignItems: "center", gap: 2, marginTop: -8 },
  saveRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: 28, minHeight: sizes.press },
  savedRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  status: { alignItems: "center", gap: 2 },
  section: { gap: 10, marginTop: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: sizes.press },
  said: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.fill },
  saidBad: { borderColor: colours.badLine, backgroundColor: colours.badFill },
  refused: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colours.badLine, backgroundColor: colours.badFill },
  rows: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8, paddingLeft: 10, paddingRight: 4, borderRadius: 16, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.raised },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colours.box },
  thumbPicture: { width: "100%", height: "100%" },
  tag: { alignSelf: "flex-start", marginTop: 3, paddingVertical: 3, paddingHorizontal: 8, borderRadius: sizes.round, borderWidth: 1, borderColor: colours.orangeLine, backgroundColor: colours.orangeFill },
  icon: { width: sizes.press, height: sizes.press, alignItems: "center", justifyContent: "center" },
  boxBody: { gap: 12 },
  two: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
});
