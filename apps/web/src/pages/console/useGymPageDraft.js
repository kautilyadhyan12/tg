import { useEffect, useReducer, useRef, useState } from 'react';
import { orgService, errorCode, errorStatus, errorText, gymLogoUrl, gymPhotoUrl } from '../../api/orgsApi';
import { pickProblem, preparePagePhoto } from './gymPagePhotos';
import { logoProblem, prepareLogo, smallLogoLine } from './gymPageLogo';
import { COACH_WORDS, GYM_PAGE_PHOTO_PLACE_WORDS, GYM_PAGE_SWITCHED_WORDS, SECTION_WORDS, coachOfSpot, isCoachSpot } from '@app/shared';
import { gymToday } from './hoursView';
import {
  answeredCoaches,
  addPhotos,
  arranged,
  chooseLogo,
  contactPatch,
  fieldsChanged,
  keptLogo,
  liveMemberships,
  logoPlan,
  pageChanged,
  pageDraft,
  pageRequest,
  newPhotoReplaces,
  photoPlan,
  rebaseCoaches,
  rebaseFields,
  rebaseSections,
  photosChanged,
  draftProblems,
  unsentPhotos,
} from './gymPageView';

// Your website's draft (ROADMAP 20c-iv-a, Q1 to Q3): the website as the server has it, what the owner changed, and the one
// Save (or Publish) that sends all of it. Everything waits for it; nothing a visitor sees changes before it.

/** A saved photo's size, or nothing for one not saved yet. */
const sizeOf = (saved) => (saved === undefined ? {} : { width: saved.width, height: saved.height });

/** What Save says once it is done: whether the website went live, went offline, or stayed as it was. Taken down by KWAZO
 *  (Q6), it is never said to be live: what is saved waits for it to be back. */
export function doneLine(was, now, takenDown = false) {
  if (takenDown) return 'Saved. Your website stays offline until KWAZO puts it back.';
  if (now && !was) return 'Published. Your website is live.';
  if (!now && was) return 'Your website is offline. Its link now shows that the page isn\u2019t available.';
  return now ? 'Saved. Your website is live.' : 'Saved. Your website is not published yet.';
}

/** The server's own refusal (`website_switched`), for what this window sends before the server's check, or without it. */
const switched = (live) =>
  Object.assign(new Error('website_switched'), {
    response: { status: 409, data: { error: 'website_switched', message: live ? GYM_PAGE_SWITCHED_WORDS.published : GYM_PAGE_SWITCHED_WORDS.offline } },
  });

/** `timezone` is the business's own, for the special offer's last day (Q9-b). `start(page)` is the draft the page opens with
 *  (the first steps' own, for a page never saved). */
