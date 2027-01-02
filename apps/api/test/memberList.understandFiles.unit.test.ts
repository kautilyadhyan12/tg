// The real exports, understood (spec Part 3 §9.5, §9.10): the same files 3a-i
// opens — written by the Excel 16 on Kd's machine and by Google Sheets, every
// person invented — carried through to the rows a gym's list would hold.
//
// This is the wiring test for the whole card: the rules of the three tables
// beside it, run over files nobody here typed.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { MEMBER_LIST_COLUMN_SAMPLES, MEMBER_LIST_FIELD_LABELS, MEMBER_LIST_SAMPLE_CSV, MEMBER_LIST_SAMPLE_ROWS, type MemberFileGrid, memberFileRefusalWords, memberFileResultSchema, memberListUnderstandResultSchema, type MemberListUnderstanding, type MemberListWarningRow } from "@app/shared";
import { memberFilesOpen, understandMemberFile } from "../src/modules/orgs/memberList/parseMemberFile.js";
import { openMemberFileContents } from "../src/modules/orgs/memberList/openFile.js";
import { sniffMemberFile } from "../src/modules/orgs/memberList/sniff.js";
import { understandMemberGrid } from "../src/modules/orgs/memberList/understand.js";

const FIXTURES = new URL("./fixtures/member-list/", import.meta.url);

/** The sniff, then the worker's own code in-process, then the understanding —
 *  the route's own path (3a-iii) with the worker taken out of it. */
const understand = (file: string, country: string | null = "IN"): Promise<MemberListUnderstanding> => understandBytes(fs.readFileSync(new URL(file, FIXTURES)), country);

async function understandBytes(bytes: Buffer, country: string | null): Promise<MemberListUnderstanding> {
  const sniffed = sniffMemberFile(bytes);
  if (sniffed.kind === "refused") throw new Error(`refused at the sniff: ${sniffed.refusal.code}`);
  const opened = memberFileResultSchema.parse(await openMemberFileContents(sniffed.kind, bytes));
  if (!opened.ok) throw new Error(`refused at opening: ${opened.refusal.code}`);
  const grid: MemberFileGrid = opened;
  const result = understandMemberGrid(grid, { country });
  expect(memberListUnderstandResultSchema.safeParse(result).success).toBe(true);
  if (!result.ok) throw new Error(`refused: ${result.refusal.code}`);
  return result;
}

/** One row a warning names, as the screen gets it. */
const at = (row: number, name: string, column: string | null = null, cell: string | null = null): MemberListWarningRow => ({ row, name, column, cell, sameAsRow: null });

/** The two numbers Excel and Google cut short, by the file's own row numbers (the
 *  headings are row 1, and Ann Lee's name on two lines is still one row). */
const LUKASZ_MOBILE = at(4, "Łukasz Nowak", "Mobile", "9.19877E+11");
const LONG_ID_NUMBER = at(6, 'Long Id, With "Quote"', "Member No", "1.23457E+15");

const NAMES = ["José Álvarez", "Zoë Müller", "Łukasz Nowak", "अमित Sharma", 'Long Id, With "Quote"', "Hélène Dupont", "Ann Lee"];
const EMAILS = ["jose@example.com", "zoe.muller@example.com", "lukasz@example.com", "amit@example.com", "long@example.com", "helene@example.com", "ann.lee@example.com"];
const STATUSES = [
  { label: "Active", count: 4 },
  { label: "Expired", count: 1 },
  { label: "Frozen", count: 1 },
  { label: "Pending", count: 1 },
];

describe("the sample file Import offers", () => {
  // A business that fills it in and imports it is never asked what a column is, wherever it is.
  it.each([["IN"], ["US"], ["GB"], ["JP"], [null]])("in %s, every column is read as its heading says, and everybody in it is kept whole", async (country) => {
    const found = await understandBytes(Buffer.from(MEMBER_LIST_SAMPLE_CSV, "utf8"), country);
    expect(found.columns.map((column) => (column.guess === null ? null : MEMBER_LIST_FIELD_LABELS[column.guess]))).toEqual(MEMBER_LIST_SAMPLE_ROWS[0]);
    expect(found.needsMapping).toBe(false);
    expect(found.warnings).toEqual([]);
    expect(found.counts).toMatchObject({ dataRows: 2, kept: 2, noContact: 0, duplicates: 0, withEmail: 2, withPhone: 2, withMemberNumber: 2, withStatus: 2, withMembershipType: 2, withJoinedOn: 2, withEndsOn: 2, withPaymentStatus: 2, withDateOfBirth: 2 });
    expect(found.rows[0]).toMatchObject({ fullName: "Ada Lovelace", email: "ada@example.com", phone: "+12025550123", memberNumber: "1001", status: "Active", membershipType: "Monthly", joinedOn: "2026-01-15", endsOn: "2027-01-15", paymentStatus: "Paid", dateOfBirth: "1990-12-10" });
  });
});

