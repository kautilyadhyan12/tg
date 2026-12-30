import { useEffect, useState, type ReactNode } from "react";
import { AppState, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useIsFocused, useNavigation, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import {
  appWorkoutsListSchema,
  gamificationMeSchema,
  goalsResponseSchema,
  mealPageEachSchema,
  myOrgsResponseSchema,
  nutritionTargetsResponseSchema,
  MY_GYM_MEAL_PLANS_PATH,
  progressTrendSchema,
  runPageSchema,
  weeklyChallengesSchema,
  workoutPageSchema,
  type AppWorkoutsList,
  type GamificationMe,
  type LeaderboardResponse,
  type MealPage,
  type ProgressTrend,
  type RunPage as RunPageRead,
  type Units,
  type WeeklyChallenges,
  type WorkoutPage,
} from "@app/shared";
import { Button } from "../look/Button";
import { Card, Pill } from "../look/Card";
import { boxShade, colours, orangeGradient, pictureShade, sizes } from "../look/colours";
import { Icon, type IconName } from "../look/Icon";
import { Page } from "../look/Page";
import { pictures, type PictureName } from "../look/pictures";
import { Across } from "../look/Across";
import { useColumnSide } from "../look/Sides";
import { WholePictureTop } from "../look/PictureTop";
import { Steps } from "../look/Progress";
import { fonts, Txt } from "../look/Txt";
import { useSession } from "../session/SessionProvider";
import { useZoneSaved } from "../session/TimeZoneSync";
import {
  barShare,
  challengeProgress,
  challengeWords,
  count,
  latestBadges,
  noActivityWords,
  recentActivity,
  waitingToday,
  type ActivityKind,
  type ActivityRow,
  weekDaysWords,
  weekLine,
  weekOf,
  weekSessions,
  xpToNext,
} from "./dashboard/words";
import { Clock } from "./dashboard/Clock";
import { useRead, type Read } from "./dashboard/useRead";
import { TodayNumbers, useStepsToday } from "./dashboard/TodayNumbers";
import { useEatenToday } from "./dashboard/useEatenToday";
import { useDayTurned, useToday } from "./dashboard/useToday";
import { MEAL_PAGE_SIZE, TARGETS_READ } from "./food/day";
import { IDEAS_READ } from "./food/MealIdeas";
import { Recommended } from "./food/MealPlan";
import { ExampleMealPlan, RecommendedFrame } from "./pro/proExamples";
import { GROUND, ProTeaser, useProNow } from "./pro/ProTeaser";
import { useSetupFirst } from "./setupFirst";
import { useMealOutbox } from "./food/MealOutbox";
import { useRunOutbox } from "./running/RunOutbox";
import { useWatchRuns, watchRunsChanged } from "../watch/WatchRuns";
import { RunPage } from "./running/RunPage";
import { RunRecommended } from "./running/RunRecommended";
import { AppWorkoutPage } from "./workout/AppWorkoutPage";
import { PastWorkout } from "./workout/PastWorkout";
import { useWatchWorkouts } from "../watch/WatchWorkouts";
import { useSentCount, useWorkoutLayer } from "./workout/WorkoutLayer";
import { openRunning } from "./tabs";
import { KindTabs, KindTabsContext, type RecommendedKind } from "./dashboard/KindTabs";
import { accountUnits } from "./setup/Setup";
import { GOALS_READ, GoalsBox, GoalsPage, type GoalsOpen } from "./Goals";
import { LeaderboardPage, type LeaderboardPlace } from "./gym/Leaderboard";
import { rankWords } from "./gym/leaderboardView";
import { useGymRank } from "./gym/useGymRank";
import { AchievementsPage } from "./achievements/AchievementsPage";
import { MedalImage, StageWord } from "./achievements/BadgeBoxes";
import { WORLDWIDE_SHOWN, type TabKey as AchievementsTab } from "./achievements/achievementsRules";
import { greetingAt, typedName } from "./greeting";
import { COMING_SOON } from "./Soon";
import { Shown, SoftBar } from "../look/Waiting";

// The Dashboard as drawn (docs/design/phone/pages/Today.src.html), from the member web's own page,
// filled with the person's own numbers (ROADMAP Stage 5 item 31a). Each box has its own read, so one
// that is slow or fails never empties another; a number still coming is a soft bar, never a 0 (31h).

export const DASHBOARD_READS = {
  me: "/v1/gamification/me",
  week: "/v1/progress/trend?period=7d",
  challenges: "/v1/gamification/challenges",
  recent: "/v1/workouts?limit=3",
  /** Gym workouts from a watch (40d), as many as Recent Activity shows. */
  appWorkouts: "/v1/training/app-workouts?limit=3",
  /** More than Recent Activity shows: Today adds up every run of the day (43a), and 50 is the most
   *  KWAZO records in one (RUNS_A_DAY_MOST). */
  runs: "/v1/geo/runs?limit=50",
  meals: "/v1/nutrition/meals?limit=3",
  /** Today's plate (43h): the day's meals, as Food reads them, and the person's daily numbers. */
  dayMeals: `/v1/nutrition/meals?limit=${String(MEAL_PAGE_SIZE)}`,
  targets: TARGETS_READ,
  goals: GOALS_READ,
  ideas: IDEAS_READ,
  plan: "/v1/nutrition/diet-plan",
  /** The Recommended box's gyms and the plans they gave (31g). */
  gymPlans: MY_GYM_MEAL_PLANS_PATH,
} as const;
/** Your Rank's: which gym. The Gym tab reads the same. */
const PLACES_READ = "/v1/orgs/mine";

export function DashboardScreen() {
  const { state, session } = useSession();
  const go = useNavigation<NavigationProp<ParamListBase>>();
  // While the person looks at the app before setup (14d), a plan or a meal waits for setup.
  const first = useSetupFirst();
  // The week, the streak and the totals are keyed by day in the person's zone: read again once it is saved.
  const zoneSaved = useZoneSaved();
  // A run the server has just taken changes the sessions, the XP, the week and Recent Activity (37a).
  const { view: runsSent } = useRunOutbox();
  // Runs from a watch (40a) count as runs sent: the day's runs read again; so does a map added to one (40a-ii).
  const { view: watchView } = useWatchRuns();
  const watchRuns = watchRunsChanged(watchView);
  // So does a workout (64a-v): the number of them the server has taken since the app opened.
  const workoutsSent = useSentCount();
  // And a gym workout from a watch (40d), brought in or deleted: the streak and Recent Activity read again.
  const { view: watchWorkouts, workouts: watchWorkoutSync } = useWatchWorkouts();
  // The clock and the turn of the day run only while the Dashboard is what the person sees.
  const focused = useIsFocused();
  const [awake, setAwake] = useState(AppState.currentState === "active");
  useEffect(() => {
    const heard = AppState.addEventListener("change", (next) => {
      setAwake(next === "active");
    });
    return () => {
      heard.remove();
    };
  }, []);
  const dayTurned = useDayTurned(focused && awake);
  const fresh = dayTurned + zoneSaved + runsSent.sent + watchRuns + workoutsSent + watchWorkouts.changed;
  const me = useRead(DASHBOARD_READS.me, gamificationMeSchema, fresh);
  const week = useRead(DASHBOARD_READS.week, progressTrendSchema, fresh);
  const challenges = useRead(DASHBOARD_READS.challenges, weeklyChallengesSchema);
  const recent = useRead(DASHBOARD_READS.recent, workoutPageSchema, workoutsSent);
  // Read again whenever a workout or a run reaches the server too (`fresh`): one recorded in KWAZO, or a run, takes a
  // watch's copy's place there, and the copy must leave Recent Activity with it (40d round one, H2).
  const appWorkouts = useRead(DASHBOARD_READS.appWorkouts, appWorkoutsListSchema, fresh);
  const runs = useRead(DASHBOARD_READS.runs, runPageSchema, dayTurned + zoneSaved + runsSent.sent + watchRuns);
  // A meal logged from the Recommended box shows in Recent Activity once the server has it.
  const { view: mealsSent } = useMealOutbox();
  // Each meal read on its own: one this app version cannot read is left out, never the whole box (33e, B1).
  const meals = useRead(DASHBOARD_READS.meals, mealPageEachSchema, mealsSent.sent);
  // A goal's days are the person's own: read again once the zone is saved.
  const goals = useRead(DASHBOARD_READS.goals, goalsResponseSchema, zoneSaved);
  const [goalsOpen, setGoalsOpen] = useState<GoalsOpen | null>(null);
  // A run of Recent Activity opened on its own page (37c-i).
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [runDeleted, setRunDeleted] = useState<string | null>(null);
  // A workout of Recent Activity opened set by set (64a-v).
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);
  // A gym workout from a watch opened on its own page (40d).
  const [openAppWorkout, setOpenAppWorkout] = useState<string | null>(null);
  // Recommended For You's kind: Food or Running (37d-iii-a).
  const [kind, setKind] = useState<RecommendedKind>("food");
  const pro = useProNow();
  const units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  // Your Rank is the person's first gym's board; somebody using the app alone has none while the worldwide board (item 38)
  // waits for users (WORLDWIDE_SHOWN).
  const places = useRead(PLACES_READ, myOrgsResponseSchema);
  const firstGym = places.read.kind === "ok" ? (places.read.data.orgs.find((org) => org.isMember) ?? null) : null;
  // The phone keeps whether they belong to one, so the box waits for a member's place alone: somebody with no business never
  // meets Your Rank, not even while their places are read (21o).
  const belongsNow = places.read.kind === "ok" ? firstGym !== null : null;
  const { shownRead } = places;
  useEffect(() => {
    if (belongsNow !== null) void session.keepBelongs(belongsNow, shownRead);
  }, [belongsNow, shownRead, session]);
  const rank = useGymRank(firstGym?.id ?? null);
  const targets = useRead(DASHBOARD_READS.targets, nutritionTargetsResponseSchema);
  const reads = [me, week, challenges, recent, appWorkouts, runs, meals, goals, places, rank, targets];
  const now = new Date();
  const todays = useToday(week, runs, now);
  const { eaten, meals: todaysMeals } = useEatenToday(now);
  const steps = useStepsToday(now, focused && awake, dayTurned);
  const failed = todays.failed || eaten.kind === "failed" || steps.today.kind === "failed" || reads.some((one) => one.read.kind === "failed");
  // What was done today and is still on this phone is not in the server's numbers yet.
  const layer = useWorkoutLayer();
  const waiting = waitingToday(runsSent.waiting, now) + waitingToday(layer?.waiting.waiting ?? [], now) + waitingToday(mealsSent.waiting.map((m) => ({ startedAt: m.body.takenAt })), now);
  const name = state.kind === "in" ? typedName(state.user) : null;
  // The workout and the Library are the exercise folders' (items 53, 63, 64); their tab says so.
  const toWorkout = () => {
    go.navigate("Workout");
  };
  // Progress lives on Me (item 35c); Achievements opens over the Dashboard on the tab its box shows (35c-iii).
  const toMe = () => {
    go.navigate("Me");
  };
  const [achievements, setAchievements] = useState<AchievementsTab | null>(null);

  return (
    <Page
      top={
        <WholePictureTop
          picture="greenwarrior"
          clear
          most={0.5}
          // Whole on every phone (31j); its light is not dimmed.
          fade="light"
          above={
            <View style={styles.hello}>
              <Txt kind="small" colour="inkOnPicture" style={styles.onPicture}>
                {greetingAt(now.getHours())}
              </Txt>
              {name === null ? null : (
                <Txt kind="h1" numberOfLines={1} colour="inkOnPicture" style={[styles.name, styles.onPicture]}>
                  {name}
                </Txt>
              )}
            </View>
          }
          foot={
            <View style={styles.foot}>
              <Button label="Start Training" icon="play" compact onPress={toWorkout} />
            </View>
          }
        />
      }
    >
      {failed ? (
        <Card style={styles.row}>
          <Icon name="wifioff" size={18} colour="textSoft" />
          <Txt kind="small" style={styles.grow}>
            Some of your numbers couldn’t load.
          </Txt>
          <Button
            label="Try again"
            kind="link"
            onPress={() => {
              if (todays.failed) todays.again();
              if (eaten.kind === "failed") todaysMeals.again();
              if (steps.today.kind === "failed") steps.again();
              for (const one of reads) if (one.read.kind === "failed" && !(todays.failed && (one === week || one === runs))) one.again();
            }}
          />
        </Card>
      ) : null}
      <TodayNumbers today={todays} waiting={waiting} eaten={eaten} targets={targets.read} steps={steps.today} onFood={() => { go.navigate("Food", { meals: Date.now() }); }} />
      <Across least={440} most={2}>
        <Experience me={me.read} week={week.read} now={now} />
        <ThisWeek me={me.read} now={now} />
      </Across>
      <KindTabsContext.Provider value={<KindTabs kind={kind} onPick={setKind} />}>
        {kind === "running" ? (
          <RunRecommended
            units={units}
            onOpenRunning={first(() => {
              go.navigate("Workout");
              openRunning();
            })}
          />
        ) : pro === "loading" ? (
          // Whether the person has KWAZO Pro is not known yet: nothing of the plan is asked for until it is.
          <RecommendedFrame kind="food">
            <SoftBar width="70%" />
          </RecommendedFrame>
        ) : pro === "free" ? (
          // Meal plans and meal ideas are KWAZO Pro's (21e-iii): an example's under KWAZO Pro, and no read of either.
          <RecommendedFrame kind="food">
            <ProTeaser place="eat" ground={GROUND.raised} inset={14} peek={170}>
              <ExampleMealPlan art />
            </ProTeaser>
          </RecommendedFrame>
        ) : (
          <Recommended
            today={todaysMeals}
            onMore={() => {
              go.navigate("Food", { today: Date.now() });
            }}
            onPlan={first((gymId: string | null) => {
              go.navigate("Food", gymId === null ? { today: Date.now(), week: Date.now() } : { today: Date.now(), week: Date.now(), weekGym: gymId });
            })}
            onLog={first(() => {
              go.navigate("Food", { today: Date.now(), next: Date.now() });
            })}
          />
        )}
      </KindTabsContext.Provider>
      <Swipe>
        <Motivation running={focused && awake && goalsOpen === null} />
        <PictureLink picture="weight" label="Browse Exercises" onPress={toWorkout} />
        <PictureLink picture="running" label="View Progress" onPress={toMe} />
      </Swipe>
      <Swipe>
        <Challenges
          read={challenges.read}
          onPress={() => {
            setAchievements("challenges");
          }}
        />
        {firstGym !== null ? (
          <GymRank key={firstGym.id} place={{ id: firstGym.id, name: firstGym.name, clockFormat: firstGym.clockFormat }} read={rank.read} onClosed={rank.again} />
        ) : places.read.kind === "ok" ? (
          WORLDWIDE_SHOWN ? <RankBox big={null} /> : null
        ) : WORLDWIDE_SHOWN || session.belongs() === true ? (
          <RankBox big={null} waiting failed={places.read.kind === "failed"} />
        ) : null}
        <Badges
          me={me.read}
          onPress={() => {
            setAchievements("badges");
          }}
        />
      </Swipe>
      <GoalsBox
        read={goals.read}
        onOpen={(on) => {
          goals.again();
          setGoalsOpen(on);
        }}
      />
      <Recent workouts={recent.read} appWorkouts={appWorkouts.read} runs={runs.read} meals={meals.read} units={units} onRun={(id) => { setRunDeleted(null); setOpenRun(id); }} onWorkout={setOpenWorkout} onAppWorkout={(id) => { setRunDeleted(null); setOpenAppWorkout(id); }} said={runDeleted} />
      <PastWorkout
        workoutId={openWorkout}
        units={units}
        onClose={() => {
          setOpenWorkout(null);
        }}
      />
      <AppWorkoutPage
        workoutId={openAppWorkout}
        onClose={() => {
          setOpenAppWorkout(null);
        }}
        onDeleted={(name) => {
          // Recent Activity says so, as it does for a run, and the streak, the totals and the list read again.
          setRunDeleted(`${name} was deleted.`);
          watchWorkoutSync?.changed();
        }}
      />
      <Ready onPress={toWorkout} />
      <GoalsPage
        open={goalsOpen}
        onClose={() => {
          setGoalsOpen(null);
        }}
        read={goals.read}
        again={goals.again}
      />
      <RunPage
        runId={openRun}
        units={units}
        onClose={() => {
          setOpenRun(null);
        }}
        onChanged={() => {
          // A run changed: its name in Recent Activity.
          runs.again();
        }}
        onDeleted={(gone) => {
          // A run deleted: Recent Activity says so, and the sessions, the streak and the XP read again.
          setRunDeleted(`${gone.name} was deleted.`);
          runs.again();
          me.again();
          week.again();
        }}
      />
      <AchievementsPage
        open={achievements !== null}
        start={achievements ?? "badges"}
        onClose={() => {
          setAchievements(null);
          me.again();
          challenges.again();
        }}
      />
    </Page>
  );
}

