// Your website in the console (ROADMAP 20c-iv-a; Q3): what the owner typed, whether it changed, and the requests that save
// it. Everything waits for Save or Publish.
import {
  GYM_FACILITIES,
  GYM_FACILITY_WORDS,
  GYM_PAGE_PARTS,
  GYM_PAGE_MAX_OWN_FACILITIES,
  GYM_PAGE_MAX_OWN_FACILITY_CHARS,
  GYM_PAGE_PHOTO_FOCUS_MIDDLE,
  GYM_PAGE_PHOTOS_PER_PLACE,
  typedFacility,
} from '@app/shared';
import { lookOf, pageParts } from '../gymPageLooks';
import { pageSuggestions } from './pageWords';

export const FACILITY_CHOICES = GYM_FACILITIES.map((key) => ({ key, label: GYM_FACILITY_WORDS[key] }));

export function pageDraft(page) {
  return {
    shown: page?.shown === true,
    headline: page?.headline ?? '',
    about: page?.about ?? '',
    facilities: [...(page?.facilities ?? [])],
    ownFacilities: [...(page?.ownFacilities ?? [])],
    // A photo the page has is `{ key: its id, id, place, focus }`; one added here and not yet saved
    // is `{ key, id: null, place, focus, uploadKey, base64, preview }` (20c-iv-b; its place and the point that always shows, Q3).
    photos: (page?.photos ?? []).map((photo) => ({ key: photo.id, id: photo.id, place: photo.place, focus: photo.focus ?? GYM_PAGE_PHOTO_FOCUS_MIDDLE })),
    // The price list's lines the page shows, by id (Q1).
    memberships: (page?.memberships ?? []).filter((m) => m.shown).map((m) => m.typeId),
    // The logo the page has is `{ id }`; one picked here and not yet saved is `{ id: null, base64, preview, width, height }` (Q2).
    logo: page?.logo ? { id: page.logo.id } : null,
    // The page's look and colour (Q3).
    ...lookOf(page),
    // The parts the page shows, in its order (Q3).
    parts: partsOf(page),
  };
}

/** The questions start from the website as it is, with every live membership ticked when none is, and the first headline
 *  and About us of the business's kind where it has none (Kd's own list, 2026-12-10): what a business building its website
 *  for the first time wants, and changes in the questions if not (Q3). It is published only when the owner presses Publish. */
export function setupDraft(page, gym) {
  const draft = pageDraft(page);
  const memberships = draft.memberships.length > 0 ? draft.memberships : (page?.memberships ?? []).map((m) => m.typeId);
  const ideas = pageSuggestions(gym);
  return {
    ...draft,
    memberships,
    headline: draft.headline !== '' ? draft.headline : (ideas.headlines[0] ?? ''),
    about: draft.about !== '' ? draft.about : (ideas.about[0] ?? ''),
  };
}

// ── THE PAGE'S PARTS (Q3) ─────────────────────────────────────────────────────

/** The page's parts in its order (`pageParts`, which the public page draws by). */
export const partsOf = pageParts;

export function partsChanged(draft, page) {
  return draft.parts.join() !== partsOf(page).join();
}

/** The part moved one place up (`by` -1) or down (1); at an end it stays. */
export function movePart(draft, part, by) {
  const at = draft.parts.indexOf(part);
  const to = at + by;
  if (at < 0 || to < 0 || to >= draft.parts.length) return draft;
  const parts = [...draft.parts];
  [parts[at], parts[to]] = [parts[to], parts[at]];
  return { ...draft, parts };
}

export function hidePart(draft, part) {
  return { ...draft, parts: draft.parts.filter((p) => p !== part) };
}

/** A hidden part put back where Add section stands: at the end of the page's parts, or just above Opening hours when they
 *  end the page, since the page draws them there beside Get in touch. */
export function showPart(draft, part) {
  if (draft.parts.includes(part) || !GYM_PAGE_PARTS.includes(part)) return draft;
  const parts = [...draft.parts];
  parts.splice(parts[parts.length - 1] === 'hours' ? parts.length - 1 : parts.length, 0, part);
  return { ...draft, parts };
}