describe("the Excel workbook", () => {
  it("is read into seven people, on the sheet that holds them", async () => {
    const found = await understand("excel/book.xlsx");
    expect(found.sheet).toEqual({ index: 0, name: "Members" });
    expect(found.headerRow).toBe(0);
    expect(found.mapping).toMatchObject({ memberNumber: 0, fullName: 1, email: [2], phone: [3], status: 5 });
    expect(found.counts).toMatchObject({ dataRows: 7, kept: 7, noContact: 0, duplicates: 0, withEmail: 7, withPhone: 7, withMemberNumber: 7, withStatus: 7 });
    expect(found.rows.map((row) => row.fullName)).toEqual(NAMES);
    expect(found.rows.map((row) => row.email)).toEqual(EMAILS);
    expect(found.statuses).toEqual(STATUSES);
  });

  it("keeps a sixteen-digit member number exactly, and puts a name written on two lines on one", async () => {
    const found = await understand("excel/book.xlsx");
    expect(found.rows[4]?.memberNumber).toBe("1234567890123456");
    expect(found.rows[6]?.fullName).toBe("Ann Lee");
  });

  it("reads every number in the gym's country, and says the one column it left alone", async () => {
    const found = await understand("excel/book.xlsx");
    expect(found.rows.map((row) => row.phone)).toEqual([
      "+447911123456",
      "+917911123456",
      "+919876543210",
      "+919876543210",
      "+914155552671",
      "+33612345678",
      "+914155550100",
    ]);
    expect(found.warnings).toContainEqual({ code: "other_sheets_ignored", sheets: ["Staff"] });
    expect(found.warnings).toContainEqual({ code: "hidden_rows_or_columns" });
  });

  it("never reads the joining date as a phone number, nor the paid column as the membership status", async () => {
    const found = await understand("excel/book.xlsx");
    // Both columns were kept from nothing before 3a-v-a. Part 2 of the re-plan
    // keeps the gym's whole row (§11.1), so they are the join date and the
    // gym's own payment word — and what this test is for still holds: a date
    // is never a phone number, and having PAID is not a state of MEMBERSHIP.
    expect(found.columns[4]).toMatchObject({ header: "Joined", guess: "joinedOn" });
    expect(found.columns[6]).toMatchObject({ header: "Paid", guess: "paymentStatus" });
    expect(found.mapping.phone).not.toContain(4);
    expect(found.mapping.status).toBe(5);
    // The fixture's Paid column is TRUE, FALSE and then five empty cells, and
    // an empty cell is not a No: nobody is said to be unpaid who was not.
    expect(found.rows.map((row) => row.paymentStatus)).toEqual(["Paid", "Not paid", null, null, null, null, null]);
    expect(found.counts.withPaymentStatus).toBe(2);
  });
});

describe("every CSV kind Excel saves", () => {
  it("CSV UTF-8: the same seven people, with the two numbers Excel shortened said so", async () => {
    const found = await understand("excel/csv-utf8.csv");
    expect(found.counts).toMatchObject({ dataRows: 7, kept: 7, withEmail: 7, withPhone: 6, withMemberNumber: 6 });
    expect(found.rows.map((row) => row.fullName)).toEqual(NAMES);
    expect(found.statuses).toEqual(STATUSES);
    // Łukasz's 12-digit mobile and the 16-digit member number are gone from
    // the file itself: two rows, never guessed back.
    expect(found.warnings).toContainEqual({ code: "shortened_by_excel", rows: 2, where: [LUKASZ_MOBILE, LONG_ID_NUMBER] });
    expect(found.rows[2]?.phone).toBe(null);
    expect(found.rows[4]?.memberNumber).toBe(null);
  });

  it("Unicode Text: tab separated, UTF-16, and the same seven people", async () => {
    const found = await understand("excel/unicode-text.txt");
    expect(found.counts.kept).toBe(7);
    expect(found.rows.map((row) => row.fullName)).toEqual(NAMES);
  });

  it("CSV (comma): the letters Excel could not write are question marks, and are counted", async () => {
    const found = await understand("excel/csv-comma.csv");
    expect(found.counts.kept).toBe(7);
    expect(found.rows[2]?.fullName).toBe("?ukasz Nowak");
    expect(found.warnings).toContainEqual({ code: "question_marks_in_names", rows: 2, where: [at(4, "?ukasz Nowak"), at(5, "???? Sharma")] });
    expect(found.warnings).toContainEqual({ code: "shortened_by_excel", rows: 2, where: [{ ...LUKASZ_MOBILE, name: "?ukasz Nowak" }, LONG_ID_NUMBER] });
    expect(found.warnings).toContainEqual({ code: "encoding_guessed" });
  });

  it("CSV (MS-DOS): names read in the wrong code page are counted as garbled", async () => {
    const found = await understand("excel/csv-msdos.csv");
    // José, Zoë and Hélène: the three whose letters DOS wrote in another alphabet.
    const garbled = found.warnings.find((warning) => warning.code === "garbled_names");
    expect(garbled).toBeDefined();
    if (garbled !== undefined && "where" in garbled) expect(garbled.where.map((w) => w.row)).toEqual([2, 3, 7]);
  });
});

