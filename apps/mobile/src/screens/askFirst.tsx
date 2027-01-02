import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { answerValue, onboardingResponseSchema, screenAnswered, workoutsDetail, type OnboardingAnswers } from "@app/shared";
import { Button } from "../look/Button";
import { colours, sizes } from "../look/colours";
import { fonts, Txt } from "../look/Txt";
import { useSession } from "../session/SessionProvider";
import { FoodAnswers } from "./food/FoodAnswers";
import { setupPath } from "./setup/useSetupAnswers";
import { useLookOpen } from "./setupFirst";
import { TrainingAnswers } from "./workout/TrainingAnswers";

// The questions setup no longer asks, asked where the person goes (ROADMAP Stage 5 item 14f; Kd at its click-through:
// "scanning food logging food is not making the questions appear ... who is going to keep going to Me"). Food's two
// (how you eat, meals a day) before the first Scan food, Search or meal added; Workout's (level, push-ups, plank,
// where, equipment) when Exercises or My Workout opens and before the first Start. Each in a box from the bottom over the
// page; its last button says what was pressed and then does it. ✕ leaves it for now: the next press asks again. The
// answers are setup's own, on setup's own route, so Me → Your plan shows and changes the same ones.

export type AskKind = "food" | "training";

/** Whether `kind`'s answers are all given. */
export function answeredFor(kind: AskKind, answers: Partial<OnboardingAnswers>): boolean {
  return kind === "food" ? screenAnswered("food", answers) : screenAnswered("training", answers) && screenAnswered("equipment", answers);
}

interface Open {
  kind: AskKind;
  /** The box's last button: what was pressed ("Scan food", "Start"), or "Done". */
  done: string;
  then: (() => void) | null;
}

interface AskFirstValue {
  /** The answers as last read; null until read, or when the read failed (then nothing is asked, and nothing held up). */
  answers: OnboardingAnswers | null;
  /** Grows each time the food box closes, so a page reads again what its answers change (the meal ideas, the plans). */
  version: number;
  /** Opens `kind`'s box when its answers are missing; true when it did. `then` runs once they are saved. */
  asks: (kind: AskKind, done: string, then: (() => void) | null) => boolean;
  /** Opens `kind`'s box whatever the answers read here: the server said one is missing (a meal idea's "answer first"). */
  open: (kind: AskKind, done: string, then: (() => void) | null) => void;
  /** The box opened to change answers already given. */
  change: (kind: AskKind) => void;
  /** The kind whose box is open, or null: a page hides its own box meanwhile, so two are never on screen. */
  opened: AskKind | null;
  /** Read the answers again: Your plan closed, or setup started again. */
  again: () => void;
}

const AskFirstContext = createContext<AskFirstValue | null>(null);

export const useAskFirstContext = (): AskFirstValue | null => useContext(AskFirstContext);

export function AskFirstProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [answers, setAnswers] = useState<OnboardingAnswers | null>(null);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState<Open | null>(null);
  const reads = useRef(0);
  // Read by `asks` through refs, so an action that carries on after its box (START starting the run it was pressed for)
  // never asks again on the answers as they stood before: a box answered counts at once, before the next read lands.
  const known = useRef<OnboardingAnswers | null>(null);
  const given = useRef(new Set<AskKind>());

  const again = useCallback(() => {
    reads.current += 1;
    const number = reads.current;
    void session.signedIn({ method: "GET", path: setupPath() }, onboardingResponseSchema).then((answer) => {
      if (number !== reads.current) return;
      const read = answer.kind === "ok" ? answer.data.answers : null;
      known.current = read;
      given.current.clear();
      setAnswers(read);
    });
  }, [session]);
  useEffect(again, [again]);

  const value = useMemo<AskFirstValue>(
    () => ({
      answers,
      version,
      asks: (kind, done, then) => {
        const now = known.current;
        if (now === null || given.current.has(kind) || answeredFor(kind, now)) return false;
        setOpen({ kind, done, then });
        return true;
      },
      open: (kind, done, then) => {
        setOpen({ kind, done, then });
      },
      change: (kind) => {
        setOpen({ kind, done: "Done", then: null });
      },
      opened: open?.kind ?? null,
      again,
    }),
    [answers, version, again, open],
  );

  // An iPhone drops a window asked for while another is closing: what the box's last button goes on to (a workout's screen, a run's,
  // a scan) waits there until the box has gone (41p). Android's goes on at once, as before.
  const after = useRef<(() => void) | null>(null);
  const boxGone = () => {
    const go = after.current;
    after.current = null;
    go?.();
  };
  const closed = (thenToo: boolean) => {
    const was = open;
    if (thenToo && was !== null) given.current.add(was.kind);
    setOpen(null);
    // Only the food box's answers change what the food pages read (re-check N2).
    if (was?.kind === "food") setVersion((n) => n + 1);
    again();
    if (!thenToo) return;
    if (Platform.OS === "ios") after.current = was?.then ?? null;
    else was?.then?.();
  };

  return (
    <AskFirstContext.Provider value={value}>
      {children}
      <FoodAnswers
        open={open?.kind === "food"}
        done={open?.done ?? "Done"}
        onGone={boxGone}
        onClose={() => {
          closed(false);
        }}
        onDone={() => {
          closed(true);
        }}
      />
      <TrainingAnswers
        open={open?.kind === "training"}
        done={open?.done ?? "Done"}
        onGone={boxGone}
        onClose={() => {
          closed(false);
        }}
        onDone={() => {
          closed(true);
        }}
      />
    </AskFirstContext.Provider>
  );
}