export function useGymPageDraft(gymId, timezone = null, start = pageDraft) {
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  const [page, setPage] = useState(null);
  const [draft, setDraft] = useState(pageDraft(null));
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  /** Draws the page again: Save, finding a day has turned since it was last drawn, has the bar name the box to put right. */
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  /** Photos being made ready, and why some could not be added. */
  const [preparing, setPreparing] = useState(false);
  const [photoProblem, setPhotoProblem] = useState(null);
  /** The place the photos were last picked for: what is said of them is said there, where a box has two places. */
  const [pickedFor, setPickedFor] = useState(null);
  /** A logo being made ready, why a picked one could not be used, and the saved one's size once it has loaded (Q2). */
  const [preparingLogo, setPreparingLogo] = useState(false);
  const [logoNote, setLogoNote] = useState(null);
  const [loadedLogo, setLoadedLogo] = useState(null);

  useEffect(() => {
    let gone = false;
    orgService.getGymPage(gymId).then(
      (res) => {
        if (gone) return;
        setPage(res.data.page);
        setDraft(startRef.current(res.data.page));
      },
      (err) => {
        if (!gone) setLoadError(errorText(err, "We couldn't load your website. Please try again."));
      },
    );
    return () => {
      gone = true;
    };
  }, [gymId]);

  const changed = page !== null && pageChanged(draft, page);
  /** A link, detail or word that cannot be saved as typed, each said under its own box (Q9-a, Q9-b): Save waits until none is
   *  left. */
  const today = gymToday(timezone);
  const problems = page === null ? {} : draftProblems(draft, page, today);
  const blocked = Object.keys(problems).length > 0;
  const edit = (next) => {
    setDone(null);
    setError(null);
    setDraft(next);
  };

  /** Each photo in the draft as the page shows it, with its place: a saved one from the server, a new one from the device
   *  until Save. */
  const photos = draft.photos.map((photo) => {
    const same = draft.photos.filter((p) => p.place === photo.place);
    const where = GYM_PAGE_PHOTO_PLACE_WORDS[photo.place] ?? draft.sections.find((one) => one.id === photo.place)?.title ?? '';
    // A coach's one photo is called by their name (Q11).
    const coach = isCoachSpot(photo.place) ? (draft.coaches.find((c) => c.id === coachOfSpot(photo.place))?.name.trim() ?? '') : null;
    return {
      key: photo.key,
      place: photo.place,
      src: photo.id === null ? photo.preview : gymPhotoUrl({ gymId, photoId: photo.id }),
      // A saved one's size, so its frame has its shape before it loads; a new one's is read as it loads.
      ...sizeOf(page?.photos.find((p) => p.id === photo.id)),
      alt: coach !== null ? coach : photo.place === 'main' ? where : `${where}, photo ${same.indexOf(photo) + 1} of ${same.length}`,
    };
  });
  /** The logo as the page shows it: the saved one from the server, a new one from the device until Save. */
  const logoSrc = draft.logo === null ? null : draft.logo.id === null ? draft.logo.preview : gymLogoUrl({ gymId, logoId: draft.logo.id });
  const logoSize = draft.logo === null ? null : draft.logo.id === null ? draft.logo : loadedLogo?.src === logoSrc ? loadedLogo : null;

  /** A logo picked from the device, trimmed and shrunk, put in the draft (it goes on Save). */
  const pickLogo = async (file) => {
    setLogoNote(null);
    if (file.type === 'image/svg+xml') {
      setLogoNote(logoProblem('unreadable', file.name));
      return;
    }
    setPreparingLogo(true);
    try {
      const prepared = await prepareLogo(file);
      if (draft.logo?.id === null) URL.revokeObjectURL?.(draft.logo.preview);
      edit(chooseLogo(draft, prepared));
    } catch (err) {
      setLogoNote(logoProblem(err.message, file.name));
    } finally {
      setPreparingLogo(false);
    }
  };

  /** Photos picked from the device for one place, shrunk and added to the draft (they go on Save). */
  const pickPhotos = async (files, place) => {
    setPhotoProblem(null);
    setPickedFor(place);
    setPreparing(true);
    const prepared = [];
    const unreadable = [];
    const tooBig = [];
    const paymentQr = [];
    for (const file of files) {
      try {
        prepared.push(await preparePagePhoto(file, globalThis, place));
      } catch (err) {
        (err.message === 'too_big' ? tooBig : err.message === 'payment_qr' ? paymentQr : unreadable).push(file.name);
      }
    }
    setPreparing(false);
    // A new big photo, or a coach's new photo (Q11), takes the old one's place; a part's photos are added to it.
    const one = place === 'main' || isCoachSpot(place);
    const base = one && prepared.length > 0 ? { ...draft, photos: draft.photos.filter((p) => p.place !== place) } : draft;
    const added = addPhotos(base, prepared, place);
    for (const unused of prepared.slice(prepared.length - added.left)) URL.revokeObjectURL?.(unused.preview);
    edit(added.draft);
    setPhotoProblem(pickProblem({ unreadable, tooBig, paymentQr, left: added.left, place, section: draft.sections.find((one) => one.id === place)?.title ?? null }));
  };

  /** Save: the words, ticks, look and parts, then the photos removed, moved, added and ordered, then the logo. A photo
   *  refused part way leaves the website as the server has it, with the photos not yet sent still in the draft to try
   *  again. `shown`: Publish (true) or Take offline (false) saves with the website switched so, and everything else in the
   *  draft with it. Take offline switches it off first, with the words; Publish switches it on last, after the photos and
   *  logo, so a step refused part way never leaves it live showing what the owner removed. */
  /** `agreed`: the coaches the business has just said agreed to be on the website, ticked in this Save. `from`: the draft
   *  saved, where it is not the one on screen (a suggestion nobody touched is left out of Save for later, 33f-ii). Answers with
   *  `ok`, whether the server has all of it; why not; and the draft as it now is. */
  const save = (shown = draft.shown, agreed = [], from = draft) => saveDraft({ ...answeredCoaches(from, page, agreed), shown });
  /** `draft` here is what is saved: the draft, switched as Save, Publish or Take offline asked. */
  const saveDraft = async (draft) => {
    if (busy || page === null) return { ok: false, error: null, draft };
    if (!pageChanged(draft, page)) {
      // Nothing new to send; the draft is what was asked to be kept, so a suggestion left out of it is not taken as theirs.
      setDraft(draft);
      return { ok: true, error: null, draft };
    }
    // Read on the business's day as it is now: an offer whose last day passed at midnight, after the page was last drawn,
    // holds Save, and the bar says which box (the page drawn again).
    if (Object.keys(draftProblems(draft, page, gymToday(timezone))).length > 0) {
      redraw();
      return { ok: false, error: null, draft };
    }
    setBusy(true);
    setError(null);
    let fresh = page;
    const idsByKey = {};
    try {
      // The address, phone or email changed here are Settings' own (Q9-a): saved first, through Settings' own save and its
      // own checks, so the website never shows a detail Settings refused.
      const contact = contactPatch(draft, page);
      // The server refuses the words of a Save that did not ask to publish or take offline, where that was done since this
      // window read the page. A detail, a photo or a logo goes by routes of its own, so the page is read first.
      if (draft.shown === page.shown && (contact !== null || !fieldsChanged(draft, page))) {
        const live = (await orgService.getGymPage(gymId)).data.page.shown;
        if (live !== page.shown) throw switched(live);
      }
      if (contact !== null) await orgService.updateOrg(gymId, contact);
      const plan = photoPlan(draft, page);
      const logoStep = logoPlan(draft, page);
      const onLast = draft.shown && !page.shown && (plan.remove.length > 0 || plan.move || plan.add.length > 0 || plan.reorder || logoStep !== null);
      const first = onLast ? { ...draft, shown: page.shown } : draft;
      if (fieldsChanged(first, page)) fresh = (await orgService.setGymPage(gymId, pageRequest(first, page))).data.page;
      for (const id of plan.remove) {
        try {
          await orgService.removeGymPagePhoto(gymId, id);
        } catch (err) {
          // Removed already, in another window: what Save wanted.
          if (errorStatus(err) !== 404) throw err;
        }
      }
      if (plan.move) await orgService.orderGymPagePhotos(gymId, plan.kept);
      for (const photo of plan.add) {
        idsByKey[photo.key] = (await orgService.addGymPagePhoto(gymId, photo.base64, photo.uploadKey, photo.place, photo.smallBase64 ?? null)).data.photo.id;
      }
      if (plan.reorder) await orgService.orderGymPagePhotos(gymId, arranged(draft, idsByKey));
      if (logoStep === 'remove') await orgService.removeGymPageLogo(gymId);
      if (logoStep === 'set') await orgService.setGymPageLogo(gymId, draft.logo.base64, draft.logo.smallBase64 ?? null);
      // The save's reply holds the photos and logo as they now are. The coaches went with the first save: the last takes them
      // as the server now has them, versions and all, so it sends none and is never refused as changed elsewhere (Q11).
      if (onLast) fresh = (await orgService.setGymPage(gymId, pageRequest({ ...draft, coaches: pageDraft(fresh).coaches }, fresh))).data.page;
      else if (photosChanged(draft, page) || logoStep !== null || contact !== null) fresh = (await orgService.getGymPage(gymId)).data.page;
      for (const photo of plan.add) URL.revokeObjectURL?.(photo.preview);
      if (logoStep === 'set') URL.revokeObjectURL?.(draft.logo.preview);
      setPage(fresh);
      setDraft(pageDraft(fresh));
      setDone(doneLine(page.shown, fresh.shown, Boolean(fresh.takenDownAt)));
      return { ok: true, error: null, draft: pageDraft(fresh) };
    } catch (err) {
      let why = errorText(err, "We couldn't save your website. Please try again.");
      let left = draft;
      try {
        fresh = (await orgService.getGymPage(gymId)).data.page;
        const unsent = unsentPhotos(draft, fresh);
        // Published or not stays as the page now has it, unless this Save asked to switch it; what was not changed here is the
        // page's as it now is, so pressing Save again never puts back what another window changed.
        const mine = rebaseFields(draft.shown === page.shown ? { ...draft, shown: fresh.shown } : draft, page, fresh);
        const kept = liveMemberships(fieldsChanged(mine, fresh) ? mine : pageDraft(fresh), fresh);
        setPage(fresh);
        // A detail Settings refused stays as typed, under its box, to be put right.
        const contact = contactPatch(draft, fresh) === null ? pageDraft(fresh).contact : draft.contact;
        // The sections and coaches merged with any change made in another window, so pressing Save again does only what this
        // one did.
        const merged = rebaseSections({ ...kept, contact, photos: [...pageDraft(fresh).photos, ...unsent], logo: keptLogo(draft, fresh) }, page, fresh);
        left = newPhotoReplaces(rebaseCoaches(merged, page, fresh));
      } catch {
        // The page could not be read again: the draft stays as it was, and Save tries all of it. A refusal over the sections
        // cannot say they now show the other window's changes: it says how to see them.
        if (errorCode(err) === 'sections_changed') why = SECTION_WORDS.changed_unread;
        if (errorCode(err) === 'coaches_changed') why = COACH_WORDS.changed_unread;
        if (errorCode(err) === 'website_switched') why = GYM_PAGE_SWITCHED_WORDS.unread;
      }
      setError(why);
      setDraft(left);
      return { ok: false, error: why, draft: left };
    } finally {
      setBusy(false);
    }
  };

  /** Cancel: the page as it is saved. */
  const cancel = () => {
    setLogoNote(null);
    setPhotoProblem(null);
    edit(pageDraft(page));
  };

  return {
    page,
    draft,
    loadError,
    error,
    done,
    busy,
    preparing,
    preparingLogo,
    photoProblem,
    pickedFor,
    logoNote,
    changed,
    problems,
    blocked,
    today,
    photos,
    logoSrc,
    smallLogo: smallLogoLine(logoSize),
    logoStep: page === null ? null : logoPlan(draft, page),
    edit,
    save,
    cancel,
    pickLogo,
    pickPhotos,
    setLoadedLogo,
  };
}