describe("Google Sheets, as Kd downloaded it", () => {
  it("the .xlsx: every number written in exponent form is read whole", async () => {
    const found = await understand("google/google-sheets.xlsx");
    expect(found.counts).toMatchObject({ kept: 7, withPhone: 7, withMemberNumber: 7 });
    expect(found.rows[2]?.phone).toBe("+919876543210");
    expect(found.rows[4]?.memberNumber).toBe("1234567890123456");
  });

  it("the CSV: the joining dates are read as the joining date and never as anybody's phone number", async () => {
    const found = await understand("google/google-sheets.csv");
    expect(found.mapping.phone).toEqual([3]);
    // Until 3a-v-a this column was kept from nothing at all; Part 2 of the
    // re-plan keeps the gym's whole row (§11.1), so it is the join date now.
    // A date is still never a phone number, which is what this test is for.
    expect(found.columns[4]).toMatchObject({ header: "Joined", guess: "joinedOn" });
    expect(found.rows.map((row) => row.phone)).not.toContain(null);
    expect(found.rows.map((row) => row.joinedOn)).not.toContain(null);
  });

  it("the CSV: the member number Google shortened is said to be shortened", async () => {
    const found = await understand("google/google-sheets.csv");
    expect(found.rows[4]?.memberNumber).toBe(null);
    expect(found.warnings).toContainEqual({ code: "shortened_by_excel", rows: 1, where: [LONG_ID_NUMBER] });
  });
});

// Each test here starts the real worker; on a loaded GitHub runner one took 5,018 ms against vitest's 5,000 default.
describe("through the real worker, which is how the route reads a file", { timeout: 60_000 }, () => {
  const job = { country: "IN", mapping: null, remembered: null };

  it("gives exactly what understanding it here gives", async () => {
    const bytes = fs.readFileSync(new URL("excel/book.xlsx", FIXTURES));
    expect(await understandMemberFile(bytes, job)).toEqual(await understand("excel/book.xlsx"));
  });

  it("posts the people and NOT the file's cells", async () => {
    // What is asserted is the message the worker really posted, before it is
    // parsed: the parse strips every key it does not know, so the answer alone
    // could never show the grid crossing into this thread (review of PR #86).
    const bytes = fs.readFileSync(new URL("excel/book.xlsx", FIXTURES));
    let posted: unknown = null;
    await understandMemberFile(bytes, job, {
      onReply: (message) => {
        posted = message;
      },
    });
    expect(posted).not.toBe(null);
    const answer: unknown = posted !== null && typeof posted === "object" && "done" in posted ? posted.done : null;
    expect(answer).not.toBe(null);
    // No grid of cells anywhere in what was posted: the only `sheets` in it is
    // the warning that names the sheets NOT read.
    expect(answer === null || typeof answer !== "object" ? [] : Object.keys(answer)).not.toContain("sheets");
    const asText = JSON.stringify(posted);
    // A cell from the sheet that was NOT read never crosses at all.
    expect(asText).not.toContain("Sam Coach");
    // The joining date crosses exactly as many times as the ANSWER holds it —
    // once for each person kept, plus the three sample cells of its column —
    // and never once for each of the grid's seven rows times seven columns.
    // (Before 3a-v-a it crossed three times, because a join date was kept from
    // nobody; Part 2 of the re-plan keeps it, §11.1.)
    const here = await understand("excel/book.xlsx");
    expect(asText.match(/2024-\d\d-\d\d/g) ?? []).toHaveLength(here.counts.withJoinedOn + MEMBER_LIST_COLUMN_SAMPLES);
    expect(asText).toContain("+447911123456");
  });

  it("answers a refusal from opening the file as a refusal", async () => {
    const bytes = fs.readFileSync(new URL("excel/book.xls", FIXTURES));
    const result = await understandMemberFile(bytes, job);
    expect(result).toEqual({ ok: false, refusal: { code: "old_excel_or_password" } });
  });

  it("still stops at the time limit", async () => {
    const bytes = fs.readFileSync(new URL("excel/book.xlsx", FIXTURES));
    const result = await understandMemberFile(bytes, job, { timeoutMs: 1 });
    expect(result).toEqual({ ok: false, refusal: { code: "parse_timeout" } });
  });
});

