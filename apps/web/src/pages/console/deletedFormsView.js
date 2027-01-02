// The words of Settings → Signed forms of deleted members (ROADMAP 18u-iii). `when` writes a day in
// the business's calendar.

import { say } from '../../utils/ownWords';

export const deletedFormsAbout = (gymName) =>
  say`When you delete a member for good, the waivers and membership agreements they signed at ${gymName} are kept here for six years, in case you need them for a claim. Only you can see them.`;

export const deletedFormsNotOwner = (gymName) => say`Only the owner of ${gymName} can see the signed forms of deleted members.`;

/** The side list's line: how many are kept, whatever is searched, in words a new business reads
 *  alone (Kd at V11-e's click-through asked what "None kept" meant). */
export function deletedFormsSummary(kept) {
  if (kept === null) return null;
  return kept === 0 ? 'No signed forms yet' : signedFormsKept(kept);
}

/** The line under the section's title once there are some; none before, where the list's own sentence says so. */
export const signedFormsKept = (kept) => `${kept.toLocaleString('en')} signed ${kept === 1 ? 'form' : 'forms'} kept`;

/** The side list's line for staff who are not the owner. */
export const DELETED_FORMS_NOT_OWNER_LINE = 'Only the owner can see these';

/** Whom the form is about: the member, never a parent who signed for them. A waiver deleted before
 *  its member's name was kept, and signed by a parent, has no name of its own to show. */
export function deletedFormPerson(form) {
  if (form.member !== null) return form.member;
  return form.signer === 'guardian' ? 'A child (name not kept)' : form.signedName;
}

export function deletedFormWhat(form) {
  if (form.kind === 'waiver') return 'Waiver';
  return form.agreementName === null ? 'Membership agreement' : `Membership agreement: ${form.agreementName}`;
}

export function deletedFormSignedLine(form, when) {
  const day = when(form.signedAt);
  const on = day === '' ? '' : ` on ${day}`;
  return form.signer === 'guardian' ? `Signed by ${form.signedName}, parent or guardian,${on}.` : `Signed${on}.`;
}

export function deletedFormKeptLine(form, when) {
  return `Deleted on ${when(form.deletedAt)}. Kept until ${when(form.keptUntil)}.`;
}

export function deletedFormsEmptyLine(searched) {
  return searched === ''
    ? say('No signed forms are kept. When you delete a member for good, the waiver and membership agreements they signed appear here.')
    : `No signed forms match “${searched}”.`;
}

export const deletedFormsShownLine = (shown, total) => (shown < total ? `Showing ${shown.toLocaleString('en')} of ${total.toLocaleString('en')}.` : null);

/** Who was at the front desk when it was signed there; null from the emailed link or when they have left. */
export function deletedFormDeskLine(signed) {
  if (signed.by === null || signed.via !== 'desk') return null;
  return `Signed at the front desk with ${signed.by}.`;
}
