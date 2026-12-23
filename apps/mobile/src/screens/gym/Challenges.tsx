import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, FlatList, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  gymChallengeBoardResponseSchema,
  gymChallengesResponseSchema,
  memberGymChallengeResponseSchema,
  type GymChallengeBoardResponse,
  type GymChallengeRow,
  type GymChallengesResponse,
  type GymClockFormat,
  type MemberGymChallenge,
} from "@app/shared";
import { Button } from "../../look/Button";
import { Card, Pill } from "../../look/Card";
import { boardLook, colours, medal as medalColours, medalShades, sizes } from "../../look/colours";
import { Icon, type IconName } from "../../look/Icon";
import { medalPicture } from "../../look/medals";
import { Modal } from "../../look/Modal";
import { PictureTop } from "../../look/PictureTop";
import { Sheet } from "../../look/Sheet";
import { MOST_TEXT_GROWTH, pictureTopHeight } from "../../look/sizing";
import { STRIP_THROTTLE, StripPicture, useTopStrip } from "../../look/TopStrip";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import { useWatched } from "../../look/watched";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { Lane, LaneInList, OnceScrolled, OneFlame, Podium as PodiumOf, Reached, YouFoot, useMyself, type BoardPerson } from "./BoardPieces";
import { laneLength, splitBoard } from "./boardRules";
import { ChallengeMedal, HangingMedal } from "./ChallengeMedal";
import { ordinal } from "./classesView";
import {
  BOARD_NOT_READ,
  CHALLENGES_NOT_READ,
  CHALLENGE_GONE,
  aboutLine,
  boardNote,
  boardPath,
  carvedParts,
  challengeChip,
  challengeDates,
  challengeGroups,
  challengesNotShown,
  challengesPath,
  countText,
  dayMarks,
  howToWin,
  inTeams,
  joinNote,
  joinedPath,
  leaveBox,
  markLabel,
  medalOf,
  myTeam,
  myTeamNote,
  noChallenges,
  notCountingNote,
  pickBox,
  placeLine,
  printed,
  progress,
  resultOf,
  rowLine,
  teamPath,
  teamRows,
  teamRuleNote,
  teamsLine,
  whoLine,
  winnerOf,
  type DayState,
  type TeamLine,
} from "./challengesView";
import { LeaderboardPage, NameBox } from "./Leaderboard";
import { NOT_RANKED, footPlace, hiddenText, updatedText } from "./leaderboardView";
import { PersonCircle } from "./PersonCircle";
import { PersonProfile, type ProfilePerson } from "./PersonProfile";
import { PicturesAt } from "./usePersonPicture";
import { usePageSize } from "../../look/Sides";

// A place's challenges for its member (spec Part 3 §15.6; ROADMAP Stage 5 item 17d): a short list, and each challenge on
// a page of its own as a medal to win (44c, Kd's drawing), its whole board one press on. The server works every number and place out and leaves hidden people
// out; "You're in" is only ever what its last answer said. Read on opening and when the app comes back.

export interface ChallengesPlace {
  id: string;
  name: string;
  clockFormat: GymClockFormat;
}

interface ChallengesPageProps {
  place: ChallengesPlace | null;
  /** The challenge to open at once (See the challenge, on a result's post). */
  openId?: string | null;
  onClose: () => void;
  /** Somebody was blocked or unblocked from a profile opened here: the page behind reads again. */
  onChanged?: () => void;
}

