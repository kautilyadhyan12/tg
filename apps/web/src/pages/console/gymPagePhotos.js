// A photo picked for the gym's page, made ready to send (ROADMAP 20c-iv-b): redrawn by
// the browser at most 2,000 px on its longest side as a JPEG, so a phone's 5 MB photo
// fits the page's 2 MB and its location tags stay on the phone. The server cleans every
// photo again whatever the browser did. The drawing takes its window, so a test can
// hand it a fake one.
import {
  GYM_PAGE_PHOTO_MAX_BYTES,
  GYM_PAGE_PHOTO_PLACE_WORDS,
  GYM_PAGE_PHOTO_SEND_SIDE,
  photosPerSpot,
  GYM_POST_PHOTO_MAX_BYTES,
  GYM_POST_PHOTO_SEND_SIDE,
} from '@app/shared';
import { shrinkPhoto } from '../../utils/shrinkPhoto';
import { bytesToBase64 } from './memberListView';

/** Tried in turn until the photo fits. */
const QUALITIES = [0.85, 0.7, 0.55];

let made = 0;

/** file → `{ key, uploadKey, base64, preview }`, or throws `unreadable` / `too_big`.
 *  `uploadKey` is sent with the photo: sent again after a lost reply, the server answers
 *  with the photo it already kept. */
export function preparePagePhoto(file, dom = globalThis) {
  return prepare(file, dom, GYM_PAGE_PHOTO_SEND_SIDE, GYM_PAGE_PHOTO_MAX_BYTES);
}

/** The same for a photo on a post, which is smaller: 1,600 px and 1 MB (ROADMAP 19b-iv). */
export function preparePostPhoto(file, dom = globalThis) {
  return prepare(file, dom, GYM_POST_PHOTO_SEND_SIDE, GYM_POST_PHOTO_MAX_BYTES);
}

async function prepare(file, dom, maxEdge, maxBytes) {
  for (const quality of QUALITIES) {
    let blob;
    try {
      blob = await shrinkPhoto(file, dom, { maxEdge, quality });
    } catch {
      throw new Error('unreadable');
    }
    if (blob.size <= maxBytes) {
      made += 1;
      return {
        key: `new-${made}`,
        uploadKey: dom.crypto.randomUUID(),
        base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())),
        preview: dom.URL.createObjectURL(blob),
      };
    }
  }
  throw new Error('too_big');
}

/** What staff read about photos that could not be added, by name. `section` is the title of the business's own section the
 *  photos were for (Q10). */
export function pickProblem({ unreadable, tooBig, left, place, section = null }) {
  const lines = [];
  if (unreadable.length > 0) {
    lines.push(`We couldn't open ${namesOf(unreadable)}. Choose a JPEG, PNG or WebP photo.`);
  }
  if (tooBig.length > 0) lines.push(`${namesOf(tooBig)} ${tooBig.length === 1 ? 'is' : 'are'} too large even made smaller. Choose a smaller photo.`);
  if (left > 0) lines.push(placeFullLine(place, left, section));
  return lines.length === 0 ? null : lines.join(' ');
}

/** Photos that did not fit their place: one at the top, three in a part or a section (Q3, Q10). */
function placeFullLine(place, left, section) {
  const were = left === 1 ? '1 photo was' : `${left} photos were`;
  if (place === 'main') return `The top of your website has one big photo, so ${were} not added.`;
  const where = GYM_PAGE_PHOTO_PLACE_WORDS[place] ?? (section !== null && section.trim() !== '' ? section.trim() : 'This section');
  return `${where} shows up to ${photosPerSpot(place)} photos, so ${were} not added.`;
}

function namesOf(names) {
  const shown = names.slice(0, 3).map((name) => `“${name}”`);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}
