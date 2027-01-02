import { memo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { BadgeKey, BadgeList, RunRecords } from "@app/shared";
import { bandFor } from "../../look/bands";
import { medal, medalShades } from "../../look/colours";
import { Sheet, type SheetPicture } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import type { Read } from "../dashboard/useRead";
import { ReadOr } from "../progress/parts";
import { badgeGroups, badgeSaid, bandOf, placesLabel, shelfLine, shownBadges, type ShownBadge, type ShownGroup } from "./achievementsRules";
import { BadgeBox, MedalImage, ShelfMedal, StageTag } from "./BadgeBoxes";
import { RunningShelf, type ShelfWindow } from "./RunningShelf";

// Badges (45b, Kd's drawings of 2026-12-23): one medal a badge, in the metal of the stage reached, standing on dark shelves
// three to a row in its group; under its name the stage, and what the next one takes. One not started is grey. A medal
// pressed opens its box under a painting. The running records stand on a shelf of their own after Running's badge.

const count = (n: number) => n.toLocaleString("en-US");

interface BadgesTabProps {
  read: Read<BadgeList>;
  again: () => void;
  records: Read<RunRecords>;
  recordsAgain: () => void;
  /** The places the person belongs to now, for the heading over the badges earned there. */
  places: readonly string[];
  /** A window opens over the shelves, or has left the screen: the box for a badge just reached waits for it. */
  onWindow: (which: ShelfWindow, up: boolean) => void;
}

export const BadgesTab = memo(function BadgesTab({ read, again, records, recordsAgain, places, onWindow }: BadgesTabProps) {
  const [open, setOpen] = useState<BadgeKey | null>(null);
  const now = new Date();
  const shown = read.kind === "ok" ? shownBadges(read.data.badges) : [];
  const groups = badgeGroups(shown);
  const pressed = shown.find((b) => b.key === open) ?? null;
  const shelves = (g: ShownGroup, data: BadgeList) => (
    <View key={g.key}>
      <Heading label={g.key === "places" ? placesLabel(places) : g.label} of={`${count(g.held)} of ${count(g.badges.length)}`} />
      {rowsOf(g.badges).map((row) => (
        <View key={row.map((b) => b.key).join()} style={styles.shelf}>
          <View style={styles.ledge} />
          {row.map((b) => (
            <View key={b.key} style={styles.third}>
              <ShelfMedal b={b} line={shelfLine(b, data.months, now)} said={badgeSaid(b, data.months, now)} onPress={() => { setOpen(b.key); onWindow("badge", true); }} />
            </View>
          ))}
          {Array.from({ length: 3 - row.length }, (_, i) => <View key={`gap${String(i)}`} style={styles.third} />)}
        </View>
      ))}
    </View>
  );
  // Each part keeps its own key, so the records' shelf, and a run open from it, stay while the badges are read again.
  const running = (
    <ReadOr key="records" read={records} again={recordsAgain} what="Your running records">
      {(data) => (
        <RunningShelf
          records={data}
          onWindow={onWindow}
          again={() => {
            // A run changed or deleted from the shelf moves the records and the badges (round one, L2).
            recordsAgain();
            again();
          }}
        />
      )}
    </ReadOr>
  );
  const parts: ReactNode[] =
    read.kind === "ok"
      ? [
          ...groups.filter((g) => g.key === "training" || g.key === "running").map((g) => shelves(g, read.data)),
          running,
          ...groups.filter((g) => g.key !== "training" && g.key !== "running").map((g) => shelves(g, read.data)),
        ]
      : [
          <ReadOr key="badges" read={read} again={again} what="Your badges">
            {() => null}
          </ReadOr>,
          running,
        ];
  const large = pressed === null ? undefined : (pressed.held ?? pressed.stages[0]);
  return (
    <>
      <View style={styles.groups}>{parts}</View>
      <Sheet
        open={pressed !== null}
        title={pressed?.name ?? ""}
        {...(pressed === null ? {} : { picture: paintingFor(pressed), tag: <StageTag b={pressed} /> })}
        {...(large === undefined ? {} : { standing: <MedalImage code={large.code} earned={large.earnedAt !== null} width={112} /> })}
        onClose={() => { setOpen(null); }}
        onGone={() => { onWindow("badge", false); }}
      >
        {pressed === null || read.kind !== "ok" ? null : <BadgeBox b={pressed} months={read.data.months} freezes={read.data.freezesAvailable} now={now} />}
      </Sheet>
    </>
  );
});

function Heading({ label, of }: { label: string; of: string }) {
  return (
    <View style={styles.heading}>
      <Txt kind="eyebrow" style={styles.headingWords}>
        {label}
      </Txt>
      <View style={styles.headingLine} />
      <Txt kind="tiny" colour="textSoft">
        {of}
      </Txt>
    </View>
  );
}

/** One of Kd's paintings across the badge's box; Distance Run's is the Greek runner of the records beside it. */
function paintingFor(b: ShownBadge): SheetPicture {
  if (b.key === "distance_run") return { name: "greekrun", focus: 0.2 };
  const band = bandOf(b).map(bandFor).find((one) => one !== null);
  return band === undefined ? { name: "greekyoga", focus: 0.2 } : { source: band, focus: 0, whole: true };
}

function rowsOf<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  items.forEach((item, i) => {
    if (i % 3 === 0) rows.push([]);
    rows[rows.length - 1]?.push(item);
  });
  return rows;
}

const styles = StyleSheet.create({
  groups: { gap: 6 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, marginBottom: 2 },
  headingWords: { color: medal.heading, flexShrink: 1 },
  headingLine: { flex: 1, minWidth: 16, height: 1, experimental_backgroundImage: medalShades.heading },
  shelf: { flexDirection: "row", paddingTop: 4 },
  ledge: { position: "absolute", left: -4, right: -4, top: 118, height: 9, borderRadius: 3, experimental_backgroundImage: medalShades.shelf, boxShadow: medalShades.shelfShadow },
  third: { flex: 1 },
});