export function hiddenParts(draft) {
  return GYM_PAGE_PARTS.filter((part) => !draft.parts.includes(part));
}

// ── THE LOOK AND COLOUR (Q3) ──────────────────────────────────────────────────

export function lookChanged(draft, page) {
  const saved = lookOf(page);
  return draft.look !== saved.look || draft.colour !== saved.colour;
}

/** The page as visitors would see it with the draft saved: what Your page draws. `hours` are the business's opening
 *  hours, or null while they load. */
export function previewPage(draft, page, gym, hours) {
  const ticked = new Set(draft.memberships);
  return {
    name: gym?.name ?? '',
    city: gym?.city ?? null,
    orgType: gym?.orgType ?? 'gym',
    headline: tidyHeadline(draft.headline),
    about: draft.about.trim(),
    facilities: inOrder(draft.facilities),
    ownFacilities: [...draft.ownFacilities],
    hours,
    // In the page's own order, as the server lists them.
    memberships: (page?.memberships ?? [])
      .filter((m) => ticked.has(m.typeId))
      .map((m) => ({ typeId: m.typeId, name: m.name, description: m.description, ask: m.ask, free: m.free, price: m.price, amount: m.amount, per: m.per, details: m.details })),
    look: draft.look,
    colour: draft.colour,
    parts: [...draft.parts],
    robotCheckKey: null,
  };
}

// ── THE LOGO (Q2) ─────────────────────────────────────────────────────────────

export function chooseLogo(draft, prepared) {
  return { ...draft, logo: { id: null, base64: prepared.base64, preview: prepared.preview, width: prepared.width, height: prepared.height } };
}

export function removeLogo(draft) {
  return { ...draft, logo: null };
}

/** A new logo chosen over the saved one, dropped: the saved one again, and nothing else in the draft changed. */
export function keepSavedLogo(draft, page) {
  return { ...draft, logo: pageDraft(page).logo };
}

/** What Save does about the logo: `set` a new one, `remove` the page's, or nothing. */
export function logoPlan(draft, page) {
  if (draft.logo !== null && draft.logo.id === null) return 'set';
  if (draft.logo === null && page?.logo) return 'remove';
  return null;
}

export function logoChanged(draft, page) {
  return logoPlan(draft, page) !== null;
}

/** After a refused save: a logo picked or removed here waits for the next Save; one left as it was is the server's now. */
export function keptLogo(draft, serverPage) {
  return draft.logo === null || draft.logo.id === null ? draft.logo : pageDraft(serverPage).logo;
}

// ── MEMBERSHIPS ON THE PAGE (Q1) ──────────────────────────────────────────────

export function toggleMembership(draft, typeId) {
  const on = draft.memberships.includes(typeId);
  return { ...draft, memberships: on ? draft.memberships.filter((id) => id !== typeId) : [...draft.memberships, typeId] };
}

export function membershipsChanged(draft, page) {
  const saved = pageDraft(page).memberships;
  return draft.memberships.length !== saved.length || draft.memberships.some((id) => !saved.includes(id));
}

/** After a refused save, the ticks kept only for lines the price list still has. */
export function liveMemberships(draft, page) {
  const live = new Set((page?.memberships ?? []).map((m) => m.typeId));
  return { ...draft, memberships: draft.memberships.filter((id) => live.has(id)) };
}

// ── PHOTOS (20c-iv-b; each in its place, Q3) ──────────────────────────────────

/** The draft's photos in one place, in the page's order. */
export const photosIn = (draft, place) => draft.photos.filter((photo) => photo.place === place);

/** Room left in a place: one at the top, three in a part (Kd, 2026-12-09: "2 3 photo for each section"). */
export const roomIn = (draft, place) => Math.max(0, (GYM_PAGE_PHOTOS_PER_PLACE[place] ?? 0) - photosIn(draft, place).length);