const LIST_PICTURE_TALL = 0.6;
const PAGE_PICTURE_TALL = 0.5;
const PROFILE_PERIOD = "this_month";
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** The page over the Gym tab or Updates; closed while `place` is null. */
export function ChallengesPage({ place, openId = null, onClose, onChanged }: ChallengesPageProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={place !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="challenges-page" accessibilityViewIsModal style={styles.page}>
        <PicturesAt.Provider value={place?.id ?? null}>{place === null ? null : <Body key={place.id} place={place} firstOpen={openId} onClose={onClose} top={insets.top} bottom={insets.bottom} {...(onChanged === undefined ? {} : { onChanged })} />}</PicturesAt.Provider>
      </View>
    </Modal>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | null } | { kind: "ok"; list: GymChallengesResponse };
type Doing = { kind: "join" | "leave" } | { kind: "pick"; teamId: string };

interface BodyProps {
  place: ChallengesPlace;
  firstOpen: string | null;
  onClose: () => void;
  onChanged?: () => void;
  top: number;
  bottom: number;
}

function Body({ place, firstOpen, onClose, onChanged, top, bottom }: BodyProps) {
  const { session } = useSession();
  // Scrolled, Back sits on a bar of its own, as the other gym pages' (41b-ii).
  const clockStrip = useTopStrip({ above: BACK_TOP, under: BACK_BAR - BACK_TOP - sizes.press, title: "Challenges", align: "start", left: sizes.edge + sizes.press + 12, right: sizes.edge });
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [openId, setOpenId] = useState<string | null>(firstOpen);
  const [busy, setBusy] = useState<{ id: string; doing: Doing } | null>(null);
  // What the last press on a challenge answered when it failed, by challenge.
  const [said, setSaid] = useState<Record<string, string | undefined>>({});
  // Reads are numbered as they start: an answer stands only if no later read or press has started.
  const started = useRef(0);
  const live = useRef(true);

  const load = useCallback(
    async (quiet: boolean): Promise<GymChallengesResponse | null> => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path: challengesPath(place.id) }, gymChallengesResponseSchema);
      if (!live.current || number !== started.current) return null;
      // Another place's challenges are never shown under this one.
      if (answer.kind === "ok" && answer.data.gymId === place.id) {
        setHeld({ kind: "ok", list: answer.data });
        return answer.data;
      }
      // A read made by itself never takes the page away over a lost connection; a 404 does.
      const failed: Held = { kind: "failed", status: answer.kind === "refused" ? answer.status : null };
      if (!quiet || failed.status === 404) setHeld(failed);
      else setHeld((was) => (was.kind === "ok" ? was : failed));
      return null;
    },
    [session, place.id],
  );

  useEffect(() => {
    live.current = true;
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [load]);

  /** Asked twice it is done once, so a press with no answer is safe to press again. Nothing is drawn until it answers. */
  const press = async (challenge: MemberGymChallenge, doing: Doing) => {
    if (busy !== null) return;
    setBusy({ id: challenge.id, doing });
    setSaid((all) => ({ ...all, [challenge.id]: undefined }));
    const answer = await session.signedIn(
      doing.kind === "pick"
        ? { method: "PUT", path: teamPath(place.id, challenge.id), body: { teamId: doing.teamId } }
        : { method: doing.kind === "join" ? "PUT" : "DELETE", path: joinedPath(place.id, challenge.id) },
      memberGymChallengeResponseSchema,
    );
    if (!live.current) return;
    setBusy(null);
    if (answer.kind === "ok" && answer.data.challenge.id === challenge.id) {
      const now = answer.data.challenge;
      // A read that started before this answer may not hold what the press did.
      started.current += 1;
      setHeld((was) => (was.kind !== "ok" ? was : { ...was, list: { ...was.list, challenges: was.list.challenges.map((c) => (c.id === now.id ? now : c)) } }));
      return;
    }
    setSaid((all) => ({ ...all, [challenge.id]: answer.kind === "refused" ? answer.message : NO_ANSWER }));
    // It may have reached the server, or the challenge is not as this page showed it.
    void load(true);
  };

  const list = held.kind === "ok" ? held.list : null;
  const paused = list?.status === "paused";
  const notShown = challengesNotShown(place.name);
  const again = () => {
    setHeld({ kind: "loading" });
    void load(false);
  };
  // Each heading and each challenge is a row of the one list.
  const rows = challengeGroups(list === null || paused ? [] : list.challenges).flatMap((group) => [{ heading: group.title }, ...group.challenges.map((challenge) => ({ challenge }))]);
  const empty =
    held.kind === "loading" ? (
      <Txt kind="small">Loading…</Txt>
    ) : held.kind === "failed" ? (
      <View style={styles.lines}>
        <Txt colour="badText">{held.status === 404 ? notShown : CHALLENGES_NOT_READ}</Txt>
        <Button label="Try again" kind="plain" small onPress={again} />
      </View>
    ) : (
      <Txt colour="text">{paused ? notShown : noChallenges(place.name)}</Txt>
    );

  return (
    <>
      <FlatList
        testID="challenges-list"
        style={styles.grow}
        contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]}
        data={rows}
        keyExtractor={(one) => ("heading" in one ? one.heading : one.challenge.id)}
        scrollEventThrottle={STRIP_THROTTLE}
        onScroll={clockStrip.onScroll}
        ListHeaderComponent={
          <StripPicture strip={clockStrip}>
            <PictureTop picture="weeklychallenges" tall={LIST_PICTURE_TALL} eyebrow={place.name} title="Challenges" big />
          </StripPicture>
        }
        ListEmptyComponent={<View style={styles.edge}>{empty}</View>}
        renderItem={({ item }) =>
          list === null ? null : "heading" in item ? (
            <Txt kind="eyebrow" style={styles.heading}>
              {item.heading}
            </Txt>
          ) : (
            <ChallengeRow
              challenge={item.challenge}
              today={list.today}
              gymName={place.name}
              checkingIn={list.checkingIn}
              onOpen={() => {
                setOpenId(item.challenge.id);
              }}
            />
          )
        }
      />
      {clockStrip.strip}
      <BackButton top={top} onPress={onClose} />
      <Modal
        visible={openId !== null}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          setOpenId(null);
        }}
      >
        {openId === null ? null : (
          <OneChallenge
            place={place}
            held={held}
            id={openId}
            busy={busy !== null && busy.id === openId ? busy.doing : null}
            said={said[openId]}
            top={top}
            bottom={bottom}
            onPress={(challenge, doing) => void press(challenge, doing)}
            onAgain={again}
            onReadAgain={() => load(true)}
            onClose={() => {
              setOpenId(null);
            }}
            {...(onChanged === undefined ? {} : { onChanged })}
          />
        )}
      </Modal>
    </>
  );
}

function BackButton({ top, onPress }: { top: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} style={[styles.back, { top: top + BACK_TOP }]}>
      <Icon name="back" size={18} />
    </Pressable>
  );
}

