import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import type { RunBests, RunRecordKind, RunRecords, Units } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, recordLook, sizes } from "../../look/colours";
import { medalPicture } from "../../look/medals";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { earnedDay } from "../achievements/achievementsRules";
import { lastDaysWords, usePastDays } from "../pro/PastDays";
import { MEDALS, beatWords, recordName, recordValue, shownKinds, shownRecords, type NewRecord, type ShownRecord } from "./runRecords";

// Running records' pieces (ROADMAP 37c-ii, Kd's "yes" to reviews/37c-ii-records-mock.png): the gold New
// record box on a run's summary, Your records on the Running page, and a run's own Best efforts.

/** A medal small beside its words; grey while the record is not set. */
function SmallMedal({ medal, lit, size = 40 }: { medal: string; lit: boolean; size?: number }) {
  const picture = medalPicture(`${medal}${lit ? "" : "_locked"}`);
  return picture === null ? null : (
    <Image source={picture} resizeMode="contain" resizeMethod="resize" accessible={false} style={{ width: size, height: Math.round(size * 1.17) }} />
  );
}

const MEDAL_OF = MEDALS;

/** A record the run just finished beats, in gold, under the run's name. */
export function NewRecordBox({ rec, units }: { rec: NewRecord; units: Units }) {
  const value = recordValue(rec.kind, rec.value, units);
  const beat = beatWords(rec.kind, rec.value, rec.before, units);
  return (
    <View style={styles.newBox} accessible accessibilityLabel={`New record. ${recordName(rec.kind)}, ${value}.${beat === null ? "" : ` ${beat}`}`} testID={`new-record-${rec.kind}`}>
      <SmallMedal medal={MEDAL_OF[rec.kind]} lit size={56} />
      <View style={styles.grow}>
        <Txt style={styles.newWord}>NEW RECORD</Txt>
        <Txt kind="strong" numberOfLines={1} fit>
          {`${recordName(rec.kind)} · `}
          <Txt kind="strong" style={styles.gold}>
            {value}
          </Txt>
        </Txt>
        {beat === null ? null : <Txt kind="small">{beat}</Txt>}
      </View>
    </View>
  );
}

/** Your records holds this many at most; with more, See all opens every one (Kd, 37c-iii: more records will
 *  be added, and the box must not keep getting longer). */
export const RECORDS_SHOWN_MOST = 4;

/** Your records: each in the person's units, opening the run that set it; one not set says what it takes. */
export function RecordsCard({ records, units, onOpen, most = RECORDS_SHOWN_MOST }: { records: RunRecords; units: Units; onOpen: (runId: string) => void; most?: number }) {
  const [all, setAll] = useState(false);
  const now = new Date();
  const rows = shownRecords(records, units);
  const more = rows.length > most;
  // A plan that shows only its last days (21e-iv-a): the records are of those days, and the card says so.
  const pastDays = usePastDays();
  return (
    <View style={styles.card} testID="your-records">
      <View style={styles.head}>
        <Txt kind="h3">Your records</Txt>
        {more ? <Button kind="link" label="See all" say="See all your records" onPress={() => { setAll(true); }} /> : null}
      </View>
      {pastDays === null ? null : <Txt kind="small">{`From ${lastDaysWords(pastDays)}`}</Txt>}
      {rows.slice(0, most).map((r, i) => (
        <RecordLine key={r.kind} r={r} first={i === 0} now={now} onOpen={onOpen} />
      ))}
      {more ? (
        <Sheet open={all} title="Your records" onClose={() => { setAll(false); }}>
          {rows.map((r, i) => (
            <RecordLine
              key={r.kind}
              r={r}
              first={i === 0}
              now={now}
              onOpen={(runId) => {
                setAll(false);
                onOpen(runId);
              }}
            />
          ))}
        </Sheet>
      ) : null}
    </View>
  );
}

