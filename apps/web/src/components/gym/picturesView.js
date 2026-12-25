// PEOPLE'S OWN PHOTOS, AS THE STAFF READ THEM (ROADMAP Stage 5 item 44d): the words, pure, so tested alone.
import { GYM_POST_REPORTS_TO_HIDE } from '@app/shared';

const n = (count) => count.toLocaleString('en');

export function reportedPhotosTitle(total) {
  return total === 1 ? '1 reported photo to look at' : `${n(total)} reported photos to look at`;
}

/** Under the heading: what each button does, and when a photo is hidden. */
export function reportedPhotosHelp(words) {
  return `These are ${words.people}' own photos, shown beside their names. Remove a photo and it's gone everywhere in the app. Keep it and it goes on showing. A photo ${GYM_POST_REPORTS_TO_HIDE} people have reported is hidden from your ${words.people} until you choose. Your ${words.people} are never told who reported a photo, and neither are you.`;
}

export function reportedPhotosMore(reported) {
  const left = reported.total - reported.items.length;
  return left > 0 ? `Showing the ${n(reported.items.length)} that have waited longest. ${n(left)} more will show as you answer these.` : null;
}

// ── PHOTOS TO CHECK (44e): the check refused them, and their person asked the staff ──

export function askedPhotosTitle(total) {
  return total === 1 ? '1 photo to check' : `${n(total)} photos to check`;
}

/** Under the heading: why they are here, and who sees them meanwhile. */
export function askedPhotosHelp(words) {
  return `KWAZO checks the photos your ${words.people} add. These may show nudity, but the check can be wrong, so you've been asked to look. Your ${words.people} don't see a photo until you allow it.`;
}

/** On one of them. */
export const askedPhotoLine = (name) => `${name ?? 'This person'} asked you to check this`;

/** Beside the buttons until the photo has been looked at. */
export const LOOK_FIRST = 'Look at the photo before you allow it.';

/** Why a person's own photo that waits for the staff does not show here. */
export const askedPhotoHidden = (stopped, words) =>
  stopped ? `Your ${words.people} see their initials, because you've stopped them posting and commenting.` : `Hidden from your ${words.people} until you allow it.`;

/** What Allow did. */
export function allowedPhotoNote(answer, words, kind) {
  if (answer.hidden === null) return `Allowed. Your ${words.people} can see ${kind === 'post' ? 'the post' : 'the photo'} now.`;
  if (answer.hidden === 'stopped') return 'Allowed. Their initials still show here until you let them post and comment again.';
  return `Allowed, but your ${words.people} still can't see it: ${GYM_POST_REPORTS_TO_HIDE} or more people reported it. Answer the reports to show it.`;
}

/** The question before a person's own photo the check refused is taken away. */
export function removeAskedBox(name) {
  const whose = name === null ? "this person's" : `${name}'s`;
  return {
    title: `Remove ${whose} photo?`,
    line: `It's deleted, at any other place they belong to as well. They can add another. This can't be undone, and they aren't emailed.`,
    confirm: 'Remove photo',
    cancel: 'Cancel',
    done: 'Photo removed. Their initials show instead.',
  };
}

export const photoPersonName = (name) => name ?? 'A member';

/** What staff read on a hidden photo, or null. A business that can change nothing is told only why. Somebody stopped from
 *  posting shows initials whatever is chosen here. */
export function hiddenPhotoNote(item, words, readOnly = false) {
  if (!item.hidden) return null;
  const why = `Hidden from your ${words.people}: ${GYM_POST_REPORTS_TO_HIDE} or more people reported ${item.changed ? 'their photo' : 'it'}.`;
  if (readOnly || item.stopped) return why;
  return `${why} Keep photo shows it to them again.`;
}

/** Said where the photo is not, or not only, the one that was reported; null otherwise. */
export const changedPhotoNote = (item) => (item.changed ? 'They have changed their photo since it was first reported. A report may be about the one before.' : null);

/** What Keep did. */
export function keptPhotoNote(item, words) {
  if (item.stopped) return 'Kept. It has left this list. Their initials show here until you let them post and comment again.';
  return item.hidden ? `Kept. Your ${words.people} can see the photo again, and it has left this list.` : 'Kept. The photo goes on showing and has left this list.';
}

/** The question before a person's photo is taken away. */
export function removePhotoBox(name) {
  const whose = name === null ? "this person's" : `${name}'s`;
  return {
    title: `Remove ${whose} photo?`,
    line: `It disappears everywhere in the app, at any other place they belong to as well, and their initials show instead. They can add another. This can't be undone, and they aren't emailed.`,
    confirm: 'Remove photo',
    cancel: 'Keep photo',
    done: 'Photo removed. Their initials show instead.',
  };
}