/** Adds photos the browser has shrunk to a place, up to its own count. `{ draft, left }`: how many did not fit. */
export function addPhotos(draft, prepared, place) {
  const taken = prepared
    .slice(0, roomIn(draft, place))
    .map((photo) => ({
      key: photo.key,
      id: null,
      place,
      focus: GYM_PAGE_PHOTO_FOCUS_MIDDLE,
      uploadKey: photo.uploadKey,
      base64: photo.base64,
      preview: photo.preview,
    }));
  return { draft: { ...draft, photos: [...draft.photos, ...taken] }, left: prepared.length - taken.length };
}

/** A point of a photo, as whole percentages across and down, held to the photo. */
export const tidyFocus = ({ x, y }) => ({
  x: Math.min(100, Math.max(0, Math.round(Number.isFinite(x) ? x : 50))),
  y: Math.min(100, Math.max(0, Math.round(Number.isFinite(y) ? y : 50))),
});

/** The point of a photo that always shows on the website, whatever the screen trims (Kd, 2026-12-10). */
export function setPhotoFocus(draft, key, focus) {
  const point = tidyFocus(focus);
  return { ...draft, photos: draft.photos.map((p) => (p.key === key ? { ...p, focus: point } : p)) };
}

const sameFocus = (a, b) => (a?.x ?? 50) === (b?.x ?? 50) && (a?.y ?? 50) === (b?.y ?? 50);

export function removePhoto(draft, key) {
  return { ...draft, photos: draft.photos.filter((photo) => photo.key !== key) };
}

/** A photo moved one place earlier (`by` -1) or later (1) among its own place's photos; at an end it stays. */
export function movePhoto(draft, key, by) {
  const photo = draft.photos.find((p) => p.key === key);
  if (photo === undefined) return draft;
  const same = photosIn(draft, photo.place);
  const other = same[same.indexOf(photo) + by];
  if (other === undefined) return draft;
  const photos = [...draft.photos];
  const a = photos.indexOf(photo);
  const b = photos.indexOf(other);
  [photos[a], photos[b]] = [photos[b], photos[a]];
  return { ...draft, photos };
}

/** A part's photo made the big one at the top: the one there before takes its place in that part, so no part has more
 *  than it shows. */
export function makeTopPhoto(draft, key) {
  const photo = draft.photos.find((p) => p.key === key);
  if (photo === undefined || photo.place === 'main') return draft;
  return {
    ...draft,
    photos: draft.photos.map((p) => (p.key === key ? { ...p, place: 'main' } : p.place === 'main' ? { ...p, place: photo.place } : p)),
  };
}

/** What Save sends for the photos, in this order: the removals first (so a full place can be swapped for others), the
 *  kept ones' new places when any moved (so the new ones fit where they go), then the new ones, then the order, when the
 *  page's own order after the adds (new ones at the end) is not the draft's. */
export function photoPlan(draft, page) {
  const saved = page?.photos ?? [];
  const kept = draft.photos.filter((p) => p.id !== null);
  const keptIds = new Set(kept.map((p) => p.id));
  const remove = saved.map((p) => p.id).filter((id) => !keptIds.has(id));
  const add = draft.photos.filter((p) => p.id === null);
  // A kept photo moved to another place, or given another point: the kept ones are sent again first.
  const move = kept.some((p) => {
    const was = saved.find((one) => one.id === p.id);
    return was?.place !== p.place || !sameFocus(was?.focus, p.focus);
  });
  const keptOrder = move ? kept.map((p) => p.id) : saved.map((p) => p.id).filter((id) => keptIds.has(id));
  const serverOrder = [...keptOrder, ...add.map((p) => p.key)];
  return { remove, move, kept: arranged({ photos: kept }, {}), add, reorder: serverOrder.join() !== draft.photos.map((p) => p.key).join() };
}

/** After a Save that stopped part way: the new photos the server does not have yet. One
 *  it kept whose reply was lost is known by its upload key, so it is not listed twice. */
export function unsentPhotos(draft, serverPage) {
  const kept = new Set((serverPage?.photos ?? []).map((p) => p.uploadKey));
  return draft.photos.filter((p) => p.id === null && !kept.has(p.uploadKey));
}

