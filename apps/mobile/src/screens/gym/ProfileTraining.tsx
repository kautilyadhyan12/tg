import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, Pressable, StyleSheet, View } from "react-native";
import { personTrainingSchema, type PersonTraining, type Units } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, medal } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { medalPicture } from "../../look/medals";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { useSession } from "../../session/SessionProvider";
import { accountUnits } from "../setup/Setup";
import { badgeRow, badgesSaid, profileBadges, trainingCells, trainingSaid, type ProfileBadge } from "./personView";

// A person's training on their profile (38b, Kd's drawing of 2026-12-26): four numbers in one strip and their badges in one
// row, the newest first. The server sends another member's only where it may; "not found" draws nothing at all.

export type TrainingRead = { kind: "loading" } | { kind: "none" } | { kind: "failed" } | { kind: "ok"; data: PersonTraining };

/** Read when the page opens and when the app comes back. */
export function useTraining(path: string): { read: TrainingRead; again: () => void } {
  const { session } = useSession();
  const [read, setRead] = useState<TrainingRead>({ kind: "loading" });
  const started = useRef(0);
  const load = useCallback(
    async (quiet: boolean) => {
      started.current += 1;
      const number = started.current;
      const answer = await session.signedIn({ method: "GET", path }, personTrainingSchema);
      if (number !== started.current) return;
      if (answer.kind === "ok") setRead({ kind: "ok", data: answer.data });
      else if (answer.kind === "refused" && answer.status === 404) setRead({ kind: "none" });
      else setRead((was) => (!quiet || was.kind === "loading" ? { kind: "failed" } : was));
    },
    [session, path],
  );
  useEffect(() => {
    setRead({ kind: "loading" });
    void load(false);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      started.current += 1;
      back.remove();
    };
  }, [load]);
  const again = useCallback(() => {
    setRead({ kind: "loading" });
    void load(false);
  }, [load]);
  return { read, again };
}

const pictureOf = (code: string) => medalPicture(`medal_${code}`);
const drawn = (code: string): boolean => pictureOf(code) !== null;

interface TrainingPartProps {
  read: TrainingRead;
  again: () => void;
  /** The person's name, as the page names them; null on the reader's own page. */
  name: string | null;
  /** Their own page: the row opens Achievements. */
  onMine?: () => void;
}

export function TrainingPart({ read, again, name, onMine }: TrainingPartProps) {
  const { state } = useSession();
  const units: Units = (state.kind === "in" ? accountUnits(state.user.units) : null) ?? "metric";
  const [all, setAll] = useState(false);
  if (read.kind === "none") return null;
  if (read.kind === "failed") {
    return (
      <View testID="training-failed" style={styles.failed}>
        <Txt kind="small" colour="badText">
          {name === null ? "Couldn't load your training." : "Couldn't load their training."}
        </Txt>
        <Button label="Try again" kind="link" say={name === null ? "Try your training again" : "Try their training again"} onPress={again} />
      </View>
    );
  }
  if (read.kind === "loading") {
    return (
      <View testID="training-loading" style={styles.strip}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.cell, i === 0 ? null : styles.divided]}>
            <SoftBar kind="h3" width={32} />
          </View>
        ))}
      </View>
    );
  }
  const badges = profileBadges(read.data.medals, drawn);
  const { shown, more } = badgeRow(badges);
  const mine = onMine !== undefined;
  const open = () => {
    if (mine) onMine();
    else setAll(true);
  };
  return (
    <View>
      <View testID="training-strip" accessible accessibilityLabel={trainingSaid(read.data, units)} style={styles.strip}>
        {trainingCells(read.data, units).map((cell, i) => (
          <View key={cell.key} testID={`training-${cell.key}`} style={[styles.cell, i === 0 ? null : styles.divided]}>
            <View style={styles.numberRow}>
              {cell.key === "streak" && cell.number !== "0" ? <Icon name="flame" size={15} colour="orange" filled /> : null}
              <Txt colour="text" style={styles.number}>
                {cell.number}
              </Txt>
              {cell.unit === undefined ? null : (
                <Txt colour="text" style={styles.unit}>
                  {cell.unit}
                </Txt>
              )}
            </View>
            <Txt colour="text" style={styles.label}>
              {cell.label}
            </Txt>
          </View>
        ))}
      </View>
      {badges.length === 0 ? (
        mine ? (
          <View testID="badges-none" style={styles.nonePill}>
            <Txt style={styles.noneWords}>No badges yet</Txt>
          </View>
        ) : null
      ) : (
        <Pressable
          testID="badges-row"
          accessibilityRole="button"
          accessibilityLabel={`${badgesSaid(badges.length)}. ${mine ? "See all in Achievements" : "See all"}`}
          onPress={open}
          style={({ pressed }) => [styles.badges, pressed ? styles.pressed : null]}
        >
          {shown.map((b) => (
            <BadgeCircle key={b.code} badge={b} />
          ))}
          {more > 0 || mine ? (
            <View testID="badges-more" style={[styles.ring, styles.moreRing]}>
              {more > 0 ? <Txt style={styles.moreWords}>{`+${String(more)}`}</Txt> : <Icon name="go" size={18} colour="gold" />}
            </View>
          ) : null}
        </Pressable>
      )}
      <Sheet
        open={all}
        title={name === null ? "Badges" : `${name}'s badges`}
        onClose={() => {
          setAll(false);
        }}
      >
        <View testID="badges-all" style={styles.grid}>
          {badges.map((b) => (
            <View key={b.code} style={styles.third}>
              <BadgeCircle badge={b} />
              <Txt kind="small" colour="text" style={styles.badgeName}>
                {b.name}
              </Txt>
              <Txt kind="small" style={styles.badgeStage}>
                {b.stage}
              </Txt>
            </View>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

function BadgeCircle({ badge }: { badge: ProfileBadge }) {
  const picture = pictureOf(badge.code);
  return (
    <View testID={`badge-${badge.code}`} style={styles.ring}>
      {picture === null ? null : <Image source={picture} resizeMode="contain" accessible={false} style={styles.picture} />}
    </View>
  );
}

const RING = 58;

const styles = StyleSheet.create({
  strip: { flexDirection: "row", marginTop: 14, paddingVertical: 11, borderRadius: 16, backgroundColor: colours.track },
  cell: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  divided: { borderLeftWidth: 1, borderLeftColor: colours.lineStrong },
  numberRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 3 },
  number: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23 },
  unit: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 23 },
  label: { textAlign: "center", fontFamily: fonts.medium, fontSize: 12, lineHeight: 15 },
  failed: { marginTop: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  pressed: { opacity: 0.75 },
  ring: { width: RING, minHeight: RING, borderRadius: RING / 2, borderWidth: 1.5, borderColor: medal.wreathRing, backgroundColor: medal.wreathInside, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  moreRing: { borderStyle: "dashed" },
  picture: { width: 46, height: 54, marginTop: 2 },
  moreWords: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: medal.levelWord },
  nonePill: { alignSelf: "flex-start", marginTop: 14, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderStyle: "dashed", borderColor: medal.wreathRing, justifyContent: "center" },
  noneWords: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: medal.levelWord },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 18, paddingBottom: 8 },
  third: { width: "33.33%", alignItems: "center", paddingHorizontal: 4 },
  badgeName: { textAlign: "center", marginTop: 6 },
  badgeStage: { textAlign: "center" },
});
