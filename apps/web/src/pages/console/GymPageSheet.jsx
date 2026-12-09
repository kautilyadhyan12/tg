import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, ImagePlus, Loader2, Plus, Star, Trash2, Undo2 } from 'lucide-react';
import { GYM_PAGE_MAX_ABOUT_CHARS, GYM_PAGE_MAX_OWN_FACILITY_CHARS, GYM_PAGE_MAX_PHOTOS } from '@app/shared';
import { orgService, errorStatus, errorText, gymLogoUrl, gymPhotoUrl } from '../../api/orgsApi';
import PhotoViewer from '../../components/common/PhotoViewer';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import PlaceLink from '../../components/console/PlaceLink';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import { PUBLIC_PAGE_BACKGROUND, PUBLIC_PAGE_INK, embedCode, gymPageUrl } from '../gymPublicView';
import { pickProblem, preparePagePhoto } from './gymPagePhotos';
import { logoProblem, prepareLogo, smallLogoLine } from './gymPageLogo';
import GymPagePreview, { ColourPicker, LookPicker } from './GymPageLook';
import {
  FACILITY_CHOICES,
  addFacility,
  addPhotos,
  chooseLogo,
  fieldsChanged,
  keepSavedLogo,
  keptLogo,
  logoPlan,
  liveMemberships,
  lookChanged,
  makeMainPhoto,
  orderedIds,
  pageChanged,
  pageDraft,
  pageRequest,
  photoPlan,
  photosChanged,
  removeLogo,
  removeOwnFacility,
  removePhoto,
  toggleFacility,
  toggleMembership,
  unsentPhotos,
} from './gymPageView';

// The gym's own page (ROADMAP 20c-iv-a; spec Part 3 §16.3), opened from Leads: switch it
// on, write "About us", tick the facilities, and copy the link or the code for the
// gym's own website. Anybody with the link sees the page and its form; a person who
// sends the form is added to Leads. The owner ticks the memberships it shows, each with Join (Q1). Only the owner changes it (the server's
// `org.manage`); other staff who keep leads see it and copy the link. A gym adds its own
// facilities to the same tick list, and its logo (Q2), and picks the page's look and colour, seen in a preview before
// Save (Q3). One Save for everything in the panel, pinned at its foot: the console's panel from the right (the board
// GymPage; spec Part 3 §17.11).

