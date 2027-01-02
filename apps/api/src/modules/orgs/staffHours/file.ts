// Export (spec Part 3 §19; ROADMAP Stage 2 items 32a-ii and 32b-i): everybody's hours, classes and personal training sessions
// for the days on the screen, as an Excel file for whoever works out the pay. No member is named in it. The note says who
// took which days, never a name.
import {
  STAFF_CLASSES_FILE_HEADINGS,
  STAFF_HOURS_FILE_HEADINGS,
  STAFF_HOURS_TOTALS_HEADINGS,
  STAFF_SESSIONS_FILE_HEADINGS,
  clockWords,
  coversWords,
  dayWords,
  decimalHours,
  hoursWords,
  periodOf,
  staffHoursFileName,
  type GymClockFormat,
  type StaffHoursQuery,
  type WallTime,
  type WorkClass,
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { xlsxFile, type Cell } from "../paymentsDownload/xlsx.js";
import * as repo from "./repo.js";
import type { HoursChecker, StaffHoursDeps } from "./service.js";
import * as work from "./workRepo.js";

const text = (value: string, bold = false): Cell => ({ kind: "text", value, bold });
const decimal = (minutes: number, bold = false): Cell => ({ kind: "decimal", value: decimalHours(minutes), bold });

/** "6:10 PM", and the day too where it is not the day the shift began. */
function finishWords(start: WallTime, finish: WallTime | null, clock: GymClockFormat): string {
  if (finish === null) return "No clock-out";
  const time = clockWords(finish.time, clock);
  return finish.day === start.day ? time : `${time}, ${dayWords(finish.day)}`;
}

/** Everything beside a shift, in the words its page uses. */
function notesOf(row: repo.FileRow): string {
  const notes: string[] = [];
  if (row.addedLater) notes.push("Finish time added later");
  if (row.change !== null) notes.push(`${row.change.added ? "Added" : "Changed"} by ${row.change.by}: ${row.change.reason}`);
  return notes.join("; ");
}

/** What a class's line says beside its numbers: why it is not counted, and whose class it was. */
function classNotes(c: WorkClass): string {
  const notes: string[] = [];
  if (c.state === "not_held") notes.push("Did not take place");
  if (c.state === "no_coach") notes.push("No coach chosen");
  if (c.state === "closed_day") notes.push("Not confirmed that it took place");
  if (c.closed !== null) notes.push(c.closed.note === null ? "Closed that day" : `Closed that day: ${c.closed.note}`);
  if (c.coveredFor !== null) notes.push(`Covered for ${c.coveredFor}`);
  return notes.join("; ");
}

/** How a session went, said of the member: a bare "No-show" beside a trainer's name reads as the trainer's. */
const resultOf = (status: work.SessionFileRow["status"], person: string): string =>
  ({ booked: "Not marked", attended: `${person} attended`, no_show: `${person} no-show`, late_cancelled: `${person} cancelled late` })[status];
const int = (value: number): Cell => ({ kind: "int", value });
const startOf = (minute: number, clock: GymClockFormat): string => clockWords(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`, clock);

interface PersonSum {
  name: string;
  approved: number;
  waiting: number;
  open: number;
  classes: number;
  /** Null while nobody is marked in any of their classes. */
  attendees: number | null;
  sessions: number;
  noShows: number;
  lateCancels: number;
  notMarked: number;
}
const NONE: Omit<PersonSum, "name"> = { approved: 0, waiting: 0, open: 0, classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0 };
const both = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : a + b);

export interface HoursFile {
  filename: string;
  chunks: AsyncIterable<Buffer>;
}

/** The file, after its note. Totals adds up the lines as they are written, so the sheets always agree. */
export async function hoursFile(deps: StaffHoursDeps, gymId: string, checker: HoursChecker, query: StaffHoursQuery): Promise<HoursFile> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  await deps.sql.begin(async (tx) => {
    await insertAudit(tx, { actorUserId: checker.userId, gymId, action: "org.staff_hours_exported", targetType: "gyms", targetId: gymId, meta: { from, to } });
  });
  const sums = new Map<string, PersonSum>();
  const sumOf = (person: { userId: string; name: string }): PersonSum => {
    const sum = sums.get(person.userId) ?? { name: person.name, ...NONE };
    sums.set(person.userId, sum);
    return sum;
  };

  async function* lines(): AsyncGenerator<Cell[][]> {
    let after: { workDay: string; at: string; id: string } | null = null;
    for (;;) {
      const page = await repo.filePage(deps.sql, gymId, from, to, after);
      const last = page[page.length - 1];
      if (last === undefined) return;
      yield page.map((row): Cell[] => {
        const sum = sumOf(row);
        if (row.finish === null) sum.open += 1;
        else if (row.approvedBy !== null) sum.approved += row.minutes;
        else sum.waiting += row.minutes;
        return [
          { kind: "date", day: row.workDay },
          text(row.name),
          text(clockWords(row.start.time, checker.clock)),
          text(finishWords(row.start, row.finish, checker.clock)),
          text(row.finish === null ? "" : hoursWords(row.minutes)),
          row.finish === null ? null : decimal(row.minutes),
          text(row.approvedBy === null ? "Not approved yet" : "Approved"),
          text(row.approvedBy ?? ""),
          text(notesOf(row)),
        ];
      });
      if (page.length < repo.FILE_PAGE) return;
      after = { workDay: last.workDay, at: last.at, id: last.id };
    }
  }

  const span = { gymId, from, to, now };
  async function* classLines(): AsyncGenerator<Cell[][]> {
    let after: { at: string; id: string } | null = null;
    for (;;) {
      const page = await work.classFilePage(deps.sql, span, after);
      const last = page[page.length - 1];
      if (last === undefined) return;
      yield page.map((c): Cell[] => {
        const counted = c.state === "counted";
        // Nobody marked is not the same as nobody came.
        const marked = c.attended + c.noShows > 0;
        if (counted && c.coach !== null) {
          const sum = sumOf(c.coach);
          sum.classes += 1;
          if (marked) sum.attendees = (sum.attendees ?? 0) + c.attended;
        }
        return [
          { kind: "date", day: c.day },
          text(startOf(c.startMinute, checker.clock)),
          text(c.name),
          text(c.coach?.name ?? ""),
          int(c.minutes),
          marked ? int(c.attended) : null,
          marked ? int(c.noShows) : null,
          c.notMarked > 0 ? int(c.notMarked) : null,
          text(counted ? "Yes" : "No"),
          text(classNotes(c)),
        ];
      });
      if (page.length < work.WORK_FILE_PAGE) return;
      after = { at: last.at, id: last.id };
    }
  }
  async function* sessionLines(): AsyncGenerator<Cell[][]> {
    let after: { at: string; id: string } | null = null;
    for (;;) {
      const page = await work.sessionFilePage(deps.sql, span, after);
      const last = page[page.length - 1];
      if (last === undefined) return;
      yield page.map((p): Cell[] => {
        if (p.trainer !== null) {
          const sum = sumOf(p.trainer);
          if (p.status === "attended") sum.sessions += 1;
          else if (p.status === "no_show") sum.noShows += 1;
          else if (p.status === "late_cancelled") sum.lateCancels += 1;
          else sum.notMarked += 1;
        }
        return [{ kind: "date", day: p.day }, text(startOf(p.startMinute, checker.clock)), text(p.trainer?.name ?? ""), int(p.minutes), text(resultOf(p.status, checker.words.personCap)), text(p.markedBy ?? "")];
      });
      if (page.length < work.WORK_FILE_PAGE) return;
      after = { at: last.at, id: last.id };
    }
  }

  // Read only once the lines above have all gone out.
  function* totals(): Generator<Cell[][]> {
    const people = [...sums.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
    const all = people.reduce<PersonSum>(
      (t, p) => ({
        name: t.name,
        approved: t.approved + p.approved,
        waiting: t.waiting + p.waiting,
        open: t.open + p.open,
        classes: t.classes + p.classes,
        attendees: both(t.attendees, p.attendees),
        sessions: t.sessions + p.sessions,
        noShows: t.noShows + p.noShows,
        lateCancels: t.lateCancels + p.lateCancels,
        notMarked: t.notMarked + p.notMarked,
      }),
      { name: "Everybody", ...NONE },
    );
    const line = (p: PersonSum, bold: boolean): Cell[] => [
      text(p.name, bold),
      decimal(p.approved, bold),
      decimal(p.waiting, bold),
      decimal(p.approved + p.waiting, bold),
      int(p.open),
      int(p.classes),
      p.attendees === null ? null : int(p.attendees),
      int(p.sessions),
      int(p.noShows),
      int(p.lateCancels),
      int(p.notMarked),
    ];
    yield [
      ...people.map((p) => line(p, false)),
      line(all, true),
      [],
      [text(`Days: ${from === to ? dayWords(from) : coversWords(from, to)}`)],
      [text("Hours are decimal: 7.50 is 7 h 30 min. A shift with no clock-out counts no hours.")],
      [text("Classes: classes that took place, for the coach who taught them. Attendees: people marked Attended in those classes.")],
      [text(`Personal training: sessions the ${checker.words.person} attended. Missed: the ${checker.words.person} did not come, or cancelled late; those are never in the count.`)],
    ];
  }

  return {
    filename: staffHoursFileName(from, to),
    chunks: xlsxFile([
      { name: "Hours", widths: [13, 26, 11, 24, 14, 15, 18, 24, 60], header: STAFF_HOURS_FILE_HEADINGS, filter: true, rows: lines() },
      { name: "Classes", widths: [13, 11, 26, 26, 10, 12, 11, 13, 10, 48], header: STAFF_CLASSES_FILE_HEADINGS, filter: true, rows: classLines() },
      { name: "Personal training", widths: [13, 11, 26, 10, 24, 26], header: STAFF_SESSIONS_FILE_HEADINGS, filter: true, rows: sessionLines() },
      { name: "Totals", widths: [26, 17, 19, 12, 15, 10, 12, 19, 18, 24, 20], header: STAFF_HOURS_TOTALS_HEADINGS, filter: false, rows: totals() },
    ]),
  };
}
