// A PERSON'S OWN PICTURE (ROADMAP Stage 5 item 44d; Kd, 2026-12-24).
//
// One a person, taken or chosen on their phone. It fills their circle for the members and the staff of a business they
// belong to, and for nobody else; nobody under 18 has one. The phone asks which of the people on a page have a picture
// it may show, and draws letters for the rest, so no list of people carries it. A member may report one as they report a
// post; five reports hide it at that business until its staff keep it or remove it.
import { z } from "zod";
import { GYM_POST_REPORTS_SHOWN, GYM_POST_REPORT_NOTES_SHOWN, gymPostReasonCountsSchema, gymPostReportReasonSchema, gymPostReportsMarkSchema, reportNote } from "./posts.js";

/** The square the phone makes of a picture before it is sent, and the longest side the server takes. */
export const PERSON_PICTURE_SEND_SIDE = 384;
export const PERSON_PICTURE_MAX_SIDE = 512;
export const PERSON_PICTURE_MAX_BYTES = 200 * 1024;
/** People one question names: a whole board. */
export const PERSON_PICTURES_ASKED = 100;

export const addPersonPictureRequestSchema = z
  .object({
    pictureKey: z.uuid(),
    contentBase64: z
      .string()
      .min(1)
      .max(Math.ceil(PERSON_PICTURE_MAX_BYTES / 3) * 4)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    /** Where the check refuses it, it goes to the staff of the businesses the person belongs to (44e). */
    askStaff: z.boolean().optional(),
  })
  .strict();
export type AddPersonPictureRequest = z.infer<typeof addPersonPictureRequestSchema>;

// What the phone reads is not strict, so a field added later never makes an older copy refuse the reply.

/** The person's own picture, and whether they may add one: not under 18, and not before their date of birth is known.
 *  `waiting`: the staff they asked about it (44e) who have not allowed it: at "all" of the businesses that can answer, or at
 *  "some" while the members of another already see it; null with nobody left to answer. */
export const myPictureResponseSchema = z.object({ pictureId: z.uuid().nullable(), mayAdd: z.boolean(), waiting: z.enum(["all", "some"]).nullable().default(null) });
export type MyPictureResponse = z.infer<typeof myPictureResponseSchema>;

export const personPicturesRequestSchema = z.object({ people: z.array(z.uuid()).min(1).max(PERSON_PICTURES_ASKED) }).strict();

/** Why a person's own picture is not shown to the others at this business. */
export const personPictureHiddenSchema = z.enum(["checking", "stopped"]);
export type PersonPictureHidden = z.infer<typeof personPictureHiddenSchema>;

/** The pictures among the people asked about that this reader may be shown; somebody with none, or whose picture is not
 *  for them, is not there. */
export const personPicturesResponseSchema = z.object({
  pictures: z
    .array(
      z.object({
        userId: z.uuid(),
        pictureId: z.uuid(),
        /** The reader has reported it. */
        reported: z.boolean(),
        /** Only ever on the reader's own: the others here are shown their letters. */
        hidden: personPictureHiddenSchema.nullable(),
      }),
    )
    .max(PERSON_PICTURES_ASKED),
});
export type PersonPicture = z.infer<typeof personPicturesResponseSchema>["pictures"][number];

export const personPictureParamsSchema = z.object({ gymId: z.uuid(), pictureId: z.uuid() }).strict();
export const myPictureParamsSchema = z.object({ pictureId: z.uuid() }).strict();

export const MY_PICTURE_PATH = "/v1/users/me/picture";
export const myPictureFilePath = (pictureId: string): string => `${MY_PICTURE_PATH}/${encodeURIComponent(pictureId)}`;
export const personPicturesPath = (gymId: string): string => `/v1/orgs/${encodeURIComponent(gymId)}/pictures`;
export const personPicturePath = (gymId: string, pictureId: string): string => `${personPicturesPath(gymId)}/${encodeURIComponent(pictureId)}`;

export const reportPersonPictureRequestSchema = z.object({ reason: gymPostReportReasonSchema, note: reportNote.optional() }).strict();
export const reportedPersonPictureResponseSchema = z.object({ reported: z.literal(true) }).strict();
export const removedPersonPictureResponseSchema = z.object({ removed: z.literal(true) }).strict();

// ── THE STAFF'S SIDE ──

/** The reported pictures the staff have not answered, longest waiting first. Who reported is never sent. */
export const reportedPersonPicturesResponseSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            pictureId: z.uuid(),
            person: z.object({ userId: z.uuid(), name: z.string().nullable(), initials: z.string() }).strict(),
            /** Hidden from members until the staff decide. */
            hidden: z.boolean(),
            /** Stopped from posting here, so their letters show whatever is chosen. */
            stopped: z.boolean(),
            /** A report is of a picture they had before this one: the reports stand when a picture is changed. */
            changed: z.boolean(),
            reports: z.number().int().positive(),
            reasons: gymPostReasonCountsSchema,
            notes: z.array(z.string()).max(GYM_POST_REPORT_NOTES_SHOWN),
            reportsMark: gymPostReportsMarkSchema,
            firstReportedAt: z.iso.datetime({ offset: true }),
            lastReportedAt: z.iso.datetime({ offset: true }),
          })
          .strict(),
      )
      .max(GYM_POST_REPORTS_SHOWN),
    total: z.number().int().nonnegative(),
  })
  .strict();
export type ReportedPersonPicturesResponse = z.infer<typeof reportedPersonPicturesResponseSchema>;

/** Keep answers a picture's reports only while they are exactly the ones the staff were shown. */
export const keepPersonPictureRequestSchema = z.object({ reportsMark: gymPostReportsMarkSchema }).strict();
export const keptPersonPictureResponseSchema = z.object({ kept: z.literal(true) }).strict();

/** One of the business's people, for its staff: their picture's id, or null. `asked`: the check refused it and these staff
 *  have not allowed it (44e), so it is covered until one of them chooses to look. `stopped`: these staff have stopped the
 *  person posting, so their initials show here whatever is chosen. */
export const staffPersonPictureResponseSchema = z.object({ pictureId: z.uuid().nullable(), asked: z.boolean(), stopped: z.boolean() }).strict();

/** A photo sent is not kept: the person's own was removed or changed since this one was first sent. Sent again under the same
 *  key it is refused again where it had been kept before, so whoever still wants it sends it as a new one. */
export const PICTURE_CHANGED = "picture_changed";

export const PERSON_PICTURE_WORDS = {
  not_found: "This photo has been removed.",
  under_18: "You can add a photo once you're 18.",
  needs_date_of_birth: "Add your date of birth in Settings, then add a photo.",
  too_big: "This photo is too large. Choose a smaller one.",
  own_report: "This is your own photo. You can remove it instead.",
  reports_changed: "The reports on this photo have changed. Read them again, then choose.",
  changed_meanwhile: "Your photo was changed or removed while this one was being added. Try again if you still want it.",
  hidden: {
    checking: (gymName: string): string => `Your photo is hidden from other members while the staff at ${gymName} check it.`,
    stopped: (gymName: string): string => `The staff at ${gymName} have stopped you posting, so your photo isn't shown here.`,
  },
} as const;