/** Round an action that needs `kind`'s answers: while setup is still to come (the look, 14d) setup opens instead; with the
 *  answers missing their box asks first, and the action goes on once they are saved; otherwise it goes ahead at once. */
export function useAskFirst(): <A extends unknown[]>(kind: AskKind, done: string, then: (...args: A) => unknown) => (...args: A) => void {
  const ask = useAskFirstContext();
  const look = useLookOpen();
  return useCallback(
    <A extends unknown[]>(kind: AskKind, done: string, then: (...args: A) => unknown) =>
      (...args: A) => {
        if (look !== null) {
          look();
          return;
        }
        if (ask?.asks(kind, done, () => void then(...args)) === true) return;
        void then(...args);
      },
    [ask, look],
  );
}

/** The answers on the page that uses them, with Change (Kd's second drawings, 2026-12-07): What to eat's first line, and
 *  Workout's under its switch. Food's shows only once answered (the meal ideas' own line asks); Workout's asks with Answer
 *  until then, as nothing else on its page does. */
export function AnswersLine({ kind }: { kind: AskKind }) {
  const ask = useAskFirstContext();
  if (ask === null || ask.answers === null) return null;
  const a = ask.answers;
  const given = answeredFor(kind, a);
  if (kind === "food" && !given) return null;
  const words = !given ? "Your level and equipment" : kind === "food" ? answerValue("food", a, "metric") : workoutsDetail(a);
  const [lead = "", ...rest] = words.split(" · ");
  return (
    <View style={styles.line} testID={`${kind}-answers`}>
      <Txt numberOfLines={2} style={styles.words}>
        <Txt style={styles.lead}>{lead}</Txt>
        {rest.length === 0 ? null : <Txt style={styles.rest}>{` · ${rest.join(" · ")}`}</Txt>}
      </Txt>
      <Button
        label={given ? "Change" : "Answer"}
        kind="link"
        small
        say={kind === "food" ? (given ? "Change how you eat" : "Say how you eat") : given ? "Change your level and equipment" : "Answer your level and equipment"}
        onPress={() => {
          ask.change(kind);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: sizes.press },
  words: { flex: 1 },
  lead: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colours.text },
  rest: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colours.textSoft },
  unknown: { flexDirection: "row", alignItems: "center", gap: 8 },
});

/** Where a plan shows foods to somebody who has not said how they eat (a gym's plan, or a plan made before Start setup again):
 *  its "Not in your diet" notes cannot be worked out, so it says so, with the box one press away (14f review, H2). */
export function DietUnknown() {
  const ask = useAskFirstContext();
  // The diet alone decides these notes: with it given (the meals a day still open), the server's notes are already shown
  // (re-check N1).
  if (ask === null || ask.answers === null || ask.answers.diet !== null) return null;
  return (
    <View style={styles.unknown} testID="diet-unknown">
      <Txt kind="small" colour="gold" style={styles.words}>
        Say how you eat to see which foods aren’t in your diet.
      </Txt>
      <Button
        label="Answer"
        kind="link"
        small
        say="Say how you eat"
        onPress={() => {
          ask.open("food", "Done", null);
        }}
      />
    </View>
  );
}
