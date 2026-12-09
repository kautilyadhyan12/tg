import { useEffect, useRef, useState } from 'react';
import { orgService, errorStatus, errorText, gymLogoUrl, gymPhotoUrl } from '../../api/orgsApi';
import { pickProblem, preparePagePhoto } from './gymPagePhotos';
import { logoProblem, prepareLogo, smallLogoLine } from './gymPageLogo';
import {
  addPhotos,
  chooseLogo,
  fieldsChanged,
  keptLogo,
  liveMemberships,
  logoPlan,
  orderedIds,
  pageChanged,
  pageDraft,
  pageRequest,
  photoPlan,
  photosChanged,
  unsentPhotos,
} from './gymPageView';

// Your page's draft (ROADMAP 20c-iv-a, Q1 to Q3): the page as the server has it, what the owner changed, and the one Save
// that sends all of it. Everything waits for Save; nothing a visitor sees changes before it.

/** `start(page)` is the draft the page opens with (the first steps' own, for a page never saved). */
export function useGymPageDraft(gymId, words, start = pageDraft) {
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  const [page, setPage] = useState(null);
  const [draft, setDraft] = useState(pageDraft(null));
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  /** Photos being made ready, and why some could not be added. */
  const [preparing, setPreparing] = useState(false);
  const [photoProblem, setPhotoProblem] = useState(null);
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
        if (!gone) setLoadError(errorText(err, `We couldn't load your ${words.it} page.`));
      },
    );
    return () => {
      gone = true;
    };
  }, [gymId, words.it]);

  const changed = page !== null && pageChanged(draft, page);
  const edit = (next) => {
    setDone(null);
    setError(null);
    setDraft(next);
  };

  /** Each photo in the draft as the page shows it: a saved one from the server, a new one from the device until Save. */
  const photos = draft.photos.map((photo, i) => ({
    key: photo.key,
    src: photo.id === null ? photo.preview : gymPhotoUrl({ gymId, photoId: photo.id }),
    alt: `Photo ${i + 1} of ${draft.photos.length}`,
  }));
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

  /** Photos picked from the device, shrunk and added to the draft (they go on Save). */
  const pickPhotos = async (files) => {
    setPhotoProblem(null);
    setPreparing(true);
    const prepared = [];
    const unreadable = [];
    const tooBig = [];
    for (const file of files) {
      try {
        prepared.push(await preparePagePhoto(file));
      } catch (err) {
        (err.message === 'too_big' ? tooBig : unreadable).push(file.name);
      }
    }
    setPreparing(false);
    const added = addPhotos(draft, prepared);
    for (const unused of prepared.slice(prepared.length - added.left)) URL.revokeObjectURL?.(unused.preview);
    edit(added.draft);
    setPhotoProblem(pickProblem({ unreadable, tooBig, left: added.left }));
  };

  /** Save: the words, ticks, look and parts, then the photos removed, added and ordered, then the logo. A photo refused
   *  part way leaves the page as the server has it, with the photos not yet sent still in the draft to try again. */
  const save = async () => {
    if (busy || !changed) return;
    setBusy(true);
    setError(null);
    let fresh = page;
    const idsByKey = {};
    try {
      if (fieldsChanged(draft, page)) fresh = (await orgService.setGymPage(gymId, pageRequest(draft, page))).data.page;
      const plan = photoPlan(draft, page);
      for (const id of plan.remove) {
        try {
          await orgService.removeGymPagePhoto(gymId, id);
        } catch (err) {
          // Removed already, in another window: what Save wanted.
          if (errorStatus(err) !== 404) throw err;
        }
      }
      for (const photo of plan.add) {
        idsByKey[photo.key] = (await orgService.addGymPagePhoto(gymId, photo.base64, photo.uploadKey)).data.photo.id;
      }
      if (plan.reorder) await orgService.orderGymPagePhotos(gymId, orderedIds(draft, idsByKey));
      const logoStep = logoPlan(draft, page);
      if (logoStep === 'remove') await orgService.removeGymPageLogo(gymId);
      if (logoStep === 'set') await orgService.setGymPageLogo(gymId, draft.logo.base64);
      if (photosChanged(draft, page) || logoStep !== null) fresh = (await orgService.getGymPage(gymId)).data.page;
      for (const photo of plan.add) URL.revokeObjectURL?.(photo.preview);
      if (logoStep === 'set') URL.revokeObjectURL?.(draft.logo.preview);
      setPage(fresh);
      setDraft(pageDraft(fresh));
      setDone(fresh.shown ? 'Saved. Your page is on.' : 'Saved. Your page is off.');
    } catch (err) {
      setError(errorText(err, "We couldn't save your page. Please try again."));
      try {
        fresh = (await orgService.getGymPage(gymId)).data.page;
        const unsent = unsentPhotos(draft, fresh);
        const kept = liveMemberships(fieldsChanged(draft, fresh) ? draft : pageDraft(fresh), fresh);
        setPage(fresh);
        setDraft({ ...kept, photos: [...pageDraft(fresh).photos, ...unsent], logo: keptLogo(draft, fresh) });
      } catch {
        // The page could not be read again: the draft stays as it was, and Save tries all of it.
      }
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
    logoNote,
    changed,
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
