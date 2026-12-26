import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button } from "../look/Button";
import { Badge, Card, PictureCard } from "../look/Card";
import { sizes } from "../look/colours";
import { Icon } from "../look/Icon";
import { Page } from "../look/Page";
import { Txt } from "../look/Txt";
import { useSession } from "../session/SessionProvider";
import { Segments } from "../look/Choice";
import { RunningTab } from "./running/RunningTab";
import { userProfileResponseSchema } from "@app/shared";
import { MyProfile } from "./MyProfile";
import { SettingsPage, memberSinceText } from "./Settings";
import { Setup, accountUnits } from "./setup/Setup";
import { SignOutAsk } from "./SignOutAsk";
import { ProgressPage } from "./progress/ProgressPage";
import { AchievementsPage } from "./achievements/AchievementsPage";
import { TryCameraLink } from "./camera/TryCamera";
import { ThisCopy } from "./ThisCopy";
import { LibraryPart } from "./library/LibraryPart";
import { MyWorkoutPart } from "./library/MyWorkoutPart";
import { useMyPicture } from "./gym/myPicture";
import { MyAvatar } from "./gym/MyPictureCircle";
import { useMyWorkout } from "./library/useLibrary";
import { useIsFocused } from "@react-navigation/native";
import { AnswersLine, useAskFirstContext } from "./askFirst";
import { useSetupComing } from "./setupFirst";
import { healthStoreName } from "../watch/healthName";

// Each tab's page as the look draws it (docs/design/phone/pages). Its own picture runs edge to
// edge from the top and into the page, never a box of its own, with the page's first words over it.
// No page says its tab's name again above itself: the lit tab below already does.
// What a page holds comes with each feature's own job; the Dashboard has its own file.

type WorkoutPart = "exercises" | "mine" | "running";


// The streak reminder's tap opens Workout on Running (19e-ii): a run is what keeps a streak from the phone today.
/** The Workout tab's part asked for from outside it: Running from a notification or Progress, Exercises from the
 *  workout's last screen (New workout, 64a-iii). The tab takes it when it next shows. */
let partAsked: WorkoutPart | null = null;
const partWatchers = new Set<() => void>();
function askPart(part: WorkoutPart): void {
  partAsked = part;
  for (const watcher of partWatchers) watcher();
}
export function openRunning(): void {
  askPart("running");
}
export function openExercises(): void {
  askPart("exercises");
}

/** Exercises, My Workout and Running across the picture's top, as drawn (docs/design/phone/pages/Workout):
 *  it opens on Exercises (the Exercise Library, 63a), where the Dashboard's Browse Exercises points. Running is
 *  37a's; My Workout, with its count, is 63c's, and doing it comes with exercise folder 2's job 64a. */
export function WorkoutScreen() {
  const { state } = useSession();
  const units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  const [part, setPart] = useState<WorkoutPart>("exercises");
  // Grows each time a part is asked for from outside: the Library then closes an exercise's page left open under a workout
  // started from it, so New workout lands on the list (63e review L1).
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    const take = () => {
      if (partAsked === null) return;
      setPart(partAsked);
      setAsked((n) => n + 1);
      partAsked = null;
    };
    take();
    partWatchers.add(take);
    return () => {
      partWatchers.delete(take);
    };
  }, []);
  const mine = useMyWorkout();
  const options = [
    { value: "exercises", label: "Exercises" },
    { value: "mine", label: "My Workout", count: mine?.list.length ?? 0 },
    { value: "running", label: "Running" },
  ] as const;
  const switcher = <Segments options={options} selected={part} onPick={setPart} />;
  // Exercises and My Workout ask the training questions while they are not given, each time either opens (14f; Kd: "when
  // clicking exercises and in an exercise's Start the questions need to appear"). Not while setup is still to come, and
  // never on Running: a run reads none of them, and START asks for itself.
  const ask = useAskFirstContext();
  const focused = useIsFocused();
  const coming = useSetupComing();
  const known = ask?.answers !== null && ask?.answers !== undefined;
  const offer = ask?.asks;
  useEffect(() => {
    if (!focused || coming || !known || part === "running") return;
    offer?.("training", "Done", null);
    // Once each time the tab or the part opens; the answers' own changes ask nothing more.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, coming, known, part]);
  const parts =
    part === "running" ? (
      switcher
    ) : (
      <View style={styles.parts}>
        {switcher}
        <AnswersLine kind="training" />
      </View>
    );
  // The three lie just under the picture, never over it (Kd, 37a's click-through: over it they cut it).
  return part === "running" ? (
    <RunningTab units={units} parts={parts} />
  ) : part === "exercises" ? (
    <LibraryPart parts={parts} units={units} asked={asked} onOpenMine={() => { setPart("mine"); }} />
  ) : (
    <MyWorkoutPart parts={parts} units={units} onBrowse={() => { setPart("exercises"); }} />
  );
}

export function MeScreen() {
  return (
    <Page>
      <Account />
      <YourPlan />
      <View style={styles.two}>
        <ProgressCard />
        <AchievementsCard />
      </View>
      <SettingsLink />
      <SignOut />
      <ThisCopy />
      <TryCameraLink />
    </Page>
  );
}

/** Whose account this phone is signed in to. */
function Account() {
  const { session, state } = useSession();
  // Your profile (38b) opens from here: the day they joined is read as it opens.
  const [open, setOpen] = useState(false);
  const [since, setSince] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    const run = { live: true };
    void session.signedIn({ method: "GET", path: "/v1/users/me" }, userProfileResponseSchema).then((answer) => {
      if (run.live && answer.kind === "ok") setSince(memberSinceText(answer.data.user.createdAt));
    });
    return () => {
      run.live = false;
    };
  }, [open, session]);
  if (state.kind !== "in") return null;
  const { displayName, email } = state.user;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Your profile"
        style={styles.press}
        onPress={() => {
          setOpen(true);
        }}
      >
        <Card style={styles.row}>
          <MyAvatar name={displayName} size={48} />
          <View style={styles.grow}>
            <Txt kind="strong" numberOfLines={1}>
              {displayName}
            </Txt>
            {email === null ? null : (
              <Txt kind="small" numberOfLines={1}>
                {email}
              </Txt>
            )}
          </View>
          <Icon name="go" size={18} colour="textFaint" />
        </Card>
      </Pressable>
      <MyProfile
        open={open}
        since={since}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/** Setup's answers: the goal, the body and the week the plan is built on, opened over the tab. */
