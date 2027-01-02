import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ASKED_LATER,
  SCREEN_OF_MISSING,
  SETUP_SCREENS,
  allScreens,
  cleanEquipment,
  defaultUnits,
  directionOf,
  missingText,
  myInvitationsResponseSchema,
  openSetupAnswers,
  orgWords,
  screenAnswered,
  setupAnswered,
  setupScreenOf,
  targetShownValue,
  visibleScreens,
  type MyInvitation,
  type SetupAnswers,
  type SetupScreenId,
  type Units,
  userProfileResponseSchema,
} from "@app/shared";
import { Button } from "../../look/Button";
import { colours, orangeGradient, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { useOneByOne } from "../../look/Modal";
import type { WholeTopName } from "../../look/pictures";
import { Sides } from "../../look/Sides";
import { READABLE } from "../../look/sizing";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { typedName } from "../greeting";
import { invitationsPath } from "../Invitation";
import { SignOutAsk } from "../SignOutAsk";
import { useLookOpen } from "../setupFirst";
import { useAskFirstContext } from "../askFirst";
import { PlanBar } from "./PlanPanel";
import {
  AboutScreen,
  AboutYouStep,
  AllSetScreen,
  AllSetTop,
  EquipmentScreen,
  FoodScreen,
  GoalScreen,
  HealthScreen,
  PlaceScreen,
  PlanScreen,
  SetupPicture,
  TargetScreen,
  TrainingScreen,
  WeekScreen,
  YourWeekStep,
  type ScreenProps,
} from "./SetupScreens";
import { useHealthStep } from "./useHealthStep";
import { LOAD_FAILED, useSetupAnswers } from "./useSetupAnswers";

// Setup on the phone (ROADMAP Stage 5 items 14a to 14c): one screen at a time. Every answer is saved the moment it is
// given. In front of the tabs until it is finished ("front"), with Sign out its only way out; opened from Me or a goal
// after that ("over"), with close.
//
// Four screens since 43b (Kd, 2026-12-20), each with its own painting on top: About you (with Your goal), Your week (with
// Your target), Health, and You're all set, whose Start finishes setup and opens the app. It asks only what the first plan
// needs (14f). Opened after that it is "Your plan": every answer in one list, the ones setup does not ask among them (your
// training, equipment, food), each opening its own screen and coming straight back.

/** "Your plan"'s own screens, one answer each. */
const VIEWS: Record<SetupScreenId, (props: ScreenProps) => React.JSX.Element> = {
  goal: GoalScreen,
  about: AboutScreen,
  target: TargetScreen,
  week: WeekScreen,
  health: HealthScreen,
  training: TrainingScreen,
  equipment: EquipmentScreen,
  food: FoodScreen,
  gym: PlaceScreen,
  plan: PlanScreen,
};

/** Setup's screens in front of the tabs (43b): two of "Your plan"'s on a screen where it asks both. */
const SETUP_VIEWS: Partial<Record<SetupScreenId, (props: ScreenProps) => React.JSX.Element>> = {
  about: AboutYouStep,
  week: YourWeekStep,
  health: HealthScreen,
  gym: PlaceScreen,
  plan: AllSetScreen,
};

/** Each screen's own painting (Kd, 2026-12-20); You're all set has its figure instead, the place step none. */
const SETUP_PICTURES: Partial<Record<SetupScreenId, WholeTopName>> = { about: "setupabout", week: "setupweek", health: "setuphealth" };

/** Whether Start may be pressed: every screen answered, nothing the server still names as open, and no Yes on Health
 *  waiting for "Check first" (the worst thing, 43b), with no save or finish away. */
export function startReady(at: { allAnswered: boolean; open: number; pendingYes: boolean; saving: boolean; busy: boolean }): boolean {
  return at.allAnswered && at.open === 0 && !at.pendingYes && !at.saving && !at.busy;
}

export const NAME_NEEDED = "Type the name we should call you.";

/** The phone's own language tag, which says whether it weighs in pounds. */
const phoneLanguage = (): string => Intl.DateTimeFormat().resolvedOptions().locale;

/** The account's units, or null for a word this build does not know. */
export const accountUnits = (units: string): Units | null => (units === "metric" || units === "imperial" ? units : null);

/** The place step's heading, in the words of the places that invited the person: "Your yoga
 *  studio", "Your trainer"; more than one kind is "Where you train". */
export function placeTitle(invitations: readonly MyInvitation[]): string {
  const kinds = new Set(invitations.map((one) => orgWords(one.gym.orgType).itToMembers));
  const [only] = kinds;
  return kinds.size === 1 && only !== undefined ? `Your ${only}` : "Where you train";
}

type Mode = "over" | "front";

interface SetupProps {
  open: boolean;
  /** Close; in front of the tabs, the end of setup. */
  onClose: () => void;
  /** Closed by the person: every save still on its way has answered, so a page can read again. */
  onSettled?: () => void;
  /** `at`: the screen it opens on, where another page sends the person to one answer (31b: a goal's target). */
  at?: SetupScreenId | null;
  mode?: Mode;
  /** Started again from Settings: in front of the tabs, in the units the person already chose. */
  again?: boolean;
}

export function Setup({ open, onClose, onSettled, at = null, mode = "over", again = false }: SetupProps) {
  const insets = useSafeAreaInsets();
  // Android's back leaves as the ✕ does: the name typed is saved first, and a blank one stays to be
  // fixed. In front of the tabs it goes back a step, and nowhere from the first.
  const leave = useRef<() => void>(mode === "over" ? onClose : () => undefined);
  // Opened from a page while the person looks at the app before setup (14d): the setup in front of the
  // tabs comes instead, which cannot be closed.
  const look = useLookOpen();
  const instead = open && mode === "over" && look !== null;
  useEffect(() => {
    if (!instead) return;
    look();
    onClose();
  }, [instead, look, onClose]);
  const { visible, gone } = useOneByOne(open && !instead);
  return (
    <Modal
      testID="setup"
      visible={visible}
      onDismiss={gone}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        leave.current();
      }}
    >
      {/* Clear of the opened iPhone Duo's clock, as every page is (41j-i): its Sign out lay under it. */}
      <Sides ground={colours.page}>
        <KeyboardAvoidingView accessibilityViewIsModal behavior="padding" style={[styles.page, { paddingTop: insets.top }]}>
          {open ? <SetupBody onClose={onClose} {...(onSettled === undefined ? {} : { onSettled })} leave={leave} bottom={insets.bottom} at={at} mode={mode} again={again} /> : null}
        </KeyboardAvoidingView>
      </Sides>
    </Modal>
  );
}