function Tick({ checked, label, hint = null, disabled, onChange }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex items-start gap-3 min-h-11 text-left disabled:opacity-60"
    >
      <span className={checked ? 'c-check c-check-on mt-px' : 'c-check mt-px'}>
        {checked ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="c-s15 c-w5 c-t1">{label}</span>
        {hint !== null ? <span className="c-hint">{hint}</span> : null}
      </span>
    </button>
  );
}

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard permission: the text is on screen to copy by hand.
    }
  };
  return (
    <button type="button" onClick={copy} className="c-btn c-btn-sm c-btn-s">
      {copied ? <Check aria-hidden="true" className="w-4 h-4" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export default function GymPageSheet({ gymId, gym, words, readOnly, onClose }) {
  const [page, setPage] = useState(null);
  const [draft, setDraft] = useState(pageDraft(null));
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  /** What is typed in "Add a facility", and why it could not be added. */
  const [typedOwn, setTypedOwn] = useState('');
  const [ownProblem, setOwnProblem] = useState(null);
  /** Photos being made ready, and why some could not be added. */
  const [preparing, setPreparing] = useState(false);
  const [photoProblem, setPhotoProblem] = useState(null);
  const pickerRef = useRef(null);
  /** A logo being made ready, why a picked one could not be used, and the saved one's size once it has loaded (Q2). */
  const [preparingLogo, setPreparingLogo] = useState(false);
  const [logoNote, setLogoNote] = useState(null);
  const [loadedLogo, setLoadedLogo] = useState(null);
  const logoPickerRef = useRef(null);
  /** The photo open full size, by its place in the list, or null; and whether the logo is open full size. */
  const [viewing, setViewing] = useState(null);
  const [viewingLogo, setViewingLogo] = useState(false);
  /** Whether the page's preview is open (Q3). */
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    let gone = false;
    orgService.getGymPage(gymId).then(
      (res) => {
        if (gone) return;
        setPage(res.data.page);
        setDraft(pageDraft(res.data.page));
      },
      (err) => {
        if (!gone) setLoadError(errorText(err, `We couldn't load your ${words.it} page.`));
      },
    );
    return () => {
      gone = true;
    };
  }, [gymId, words.it]);

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const mayChange = page?.mayChange === true && !readOnly;
  const off = busy || preparing || preparingLogo || !mayChange;
  const changed = page !== null && pageChanged(draft, page);
  const link = page === null ? '' : gymPageUrl(origin, page.slug);
  const code = page === null ? '' : embedCode(origin, page.slug, gym?.name ?? '');
  const title = `Your ${words.it} page`;
  /** Each photo in the draft as the viewer and the tiles show it: a saved one from the
   *  server, a new one from the device until Save. */
  const shownPhotos = draft.photos.map((photo, i) => ({
    key: photo.key,
    src: photo.id === null ? photo.preview : gymPhotoUrl({ gymId, photoId: photo.id }),
    alt: `Photo ${i + 1} of ${draft.photos.length}`,
  }));

  const edit = (next) => {
    setDone(null);
    setError(null);
    setDraft(next);
  };

  /** The logo as the panel shows it: the saved one from the server, a new one from the device until Save. */
  const logoSrc = draft.logo === null ? null : draft.logo.id === null ? draft.logo.preview : gymLogoUrl({ gymId, logoId: draft.logo.id });
  const logoSize = draft.logo === null ? null : draft.logo.id === null ? draft.logo : loadedLogo?.src === logoSrc ? loadedLogo : null;
  const smallLogo = smallLogoLine(logoSize);
  /** What Save will do to the logo: `set` a new one, `remove` the saved one, or nothing. */
  const logoStepNow = page === null ? null : logoPlan(draft, page);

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

  /** Save: the words and ticks, then the photos removed, added and ordered. A photo
   *  refused part way leaves the page as the server has it, with the photos not yet
   *  sent still in the panel to try again. */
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
        // The page could not be read again: the panel stays as it was, and Save tries all of it.
      }
    } finally {
      setBusy(false);
    }
  };

  const foot = (
    <>
      {error !== null ? (
        <p className="c-s14 c-w5 w-full order-first" role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      ) : null}
      {done !== null ? (
        <p className="c-s14 c-w5 w-full order-first" role="status" style={{ color: 'var(--good)' }}>
          {done}
        </p>
      ) : null}
      {page !== null && page.mayChange && changed ? (
        <button type="button" onClick={() => edit(pageDraft(page))} disabled={busy || preparing} className="c-btn c-btn-s c-btn-lg">
          Cancel
        </button>
      ) : null}
    </>
  );

  return (
    <SidePanel
      title={title}
      sub="A page anyone can open from your link. People who send its form are added to your leads."
      ask={{ question: 'Your changes to your page are not saved.', confirm: 'Discard changes', cancel: 'Keep editing' }}
      unsaved={changed}
      saveLabel={page !== null && page.mayChange ? 'Save' : null}
      onSave={() => void save()}
      saveDisabled={off || !changed}
      busy={busy}
      foot={foot}
      onClose={onClose}
      testId="gym-page-panel"
    >
          {loadError !== null ? <p className="c-s15 c-t2">{loadError}</p> : null}
          {page === null && loadError === null ? (
            <p className="c-s14 c-t2 flex items-center gap-2">
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
            </p>
          ) : null}

          {page !== null ? (
            <>
              {!page.mayChange ? <p className="c-s14 c-t2">Only the owner can change this page. You can copy its link.</p> : null}

              <Tick
                checked={draft.shown}
                label="Show my page"
                hint={draft.shown ? 'Anyone with the link can see it and send you a message.' : 'While it is off, the link shows "This page isn\'t available."'}
                disabled={off}
                onChange={(shown) => edit({ ...draft, shown })}
              />

              <div className="c-field">
                <span className="c-label">Link to your page</span>
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Link to your page" readOnly value={link} className="c-input flex-grow min-w-0" onFocus={(e) => e.target.select()} />
                  <CopyButton text={link} label="Copy link" />
                  {page.shown ? (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="c-btn c-btn-sm c-btn-s">
                      <ExternalLink aria-hidden="true" className="w-4 h-4" /> Open
                    </a>
                  ) : null}
                </div>
                <span className="c-hint">Put it in your Instagram bio, a WhatsApp message or on your website.</span>
              </div>

              <div className="c-field">
                <span className="c-label">Look</span>
                <span className="c-hint">How your page looks to visitors. Press Preview my page to see it before you save.</span>
                <LookPicker value={draft.look} colour={draft.colour} disabled={off} onChange={(look) => edit({ ...draft, look })} />
                <span className="c-label pt-2">Colour</span>
                <span className="c-hint">Used for your buttons and highlights.</span>
                <ColourPicker value={draft.colour} look={draft.look} disabled={off} onChange={(colour) => edit({ ...draft, colour })} />
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button type="button" onClick={() => setPreviewing(true)} className="c-btn c-btn-sm c-btn-s">
                    <Eye aria-hidden="true" className="w-4 h-4" /> Preview my page
                  </button>
                  {lookChanged(draft, page) ? <span className="c-tag c-tag-plain">Not saved</span> : null}
                </div>
              </div>

              <div className="c-field">
                <span className="c-label">Logo</span>
                <span className="c-hint">
                  Shown in the bar at the top of your page, in place of your name. A PNG with a see-through background looks best.
                  {logoSrc !== null ? ' Select your logo to see it full size.' : ''}
                </span>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {/* On the page's own background, so the owner sees it as visitors will: whole, never cropped or enlarged. */}
                  <div
                    className="flex items-center justify-center rounded-lg px-4 py-4"
                    style={{ background: PUBLIC_PAGE_BACKGROUND, minHeight: 112, minWidth: 160, maxWidth: '100%' }}
                  >
                    {logoSrc !== null ? (
                      <button type="button" onClick={() => setViewingLogo(true)} aria-label="Open your logo full size" className="block rounded-md">
                        <img
                          src={logoSrc}
                          alt={`${gym?.name ?? 'Your'} logo`}
                          className="w-auto h-auto object-contain"
                          style={{ maxHeight: 80, maxWidth: 'min(100%, 320px)' }}
                          onLoad={(e) => setLoadedLogo({ src: logoSrc, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
                        />
                      </button>
                    ) : (
                      <span className="text-2xl font-bold" style={{ color: PUBLIC_PAGE_INK }}>
                        {gym?.name ?? ''}
                      </span>
                    )}
                  </div>
                  {logoStepNow !== null ? <span className="c-tag c-tag-plain">Not saved</span> : null}
                </div>
                {logoSrc === null ? (
                  <span className="c-s14 c-t2">
                    {logoStepNow === 'remove' ? 'Your logo will be removed when you save. Your page will then show your name.' : 'No logo yet. Your page shows your name.'}
                  </span>
                ) : null}
                {mayChange ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      ref={logoPickerRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      hidden
                      aria-label="Choose a logo"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void pickLogo(file);
                      }}
                    />
                    <button type="button" onClick={() => logoPickerRef.current?.click()} disabled={off} className="c-btn c-btn-sm c-btn-s">
                      {preparingLogo ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
                      {preparingLogo ? 'Getting your logo ready…' : draft.logo === null ? 'Choose logo' : 'Change logo'}
                    </button>
                    {/* A new logo chosen over the saved one: going back to the saved one is its own button, never Remove's. */}
                    {draft.logo !== null && draft.logo.id === null && page.logo ? (
                      <button type="button" disabled={off} onClick={() => edit(keepSavedLogo(draft, page))} className="c-btn c-btn-sm c-btn-s">
                        <Undo2 aria-hidden="true" className="w-4 h-4" /> Keep the saved logo
                      </button>
                    ) : null}
                    {draft.logo !== null ? (
                      <button type="button" disabled={off} onClick={() => edit(removeLogo(draft))} className="c-btn c-btn-sm c-btn-s">
                        <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove logo
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {smallLogo !== null ? <span className="c-hint">{smallLogo}</span> : null}
                {logoNote !== null ? (
                  <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
                    {logoNote}
                  </span>
                ) : null}
              </div>

              <label className="c-field">
                <span className="c-label">About us</span>
                <textarea
                  aria-label="About us"
                  rows={5}
                  maxLength={GYM_PAGE_MAX_ABOUT_CHARS}
                  value={draft.about}
                  disabled={off}
                  onChange={(e) => edit({ ...draft, about: e.target.value })}
                  placeholder="What your members like about you: the space, the coaches, the classes."
                  className="c-area"
                />
                <span className="c-hint">
                  {draft.about.length.toLocaleString('en')} of {GYM_PAGE_MAX_ABOUT_CHARS.toLocaleString('en')} characters
                </span>
              </label>

              <div className="c-field">
                <span className="c-label">Photos</span>
                <span className="c-hint">
                  Show people your gym: the floor, the equipment, the changing rooms. The main photo is the big one at the top of your page. Tap a
                  photo to see it full size.
                </span>
                {draft.photos.length > 0 ? (
                  <ul className="grid grid-cols-2 gap-3 pt-1" aria-label="Photos">
                    {draft.photos.map((photo, index) => {
                      const label = `Photo ${index + 1} of ${draft.photos.length}`;
                      return (
                        <li key={photo.key} className="flex flex-col gap-1.5">
                          {/* The whole photo, never cropped; a tap opens it full size. */}
                          <button
                            type="button"
                            onClick={() => setViewing(index)}
                            aria-label={`Open photo ${index + 1} full size`}
                            className="relative block w-full rounded-lg overflow-hidden"
                            style={{ aspectRatio: '4 / 3', background: 'var(--raise)' }}
                          >
                            <img
                              src={shownPhotos[index].src}
                              alt={index === 0 ? `${label}, the main photo` : label}
                              loading="lazy"
                              className="absolute inset-0 w-full h-full object-contain"
                            />
                            {index === 0 ? <span className="c-tag c-tag-soft absolute left-2 top-2">Main photo</span> : null}
                            {photo.id === null ? <span className="c-tag c-tag-plain absolute right-2 top-2">Not saved</span> : null}
                          </button>
                          {mayChange ? (
                            <div className="flex flex-col items-start gap-1.5">
                              {/* Every tile two rows, so the grid stays even: the main photo says so where the others have the button. */}
                              {index > 0 ? (
                                <button type="button" disabled={off} onClick={() => edit(makeMainPhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Make photo ${index + 1} the main photo`}>
                                  <Star aria-hidden="true" className="w-4 h-4" /> Make main photo
                                </button>
                              ) : (
                                <span className="c-s14 c-t2 flex items-center gap-1.5 h-8">
                                  <Star aria-hidden="true" className="w-4 h-4" /> The main photo
                                </span>
                              )}
                              <button type="button" disabled={off} onClick={() => edit(removePhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Remove photo ${index + 1}`}>
                                <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove
                              </button>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="c-s14 c-t2">No photos yet.</p>
                )}
                {mayChange ? (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <input
                      ref={pickerRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                      multiple
                      hidden
                      aria-label="Choose photos"
                      onChange={(e) => {
                        const files = [...(e.target.files ?? [])];
                        e.target.value = '';
                        if (files.length > 0) void pickPhotos(files);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => pickerRef.current?.click()}
                      disabled={off || preparing || draft.photos.length >= GYM_PAGE_MAX_PHOTOS}
                      className="c-btn c-btn-sm c-btn-s"
                    >
                      {preparing ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
                      {preparing ? 'Getting photos ready…' : 'Add photos'}
                    </button>
                    <span className="c-hint">
                      {draft.photos.length} of {GYM_PAGE_MAX_PHOTOS} photos
                    </span>
                  </div>
                ) : null}
                {photoProblem !== null ? (
                  <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
                    {photoProblem}
                  </span>
                ) : null}
              </div>

              <div className="c-field">
                <span className="c-label">Memberships</span>
                <span className="c-hint">
                  Ticked ones show on your page, each with a button to join or book a trial. People who press it are added to your leads. They
                  pay when they visit.
                </span>
                {(page.memberships ?? []).length > 0 ? (
                  <div className="flex flex-col" role="group" aria-label="Memberships">
                    {page.memberships.map((m) => (
                      <Tick
                        key={m.typeId}
                        checked={draft.memberships.includes(m.typeId)}
                        label={m.name}
                        hint={m.price}
                        disabled={off}
                        onChange={() => edit(toggleMembership(draft, m.typeId))}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="c-s14 c-t2">You have no memberships yet.</p>
                )}
                {(page.memberships ?? []).length === 0 && placeFor(gym?.slug, viewerPrivileges(gym), 'memberships') === null ? (
                  <p className="c-s14 c-t2">The owner can add them.</p>
                ) : (
                  <PlaceLink to={placeFor(gym?.slug, viewerPrivileges(gym), 'memberships')} guard={changed}>
                    {(page.memberships ?? []).length === 0 ? 'Add memberships' : 'Open Memberships'}
                  </PlaceLink>
                )}
              </div>

              <div className="c-field">
                <span className="c-label">Facilities</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4" role="group" aria-label="Facilities">
                  {FACILITY_CHOICES.map((choice) => (
                    <Tick
                      key={choice.key}
                      checked={draft.facilities.includes(choice.key)}
                      label={choice.label}
                      disabled={off}
                      onChange={() => edit(toggleFacility(draft, choice.key))}
                    />
                  ))}
                  {/* The gym's own: ticked while they are on the page; untick takes one off. */}
                  {draft.ownFacilities.map((name) => (
                    <Tick key={`own-${name}`} checked label={name} disabled={off} onChange={() => edit(removeOwnFacility(draft, name))} />
                  ))}
                </div>
                {mayChange ? (
                  <form
                    className="flex flex-wrap items-center gap-2 pt-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const added = addFacility(draft, typedOwn);
                      setOwnProblem(added.problem);
                      if (added.problem === null) {
                        edit(added.draft);
                        setTypedOwn('');
                      }
                    }}
                  >
                    <input
                      aria-label="Add a facility"
                      value={typedOwn}
                      maxLength={GYM_PAGE_MAX_OWN_FACILITY_CHARS}
                      disabled={off}
                      onChange={(e) => {
                        setTypedOwn(e.target.value);
                        setOwnProblem(null);
                      }}
                      placeholder="Add a facility, e.g. Boxing ring"
                      className="c-input flex-grow min-w-0"
                      style={{ width: 'auto' }}
                    />
                    <button type="submit" disabled={off || typedOwn.trim() === ''} className="c-btn c-btn-sm c-btn-s">
                      <Plus aria-hidden="true" className="w-4 h-4" /> Add
                    </button>
                  </form>
                ) : null}
                {ownProblem !== null ? (
                  <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
                    {ownProblem}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <p className="c-s14 c-t2">Your page also shows your opening hours, and on a day you close, that day's closure note.</p>
                {/* It leaves this panel, so it asks first while changes to the page are not saved. */}
                <PlaceLink to={placeFor(gym?.slug, viewerPrivileges(gym), 'openingHours')} guard={changed}>
                  Change opening hours
                </PlaceLink>
              </div>

              <div className="c-field pt-4 border-t" style={{ borderColor: 'var(--line)' }}>
                <span className="c-label">Show the form on your own website</span>
                <textarea aria-label="Code for your website" readOnly rows={4} value={code} className="c-area" onFocus={(e) => e.target.select()} style={{ fontFamily: 'monospace', fontSize: 14 }} />
                <div className="flex flex-wrap items-center gap-2">
                  <CopyButton text={code} label="Copy code" />
                </div>
                <span className="c-hint">
                  Paste it into your website where the form should appear. Website builders such as Wix, Squarespace and WordPress have an
                  &ldquo;Embed&rdquo; or &ldquo;HTML&rdquo; block for this. The form works only while your page is on.
                </span>
              </div>
            </>
          ) : null}
      {viewing !== null ? (
        <PhotoViewer photos={shownPhotos} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
      ) : null}
      {previewing && page !== null ? (
        <GymPagePreview
          gymId={gymId}
          gym={gym}
          draft={draft}
          page={page}
          photos={shownPhotos}
          logoSrc={logoSrc}
          changed={changed}
          mayChange={mayChange && !off}
          onChange={(part) => edit({ ...draft, ...part })}
          onClose={() => setPreviewing(false)}
        />
      ) : null}
      {viewingLogo && logoSrc !== null ? (
        <PhotoViewer
          photos={[{ key: 'logo', src: logoSrc, alt: `${gym?.name ?? 'Your'} logo`, caption: 'Your logo', backdrop: PUBLIC_PAGE_BACKGROUND }]}
          index={0}
          onIndex={() => undefined}
          onClose={() => setViewingLogo(false)}
        />
      ) : null}
    </SidePanel>
  );
}
