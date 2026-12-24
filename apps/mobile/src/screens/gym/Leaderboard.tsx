import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  leaderboardCountedResponseSchema,
  leaderboardResponseSchema,
  userProfileResponseSchema,
  type GymClockFormat,
  type LeaderboardBoard,
  type LeaderboardCircle,
  type LeaderboardCountedResponse,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type LeaderboardRow,
} from "@app/shared";
import { Button } from "../../look/Button";
import { Options } from "../../look/Choice";
import { colours, sizes } from "../../look/colours";
import { Field } from "../../look/Field";
import { Icon } from "../../look/Icon";
import { Modal } from "../../look/Modal";
import { PictureTop } from "../../look/PictureTop";
import { Sheet } from "../../look/Sheet";
import { pictureTopHeight } from "../../look/sizing";
import { fonts, Txt } from "../../look/Txt";
import { useWatched } from "../../look/watched";
import { useSession } from "../../session/SessionProvider";
import { laneUnit } from "../achievements/achievementsRules";
import { NO_ANSWER } from "../SignIn";
import { Lane, LaneInList, OnceScrolled, OneFlame, Podium, RowFlames, YouFoot, useMyself, type BoardPerson } from "./BoardPieces";
import { laneLength, splitBoard } from "./boardRules";
import { PersonProfile, type ProfilePerson } from "./PersonProfile";
import { PicturesAt } from "./usePersonPicture";
import { HideMe, useHideMe } from "./hideMe";
import { shortDay } from "./classesView";
import { visitTime } from "./visitsView";
import {
  PERIODS,
  boardInstead,
  boardTabs,
  datesLine,
  dayCountText,
  flameLabel,
  flamesLine,
  footPlace,
  hiddenText,
  nextPlaceText,
  notCountedText,
  ordinal,
  statusText,
  updatedText,
  valueText,
  visitText,
  weekLine,
  weekdayInitial,
  whatCounts,
  workoutCountText,
  workoutNotCountedText,
  workoutText,
} from "./leaderboardView";
import { usePageSize } from "../../look/Sides";

// A place's leaderboard for its member (spec Part 3 §15.5; ROADMAP Stage 5 item 17c-ii-a): three boards, each ranking one
// fact the desk, staff or the app recorded: the first three on a podium and the rest in lanes, with the member's own place at
// the foot of the screen (44c, Kd's drawing). The server takes hidden people out before it gives places, and says what
// Hide me is: the switch only ever shows its last answer. Read on opening and when the app comes back, with no timer,
// as a full gym on one wi-fi would use up the read limit.

export interface LeaderboardPlace {
  id: string;
  name: string;
  clockFormat: GymClockFormat;
}

const boardBase = (gymId: string) => `/v1/orgs/${encodeURIComponent(gymId)}/leaderboard`;
export const leaderboardPath = (gymId: string, board: LeaderboardBoard, period: LeaderboardPeriod) => `${boardBase(gymId)}?board=${board}&period=${period}`;
const countedPath = (gymId: string, board: LeaderboardBoard, period: LeaderboardPeriod) => `${boardBase(gymId)}/mine?board=${board}&period=${period}`;
const PICTURE_TALL = 0.5;
/** The climber's face and her hands on the rope. */
const PICTURE_LOOK = 0.18;