function known<T, R>(read: Read<T>, pick: (data: T) => R): R | null {
  return read.kind === "ok" ? pick(read.data) : null;
}

function Experience({ me, week, now }: { me: Read<GamificationMe>; week: Read<ProgressTrend>; now: Date }) {
  const data = known(me, (m) => m);
  const thisWeek = known(week, (w) => weekSessions(w.points, weekOf(now), w.runDays));
  const freezes = data?.streak.freezesAvailable ?? null;
  return (
    <Card style={styles.split}>
      <View style={[styles.grow, styles.innerShort]}>
        <View style={styles.titleRow}>
          <Icon name="zap" size={16} colour="orange" />
          <Txt kind="h3" style={styles.boxTitle}>Experience Points</Txt>
        </View>
        <View style={styles.xpLine}>
          <Shown kind="tiny" width={140} failed={me.kind === "failed"} value={data === null ? null : xpToNext(data.xp)} />
          <Bar share={data === null ? 0 : barShare(data.xp.progressPct)} />
        </View>
        <View style={styles.three}>
          <Figure value={thisWeek === null ? null : count(thisWeek)} failed={week.kind === "failed"} label="this week" />
          <Figure value={data === null ? null : count(data.streak.current)} failed={me.kind === "failed"} label="week streak" />
          <Figure value={freezes === null ? null : count(freezes)} failed={me.kind === "failed"} label={freezes === 1 ? "freeze left" : "freezes left"} />
        </View>
      </View>
      <View style={styles.sideArt}>
        <Image source={pictures.experiencepoints} resizeMode="contain" style={styles.fill} accessible={false} />
      </View>
    </Card>
  );
}