/** The invitations waiting when setup opened, read once: the place step is asked only for them. A
 *  read that fails asks nothing, as the Gym tab lists them too. */
function useWaiting(): MyInvitation[] | null {
  const { session } = useSession();
  const [waiting, setWaiting] = useState<MyInvitation[] | null>(null);
  useEffect(() => {
    const run = { live: true };
    void (async () => {
      const answer = await session.signedIn({ method: "GET", path: invitationsPath }, myInvitationsResponseSchema);
      if (run.live) setWaiting(answer.kind === "ok" ? answer.data.invitations.filter((one) => one.state === "pending") : []);
    })();
    return () => {
      run.live = false;
    };
  }, [session]);
  return waiting;
}

function SetupBody({
  onClose,
  onSettled,
  leave,
  bottom,
  at,
  mode,
  again,
}: {
  onClose: () => void;
  onSettled?: () => void;
  leave: RefObject<() => void>;
  bottom: number;
  at: SetupScreenId | null;
  mode: Mode;
  again: boolean;
}) {
  const { session, state } = useSession();
  const ob = useSetupAnswers({
    onSaved: (saved) => {
      void session.keepName(saved.displayName);
    },
  });
  const health = useHealthStep();
  const waiting = useWaiting();
  // Closed by any way (Done, ✕, Start, back), the questions asked where they are needed read the answers again (14f):
  // what was answered or cleared here (Start setup again clears them) is never asked as it stood before.
  // Read once the saves still on their way have landed (14f review, L2): a ✕ pressed straight after a tap never reads
  // the answer as still missing.
  const askFirst = useAskFirstContext();
  const readAgain = useRef(askFirst?.again);
  readAgain.current = askFirst?.again;
  const settledNow = useRef(ob.settled);
  settledNow.current = ob.settled;
  useEffect(
    () => () => {
      const read = readAgain.current;
      void settledNow.current().then(() => read?.(), () => read?.());
    },
    [],
  );
  const [picked, setPicked] = useState<SetupScreenId | null>(at);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  /** The name typed and kept in this setup. */
  const [keptName, setKeptName] = useState<string | null>(null);
  // The account's units once they have been chosen anywhere (Settings, setup, a first setup's own);
  // until then, the very first time, the phone's own country's. The server's own start is kg · cm,
  // so an account in anything else was chosen.
  const saved = state.kind === "in" ? accountUnits(state.user.units) : null;
  const chosen = mode === "over" || again || session.unitsChosen() || (saved !== null && saved !== "metric");
  const [units, showUnits] = useState<Units>(() => (chosen && saved !== null ? saved : defaultUnits(phoneLanguage())));
  const savedNow = useRef(saved);
  savedNow.current = saved;
  const unitSaves = useRef(0);
  // One choice for the whole app: the switch here is the one in Settings. Only the newest press's
  // answer counts; a refused or lost one shows the account's units again.
  const keepUnits = useCallback(
    (next: Units) => {
      unitSaves.current += 1;
      const number = unitSaves.current;
      void session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { units: next } }, userProfileResponseSchema).then(async (answer) => {
        if (number !== unitSaves.current) return;
        if (answer.kind === "ok") {
          await session.keepUnits(answer.data.user.units, true);
          return;
        }
        const now = savedNow.current;
        if (now !== null) showUnits(now);
      });
    },
    [session],
  );
  const setUnits = (next: Units) => {
    showUnits(next);
    keepUnits(next);
  };
  // In front of the tabs, the units it opened in are the account’s from the start, as the browser has none to read.
  const firstUnits = useRef(units);
  useEffect(() => {
    if (!chosen && saved !== firstUnits.current) keepUnits(firstUnits.current);
    // Once, as setup opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [busy, setBusy] = useState(false);
  /** On a screen opened by the plan's Adjust: its Continue goes to the first answer still open, or back to the plan. */
  const [adjusting, setAdjusting] = useState(false);
  /** The questions a refused finish named, until the person moves. */
  const [refused, setRefused] = useState<string[] | null>(null);
  const [askingOut, setAskingOut] = useState(false);

  // Screen 8's answer comes from its own route, laid beside the rest as the browser does.
  const answers: SetupAnswers = { ...ob.answers, health: health.screening };
  const setupDone = ob.answers.onboardingCompleted === true;
  /** "Your plan": opened from a page once setup is finished. The plan screen is where it opens and where every
   *  answer's screen comes back to; there are no steps to count. */
  const hub = mode === "over" && setupDone;
  const screens = hub
    ? allScreens(answers).filter((s) => s.id !== "gym")
    : visibleScreens().filter((s) => s.id !== "gym" || (waiting ?? []).length > 0);
  /** A screen is done with every answer it asks, and on Health no Yes left waiting for "Check first". */
  const done = (id: SetupScreenId, a: SetupAnswers): boolean =>
    (hub ? screenAnswered(id, a) : setupAnswered(id, a)) && (id !== "health" || !health.pendingYes);
  /** The first screen still open in `from`, or the plan when none is. */
  const openIn = (from: SetupAnswers): SetupScreenId => screens.find((s) => s.id !== "plan" && !done(s.id, from))?.id ?? "plan";
  /** Where the person lands, from the answers as they stood on opening. */
  const firstOpen = () => openIn(ob.first === null ? answers : { ...ob.first, health: health.first });
  // A screen of "Your plan" asked for in front of the tabs is the setup screen that asks it (43b: a goal's target).
  const current = picked === null ? (hub ? "plan" : ob.first === null ? "about" : firstOpen()) : hub ? picked : setupScreenOf(picked);
  const index = Math.max(0, screens.findIndex((s) => s.id === current));
  const screen = screens[index];
  const direction = directionOf(answers.weightGoal);
  const isPlan = screen?.id === "plan";
  const nextId = hub ? "plan" : adjusting ? openIn(answers) : (screens[index + 1]?.id ?? "plan");
  /** A screen setup does not ask may be left with nothing answered. */
  const askedLater = screen !== undefined && ASKED_LATER.includes(screen.id);

  const goTo = (id: SetupScreenId) => {
    setPicked(id);
    setRefused(null);
    // Arriving back on the plan, by any way, ends an adjustment.
    if (id === "plan") setAdjusting(false);
  };
  const adjust = (id: SetupScreenId) => {
    goTo(id);
    setAdjusting(true);
  };

  /** The name box saves when the person leaves it. A name is never blank. */
  const commitName = (): boolean => {
    if (nameDraft === null) return true;
    const trimmed = nameDraft.trim();
    if (trimmed === "") {
      setNameError(NAME_NEEDED);
      return false;
    }
    setNameDraft(null);
    setKeptName(trimmed);
    if (trimmed !== shownName) ob.save({ displayName: trimmed });
    return true;
  };
  // Empty while the name is still the one the account started with, the front of its email (Kd, 2026-12-20). A name typed
  // here is the person's even when it is that front ("ravi" for ravi@…; round one, L2).
  const email = state.kind === "in" ? state.user.email : null;
  const shownName = keptName ?? typedName({ displayName: answers.displayName ?? "", email });
  const name = {
    text: nameDraft ?? shownName ?? "",
    error: nameError,
    change: (text: string) => {
      setNameDraft(text);
      setNameError(null);
    },
    commit: commitName,
  };

  /** On only once every save so far has landed, so a later screen never stands on an answer the server refused. */
  const goOn = async (then: () => void) => {
    if (!commitName() || health.saving) return;
    // About you asks the name: an empty box, never touched, is asked for too (round one, L1).
    if (!hub && screen?.id === "about" && (nameDraft ?? shownName ?? "").trim() === "") {
      setNameError(NAME_NEEDED);
      return;
    }
    setBusy(true);
    const saved = await ob.settled();
    setBusy(false);
    if (saved) then();
  };

  const close = () => {
    if (!commitName()) return;
    onClose();
    if (onSettled !== undefined) void ob.settled().then(onSettled, onSettled);
  };
  const planScreen = screens.find((s) => s.id === "plan");
  const back = hub ? (isPlan ? undefined : planScreen) : index > 0 ? screens[index - 1] : undefined;
  useEffect(() => {
    leave.current =
      mode === "over"
        ? close
        : () => {
            if (back !== undefined && !busy) goTo(back.id);
          };
  });

  /** Somebody who finished on another phone or in the browser is not asked again. */
  const finishedElsewhere = mode === "front" && ob.first?.onboardingCompleted === true;
  useEffect(() => {
    if (!finishedElsewhere) return;
    void (async () => {
      await session.keepSetupDone(true);
      onClose();
    })();
  }, [finishedElsewhere, onClose, session]);

  // What still stands between the person and Start, in the server's words: what the plan lacks and the answers only
  // setup asks, each with the way to its screen.
  const open = openSetupAnswers(refused ?? (ob.plan === null ? ob.missing : []), answers);
  const toAnswer = [...new Set<SetupScreenId>(open.map((k) => SCREEN_OF_MISSING[k]).filter((id): id is SetupScreenId => id !== undefined))];
  // Every screen answered, as the browser asks: the server's own check does not ask for the level,
  // the places or the equipment.
  const allAnswered = screens.every((s) => s.id === "plan" || done(s.id, answers));
  const canFinish = startReady({ allAnswered, open: open.length, pendingYes: health.pendingYes, saving: health.saving, busy });

  const finish = async () => {
    if (!commitName()) return;
    setBusy(true);
    const result = await ob.finish({ availableEquipment: cleanEquipment(answers.availableEquipment) });
    if (result.ok) await session.keepSetupDone(true);
    setBusy(false);
    // Start finishes setup and opens the app: no page of its own after it (43b).
    if (result.ok) {
      onClose();
      return;
    }
    if (result.missing !== null) {
      setRefused(result.missing);
      // The server holds no health answer, whatever this screen believed (a reset elsewhere).
      if (result.missing.includes("health")) health.forget();
    }
  };

  const right =
    mode === "over"
      ? { onClose: close }
      : {
          onSignOut: () => {
            setAskingOut(true);
          },
        };
  const signOutAsk = (
    <SignOutAsk
      open={askingOut}
      onClose={() => {
        setAskingOut(false);
      }}
    />
  );

  const failed = ob.status === "failed" || health.status === "failed";
  if (
    screen === undefined ||
    ob.status !== "ready" ||
    ob.first === null ||
    health.status !== "ready" ||
    waiting === null ||
    finishedElsewhere
  ) {
    return (
      <>
        <Bar {...right} />
        {signOutAsk}
        <View style={styles.middle}>
          {failed ? (
            <>
              <Txt style={styles.centre}>{LOAD_FAILED}</Txt>
              <Button
                label="Try again"
                kind="plain"
                style={styles.self}
                onPress={() => {
                  if (ob.status === "failed") ob.retry();
                  if (health.status === "failed") health.retry();
                }}
              />
            </>
          ) : null}
        </View>
      </>
    );
  }

  const View_ = (hub ? undefined : SETUP_VIEWS[screen.id]) ?? VIEWS[screen.id];
  const answered = done(screen.id, answers);
  const firstName = shownName;
  const title =
    screen.id === "gym" ? placeTitle(waiting) : !hub && screen.id === "plan" && firstName !== null ? `${screen.title}, ${firstName}` : screen.title;
  const painting = hub ? undefined : SETUP_PICTURES[screen.id];

  const bar = (
    <Bar
      {...right}
      onBack={
        back === undefined || busy
          ? undefined
          : () => {
              goTo(back.id);
            }
      }
      {...(hub ? {} : { step: index, steps: screens.length })}
    />
  );
  return (
    <>
      {/* In front of the tabs the steps lie over the top of the screen's picture, taking no row of their own (Kd, 2026-12-21). */}
      {hub ? bar : null}
      {signOutAsk}
      {/* A scroll of its own for each screen: one opened from a scrolled list, or after a long screen, starts at its top. */}
      <ScrollView key={screen.id} testID={`setup-${screen.id}`} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        {/* The screen's own painting, whole, the title on its foot; nothing drawn behind the questions (43b). */}
        {painting === undefined ? (
          hub ? null : bar
        ) : (
          <View>
            <SetupPicture picture={painting} title={title} />
            <View style={styles.overPicture}>{bar}</View>
          </View>
        )}
        <View style={styles.body}>
        {painting !== undefined ? null : !hub && screen.id === "plan" ? <AllSetTop title={title} /> : <Txt kind="h1">{title}</Txt>}
        {hub ? <PlanBar plan={ob.plan} direction={direction} units={units} targetShown={targetShownValue(direction, answers, units)} /> : null}
        <View_
          answers={answers}
          save={ob.save}
          units={units}
          setUnits={setUnits}
          name={name}
          direction={direction}
          plan={ob.plan}
          health={health}
          healthSaved={() => {
            // A refusal that named this question has just been answered.
            setRefused((named) => (named === null ? null : named.filter((k) => k !== "health")));
            ob.save({});
          }}
          invitations={waiting}
          adjust={adjust}
          everyAnswer={hub}
          busy={busy || health.saving}
        />
        {isPlan && !setupDone && toAnswer.length > 0 ? (
          <View accessibilityRole="summary" style={styles.open}>
            {open.length > 0 ? <Txt style={styles.openWords}>Before you finish, answer {missingText(open)}.</Txt> : null}
            {toAnswer.map((id) => (
              <Button
                key={id}
                label={`Go to ${SETUP_SCREENS.find((s) => s.id === id)?.title ?? id}`}
                kind="soft"
                small
                disabled={busy}
                onPress={() => {
                  adjust(id);
                }}
              />
            ))}
          </View>
        ) : null}
        </View>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: bottom + 12 }]}>
        {/* Said here, under the button, so it is seen on whichever screen the person is on. */}
        {ob.problem === null ? null : <Txt style={styles.problem}>{ob.problem}</Txt>}
        {health.problem === null ? null : <Txt style={styles.problem}>{health.problem}</Txt>}
        {isPlan && !setupDone ? (
          <Button
            label="Start"
            kind={canFinish ? "main" : "plain"}
            style={styles.start}
            disabled={!canFinish}
            busy={busy}
            onPress={() => void finish()}
          />
        ) : (
          <Button
            label={isPlan ? "Done" : hub || (adjusting && nextId === "plan") ? "Back to your plan" : "Continue"}
            kind={answered || askedLater ? "main" : "plain"}
            style={styles.next}
            disabled={(!answered && !askedLater) || health.saving}
            busy={busy}
            onPress={() => {
              void goOn(() => {
                if (isPlan) close();
                else goTo(nextId);
              });
            }}
          />
        )}
      </View>
    </>
  );
}