/** The page over the Gym tab or the Dashboard; closed while `place` is null. */
export function LeaderboardPage({ place, onClose }: { place: LeaderboardPlace | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="leaderboard-page" accessibilityViewIsModal style={styles.page}>
        <PicturesAt.Provider value={place?.id ?? null}>{place === null ? null : <Body key={place.id} place={place} onClose={onClose} top={insets.top} bottom={insets.bottom} />}</PicturesAt.Provider>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; board: LeaderboardResponse };

function Body({ place, onClose, top, bottom }: { place: LeaderboardPlace; onClose: () => void; top: number; bottom: number }) {
  const { session } = useSession();
  const myself = useMyself();
  const { width, height } = usePageSize();
  const [boardId, setBoardId] = useState<LeaderboardBoard>("gym_days");
  const [period, setPeriod] = useState<LeaderboardPeriod>("this_week");
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [box, setBox] = useState<"info" | "period" | "counted" | "name" | null>(null);
  // The boards the gym switched off, as last read: a tab pressed does not bring one back while the next board loads.
  const [boardsOff, setBoardsOff] = useState<readonly LeaderboardBoard[]>([]);
  // The page's own picture has gone under the Back button: it gets a bar, so it never sits on the rows.
  const { watched: scrolled, change: setScrolled } = useWatched(false);
  const [person, setPerson] = useState<ProfilePerson | null>(null);
  // The person has picked a tab: a gym that checks nobody in no longer moves them off Visits.
  const picked = useRef(false);
  // Reads are numbered as they start: an answer stands only if no later read has started, so a slow answer to an
  // earlier tab is never drawn under a later one.
  const started = useRef(0);
  const live = useRef(true);

  /** The board as read, or null where this read shows none: one that failed, gave way or was overtaken. */
  const load = useCallback(
    async (quiet: boolean): Promise<LeaderboardResponse | null> => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: leaderboardPath(place.id, boardId, period) }, leaderboardResponseSchema);
      if (!live.current || number !== started.current) return null;
      if (answer.kind === "ok" && answer.data.gymId === place.id && answer.data.board === boardId) {
        setBoardsOff(answer.data.boardsOff);
        const instead = boardInstead(answer.data, picked.current);
        if (instead !== null && instead !== boardId) {
          if (answer.data.status === "no_checkins") picked.current = true;
          setBoardId(instead);
          return null;
        }
        setHeld({ kind: "ok", board: answer.data });
        return answer.data;
      }
      // A read made by itself never takes a board on screen away over a lost connection; a 404 does.
      const failed: Held = { kind: "failed", status: answer.kind === "refused" ? answer.status : null };
      if (!quiet || failed.status === 404) setHeld(failed);
      else setHeld((was) => (was.kind === "ok" ? was : failed));
      return null;
    },
    [session, place.id, boardId, period],
  );
  // A save that was pressed under one tab may answer under another: it reads the tab on screen now.
  const loadNow = useRef(load);
  loadNow.current = load;
  const { hide, busy: hideBusy, said: hideSaid, load: loadHide, save: setHidden } = useHideMe(() => void loadNow.current(true));

  useEffect(() => {
    live.current = true;
    setHeld({ kind: "loading" });
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load, loadHide]);

  const board = held.kind === "ok" ? held.board : null;
  const noBoard = board === null ? null : statusText(board);
  const tabs = boardTabs(boardsOff);
  const showMe = board !== null && board.status !== "no_checkins" && board.status !== "paused" && board.status !== "switched_off";
  const flames = board === null ? null : flamesLine(board.board, board.period);
  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? "";
  const closeBox = () => {
    setBox(null);
  };

  const counted = () => {
    setBox("counted");
  };
  const personOf = (row: LeaderboardRow): BoardPerson => ({
    userId: row.userId,
    name: row.isMe ? "You" : row.name,
    initials: row.initials,
    place: row.place,
    isMe: row.isMe,
    number: String(row.value),
    unit: laneUnit(row.value, boardId),
    mark: row.circles === null ? undefined : <RowFlames circles={row.circles} />,
    say: row.isMe ? `${ordinal(row.place)}, you, see your profile` : `${ordinal(row.place)}, ${row.name}, see their profile`,
    onPress: () => {
      setPerson({ userId: row.userId, name: row.name, initials: row.initials });
    },
  });
  const { podium, lanes } = splitBoard(board === null || noBoard !== null ? [] : board.rows);
  const leader = podium[0]?.value ?? 0;
  const onBoard = board?.rows.some((r) => r.isMe) ?? false;
  const tabRow = (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((t) => (
        <Pressable
          key={t.id}
          accessibilityRole="tab"
          accessibilityLabel={t.label}
          accessibilityState={{ selected: boardId === t.id }}
          onPress={() => {
            picked.current = true;
            setBoardId(t.id);
          }}
          style={styles.tab}
        >
          <Txt colour={boardId === t.id ? "text" : "textSoft"} style={styles.tabWords}>
            {t.label}
          </Txt>
          <View style={[styles.tabLine, boardId === t.id ? styles.tabLineOn : null]} />
        </Pressable>
      ))}
    </View>
  );

  const header = (
    <View>
      <PictureTop picture="rank" tall={PICTURE_TALL} look={PICTURE_LOOK} eyebrow={place.name} title="Leaderboard" big />
      <View style={styles.controls}>
        {tabRow}
        {tabs.length === 0 || board?.status === "paused" ? null : (
          <View style={styles.between}>
            {boardId === "streak" ? (
              <Txt kind="small" colour="text" style={styles.semibold}>
                Weeks in a row
              </Txt>
            ) : board !== null && !showMe ? (
              <View />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Period: ${periodLabel}. Change`}
                onPress={() => {
                  setBox("period");
                }}
                style={styles.period}
              >
                <Txt colour="orange" style={styles.semibold}>
                  {periodLabel}
                </Txt>
                <Icon name="down" size={16} colour="orange" />
              </Pressable>
            )}
            <Button
              label="What counts"
              kind="quiet"
              say="What this board counts"
              onPress={() => {
                setBox("info");
              }}
            />
          </View>
        )}
        <View style={styles.hide}>
          <HideMe
            hide={hide}
            busy={hideBusy}
            said={hideSaid}
            onChange={(hidden) => void setHidden(hidden)}
            onAgain={() => void loadHide()}
          />
        </View>
        {podium.length === 0 && board?.status !== "too_few" ? null : <Podium people={podium.map(personOf)} />}
        {!showMe ? null : <Txt kind="small" style={styles.caption}>{`${datesLine(board)} · ${updatedText(board.asOf, board.timezone, place.clockFormat)}${flames === null || noBoard !== null ? "" : `\n${flames}`}`}</Txt>}
      </View>
    </View>
  );

  const empty =
    held.kind === "loading" ? (
      <Txt kind="small">Loading…</Txt>
    ) : held.kind === "failed" ? (
      <View style={styles.failed}>
        <Txt colour="badText">{held.status === 404 ? "This leaderboard isn’t available." : "Couldn’t load the leaderboard."}</Txt>
        <Button
          label="Try again"
          kind="plain"
          small
          onPress={() => {
            setHeld({ kind: "loading" });
            void load(false);
          }}
        />
      </View>
    ) : noBoard === null ? null : (
      <Txt colour="text">{noBoard}</Txt>
    );

  return (
    <>
      <FlatList
        testID="leaderboard-list"
        style={styles.grow}
        contentContainerStyle={styles.list}
        scrollEventThrottle={32}
        onScroll={(event) => {
          setScrolled(event.nativeEvent.contentOffset.y > pictureTopHeight(width, height, PICTURE_TALL) - top - BACK_BAR);
        }}
        data={lanes}
        keyExtractor={(r) => r.userId}
        ListHeaderComponent={header}
        ListEmptyComponent={<View style={styles.edge}>{empty}</View>}
        renderItem={({ item, index }) => (
          <LaneInList first={index === 0} last={index === lanes.length - 1}>
            <Lane person={personOf(item)} length={laneLength(item.value, leader, false)} />
          </LaneInList>
        )}
      />
      <OnceScrolled scrolled={scrolled}>
        <View testID="leaderboard-bar" style={styles.bar}>
          <View style={[styles.barTitle, { minHeight: top + BACK_BAR }]}>
            <Txt kind="h3" numberOfLines={1}>
              {`Leaderboard · ${place.name}`}
            </Txt>
          </View>
          <View style={styles.barTabs}>{tabRow}</View>
        </View>
      </OnceScrolled>
      <PersonProfile
        place={place}
        person={person}
        period={period}
        onClose={() => {
          setPerson(null);
        }}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[styles.back, { top: top + BACK_TOP }]}>
        <Icon name="back" size={18} />
      </Pressable>
      {!showMe ? null : (
        <YouFoot
          testID="leaderboard-me"
          person={myself}
          onPerson={() => {
            setPerson(board.rows.find((r) => r.isMe) ?? myself);
          }}
          place={footPlace(board.me)}
          middle={board.circleDays === null || board.me.circles === null ? null : <Flames circles={board.me.circles} days={board.circleDays} boardId={board.board} />}
          number={valueText(board.me.value, board.board)}
          bottom={bottom}
          onPress={counted}
        >
          {board.me.hidden !== null ? <Txt kind="small">{hiddenText(board.me.hidden, board.gymName)}</Txt> : null}
          {board.me.hidden === "no_name" ? (
            <Button
              label="Add your name"
              kind="plain"
              small
              onPress={() => {
                setBox("name");
              }}
            />
          ) : null}
          {board.me.hidden === null && nextPlaceText(board.me, board.board) !== null ? <Txt kind="small">{nextPlaceText(board.me, board.board)}</Txt> : null}
          {board.me.hidden === null && board.me.place !== null && !onBoard ? <Txt kind="small">Members see the top 100. Your place is here.</Txt> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`You: ${valueText(board.me.value, board.board)}. See what counted.`} onPress={counted} style={styles.counted}>
            <Txt colour="orange" style={styles.semibold}>
              See what counted
            </Txt>
            <Icon name="go" size={14} colour="orange" />
          </Pressable>
        </YouFoot>
      )}

      <Sheet open={box === "info"} title="What this board counts" onClose={closeBox}>
        <View style={styles.lines}>
          {whatCounts(boardId, place.name).map((line) => (
            <View key={line} style={styles.point}>
              <View style={styles.pointMark} />
              <Txt colour="text" style={styles.grow}>
                {line}
              </Txt>
            </View>
          ))}
        </View>
      </Sheet>
      <Sheet open={box === "period"} title="Period" onClose={closeBox}>
        <Options
          options={PERIODS}
          selected={period}
          solid
          onPick={(value) => {
            setPeriod(value);
            closeBox();
          }}
        />
      </Sheet>
      <Sheet open={box === "counted"} title="What counted" onClose={closeBox}>
        {box === "counted" ? <Counted place={place} boardId={boardId} period={period} /> : null}
      </Sheet>
      <Sheet open={box === "name"} title="Your full name" onClose={closeBox}>
        {box === "name" ? (
          <NameBox
            onSaved={async () => {
              // The server does not show a name that is only the email's first part: it says so where it was typed.
              const now = await loadNow.current(true);
              if (now?.me.hidden === "no_name") return false;
              closeBox();
              return true;
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** The person's own seven flames, each read out, with its day's letter under it; a streak's weeks are numbered. */
function Flames({ circles, days, boardId }: { circles: readonly LeaderboardCircle[]; days: readonly string[]; boardId: LeaderboardBoard }) {
  return (
    <View style={styles.flames}>
      {circles.map((c, i) => {
        const day = days[i] ?? String(i);
        return (
          <View key={day} accessible accessibilityRole="image" accessibilityLabel={flameLabel(c, day, boardId)} style={styles.flame}>
            <OneFlame c={c} />
            <Txt kind="tiny" colour="textSoft">
              {boardId === "streak" ? String(i + 1) : weekdayInitial(day)}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

function Counted({ place, boardId, period }: { place: LeaderboardPlace; boardId: LeaderboardBoard; period: LeaderboardPeriod }) {
  const { session } = useSession();
  const [held, setHeld] = useState<{ kind: "loading" } | { kind: "failed" } | { kind: "ok"; data: LeaderboardCountedResponse }>({ kind: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    void session.signedIn({ method: "GET", path: countedPath(place.id, boardId, period) }, leaderboardCountedResponseSchema).then((answer) => {
      if (live) setHeld(answer.kind === "ok" ? { kind: "ok", data: answer.data } : { kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [session, place.id, boardId, period, round]);

  if (held.kind === "loading") return <Txt kind="small">Loading…</Txt>;
  if (held.kind === "failed") {
    return (
      <View style={styles.lines}>
        <Txt colour="badText">Couldn’t load what counted.</Txt>
        <Button
          label="Try again"
          kind="soft"
          small
          onPress={() => {
            setHeld({ kind: "loading" });
            setRound((n) => n + 1);
          }}
        />
      </View>
    );
  }
  const { data } = held;
  const clock = place.clockFormat;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.lines}>
      <Txt kind="big" colour="orange">
        {valueText(data.value, boardId)}
      </Txt>
      {boardId === "gym_days" ? (
        <>
          {data.days.length === 0 ? <Txt kind="small">No visits in this period yet.</Txt> : null}
          {data.days.map((d, n) => (
            <View key={d.day} style={[styles.dayBox, n === 0 ? null : styles.dayLine]}>
              <Txt kind="h3">{`${shortDay(d.day)} · ${dayCountText(d.visits.length)}`}</Txt>
              {d.visits.map((v) => (
                <Txt key={`${v.at}${v.how}`} kind="small">
                  {visitText(v, data.timezone, clock)}
                </Txt>
              ))}
            </View>
          ))}
          {data.notCounted.length === 0 ? null : <Txt kind="eyebrow">Didn’t count</Txt>}
          {data.notCounted.map((n) => (
            <Txt key={n.at} kind="small">
              {`${shortDay(n.day)} · ${notCountedText(n)}`}
            </Txt>
          ))}
        </>
      ) : boardId === "workout_days" ? (
        <>
          {data.workoutDays.length === 0 ? <Txt kind="small">No workout days in this period yet.</Txt> : null}
          {data.workoutDays.map((d, n) => (
            <View key={d.day} style={[styles.dayBox, n === 0 ? null : styles.dayLine]}>
              <Txt kind="h3">{`${shortDay(d.day)} · ${workoutCountText(d.workouts.length)}`}</Txt>
              {d.workouts.map((w, i) => (
                <Txt key={`${w.at}${String(i)}`} kind="small">
                  {workoutText(w, data.timezone, clock)}
                </Txt>
              ))}
            </View>
          ))}
          {data.workoutsNotCounted.length === 0 ? null : <Txt kind="eyebrow">Didn’t count</Txt>}
          {data.workoutsNotCounted.map((n, i) => (
            <Txt key={`${n.at}${String(i)}`} kind="small">
              {`${shortDay(n.day)} · ${visitTime(n.at, data.timezone, clock)} · ${workoutNotCountedText(n, data.gymName)}`}
            </Txt>
          ))}
        </>
      ) : (
        data.weeks.map((w, n) => {
          const line = weekLine(w, data.gymName);
          return (
            <View key={w.weekStart} style={[styles.dayBox, n === 0 ? null : styles.dayLine]}>
              <Txt kind="h3">{line.label}</Txt>
              <Txt kind="small" colour={w.state === "counted" ? "orange" : "textSoft"}>
                {line.text}
              </Txt>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

export function NameBox({ onSaved }: { onSaved: () => Promise<boolean> }) {
  const { session } = useSession();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const save = async () => {
    const displayName = name.trim();
    if (displayName === "" || busy) return;
    setBusy(true);
    setSaid(null);
    const answer = await session.signedIn({ method: "PATCH", path: "/v1/users/me", body: { displayName } }, userProfileResponseSchema);
    if (answer.kind === "ok") {
      await session.keepName(answer.data.user.displayName);
      if (!(await onSaved())) setSaid("Add your first and last name.");
    } else {
      setSaid(answer.kind === "refused" ? answer.message : NO_ANSWER);
    }
    setBusy(false);
  };
  return (
    <View style={styles.lines}>
      <Field label="Your full name" bare placeholder="First and last name" value={name} onChange={setName} name ready maxLength={100} onDone={() => void save()} />
      {said === null ? null : (
        <Txt kind="small" colour="badText">
          {said}
        </Txt>
      )}
      <Button label="Save" wide busy={busy} disabled={name.trim() === ""} onPress={() => void save()} />
    </View>
  );
}

/** The Back button's place under the phone's clock, and the bar that holds it once the page has scrolled. */
const BACK_TOP = 12;
const BACK_BAR = BACK_TOP + sizes.press + 8;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  list: { paddingBottom: 20 },
  edge: { paddingHorizontal: sizes.edge, paddingTop: 8 },
  failed: { gap: 12 },
  back: {
    position: "absolute",
    left: sizes.edge,
    width: sizes.press,
    height: sizes.press,
    borderRadius: sizes.press / 2,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.box,
    alignItems: "center",
    justifyContent: "center",
  },
  bar: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page, borderBottomWidth: 1, borderBottomColor: colours.lineStrong },
  barTitle: { justifyContent: "flex-end", paddingLeft: sizes.edge + sizes.press + 12, paddingRight: sizes.edge, paddingBottom: 8 + (sizes.press - 20) / 2 },
  barTabs: { paddingHorizontal: sizes.edge },
  controls: { paddingHorizontal: sizes.edge, paddingTop: 4, paddingBottom: 14 },
  tabs: { flexDirection: "row", flexWrap: "wrap", columnGap: 22 },
  tab: { minHeight: sizes.press, justifyContent: "center" },
  tabWords: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  tabLine: { height: 2, marginTop: 6, borderRadius: 1 },
  tabLineOn: { backgroundColor: colours.orange },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: sizes.press },
  period: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: sizes.press, paddingRight: 8 },
  semibold: { fontFamily: fonts.semibold },
  hide: { borderTopWidth: 1, borderTopColor: colours.line, paddingTop: 12 },
  caption: { textAlign: "center", marginTop: 12, marginHorizontal: 8 },
  flames: { flexDirection: "row", gap: 6 },
  flame: { alignItems: "center", gap: 2, minWidth: 14 },
  counted: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, minHeight: sizes.press },
  lines: { gap: 10 },
  point: { flexDirection: "row", gap: 12 },
  pointMark: { width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: colours.textFaint },
  scroll: { flexShrink: 1 },
  dayBox: { paddingVertical: 4, gap: 2 },
  dayLine: { borderTopWidth: 1, borderTopColor: colours.line, paddingTop: 12 },
});
