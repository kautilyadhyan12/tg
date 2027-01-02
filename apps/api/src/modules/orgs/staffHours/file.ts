// Export hours (spec Part 3 §19; ROADMAP Stage 2 item 32a-ii): everybody's hours for the days on the screen, as an Excel
// file for whoever works out the pay. The note says who took which days, never a name.
import {
  STAFF_HOURS_FILE_HEADINGS,
  STAFF_HOURS_TOTALS_HEADINGS,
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
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { xlsxFile, type Cell } from "../paymentsDownload/xlsx.js";
import * as repo from "./repo.js";
import type { HoursChecker, StaffHoursDeps } from "./service.js";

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

interface PersonSum {
  name: string;
  approved: number;
  waiting: number;
  open: number;
}

export interface HoursFile {
  filename: string;
  chunks: AsyncIterable<Buffer>;
}

/** The file, after its note. Totals adds up the lines as they are written, so the two sheets always agree. */
export async function hoursFile(deps: StaffHoursDeps, gymId: string, checker: HoursChecker, query: StaffHoursQuery): Promise<HoursFile> {
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, deps.now());
  const { from, to } = periodOf(query, today, weekStart);
  await deps.sql.begin(async (tx) => {
    await insertAudit(tx, { actorUserId: checker.userId, gymId, action: "org.staff_hours_exported", targetType: "gyms", targetId: gymId, meta: { from, to } });
  });
  const sums = new Map<string, PersonSum>();

  async function* lines(): AsyncGenerator<Cell[][]> {
    let after: { workDay: string; at: string; id: string } | null = null;
    for (;;) {
      const page = await repo.filePage(deps.sql, gymId, from, to, after);
      const last = page[page.length - 1];
      if (last === undefined) return;
      yield page.map((row): Cell[] => {
        const sum = sums.get(row.userId) ?? { name: row.name, approved: 0, waiting: 0, open: 0 };
        if (row.finish === null) sum.open += 1;
        else if (row.approvedBy !== null) sum.approved += row.minutes;
        else sum.waiting += row.minutes;
        sums.set(row.userId, sum);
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

  // Read only once the lines above have all gone out.
  function* totals(): Generator<Cell[][]> {
    const people = [...sums.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
    const all = people.reduce((t, p) => ({ approved: t.approved + p.approved, waiting: t.waiting + p.waiting, open: t.open + p.open }), { approved: 0, waiting: 0, open: 0 });
    yield [
      ...people.map((p): Cell[] => [text(p.name), decimal(p.approved), decimal(p.waiting), decimal(p.approved + p.waiting), { kind: "int", value: p.open }]),
      [text("Everybody", true), decimal(all.approved, true), decimal(all.waiting, true), decimal(all.approved + all.waiting, true), { kind: "int", value: all.open }],
      [],
      [text(`Days: ${from === to ? dayWords(from) : coversWords(from, to)}`)],
      [text("Hours are decimal: 7.50 is 7 h 30 min. A shift with no clock-out counts no hours.")],
    ];
  }

  return {
    filename: staffHoursFileName(from, to),
    chunks: xlsxFile([
      { name: "Hours", widths: [13, 26, 11, 24, 14, 15, 18, 24, 60], header: STAFF_HOURS_FILE_HEADINGS, filter: true, rows: lines() },
      { name: "Totals", widths: [26, 17, 19, 12, 15], header: STAFF_HOURS_TOTALS_HEADINGS, filter: false, rows: totals() },
    ]),
  };
}