function ChallengeRow({ challenge, today, gymName, checkingIn, onOpen }: { challenge: MemberGymChallenge; today: string; gymName: string; checkingIn: boolean; onOpen: () => void }) {
  const chip = challengeChip(challenge, today);
  const line = rowLine(challenge, today, gymName, checkingIn);
  const medal = medalOf(challenge);
  const win = howToWin(challenge);
  return (
    <Pressable testID={`challenge-${challenge.id}`} accessibilityRole="button" accessibilityLabel={`${challenge.name}. ${chip.text}. ${win}.${line === null ? "" : ` ${line}`}`} onPress={onOpen} style={({ pressed }) => [styles.rowBox, medal.won ? styles.rowWon : null, challenge.cancelled ? styles.faded : null, pressed ? styles.pressed : null]}>
      <ChallengeMedal medal={medal} size={62} />
      <View style={styles.rowWords}>
        <View style={styles.rowTop}>
          <Txt kind="h3" style={[styles.rowName, challenge.cancelled ? styles.struck : null]}>
            {challenge.name}
          </Txt>
          <Pill label={chip.text} tone={chip.tone} />
        </View>
        <Txt kind="small" colour="orange" style={styles.semibold}>
          {win}
        </Txt>
        {line === null ? null : (
          <Txt kind="small" colour="text">
            {line}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={16} colour="orange" />
      <Txt kind="small" colour="text" style={styles.grow}>
        {children}
      </Txt>
    </View>
  );
}

interface OneProps {
  place: ChallengesPlace;
  held: Held;
  id: string;
  busy: Doing | null;
  said: string | undefined;
  top: number;
  bottom: number;
  onPress: (challenge: MemberGymChallenge, doing: Doing) => void;
  onAgain: () => void;
  onReadAgain: () => Promise<GymChallengesResponse | null>;
  onClose: () => void;
  onChanged?: () => void;
}

/** One challenge on a page of its own, always as the page's last read has it. */
function OneChallenge({ place, held, id, busy, said, top, bottom, onPress, onAgain, onReadAgain, onClose, onChanged }: OneProps) {
  const list = held.kind === "ok" ? held.list : null;
  const challenge = list === null ? undefined : list.challenges.find((c) => c.id === id);
  return (
    <View testID="challenge-page" accessibilityViewIsModal style={styles.page}>
      {challenge === undefined || list === null ? (
        <>
          <PictureTop picture="weeklychallenges" tall={PAGE_PICTURE_TALL} eyebrow={place.name} title="Challenges" />
          <View style={[styles.edge, styles.lines]}>
            {held.kind === "loading" ? (
              <Txt kind="small">Loading…</Txt>
            ) : held.kind === "failed" ? (
              <>
                <Txt colour="badText">{held.status === 404 ? challengesNotShown(place.name) : CHALLENGES_NOT_READ}</Txt>
                <Button label="Try again" kind="plain" small onPress={onAgain} />
              </>
            ) : (
              <Txt colour="text">{CHALLENGE_GONE}</Txt>
            )}
          </View>
        </>
      ) : (
        <Loaded place={place} list={list} challenge={challenge} busy={busy} said={said} top={top} bottom={bottom} onPress={onPress} onReadAgain={onReadAgain} {...(onChanged === undefined ? {} : { onChanged })} />
      )}
      <BackButton top={top} onPress={onClose} />
    </View>
  );
}

interface LoadedProps {
  place: ChallengesPlace;
  list: GymChallengesResponse;
  challenge: MemberGymChallenge;
  busy: Doing | null;
  said: string | undefined;
  top: number;
  bottom: number;
  onPress: (challenge: MemberGymChallenge, doing: Doing) => void;
  onReadAgain: () => Promise<GymChallengesResponse | null>;
  onChanged?: () => void;
}

function Loaded({ place, list, challenge, busy, said, top, bottom, onPress, onReadAgain, onChanged }: LoadedProps) {
  const [box, setBox] = useState<"counts" | "leave" | null>(null);
  const [picking, setPicking] = useState<TeamLine | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [person, setPerson] = useState<ProfilePerson | null>(null);
  // The page's own picture has gone under the Back button: it gets a bar, so it never sits on the words.
  const [scrolled, setScrolled] = useState(false);
  const { width, height, fontScale } = usePageSize();
  const gym = place.name;
  const chip = challengeChip(challenge, list.today);
  const result = resultOf(challenge, list.today, gym);
  const winner = winnerOf(challenge);
  const teamed = inTeams(challenge);
  const teamsSaid = teamsLine(challenge, gym);
  const teamNote = myTeamNote(challenge, gym);
  const teamRule = teamRuleNote(challenge);
  const note = boardNote(challenge);
  const quiet = notCountingNote(challenge, list.checkingIn, gym);
  const join = joinNote(challenge);
  const waiting = challenge.state === "coming" && challenge.me !== null && challenge.who === "joined";
  const pressing = busy !== null;
  const pick = picking === null || !challenge.can.pick ? null : pickBox(challenge, picking.name);
  const leave = leaveBox(challenge);
  const medal = medalOf(challenge);
  const lit = medal.metal !== null || (medal.leaves ?? 0) > 0;
  // The ribbon hangs between the chip and What counts; where larger words need the whole row, it hangs under them.
  const beside = width / Math.min(MOST_TEXT_GROWTH, Math.max(1, fontScale)) >= RIBBON_BESIDE;
  const firstCoin = medalPicture("place_1");
  return (
    <>
      <ScrollView
        testID="challenge-scroll"
        style={styles.grow}
        contentContainerStyle={{ paddingBottom: bottom + 24 }}
        scrollEventThrottle={32}
        onScroll={(event) => {
          setScrolled(event.nativeEvent.contentOffset.y > pictureTopHeight(width, height, PAGE_PICTURE_TALL) - top - BACK_BAR);
        }}
      >
        <PictureTop picture="weeklychallenges" tall={PAGE_PICTURE_TALL} eyebrow={gym} title={challenge.name} />
        <View style={[styles.edge, styles.lines]}>
          <View testID="challenge-scene" style={[styles.scene, medal.metal === "gold" ? styles.sceneGold : lit ? styles.sceneLit : styles.sceneGrey]}>
            <View style={[styles.sceneTop, beside ? styles.sceneTopOver : null]}>
              <View>
                <Pill label={chip.text} tone={chip.tone} />
              </View>
              <Button
                label="What counts"
                kind="quiet"
                say={`What ${challenge.name} counts`}
                onPress={() => {
                  setBox("counts");
                }}
              />
            </View>
            <HangingMedal medal={medal} />
            <Txt kind="ticket" colour="orange" style={styles.win}>
              {howToWin(challenge)}
            </Txt>
            {challenge.cancelled ? null : <Mine challenge={challenge} today={list.today} place={place} onReadAgain={onReadAgain} />}
          </View>
          <View style={styles.facts}>
            <Fact icon="calendar">{challengeDates(challenge, list.today)}</Fact>
            <Fact icon="zap">{aboutLine(challenge)}</Fact>
            <Fact icon="users">{whoLine(challenge, gym)}</Fact>
            {teamsSaid === null ? null : <Fact icon="flag">{teamsSaid}</Fact>}
          </View>
          {challenge.prize === "" ? null : (
            <View accessible accessibilityLabel={`Prize: ${challenge.prize}`} style={styles.prize}>
              {firstCoin === null ? null : <Image source={firstCoin} accessible={false} style={styles.prizeCoin} />}
              <View style={styles.grow}>
                <Txt kind="eyebrow" style={styles.prizeWord}>
                  Prize
                </Txt>
                <Txt kind="strong">{challenge.prize}</Txt>
              </View>
            </View>
          )}
          {challenge.details === "" ? null : <Txt kind="small">{challenge.details}</Txt>}

          {challenge.cancelled ? (
            <Txt colour="text">{`${gym} cancelled this challenge.`}</Txt>
          ) : (
            <>
              {result === null ? null : (
                <View testID="challenge-result" style={styles.winner}>
                  {winner !== null ? (
                    <View style={styles.winnerCircle}>
                      <PersonCircle person={winner} size={52} tone={winner.isMe ? "mine" : "gold"} wreath />
                    </View>
                  ) : firstCoin === null ? null : (
                    <Image source={firstCoin} accessible={false} style={styles.winnerCoin} />
                  )}
                  <View style={styles.grow}>
                    <Txt kind="strong">{result.headline}</Txt>
                    {result.mine === null ? null : <Txt kind="small">{result.mine}</Txt>}
                  </View>
                </View>
              )}
              {waiting ? <Txt colour="goodText" style={styles.bold}>You’re in.</Txt> : null}
              {quiet === null ? null : (
                <Txt kind="small" colour="orange">
                  {quiet}
                </Txt>
              )}
              {teamed ? (
                <Teams
                  challenge={challenge}
                  pressing={pressing}
                  onPick={(team) => {
                    setPicking(team);
                  }}
                />
              ) : (
                <Podium challenge={challenge} onPerson={setPerson} />
              )}
              {teamRule === null ? null : <Txt kind="small">{teamRule}</Txt>}
              {teamNote === null ? null : <Txt kind="small" colour="text">{teamNote}</Txt>}
              {note === null ? null : <Txt kind="small">{note}</Txt>}
              {!challenge.can.join ? null : (
                <Button
                  label="Join the challenge"
                  wide
                  busy={busy?.kind === "join"}
                  disabled={pressing}
                  say={`Join ${challenge.name}`}
                  onPress={() => {
                    onPress(challenge, { kind: "join" });
                  }}
                />
              )}
              {join === null ? null : <Txt kind="small">{join}</Txt>}
              {challenge.board.status !== "shown" ? null : (
                <Button
                  label={`${teamed ? "See everyone’s numbers" : "See the whole board"} (${challenge.board.ranked.toLocaleString("en")})`}
                  kind="plain"
                  small
                  wide
                  say={`See the whole board of ${challenge.name}`}
                  onPress={() => {
                    setBoardOpen(true);
                  }}
                />
              )}
              {!challenge.can.leave ? null : (
                <Button
                  label="Leave"
                  kind="quiet"
                  busy={busy?.kind === "leave"}
                  disabled={pressing}
                  say={`Leave ${challenge.name}`}
                  style={styles.middle}
                  onPress={() => {
                    setBox("leave");
                  }}
                />
              )}
            </>
          )}
          {said === undefined ? null : (
            <Txt kind="small" colour="badText">
              {said}
            </Txt>
          )}
        </View>
      </ScrollView>
      {scrolled ? (
        <View testID="challenge-bar" style={[styles.bar, { minHeight: top + BACK_BAR }]}>
          <Txt kind="h3" numberOfLines={1}>
            {challenge.name}
          </Txt>
        </View>
      ) : null}

      <Sheet
        open={box === "counts"}
        title="What counts"
        onClose={() => {
          setBox(null);
        }}
      >
        <Txt colour="text">{challenge.words.explain}</Txt>
      </Sheet>
      <Sheet
        open={box === "leave"}
        title={leave.title}
        onClose={() => {
          setBox(null);
        }}
      >
        <View style={styles.lines}>
          <Txt colour="text">{leave.line}</Txt>
          <Button
            label="Leave"
            kind="danger"
            wide
            say="Leave the challenge"
            onPress={() => {
              setBox(null);
              onPress(challenge, { kind: "leave" });
            }}
          />
          <Button
            label="Stay in"
            kind="quiet"
            style={styles.middle}
            onPress={() => {
              setBox(null);
            }}
          />
        </View>
      </Sheet>
      <Sheet
        open={pick !== null}
        title={pick?.title ?? ""}
        onClose={() => {
          setPicking(null);
        }}
      >
        {pick === null || picking === null ? null : (
          <View style={styles.lines}>
            <Txt colour="text">{pick.line}</Txt>
            <Button
              label={pick.yes}
              wide
              say={`Yes, ${pick.yes}`}
              onPress={() => {
                const { id } = picking;
                setPicking(null);
                onPress(challenge, { kind: "pick", teamId: id });
              }}
            />
            <Button
              label="Not now"
              kind="quiet"
              style={styles.middle}
              onPress={() => {
                setPicking(null);
              }}
            />
          </View>
        )}
      </Sheet>
      <PersonProfile
        place={place}
        person={person}
        period={PROFILE_PERIOD}
        onClose={() => {
          setPerson(null);
        }}
        {...(onChanged === undefined ? {} : { onChanged })}
      />
      <WholeBoard
        open={boardOpen}
        place={place}
        challenge={challenge}
        timezone={list.timezone}
        top={top}
        bottom={bottom}
        onClose={() => {
          setBoardOpen(false);
          // Places move while the board is open: this page says the same as it.
          void onReadAgain();
        }}
        {...(onChanged === undefined ? {} : { onChanged })}
      />
    </>
  );
}

/** The member's number, under the medal: how far, what is left, their place, and each counted day as a flame. */
function Mine({ challenge, today, place, onReadAgain }: { challenge: MemberGymChallenge; today: string; place: ChallengesPlace; onReadAgain: () => Promise<GymChallengesResponse | null> }) {
  const [box, setBox] = useState<"board" | "name" | null>(null);
  const mine = progress(challenge);
  if (mine === null || challenge.me === null || challenge.state === "coming") return null;
  const where = placeLine(challenge);
  const { hidden } = challenge.me;
  const { number, unit } = carvedParts(printed(mine.big, challenge.words));
  const after = mine.of === null ? (mine.unit === "" ? unit : mine.unit) : `${unit === "" ? "" : `${unit} `}of ${printed(mine.of, challenge.words)}${mine.unit === "" ? "" : ` ${mine.unit}`}`;
  return (
    <View testID="challenge-mine" style={styles.mine}>
      <View style={styles.numberRow}>
        <Txt numberOfLines={1} fit style={[number.length > LONG_NUMBER ? styles.longNumber : styles.number, mine.done ? styles.numberDone : null]}>
          {number}
        </Txt>
        {after === "" ? null : <Txt kind="strong">{after}</Txt>}
      </View>
      {mine.done ? (
        <View>
          <Pill label="Done" tone="gold" icon="check" />
        </View>
      ) : null}
      {mine.note === null ? null : (
        <Txt kind="small" colour={mine.done ? "orange" : "text"} style={styles.centre}>
          {mine.note}
        </Txt>
      )}
      {where === null ? null : (
        <Txt kind="small" colour="text" style={styles.centre}>
          {where}
        </Txt>
      )}
      {hidden === null ? null : (
        <Txt kind="small" style={styles.centre}>
          {hiddenText(hidden, place.name)}
        </Txt>
      )}
      {hidden === "hide_me" || hidden === "under_18" ? (
        <Button
          label="Change Hide me"
          kind="link"
          say="Change Hide me on the Leaderboard"
          style={styles.middle}
          onPress={() => {
            setBox("board");
          }}
        />
      ) : null}
      {hidden === "no_name" ? (
        <Button
          label="Add your name"
          kind="link"
          style={styles.middle}
          onPress={() => {
            setBox("name");
          }}
        />
      ) : null}
      <Flames challenge={challenge} today={today} />
      <LeaderboardPage
        place={box === "board" ? place : null}
        onClose={() => {
          setBox(null);
          void onReadAgain();
        }}
      />
      <Sheet
        open={box === "name"}
        title="Your full name"
        onClose={() => {
          setBox(null);
        }}
      >
        {box === "name" ? (
          <NameBox
            onSaved={async () => {
              // The server does not show a name that is only the email's first part: it says so where it was typed.
              const now = await onReadAgain();
              if (now?.challenges.find((c) => c.id === challenge.id)?.me?.hidden === "no_name") return false;
              setBox(null);
              return true;
            }}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

const FLAME_OF: Readonly<Record<DayState, "yes" | "no" | "open">> = { yes: "yes", no: "no", open: "open", ahead: "no" };

function Flames({ challenge, today }: { challenge: MemberGymChallenge; today: string }) {
  const marks = dayMarks(challenge, today);
  if (marks === null) return null;
  return (
    <View style={styles.flames}>
      <View style={styles.week}>
        {WEEKDAYS.map((letter, i) => (
          <View key={`${letter}${String(i)}`} style={styles.flameCell}>
            <Txt kind="tiny" colour="textSoft">
              {letter}
            </Txt>
          </View>
        ))}
      </View>
      {marks.weeks.map((week, w) => (
        <View key={String(w)} style={styles.week}>
          {week.map((cell, i) =>
            cell === null ? (
              <View key={`out-${String(i)}`} style={styles.flameCell} />
            ) : (
              <View key={cell.day} accessible accessibilityRole="image" accessibilityLabel={markLabel(cell, challenge.words)} style={styles.flameCell}>
                <View style={[styles.flameRound, cell.state === "yes" ? styles.flameYes : null, cell.state === "open" ? styles.flameOpen : null]}>
                  <OneFlame c={FLAME_OF[cell.state]} tall={20} />
                </View>
              </View>
            ),
          )}
        </View>
      ))}
      <View style={styles.legend}>
        <OneFlame c="yes" tall={13} />
        <Txt kind="tiny" colour="textSoft">{`a ${challenge.words.one}`}</Txt>
      </View>
      {marks.whole ? null : (
        <Txt kind="tiny" colour="textSoft" style={styles.centre}>
          This week. Your number counts every day of the challenge.
        </Txt>
      )}
    </View>
  );
}

/** A board's row as the podium and the lanes draw it. The person's own opens nothing here. */
function personOf(row: GymChallengeRow, challenge: MemberGymChallenge, onPerson: (person: ProfilePerson) => void): BoardPerson {
  const { words } = challenge;
  const said = `${ordinal(row.place)}: ${row.isMe ? "you" : row.name}, ${countText(row.value, words)}${row.reached ? ", reached the target" : ""}`;
  return {
    userId: row.userId,
    name: row.isMe ? "You" : row.name,
    initials: row.initials,
    place: row.place,
    isMe: row.isMe,
    number: printed(row.value, words),
    unit: words.print === "whole" ? (row.value === 1 ? words.one : words.many) : "",
    mark: row.reached ? <Reached /> : undefined,
    say: row.isMe ? said : `${said}, see their profile`,
    onPress: row.isMe
      ? null
      : () => {
          onPerson({ userId: row.userId, name: row.name, initials: row.initials });
        },
  };
}

function Podium({ challenge, onPerson }: { challenge: MemberGymChallenge; onPerson: (person: ProfilePerson) => void }) {
  const { top } = challenge.board;
  if (top.length === 0) return null;
  return <PodiumOf people={top.map((row) => personOf(row, challenge, onPerson))} />;
}

/** A team's place: its coin for the first three, a stone for the rest, and an empty one with no place. */
function TeamPlace({ place }: { place: number | null }) {
  const coin = place === null ? null : medalPicture(`place_${String(place)}`);
  if (coin !== null) return <Image source={coin} accessible={false} style={styles.teamCoin} />;
  return (
    <View style={styles.teamStone}>
      <Txt kind="small" style={styles.teamStoneWords} numberOfLines={1} fit>
        {place === null ? "–" : String(place)}
      </Txt>
    </View>
  );
}

function Teams({ challenge, pressing, onPick }: { challenge: MemberGymChallenge; pressing: boolean; onPick: (team: TeamLine) => void }) {
  const rows = teamRows(challenge);
  const mine = myTeam(challenge);
  const myself = useMyself();
  // Said only while the board is shown: "yet" while the challenge runs, never once it has ended.
  const unranked = challenge.teamBoard?.status !== "shown" ? null : challenge.state === "ended" || challenge.cancelled ? "Not ranked" : NOT_RANKED;
  // A place is drawn only where there are places: before that a team is its name and its people.
  const places = challenge.teamBoard?.status === "shown";
  if (rows.length === 0) return null;
  return (
    <View style={styles.lines}>
      {rows.map((team) => (
        <Card key={team.id} testID={`team-${team.id}`} style={[styles.team, team.isMine ? styles.teamMine : null]}>
          <View style={styles.teamRow} accessible accessibilityLabel={team.label}>
            {places ? <TeamPlace place={team.place} /> : null}
            <View style={styles.teamWords}>
              <Txt kind="h3">{team.name}</Txt>
              <Txt kind="small">{team.place === null && unranked !== null ? `${team.people} · ${unranked}` : team.people}</Txt>
              {team.reached ? <Reached /> : null}
            </View>
            <View style={styles.teamRight}>
              {team.isMine ? <Pill label="Your team" tone="orange" /> : null}
              {team.number === null ? null : <Txt kind="strong">{team.number}</Txt>}
            </View>
          </View>
          {challenge.can.pick && !team.isMine ? (
            <Button
              label={challenge.teamBoard?.mine === null ? "Join team" : "Move here"}
              kind={challenge.teamBoard?.mine === null ? "main" : "plain"}
              small
              disabled={pressing}
              say={`${challenge.teamBoard?.mine === null ? "Join" : "Move to"} ${team.name}`}
              style={places ? styles.teamButton : styles.start}
              onPress={() => {
                onPick(team);
              }}
            />
          ) : null}
        </Card>
      ))}
      {mine === null ? null : (
        <Card style={styles.team}>
          <Txt kind="h3">{`Your team: ${mine.name}`}</Txt>
          {mine.people.map((p) => (
            <View key={p.userId} style={styles.person}>
              <PersonCircle person={p.isMe && myself !== null ? myself : p} size={36} tone={p.isMe ? "mine" : "plain"} />
              <Txt kind="strong" numberOfLines={1} style={styles.grow}>
                {p.name}
              </Txt>
              {p.number === null ? null : <Txt kind="small">{p.number}</Txt>}
            </View>
          ))}
          {mine.more === null ? null : <Txt kind="small">{mine.more}</Txt>}
          {mine.note === null ? null : <Txt kind="small">{mine.note}</Txt>}
        </Card>
      )}
    </View>
  );
}

type BoardHeld = { kind: "loading" } | { kind: "failed" } | { kind: "ok"; board: GymChallengeBoardResponse };

interface WholeBoardProps {
  open: boolean;
  place: ChallengesPlace;
  challenge: MemberGymChallenge;
  timezone: string;
  top: number;
  bottom: number;
  onClose: () => void;
  onChanged?: () => void;
}

/** The first hundred, on the Leaderboard's podium and lanes, with the member's own line under them; a name opens that person's
 *  profile. */
function WholeBoard({ open, place, challenge, timezone, top, bottom, onClose, onChanged }: WholeBoardProps) {
  const { session } = useSession();
  const [held, setHeld] = useState<BoardHeld>({ kind: "loading" });
  const [person, setPerson] = useState<ProfilePerson | null>(null);
  const [round, setRound] = useState(0);
  const { width, height } = usePageSize();
  const { watched: scrolled, change: setScrolled } = useWatched(false);
  const { id } = challenge;

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    let number = 0;
    const read = async (quiet: boolean) => {
      number += 1;
      const mine = number;
      const answer = await session.signedIn({ method: "GET", path: boardPath(place.id, id) }, gymChallengeBoardResponseSchema);
      if (!live || mine !== number) return;
      // An answer about another challenge is never drawn as this one's.
      if (answer.kind === "ok" && answer.data.challengeId === id) setHeld({ kind: "ok", board: answer.data });
      else setHeld((was) => (quiet && was.kind === "ok" ? was : { kind: "failed" }));
    };
    setHeld({ kind: "loading" });
    void read(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void read(true);
    });
    return () => {
      live = false;
      back.remove();
    };
  }, [open, session, place.id, id, round]);

  const board = held.kind === "ok" ? held.board : null;
  const me = board?.me ?? null;
  const meInRows = board?.rows.some((r) => r.isMe) ?? false;
  const myself = useMyself();
  const { podium, lanes } = splitBoard(board?.rows ?? []);
  const leader = podium[0]?.value ?? 0;
  const draw = (row: GymChallengeRow) => personOf(row, challenge, setPerson);
  const empty =
    held.kind === "loading" ? (
      <Txt kind="small">Loading…</Txt>
    ) : held.kind === "failed" ? (
      <View style={styles.lines}>
        <Txt colour="badText">{BOARD_NOT_READ}</Txt>
        <Button
          label="Try again"
          kind="soft"
          small
          onPress={() => {
            setRound((n) => n + 1);
          }}
        />
      </View>
    ) : podium.length > 0 ? null : (
      <Txt colour="text">The places show once 3 people have a number in this challenge.</Txt>
    );
  return (
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View testID="challenge-board" accessibilityViewIsModal style={styles.page}>
        <FlatList
          style={styles.grow}
          contentContainerStyle={styles.boardList}
          scrollEventThrottle={32}
          onScroll={(event) => {
            setScrolled(event.nativeEvent.contentOffset.y > pictureTopHeight(width, height, PAGE_PICTURE_TALL) - top - BACK_BAR);
          }}
          data={lanes}
          keyExtractor={(r) => r.userId}
          ListHeaderComponent={
            <View>
              <PictureTop picture="weeklychallenges" tall={PAGE_PICTURE_TALL} eyebrow={challenge.name} title="The board" big />
              <View style={styles.boardHead}>
                {podium.length === 0 ? null : <PodiumOf people={podium.map(draw)} />}
                <Txt kind="small" style={podium.length === 0 ? null : styles.caption}>
                  {`${howToWin(challenge)}${board === null ? "" : ` · ${board.ranked.toLocaleString("en")} on the board · ${updatedText(board.asOf, timezone, place.clockFormat)}`}`}
                </Txt>
              </View>
            </View>
          }
          ListEmptyComponent={<View style={styles.edge}>{empty}</View>}
          renderItem={({ item, index }) => (
            <LaneInList first={index === 0} last={index === lanes.length - 1}>
              <Lane person={draw(item)} length={laneLength(item.value, leader, challenge.lowestWins)} />
            </LaneInList>
          )}
        />
        <OnceScrolled scrolled={scrolled}>
          <View style={[styles.bar, { minHeight: top + BACK_BAR }]}>
            <Txt kind="h3" numberOfLines={1}>
              The board
            </Txt>
          </View>
        </OnceScrolled>
        <BackButton top={top} onPress={onClose} />
        {me === null || meInRows ? null : (
          <YouFoot testID="board-me" person={myself} place={footPlace(me, challenge.state === "ended" || challenge.cancelled ? "Not ranked" : NOT_RANKED)} number={printed(me.value, challenge.words)} bottom={bottom}>
            {me.hidden === null ? null : <Txt kind="small">{hiddenText(me.hidden, place.name)}</Txt>}
            {me.hidden === null && me.place !== null ? <Txt kind="small">Members see the first 100. Your place is here.</Txt> : null}
          </YouFoot>
        )}
        <PersonProfile
          place={place}
          person={person}
          period={PROFILE_PERIOD}
          onClose={() => {
            setPerson(null);
          }}
          {...(onChanged === undefined ? {} : { onChanged })}
        />
      </View>
    </Modal>
  );
}

/** The Back button's place under the phone's clock, and the bar that holds it once the page has scrolled. */
const BACK_TOP = 12;
const BACK_BAR = BACK_TOP + sizes.press + 8;
/** The narrowest page, in the usual text's points, where the ribbon hangs between the chip and What counts. */
const RIBBON_BESIDE = 340;
/** A number this long is a time ("4 min 10 s"), carved smaller. */
const LONG_NUMBER = 6;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  grow: { flex: 1 },
  list: { gap: 10 },
  edge: { paddingHorizontal: sizes.edge, paddingTop: 8 },
  lines: { gap: 12 },
  heading: { marginHorizontal: sizes.edge, marginTop: 10 },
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
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    justifyContent: "flex-end",
    paddingLeft: sizes.edge + sizes.press + 12,
    paddingRight: sizes.edge,
    paddingBottom: 8 + (sizes.press - 20) / 2,
    backgroundColor: colours.page,
    borderBottomWidth: 1,
    borderBottomColor: colours.lineStrong,
  },
  rowBox: { flexDirection: "row", alignItems: "center", gap: 14, marginHorizontal: sizes.edge, paddingVertical: 13, paddingLeft: 12, paddingRight: 16, borderRadius: 22, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box },
  rowWon: { borderColor: boardLook.goldEdge, experimental_backgroundImage: boardLook.goldBox },
  rowWords: { flex: 1, minWidth: 0, gap: 3 },
  // A long name keeps its room: the chip goes under it.
  rowTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", columnGap: 10, rowGap: 4 },
  rowName: { flexGrow: 1, flexShrink: 1, flexBasis: 110 },
  pressed: { opacity: 0.85 },
  semibold: { fontFamily: fonts.semibold },
  facts: { gap: 8, paddingVertical: 2 },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  faded: { opacity: 0.55 },
  struck: { textDecorationLine: "line-through" },
  bold: { fontFamily: fonts.bold },
  centre: { textAlign: "center" },
  start: { alignSelf: "flex-start" },
  middle: { alignSelf: "center" },
  scene: { borderRadius: 26, borderWidth: 1, paddingHorizontal: 14, paddingBottom: 18, overflow: "hidden", backgroundColor: colours.box },
  sceneLit: { borderColor: boardLook.sceneLitEdge, experimental_backgroundImage: boardLook.sceneLit },
  sceneGold: { borderColor: boardLook.sceneGoldEdge, experimental_backgroundImage: boardLook.sceneGold },
  sceneGrey: { borderColor: colours.lineStrong, experimental_backgroundImage: boardLook.sceneGrey },
  sceneTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sceneTopOver: { position: "absolute", top: 0, left: 14, right: 14, zIndex: 1 },
  win: { textAlign: "center", marginTop: 10 },
  prize: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: boardLook.goldEdge, experimental_backgroundImage: boardLook.prize },
  prizeCoin: { width: 34, height: 34 },
  prizeWord: { color: medalColours.gold },
  winner: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: boardLook.goldEdge, backgroundColor: colours.box, experimental_backgroundImage: boardLook.goldBox },
  // Room for the wreath's leaves, which reach past the circle.
  winnerCircle: { margin: 12 },
  winnerCoin: { width: 46, height: 46 },
  mine: { alignItems: "center", gap: 6, marginTop: 4 },
  numberRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "center", columnGap: 8, maxWidth: "100%" },
  number: { fontFamily: fonts.carved, fontSize: 46, ...WHOLE_LETTERS, color: colours.orange },
  longNumber: { fontFamily: fonts.carved, fontSize: 28, ...WHOLE_LETTERS, color: colours.orange },
  numberDone: { color: medalColours.gold },
  flames: { alignSelf: "stretch", gap: 6, marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colours.line },
  week: { flexDirection: "row" },
  legend: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 6, marginTop: 4 },
  flameCell: { flex: 1, alignItems: "center" },
  flameRound: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "transparent" },
  flameYes: { backgroundColor: colours.orangeFill },
  flameOpen: { borderColor: colours.orange },
  team: { padding: 12, gap: 8, borderRadius: 20 },
  teamMine: { borderColor: boardLook.footEdge, experimental_backgroundImage: medalShades.mine },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  teamWords: { flex: 1, minWidth: 0 },
  teamRight: { alignItems: "flex-end", gap: 4, flexShrink: 0, maxWidth: "50%" },
  teamCoin: { width: 34, height: 34 },
  teamStone: { width: 30, height: 30, margin: 2, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: medalColours.stone, experimental_backgroundImage: medalShades.stone },
  teamStoneWords: { color: medalColours.stoneText, fontFamily: fonts.bold },
  // In line with the team's name, past its coin.
  teamButton: { alignSelf: "flex-start", marginLeft: 44 },
  person: { flexDirection: "row", alignItems: "center", gap: 12 },
  boardList: { paddingBottom: 20 },
  boardHead: { paddingHorizontal: sizes.edge, paddingBottom: 14 },
  caption: { textAlign: "center", marginTop: 12 },
});