describe("many gyms, each uploading its own file", () => {
  // The question a gym owner asks: if another gym uploads at the same moment,
  // can their people end up on my list? Each file is read in a worker thread of
  // its own, with its own memory, and nothing in this module is shared between
  // two reads — but that is a claim, so it is checked by running them together.
  const fileFor = (gym: string, people: number): Buffer => {
    const rows = ["Full Name,Email,Mobile"];
    for (let i = 1; i <= people; i++) rows.push(`${gym} Member ${String(i)},member${String(i)}@${gym.toLowerCase()}.example.com,98765432${String(10 + i)}`);
    return Buffer.from(`${rows.join("\r\n")}\r\n`, "utf8");
  };
  const job = { country: "IN", mapping: null, remembered: null };
  const peopleIn = async (bytes: Buffer): Promise<string[]> => {
    const found = await understandMemberFile(bytes, job);
    if (!found.ok) throw new Error(`refused: ${found.refusal.code}`);
    return found.rows.map((row) => `${row.fullName} ${row.email ?? "-"}`);
  };

  it("each gets its own file's people back, never another gym's", async () => {
    const alpha = fileFor("Alpha", 3);
    const bravo = fileFor("Bravo", 5);
    const [alphaAlone, bravoAlone] = [await peopleIn(alpha), await peopleIn(bravo)];
    // Now both at the same moment, in both orders.
    const [a1, b1] = await Promise.all([peopleIn(alpha), peopleIn(bravo)]);
    const [b2, a2] = await Promise.all([peopleIn(bravo), peopleIn(alpha)]);
    expect(a1).toEqual(alphaAlone);
    expect(a2).toEqual(alphaAlone);
    expect(b1).toEqual(bravoAlone);
    expect(b2).toEqual(bravoAlone);
    expect(alphaAlone).toHaveLength(3);
    expect(bravoAlone).toHaveLength(5);
    for (const person of a1) expect(person).not.toContain("Bravo");
    for (const person of b1) expect(person).not.toContain("Alpha");
    // Six readers are started here, each its own thread: CI's two cores take
    // seconds over what this machine does in one (measured on CI, 2026-09-20).
  }, 30_000);

  it("a third gym at the very same moment is asked to wait, and nobody's file is harmed", async () => {
    // No file left open by the test above, or the count below means nothing.
    expect(memberFilesOpen()).toBe(0);
    const files = [fileFor("Charlie", 2), fileFor("Delta", 2), fileFor("Echo", 2)];
    const answers = await Promise.all(files.map(async (bytes) => understandMemberFile(bytes, job)));
    const read = answers.flatMap((answer) => (answer.ok ? [answer] : []));
    const waiting = answers.flatMap((answer) => (!answer.ok && answer.refusal.code === "busy" ? [answer.refusal] : []));
    expect(read.length + waiting.length).toBe(3);
    expect(waiting.length).toBeLessThanOrEqual(1);
    for (const answer of read) expect(answer.counts.kept).toBe(2);
    // The one asked to wait is told so in words, and nothing of it was read.
    for (const refusal of waiting) expect(memberFileRefusalWords(refusal)).toContain("Try again");
  }, 30_000);
});

describe("a gym with no country set", () => {
  it("reads only the numbers written with their own country code, and says so", async () => {
    const found = await understand("excel/book.xlsx", null);
    expect(found.rows.map((row) => row.phone)).toEqual(["+447911123456", null, null, null, null, "+33612345678", null]);
    // Each as the workbook wrote it, so the gym can find the cell it has to fix.
    expect(found.warnings).toContainEqual({
      code: "phones_need_country",
      rows: 5,
      where: [
        at(3, "Zoë Müller", "Mobile", "07911 123456"),
        at(4, "Łukasz Nowak", "Mobile", "919876543210"),
        at(5, "अमित Sharma", "Mobile", "9876543210"),
        at(6, 'Long Id, With "Quote"', "Mobile", "4155552671"),
        at(8, "Ann Lee", "Mobile", "(415) 555-0100"),
      ],
    });
    expect(found.counts.kept).toBe(7);
  });
});