function Figure({ value, failed = false, label }: { value: string | null; failed?: boolean; label: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={value !== null ? `${value} ${label}` : failed ? `${label}, couldn’t load` : `${label}, loading`}>
      <Shown kind="big" colour="orange" style={styles.figureNumber} width={36} failed={failed} value={value} />
      <Txt kind="tiny" style={styles.centre}>
        {label}
      </Txt>
    </View>
  );
}

function Bar({ share }: { share: number }) {
  return (
    <View style={styles.bar}>
      {/* An empty bar draws no fill: no gradient on a view with no width. */}
      {share > 0 ? <View style={[styles.barFill, { flex: share }]} /> : null}
      <View style={{ flex: 100 - share }} />
    </View>
  );
}

/** This Week's ticks, its count and its line are one list: the days that keep the streak, as the server counts them (45b). */
function ThisWeek({ me, now }: { me: Read<GamificationMe>; now: Date }) {
  const days = weekOf(now);
  const data = known(me, (m) => m);
  const trained = data === null ? null : days.filter((day) => data.week.days.includes(day.key)).length;
  // Read before Monday came, and not yet again: last week's words are not this week's.
  const lastWeeks = data !== null && data.week.days.some((day) => !days.some((one) => one.key === day));
  const line = data === null || lastWeeks ? null : weekLine(data);
  return (
    <Card style={styles.split}>
      <View style={[styles.grow, styles.inner]}>
        <View style={styles.between}>
          <View style={styles.titleRow}>
            <Icon name="calendar" size={16} colour="orange" />
            <Txt kind="h3" style={styles.boxTitle}>This Week</Txt>
          </View>
          <Shown kind="tiny" width={72} failed={me.kind === "failed"} value={trained === null || data === null ? null : weekDaysWords(trained, data.week.plannedDays)} />
        </View>
        <View style={styles.days}>
          {days.map((day) => {
            const done = data?.week.days.includes(day.key) === true;
            return (
              <View
                key={day.key}
                style={styles.day}
                accessible
                accessibilityLabel={`${day.name} ${String(day.date)}${done ? ", trained" : ""}${day.today ? ", today" : ""}`}
              >
                <View style={[styles.dot, done ? styles.dotDone : day.today ? styles.dotNow : null]}>
                  {done ? (
                    <Icon name="check" size={14} colour="onOrange" />
                  ) : (
                    <Txt kind="tiny" colour={day.today ? "orange" : "textSoft"} style={styles.semibold}>
                      {String(day.date)}
                    </Txt>
                  )}
                </View>
                <Txt kind="tiny" colour={day.today ? "orange" : "textFaint"} style={styles.dayName}>
                  {day.name}
                </Txt>
              </View>
            );
          })}
        </View>
        {line === null ? null : (
          <View style={styles.weekLine} testID="week-line">
            <Icon name="flame" size={15} colour={line.tone === "gold" ? "gold" : "orange"} filled />
            <Txt kind="small" colour={line.tone} style={styles.weekWords}>
              {line.words}
            </Txt>
          </View>
        )}
      </View>
      <View style={styles.sideArtNarrow}>
        <Image source={pictures.thisweek} resizeMode="cover" style={styles.fill} accessible={false} />
      </View>
    </Card>
  );
}