/** The draft's photos in order with their places and points, each new photo's key replaced by the id the server gave it. */
export function arranged(draft, idsByKey) {
  return draft.photos.map((p) => ({ id: p.id ?? idsByKey[p.key], place: p.place, focus: tidyFocus(p.focus ?? GYM_PAGE_PHOTO_FOCUS_MIDDLE) }));
}

/** The facilities in the list's own order, so a draft ticked in any order compares equal. */
const inOrder = (facilities) => GYM_FACILITIES.filter((key) => facilities.includes(key));

export function toggleFacility(draft, key) {
  const has = draft.facilities.includes(key);
  return { ...draft, facilities: inOrder(has ? draft.facilities.filter((f) => f !== key) : [...draft.facilities, key]) };
}

/** "Add a facility": the list's own tick when the words are the list's, else one of the
 *  gym's own, never twice. `{ draft, problem }`; `problem` is what to say instead. */
export function addFacility(draft, typed) {
  const read = typedFacility(typed);
  if (read === null) return { draft, problem: null };
  if (read.kind === 'listed') {
    const facilities = draft.facilities.includes(read.facility) ? draft.facilities : inOrder([...draft.facilities, read.facility]);
    return { draft: { ...draft, facilities }, problem: null };
  }
  if (draft.ownFacilities.some((name) => name.toLowerCase() === read.name.toLowerCase())) return { draft, problem: null };
  if (read.name.length > GYM_PAGE_MAX_OWN_FACILITY_CHARS) {
    return { draft, problem: `Keep it to ${GYM_PAGE_MAX_OWN_FACILITY_CHARS} characters.` };
  }
  if (draft.ownFacilities.length >= GYM_PAGE_MAX_OWN_FACILITIES) {
    return { draft, problem: `You can add up to ${GYM_PAGE_MAX_OWN_FACILITIES} of your own. Untick one to add another.` };
  }
  return { draft: { ...draft, ownFacilities: [...draft.ownFacilities, read.name] }, problem: null };
}

export function removeOwnFacility(draft, name) {
  return { ...draft, ownFacilities: draft.ownFacilities.filter((own) => own !== name) };
}

/** The headline as the server keeps it: one line, its spaces tidied. */
export const tidyHeadline = (typed) => typed.replace(/\s+/g, ' ').trim();

export function pageRequest(draft, page = null) {
  const body = {
    shown: draft.shown,
    headline: tidyHeadline(draft.headline),
    about: draft.about.trim(),
    facilities: inOrder(draft.facilities),
    ownFacilities: [...draft.ownFacilities],
  };
  // The memberships go only when their ticks changed: a line archived elsewhere never refuses a save of "About us".
  if (page !== null && membershipsChanged(draft, page)) body.shownMemberships = [...draft.memberships];
  // The look and colour, likewise only when changed (Q3): the server keeps them when they are left out.
  if (page !== null && lookChanged(draft, page)) {
    body.look = draft.look;
    body.colour = draft.colour;
  }
  // The parts and their order, likewise (Q3).
  if (page !== null && partsChanged(draft, page)) body.parts = [...draft.parts];
  return body;
}

/** Whether the page's words, ticks, look, parts or switch changed (what `setGymPage` saves). */
export function fieldsChanged(draft, page) {
  return (
    membershipsChanged(draft, page) ||
    lookChanged(draft, page) ||
    partsChanged(draft, page) ||
    JSON.stringify(pageRequest(draft)) !== JSON.stringify(pageRequest(pageDraft(page)))
  );
}

export function photosChanged(draft, page) {
  const at = (p) => `${p.key ?? p.id}:${p.place}:${p.focus?.x ?? 50},${p.focus?.y ?? 50}`;
  return draft.photos.map(at).join() !== (page?.photos ?? []).map(at).join();
}

export function pageChanged(draft, page) {
  return fieldsChanged(draft, page) || photosChanged(draft, page) || logoChanged(draft, page);
}
