// Your page in the console (ROADMAP 20c-iv-a; Q3): what staff typed, whether it changed, and the request that saves it.
// Everything on Your page waits for Save.
import {
  GYM_FACILITIES,
  GYM_FACILITY_WORDS,
  GYM_PAGE_PARTS,
  GYM_PAGE_MAX_OWN_FACILITIES,
  GYM_PAGE_MAX_OWN_FACILITY_CHARS,
  GYM_PAGE_MAX_PHOTOS,
  typedFacility,
} from '@app/shared';
import { lookOf, pageParts } from '../gymPageLooks';

export const FACILITY_CHOICES = GYM_FACILITIES.map((key) => ({ key, label: GYM_FACILITY_WORDS[key] }));

export function pageDraft(page) {
  return {
    shown: page?.shown === true,
    about: page?.about ?? '',
    facilities: [...(page?.facilities ?? [])],
    ownFacilities: [...(page?.ownFacilities ?? [])],
    // A photo the page has is `{ key: its id, id }`; one added here and not yet saved
    // is `{ key, id: null, base64, preview }` (20c-iv-b).
    photos: (page?.photos ?? []).map((photo) => ({ key: photo.id, id: photo.id })),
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

/** Your page's first steps start from the page as it is, switched on, with every live membership ticked when none is:
 *  what a business setting its page up for the first time wants, and changes in the steps if not (Q3). */
export function setupDraft(page) {
  const draft = pageDraft(page);
  const memberships = draft.memberships.length > 0 ? draft.memberships : (page?.memberships ?? []).map((m) => m.typeId);
  return { ...draft, shown: true, memberships };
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

// ── PHOTOS (20c-iv-b) ─────────────────────────────────────────────────────────

/** Adds photos the browser has shrunk, up to the page's ten. `{ draft, left }`: how
 *  many did not fit. */
export function addPhotos(draft, prepared) {
  const room = Math.max(0, GYM_PAGE_MAX_PHOTOS - draft.photos.length);
  const taken = prepared
    .slice(0, room)
    .map((photo) => ({ key: photo.key, id: null, uploadKey: photo.uploadKey, base64: photo.base64, preview: photo.preview }));
  return { draft: { ...draft, photos: [...draft.photos, ...taken] }, left: prepared.length - taken.length };
}

export function removePhoto(draft, key) {
  return { ...draft, photos: draft.photos.filter((photo) => photo.key !== key) };
}

/** The photo made the page's main one: first in the list. */
export function makeMainPhoto(draft, key) {
  const photo = draft.photos.find((p) => p.key === key);
  return photo === undefined ? draft : { ...draft, photos: [photo, ...draft.photos.filter((p) => p.key !== key)] };
}

/** What Save sends for the photos, in this order: the removals first (so ten on the page
 *  can be swapped for others), then the new ones, then the order, when the page's own
 *  order after the adds (kept ones as they were, new ones at the end) is not the draft's. */
export function photoPlan(draft, page) {
  const keep = new Set(draft.photos.filter((p) => p.id !== null).map((p) => p.id));
  const remove = (page?.photos ?? []).map((p) => p.id).filter((id) => !keep.has(id));
  const add = draft.photos.filter((p) => p.id === null);
  const kept = (page?.photos ?? []).map((p) => p.id).filter((id) => keep.has(id));
  const serverOrder = [...kept, ...add.map((p) => p.key)];
  const wanted = draft.photos.map((p) => p.key);
  return { remove, add, reorder: serverOrder.join() !== wanted.join() };
}

/** After a Save that stopped part way: the new photos the server does not have yet. One
 *  it kept whose reply was lost is known by its upload key, so it is not listed twice. */
export function unsentPhotos(draft, serverPage) {
  const kept = new Set((serverPage?.photos ?? []).map((p) => p.uploadKey));
  return draft.photos.filter((p) => p.id === null && !kept.has(p.uploadKey));
}

/** The draft's order, with each new photo's key replaced by the id the server gave it. */
export function orderedIds(draft, idsByKey) {
  return draft.photos.map((p) => p.id ?? idsByKey[p.key]);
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

export function pageRequest(draft, page = null) {
  const body = {
    shown: draft.shown,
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
  return draft.photos.map((p) => p.key).join() !== (page?.photos ?? []).map((p) => p.id).join();
}

export function pageChanged(draft, page) {
  return fieldsChanged(draft, page) || photosChanged(draft, page) || logoChanged(draft, page);
}