/** One record's line: its medal, name and day, and its value; pressed, the run that set it. */
function RecordLine({ r, first, now, onOpen }: { r: ShownRecord; first: boolean; now: Date; onOpen: (runId: string) => void }) {
  const line = (
    <>
      <SmallMedal medal={r.medal} lit={r.record !== null} />
      <View style={styles.grow}>
        <Txt kind="strong" colour={r.record === null ? "textSoft" : "text"}>
          {r.name}
        </Txt>
        {r.record === null ? null : <Txt kind="tiny">{dayWords(r.record.startedAt, now)}</Txt>}
      </View>
      {r.record === null ? (
        <Txt kind="small" colour="textFaint" style={styles.takes}>
          {r.takes}
        </Txt>
      ) : (
        <Txt kind="big" style={styles.value}>
          {r.value}
        </Txt>
      )}
    </>
  );
  const record = r.record;
  return record === null ? (
    <View style={[styles.line, first ? null : styles.lineTop]}>{line}</View>
  ) : (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, ${r.value ?? ""}, ${dayWords(record.startedAt, now)}. Open ${record.name}`}
      onPress={() => { onOpen(record.runId); }}
      style={({ pressed }) => [styles.line, first ? null : styles.lineTop, pressed ? styles.pressed : null]}
    >
      {line}
      <Txt kind="body" colour="textFaint">
        ›
      </Txt>
    </Pressable>
  );
}

/** "Today", or "3 Nov". */
export function dayWords(iso: string, now: Date): string {
  const at = new Date(iso);
  return at.toDateString() === now.toDateString() ? "Today" : earnedDay(iso, now);
}

/** A run's best efforts: the fastest stretch of each distance it covered, "Your record" on those it holds. */
export function BestEffortsCard({ bests, held, units }: { bests: RunBests; held: readonly RunRecordKind[]; units: Units }) {
  const kinds = shownKinds(units).filter((k): k is "k1" | "mile" | "k5" | "k10" => k !== "longest" && bests[k] !== null);
  if (kinds.length === 0) return null;
  return (
    <View style={styles.card} testID="best-efforts">
      <Txt kind="h3">Best efforts</Txt>
      {kinds.map((kind, i) => {
        const s = bests[kind] ?? 0;
        const mine = held.includes(kind);
        const name = recordName(kind).replace("Fastest ", "").replace("mile", "Mile");
        return (
          <View key={kind} style={[styles.line, i === 0 ? null : styles.lineTop]} accessible accessibilityLabel={`${name}, ${recordValue(kind, s, units)}${mine ? ", your record" : ""}`}>
            <SmallMedal medal={MEDAL_OF[kind]} lit size={34} />
            <View style={[styles.grow, styles.nameRow]}>
              <Txt kind="strong">{name}</Txt>
              {mine ? (
                <View style={styles.tag}>
                  <Txt kind="tiny" style={styles.tagWords}>
                    Your record
                  </Txt>
                </View>
              ) : null}
            </View>
            <Txt kind="big" style={styles.value}>
              {recordValue(kind, s, units)}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  newBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: sizes.boxRadius,
    backgroundColor: recordLook.box,
    experimental_backgroundImage: recordLook.shade,
    borderWidth: 1,
    borderColor: recordLook.line,
    boxShadow: recordLook.glow,
  },
  newWord: { fontFamily: fonts.carved, fontSize: 12, lineHeight: 16, letterSpacing: 2, color: recordLook.word },
  gold: { color: recordLook.word },
  card: { borderRadius: sizes.boxRadius, backgroundColor: colours.box, borderWidth: 1, borderColor: colours.line, padding: 16, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 6 },
  lineTop: { borderTopWidth: 1, borderTopColor: colours.line },
  pressed: { opacity: 0.7 },
  value: { fontVariant: ["tabular-nums"] },
  takes: { maxWidth: "45%", textAlign: "right" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: sizes.round, backgroundColor: recordLook.tag },
  tagWords: { color: recordLook.onTag, fontFamily: fonts.bold },
});
