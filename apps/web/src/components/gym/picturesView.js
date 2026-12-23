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

export const photoPersonName = (name) => name ?? 'A member';

/** What staff read on a hidden photo, or null. */
export function hiddenPhotoNote(item, words) {
  return item.hidden ? `Hidden from your ${words.people}: ${GYM_POST_REPORTS_TO_HIDE} or more people reported it. Keep photo shows it to them again.` : null;
}

export const keptPhotoNote = (item, words) => (item.hidden ? `Kept. Your ${words.people} can see the photo again, and it has left this list.` : 'Kept. The photo goes on showing and has left this list.');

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
