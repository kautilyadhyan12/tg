import { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { LeaderboardResponse, MyOrgsResponse } from "@app/shared";
import { Button } from "../../look/Button";
import { Chip } from "../../look/Chip";
import { colours } from "../../look/colours";
import { Txt } from "../../look/Txt";
import type { Read } from "../dashboard/useRead";
import { SoftBar } from "../../look/Waiting";
import { Lane } from "../gym/BoardPieces";
import { laneLength } from "../gym/boardRules";
import { LeaderboardPage, type LeaderboardPlace } from "../gym/Leaderboard";
import { BOARD_TABS, NOT_RANKED, hiddenText, nextPlaceText, ordinal, rankWords, statusText, valueText } from "../gym/leaderboardView";
import { PersonProfile, type ProfilePerson } from "../gym/PersonProfile";
import { PicturesAt } from "../gym/usePersonPicture";
import { useGymRank } from "../gym/useGymRank";
import { COMING_SOON } from "../Soon";
import { WORLDWIDE_SHOWN, laneUnit } from "./achievementsRules";
import { PaintBox } from "./parts";

// Leaderboard: the person's gym's board, the same read as the Dashboard's Your Rank (this week, from Visits, moving on
// where the gym gives way to another board), as a list of race lanes over the Egyptian painting (Kd's drawing): each
// person's torch as far along their lane as their number goes against the leader's. Worldwide is item 38's, switched
// off until the app has users (WORLDWIDE_SHOWN).

export const BoardTab = memo(function BoardTab({ places, again }: { places: Read<MyOrgsResponse>; again: () => void }) {
  const gyms = places.kind === "ok" ? places.data.orgs.filter((o) => o.isMember) : [];
  const [picked, setPicked] = useState<string | null>(null);
  const gym = gyms.find((g) => g.id === picked) ?? gyms[0] ?? null;
  const place: LeaderboardPlace | null = gym === null ? null : { id: gym.id, name: gym.name, clockFormat: gym.clockFormat };
  return (
    <View style={styles.list}>
      {gyms.length === 0 && !WORLDWIDE_SHOWN ? null : (
        <View style={styles.chips}>
          {gyms.map((g) => (
            <Chip key={g.id} label={g.name} on={g.id === gym?.id} onPress={() => { setPicked(g.id); }} />
          ))}
          {WORLDWIDE_SHOWN ? (
            <View style={styles.soon} accessible accessibilityLabel={`Worldwide: ${COMING_SOON}`}>
              <Txt kind="small" colour="textSoft">Worldwide</Txt>
              <Txt kind="tiny">{COMING_SOON}</Txt>
            </View>
          ) : null}
        </View>
      )}
      {places.kind === "loading" ? <SoftBar width="60%" /> : null}
      {places.kind === "failed" ? (
        <View style={styles.chips}>
          <Txt kind="small">The leaderboard couldn’t load.</Txt>
          <Button label="Try again" kind="link" onPress={again} />
        </View>
      ) : null}
      {place === null ? null : (
        <PicturesAt.Provider value={place.id}>
          <GymBoard key={place.id} place={place} />
        </PicturesAt.Provider>
      )}
    </View>
  );
});

function GymBoard({ place }: { place: LeaderboardPlace }) {
  const rank = useGymRank(place.id);
  const [full, setFull] = useState(false);
  const [person, setPerson] = useState<ProfilePerson | null>(null);
  const board = rank.read.kind === "ok" && rank.read.data.gymId === place.id ? rank.read.data : null;
  return (
    <>
      <PaintBox picture="egyptpush" height={168}>
        {board === null ? (
          rank.read.kind === "failed" ? (
            <>
              <Txt kind="small">The leaderboard couldn’t load.</Txt>
              <Button label="Try again" kind="link" onPress={rank.again} />
            </>
          ) : (
            <SoftBar kind="hero" width={72} />
          )
        ) : (
          <Top board={board} />
        )}
      </PaintBox>
      {board === null || statusText(board) !== null ? null : (
        <View style={styles.lanes}>
          {board.rows.map((row) => (
            <Lane
              key={row.userId}
              length={laneLength(row.value, board.rows[0]?.value ?? 0, false)}
              person={{
                userId: row.userId,
                name: row.isMe ? "You" : row.name,
                initials: row.initials,
                place: row.place,
                isMe: row.isMe,
                number: String(row.value),
                unit: laneUnit(row.value, board.board),
                say: `${ordinal(row.place)}, ${row.isMe ? "you" : row.name}, ${valueText(row.value, board.board)}. ${row.isMe ? "See the full board" : "See their profile"}`,
                onPress: () => {
                  if (row.isMe) setFull(true);
                  else setPerson({ userId: row.userId, name: row.name, initials: row.initials });
                },
              }}
            />
          ))}
        </View>
      )}
      {board !== null && board.me.hidden === null && board.me.place !== null && !board.rows.some((r) => r.isMe) ? (
        <Txt kind="small" style={styles.centre}>{`Members see the top 100. You are ${ordinal(board.me.place)}.`}</Txt>
      ) : null}
      <Button label="See the full board" style={styles.middle} onPress={() => { setFull(true); }} />
      <LeaderboardPage
        place={full ? place : null}
        onClose={() => {
          setFull(false);
          rank.again();
        }}
      />
      <PersonProfile place={place} person={person} period="this_week" onClose={() => { setPerson(null); }} />
    </>
  );
}

/** The board's name and week, then the person's own place, big, or why they have none. */
function Top({ board }: { board: LeaderboardResponse }) {
  const tab = BOARD_TABS.find((t) => t.id === board.board)?.label ?? "";
  const words = rankWords(board);
  const status = statusText(board);
  const next = board.me.hidden === null ? nextPlaceText(board.me, board.board) : null;
  return (
    <>
      <Txt kind="h3">{board.board === "streak" ? tab : `${tab} · This week`}</Txt>
      <Txt kind="small">{status === null ? `${board.gymName} · ${String(board.ranked)} on the board` : board.gymName}</Txt>
      {status !== null ? (
        <Txt colour="text" style={styles.gap}>{status}</Txt>
      ) : (
        <View style={styles.mine}>
          {board.me.hidden !== null || board.me.place === null ? null : (
            <Txt kind="hero" colour="orange" style={styles.place}>
              {words.big}
            </Txt>
          )}
          <View style={styles.grow}>
            <Txt kind="small" colour="text">{board.me.hidden !== null ? hiddenText(board.me.hidden, board.gymName) : board.me.place === null ? `${NOT_RANKED} · ${valueText(board.me.value, board.board)}` : `Your place · ${valueText(board.me.value, board.board)}`}</Txt>
            {next === null ? null : <Txt kind="small" colour="orangeLight">{next}</Txt>}
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  soon: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.glass },
  mine: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 14 },
  place: { fontSize: 46, lineHeight: 50 },
  grow: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  centre: { textAlign: "center" },
  middle: { alignSelf: "center" },
  lanes: { borderRadius: 22, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.box, overflow: "hidden", paddingVertical: 4 },
});