/** Back on the left, a thin bar of the steps, and close on the right; in front of the tabs, Sign out there. */
function Bar({
  onClose,
  onSignOut,
  onBack,
  step,
  steps,
}: {
  onClose?: () => void;
  onSignOut?: () => void;
  onBack?: (() => void) | undefined;
  step?: number;
  steps?: number;
}) {
  return (
    <View style={styles.bar}>
      {onBack === undefined ? (
        <View style={styles.round} />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.round}>
          <Icon name="back" size={20} />
        </Pressable>
      )}
      {step === undefined || steps === undefined ? (
        <View style={styles.steps} />
      ) : (
        <View accessible accessibilityLabel={`Step ${String(step + 1)} of ${String(steps)}`} style={styles.steps}>
          {Array.from({ length: steps }, (_, i) => (
            <View key={i} style={[styles.stepBar, i <= step ? styles.stepDone : null]} />
          ))}
        </View>
      )}
      {onSignOut === undefined ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.round}>
          <Icon name="x" size={20} />
        </Pressable>
      ) : (
        <Button label="Sign out" kind="quiet" small onPress={onSignOut} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  // On a wide screen the steps, the questions and Continue stay a column in the middle (21h-iii-a); the picture runs across.
  overPicture: { position: "absolute", top: 0, left: 0, right: 0, paddingBottom: 14, experimental_backgroundImage: `linear-gradient(to bottom, ${colours.scrim}, ${colours.page}00)` },
  bar: { ...READABLE, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingTop: 6 },
  round: { width: sizes.press, height: sizes.press, alignItems: "center", justifyContent: "center", borderRadius: sizes.round },
  steps: { flex: 1, flexDirection: "row", gap: 4 },
  stepBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colours.stepAhead },
  stepDone: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  scroll: { paddingBottom: 28 },
  body: { ...READABLE, paddingHorizontal: sizes.edge, paddingTop: 10, gap: 18 },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: sizes.edge },
  centre: { textAlign: "center" },
  self: { alignSelf: "center", minWidth: 150 },
  problem: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colours.badText, textAlign: "center" },
  foot: { ...READABLE, gap: 8, paddingTop: 10, paddingHorizontal: sizes.edge, alignItems: "flex-end" },
  next: { minWidth: 150, alignSelf: "flex-end" },
  start: { alignSelf: "stretch" },
  open: { gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.overWords },
  openWords: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colours.text },
});