function YourPlan() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Your plan"
        style={styles.press}
        onPress={() => {
          setOpen(true);
        }}
      >
        <Card style={styles.row}>
          <Badge icon="target" />
          <View style={styles.grow}>
            <Txt kind="strong">Your plan</Txt>
            <Txt kind="small">Your goal, body and week</Txt>
          </View>
          <Icon name="go" size={18} colour="textFaint" />
        </Card>
      </Pressable>
      <Setup
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/** Progress's picture, opening the page over the tab. */
function ProgressCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Progress"
        style={[styles.half, styles.press]}
        onPress={() => {
          setOpen(true);
        }}
      >
        <PictureCard picture="progress" height={120} label="Progress" icon="chart" />
      </Pressable>
      <ProgressPage
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

// A tapped badge notification opens Achievements over the Me tab (19e-ii): asked before the tab is drawn,
// it opens once the tab is.
let achievementsAsked = false;
const achievementsWatchers = new Set<() => void>();
export function openAchievements(): void {
  achievementsAsked = true;
  for (const watcher of achievementsWatchers) watcher();
}

/** Achievements' picture, opening the page over the tab (35c-iii). */
function AchievementsCard() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const take = () => {
      if (!achievementsAsked) return;
      achievementsAsked = false;
      setOpen(true);
    };
    take();
    achievementsWatchers.add(take);
    return () => {
      achievementsWatchers.delete(take);
    };
  }, []);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Achievements"
        style={[styles.half, styles.press]}
        onPress={() => {
          setOpen(true);
        }}
      >
        <PictureCard picture="goddess" height={120} label="Achievements" icon="trophy" whole />
      </Pressable>
      <AchievementsPage
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/** Settings, opened over the tab: the name, units, Hide me, what each place can see, the account. */
function SettingsLink() {
  const [open, setOpen] = useState(false);
  // Your photo is in Settings, for whoever may add one (44d).
  const mayAddPhoto = useMyPicture(true)?.mayAdd === true;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Settings"
        style={styles.press}
        onPress={() => {
          setOpen(true);
        }}
      >
        <Card style={styles.row}>
          <Badge icon="settings" />
          <View style={styles.grow}>
            <Txt kind="strong">Settings</Txt>
            <Txt kind="small">{`Subscription, ${mayAddPhoto ? "photo, " : ""}name, units, heart rate monitor, ${healthStoreName()}, notifications, privacy and account`}</Txt>
          </View>
          <Icon name="go" size={18} colour="textFaint" />
        </Card>
      </Pressable>
      <SettingsPage
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/** The way out of the account; nothing happens until the person says so in the box from the bottom. */
function SignOut() {
  const [asking, setAsking] = useState(false);
  const close = () => {
    setAsking(false);
  };
  return (
    <>
      <Button
        label="Sign out"
        kind="quiet"
        icon="logout"
        style={styles.middle}
        onPress={() => {
          setAsking(true);
        }}
      />
      <SignOutAsk open={asking} onClose={close} />
    </>
  );
}

const styles = StyleSheet.create({
  parts: { gap: 6 },
  two: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  middle: { alignSelf: "center" },
  press: { minHeight: sizes.press },
});
