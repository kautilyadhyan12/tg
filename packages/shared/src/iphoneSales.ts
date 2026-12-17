// WHAT THE IPHONE APP DOES NOT SELL (ROADMAP Stage 5 item 41l-ii; Kd, 2026-12-16, `rulings/2026-12-16-41l.md` and
// `rulings/2026-12-16-41l-ii.md`). Apple's App Store Review Guideline 3.1.3(d): "One-to-few and one-to-many real-time
// services must use in-app purchase." A live online class is such a service, and what a business sells its members is
// paid through Square. So on an iPhone, at a business outside the United States, a membership or pack that can book an
// online class on the business's timetable is not bought, nor its bills paid, in the app; everything else is, as
// on Android. For the United States storefront Apple's ban on "buttons, external links, or other calls to action" to other
// ways of paying "does not apply", so nothing changes at a business there (the business's country stands for the member's
// App Store country: a business's members nearly all have its country's).
//
// The server reads which class types have an online class on the timetable and what each membership type covers; this
// rule says which lines those make. It is the booking rule's own (`pickCover`): a gym-floor membership books only the
// open-gym class types, any other the classes its type includes.
import { z } from "zod";
import type { MembershipAccess } from "./memberships.js";

/** `iphone=true`: an iPhone asks, so what Apple's rule keeps out of the app is marked (`notOnIphone`); the answer is
 *  otherwise as it was, so a phone built before reads it unchanged. My membership, the cancel box, the card and Buy. */
export const iphoneQuerySchema = z.object({ iphone: z.enum(["true", "false"]).optional() }).strict();

/** The one country whose App Store lets the app sell, through Square, what books an online class. */
export const IPHONE_SELLS_ONLINE_CLASSES_IN = "US";

/** Apple's rule keeps online classes' memberships and packs out of the iPhone app at a business in this country. A
 *  business with no country is read as outside the United States, so nothing is sold that Apple may refuse. */
export function iphoneKeepsOnlineOut(country: string | null): boolean {
  return country !== IPHONE_SELLS_ONLINE_CLASSES_IN;
}

/** A class type with at least one online class on the timetable: a class not yet ended, or a time slot still running. */
export interface OnlineClassType {
  id: string;
  /** An open-gym class type, the only kind a gym-floor membership books. */
  openGym: boolean;
}

/** What a membership type lets its holder book, as the booking rule reads it. */
export interface ClassCover {
  access: MembershipAccess;
  /** The type includes every class type. */
  coversAllClasses: boolean;
  /** The class types it names, where it does not include them all. */
  classTypeIds: readonly string[];
}

/** Can a membership of this type book one of these online class types? */
export function booksAnOnlineClass(cover: ClassCover, online: readonly OnlineClassType[]): boolean {
  return online.some((type) => (cover.access === "gym_only" ? type.openGym : cover.coversAllClasses || cover.classTypeIds.includes(type.id)));
}