/** A row of boxes that swipes sideways, running off the right edge of the screen: past the column on a tablet (21h-iii-a). */
function Swipe({ children }: { children: ReactNode }) {
  const side = useColumnSide();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginRight: -side }} contentContainerStyle={[styles.swipeRow, { paddingRight: side }]}>
      {children}
    </ScrollView>
  );
}

function PictureLink({ picture, label, onPress }: { picture: PictureName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.box, styles.link]}>
      <Image source={pictures[picture]} resizeMode="cover" style={styles.fill} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <Txt kind="strong" style={styles.linkWords}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Kd's own picture (2026-10-28), darkened at the top where the clock lies. */
function Motivation({ running }: { running: boolean }) {
  return (
    <View style={[styles.box, styles.motivation]}>
      <Image source={pictures.motivation} resizeMode="cover" style={styles.fill} accessible={false} />
      <View style={styles.motivationWords}>
        <Clock running={running} />
      </View>
    </View>
  );
}

function Challenges({ read, onPress }: { read: Read<WeeklyChallenges>; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Weekly Challenges, see all" onPress={onPress} style={[styles.box, styles.challenges]}>
      <Image source={pictures.weeklychallenges} resizeMode="cover" style={styles.fill} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.statShade]} />
      <View style={[styles.grow, styles.inner]}>
        <View style={styles.titleRow}>
          <Icon name="target" size={16} colour="orange" />
          <Txt kind="h3" style={styles.boxTitle}>Weekly Challenges</Txt>
        </View>
        {read.kind !== "ok" ? (
          <View style={[styles.tight, styles.challengeRow]}>
            <SoftBar kind="tiny" width="90%" failed={read.kind === "failed"} />
            <SoftBar kind="tiny" width="70%" failed={read.kind === "failed"} />
          </View>
        ) : (
          // In the box's left half: the picture's own figures stand in the right half, never under a row.
          read.data.challenges.map((c) => (
            <View key={c.code} style={[styles.tight, styles.challengeRow]}>
              <Txt kind="tiny" colour="textSoft" numberOfLines={1}>
                {challengeWords(c)}
              </Txt>
              {c.held !== null && !c.done ? (
                <Txt kind="tiny" colour="orange" style={styles.semibold}>
                  Paused in Safe mode
                </Txt>
              ) : (
                <View style={styles.between}>
                  <View style={styles.grow}>
                    <Steps share={c.done ? 1 : Math.min(c.current, c.target) / c.target} />
                  </View>
                  <Txt kind="tiny" colour={c.done ? "goodText" : "orange"} style={styles.semibold}>
                    {c.done ? "Done" : challengeProgress(c)}
                  </Txt>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </Pressable>
  );
}

/** Your Rank from the person's first gym's board; a press opens the board. */
function GymRank({ place, read, onClosed }: { place: LeaderboardPlace; read: Read<LeaderboardResponse>; onClosed: () => void }) {
  const [open, setOpen] = useState(false);
  const words = read.kind === "ok" && read.data.gymId === place.id ? rankWords(read.data) : null;
  return (
    <>
      <RankBox
        big={words?.big ?? null}
        waiting={words === null}
        failed={read.kind === "failed"}
        of={words?.of ?? null}
        line={words?.line ?? null}
        say={`Your Rank at ${place.name}`}
        onPress={() => {
          setOpen(true);
        }}
      />
      <LeaderboardPage
        place={open ? place : null}
        onClose={() => {
          setOpen(false);
          onClosed();
        }}
      />
    </>
  );
}

interface RankBoxProps {
  /** Null with no line: somebody who has no gym, whose own board is still to come. Null with a
   *  line: no place, said in the line alone ("Not ranked yet"). */
  big: string | null;
  /** The board is still coming: a soft bar. */
  waiting?: boolean;
  /** The read failed: the bar stands still. */
  failed?: boolean;
  of?: string | null;
  line?: string | null;
  say?: string;
  onPress?: () => void;
}

function RankBox({ big, waiting = false, failed = false, of = null, line = null, say, onPress }: RankBoxProps) {
  const inside = (
    <>
      <Image source={pictures.rank} resizeMode="cover" style={styles.fill} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View style={styles.inner}>
        <View style={styles.titleRow}>
          <Icon name="crown" size={16} colour="orange" />
          <Txt kind="h3" style={styles.boxTitle}>Your Rank</Txt>
        </View>
        {waiting ? (
          <SoftBar kind="h1" width={64} failed={failed} />
        ) : big === null && line === null ? (
          <Pill label={COMING_SOON} />
        ) : big === null ? (
          <Txt kind="h3" colour="gold">
            {line}
          </Txt>
        ) : (
          <View>
            <View style={styles.rankNumber}>
              <Txt kind="h1" colour="gold">{big}</Txt>
              {of === null ? null : <Txt kind="small" colour="text">{of}</Txt>}
            </View>
            {line === null ? null : <Txt kind="small" colour="text">{line}</Txt>}
          </View>
        )}
      </View>
    </>
  );
  if (onPress === undefined) return <View style={[styles.box, styles.rank]}>{inside}</View>;
  return (
    <Pressable accessibilityRole="button" {...(say === undefined ? {} : { accessibilityLabel: say })} onPress={onPress} style={[styles.box, styles.rank]}>
      {inside}
    </Pressable>
  );
}

function Badges({ me, onPress }: { me: Read<GamificationMe>; onPress: () => void }) {
  const latest = known(me, (m) => latestBadges(m.achievements));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Latest Badges, View all" onPress={onPress} style={[styles.box, styles.badges]}>
      <Image source={pictures.latestbadges} resizeMode="cover" style={styles.badgesArt} accessible={false} />
      <View style={styles.inner}>
        <View style={styles.between}>
          <View style={styles.titleRow}>
            <Icon name="trophy" size={16} colour="orange" />
            <Txt kind="h3" style={styles.boxTitle}>Latest Badges</Txt>
          </View>
          <Txt kind="tiny" colour="orange" style={styles.semibold}>
            View all
          </Txt>
        </View>
        {latest === null ? (
          <SoftBar width={96} failed={me.kind === "failed"} />
        ) : latest.length === 0 ? (
          <Txt kind="small">No badges yet.</Txt>
        ) : (
          latest.map((b) => (
            <View key={b.badge} style={styles.badge}>
              <MedalImage code={b.code} earned width={46} />
              <View style={styles.badgeWords}>
                <Txt kind="strong">{b.name}</Txt>
                <StageWord tier={b.tier} />
              </View>
            </View>
          ))
        )}
      </View>
    </Pressable>
  );
}

const ACTIVITY_ICONS: Record<ActivityKind, IconName> = { workout: "dumbbell", run: "pin", meal: "utensils" };
/** A row that opens its own page: a run, a workout, a watch's gym workout. */
const opens = (row: ActivityRow): boolean => row.runId !== undefined || row.workoutId !== undefined || row.appWorkoutId !== undefined;
const ACTIVITY_LOOK = {
  workout: { ink: "orange", fill: "orangeFill", line: "orangeLine" },
  run: { ink: "goodText", fill: "goodFill", line: "goodLine" },
  meal: { ink: "gold", fill: "goldFill", line: "goldLine" },
} as const;

/** Everything done lately, of any kind. Shown only when all four lists are read: a list missing
 *  would leave out what may be the newest thing. */
function Recent({
  workouts,
  appWorkouts,
  runs,
  meals,
  units,
  onRun,
  onWorkout,
  onAppWorkout,
  said,
}: {
  workouts: Read<WorkoutPage>;
  appWorkouts: Read<AppWorkoutsList>;
  runs: Read<RunPageRead>;
  meals: Read<MealPage>;
  units: Units;
  onRun: (id: string) => void;
  onWorkout: (id: string) => void;
  onAppWorkout: (id: string) => void;
  said: string | null;
}) {
  const rows =
    workouts.kind === "ok" && appWorkouts.kind === "ok" && runs.kind === "ok" && meals.kind === "ok"
      ? recentActivity({ workouts: workouts.data.items, appWorkouts: appWorkouts.data.items, runs: runs.data.items, meals: meals.data.items }, 3, units)
      : null;
  return (
    <Card raised style={styles.recent} testID="recent-activity">
      <View style={styles.recentArt}>
        <Image source={pictures.recentworkout} resizeMode="contain" style={styles.recentArtFill} accessible={false} />
      </View>
      <View style={styles.titleRow}>
        <Icon name="clock" size={16} colour="orange" />
        <Txt kind="h3" style={styles.boxTitle}>
          Recent Activity
        </Txt>
      </View>
      {said === null ? null : (
        <Txt kind="tiny" colour="goodText">
          {said}
        </Txt>
      )}
      {rows === null || workouts.kind !== "ok" ? (
        <SoftBar width="80%" failed={workouts.kind === "failed" || appWorkouts.kind === "failed" || runs.kind === "failed" || meals.kind === "failed"} />
      ) : rows.length === 0 ? (
        <Txt kind="small">{noActivityWords(workouts.data.hasAnyWorkouts, workouts.data.limitedToDays)}</Txt>
      ) : (
        <View style={styles.timeline}>
          {rows.length > 1 ? <View style={styles.rail} /> : null}
          {rows.map((row) => (
            <Pressable
              key={row.key}
              accessibilityRole={opens(row) ? "button" : undefined}
              disabled={!opens(row)}
              onPress={() => {
                if (row.runId !== undefined) onRun(row.runId);
                else if (row.workoutId !== undefined) onWorkout(row.workoutId);
                else if (row.appWorkoutId !== undefined) onAppWorkout(row.appWorkoutId);
              }}
              style={styles.moment}
            >
              <View style={[styles.dotIcon, { backgroundColor: colours[ACTIVITY_LOOK[row.kind].fill], borderColor: colours[ACTIVITY_LOOK[row.kind].line] }]}>
                <Icon name={ACTIVITY_ICONS[row.kind]} size={13} colour={ACTIVITY_LOOK[row.kind].ink} />
              </View>
              <View style={styles.grow}>
                <Txt kind="tiny" colour="text" numberOfLines={1} style={styles.semibold}>
                  {row.name}
                </Txt>
                <View style={styles.momentFacts}>
                  {row.value === null ? null : (
                    <Txt kind="tiny" colour={ACTIVITY_LOOK[row.kind].ink} style={styles.semibold}>
                      {row.value}
                    </Txt>
                  )}
                  {row.facts === "" ? null : (
                    <Txt kind="tiny" colour="textFaint">
                      {row.facts}
                    </Txt>
                  )}
                </View>
              </View>
              {/* A row that opens a page says so (64a-v): a run, a workout, a watch's gym workout (40d). */}
              {opens(row) ? <Icon name="go" size={16} colour="textFaint" /> : null}
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

function Ready({ onPress }: { onPress: () => void }) {
  return (
    <View style={[styles.box, styles.ready]}>
      <Image source={pictures.ready} resizeMode="cover" style={styles.fill} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.statShade]} />
      <View style={styles.readyWords}>
        <Txt kind="h2">Ready to start?</Txt>
        <Button label="Start Training" icon="play" small onPress={onPress} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tight: { gap: 6 },
  inner: { padding: 14, gap: 12 },
  // Experience Points, as short as This Week beside it (43a).
  innerShort: { paddingHorizontal: 14, paddingVertical: 10, gap: 7 },
  xpLine: { gap: 4 },
  figureNumber: { fontSize: 20 },
  semibold: { fontFamily: fonts.semibold },
  hello: { alignItems: "flex-start" },
  name: { alignSelf: "stretch" },
  // The greeting lies on a light picture, its cream: dark ink with a light glow.
  onPicture: { textShadowColor: colours.glowOnPicture, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 8 },
  // At the picture's foot, beside its shoes (43a).
  foot: { paddingBottom: 4 },
  // A title too long for its box goes onto a second line, never past the box's edge (an opened folding phone).
  boxTitle: { flexShrink: 1, fontSize: 14, lineHeight: 18, color: colours.textSoft },
  centre: { textAlign: "center" },
  fill: { position: "absolute", width: "100%", height: "100%" },
  shade: { experimental_backgroundImage: pictureShade },
  statShade: { experimental_backgroundImage: boxShade },
  split: { flexDirection: "row", padding: 0, gap: 0 },
  sideArt: { width: 92 },
  sideArtNarrow: { width: 76 },
  three: { flexDirection: "row", gap: 6 },
  figure: { flex: 1, alignItems: "center" },
  bar: { flexDirection: "row", height: 6, borderRadius: sizes.round, backgroundColor: colours.track, overflow: "hidden" },
  barFill: { borderRadius: sizes.round, backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  days: { flexDirection: "row", justifyContent: "space-between" },
  day: { alignItems: "center", gap: 6 },
  dot: { width: 30, height: 30, borderRadius: 15, backgroundColor: colours.fill, alignItems: "center", justifyContent: "center" },
  // Flat: a gradient on these crashed Android 15 on Kd's phone (IllegalArgumentException in LinearGradient).
  dotDone: { backgroundColor: colours.orange },
  dotNow: { borderWidth: 1.5, borderColor: colours.orange, backgroundColor: colours.orangeFill },
  dayName: { fontFamily: fonts.bold, textTransform: "uppercase" },
  swipeRow: { gap: 10, alignItems: "stretch" },
  box: {
    backgroundColor: colours.box,
    borderWidth: 1,
    borderColor: colours.line,
    borderRadius: sizes.boxRadius,
    overflow: "hidden",
  },
  // As tall as the clock box beside them, so the row lines up.
  link: { width: 190, height: 270, justifyContent: "flex-end" },
  linkWords: { margin: 12 },
  // The pictures were widened to these boxes' shapes, so each covers its box without cutting its subject.
  // Square, as its picture is, so the picture covers it whole.
  motivation: { width: 270, height: 270 },
  motivationWords: { paddingHorizontal: 16, paddingTop: 10 },
  // At least this tall, and taller with the phone's large text: the row's boxes grow together.
  challenges: { width: 360, minHeight: 210 },
  challengeRow: { width: "52%" },
  rank: { width: 140, minHeight: 210, justifyContent: "flex-end" },
  rankNumber: { flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: 6 },
  // Wide enough for the medals' words beside its picture, which stands at the box's right (45b).
  badges: { width: 320, minHeight: 210 },
  badgesArt: { position: "absolute", right: -22, bottom: 0, width: 230, height: 210 },
  badge: { flexDirection: "row", alignItems: "center", gap: 10 },
  badgeWords: { width: 108, alignItems: "flex-start" },
  weekLine: { flexDirection: "row", gap: 7 },
  weekWords: { flex: 1, fontFamily: fonts.medium },
  recent: { gap: 12 },
  // Beside the rows and never under them, as on Weekly Challenges.
  recentArt: { position: "absolute", top: 14, bottom: 14, right: 8, width: "30%" },
  recentArtFill: { width: "100%", height: "100%" },
  timeline: { width: "70%", gap: 14 },
  momentFacts: { flexDirection: "row", flexWrap: "wrap", columnGap: 6 },
  // Through the middle of the icons, behind them.
  rail: { position: "absolute", left: 13, top: 14, bottom: 14, width: 1, backgroundColor: colours.line },
  moment: { flexDirection: "row", gap: 10 },
  dotIcon: { width: 27, height: 27, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  ready: { height: 210, borderRadius: 22, justifyContent: "center" },
  readyWords: { padding: 18, gap: 14, alignItems: "flex-start", maxWidth: "62%" },
});
