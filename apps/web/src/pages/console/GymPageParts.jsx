import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Crosshair, ExternalLink, ImagePlus, Loader2, Plus, Star, Trash2, Undo2 } from 'lucide-react';
import {
  GYM_PAGE_MAX_ABOUT_CHARS,
  GYM_PAGE_MAX_HEADLINE_CHARS,
  GYM_PAGE_MAX_OWN_FACILITY_CHARS,
  GYM_PAGE_PHOTO_PLACE_WORDS,
  GYM_PAGE_PHOTOS_PER_PLACE,
} from '@app/shared';
import PhotoViewer from '../../components/common/PhotoViewer';
import PlaceLink from '../../components/console/PlaceLink';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import { PUBLIC_PAGE_BACKGROUND, PUBLIC_PAGE_INK } from '../gymPublicView';
import {
  FACILITY_CHOICES,
  addFacility,
  keepSavedLogo,
  makeTopPhoto,
  movePhoto,
  photosIn,
  removeLogo,
  removeOwnFacility,
  removePhoto,
  roomIn,
  setPhotoFocus,
  toggleFacility,
  toggleMembership,
} from './gymPageView';

// What the owner changes on Your website, one part at a time (ROADMAP 20c-iv-a, Q1 to Q3): the same controls in the
// builder's questions and in the panel that opens when a part is pressed. `g` is the website's draft (`useGymPageDraft`);
// `off` holds every control while a Save is on its way or the person may not change it; `guard` asks before a link
// leaves changes not saved.

export function Tick({ checked, label, hint = null, disabled, onChange }) {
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

export function CopyButton({ text, label }) {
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

/** The website's link, to copy, and to open while it is live. */
export function LinkRow({ link, shown }) {
  return (
    <div className="c-field">
      <span className="c-label">Link to your website</span>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Link to your website" readOnly value={link} className="c-input flex-grow min-w-0" style={{ width: 'auto' }} onFocus={(e) => e.target.select()} />
        <CopyButton text={link} label="Copy link" />
        {shown ? (
          <a href={link} target="_blank" rel="noopener noreferrer" className="c-btn c-btn-sm c-btn-s">
            <ExternalLink aria-hidden="true" className="w-4 h-4" /> Open
          </a>
        ) : null}
      </div>
      <span className="c-hint">Put it in your Instagram bio, a WhatsApp message or your Google listing.</span>
    </div>
  );
}

export function LogoControls({ g, gym, off, mayChange }) {
  const pickerRef = useRef(null);
  const [viewing, setViewing] = useState(false);
  const { draft, page, logoSrc } = g;
  return (
    <div className="c-field">
      <span className="c-label">Logo</span>
      <span className="c-hint">
        Shown in the bar at the top of your website, in place of your name. A PNG with a see-through background looks best.
        {logoSrc !== null ? ' Select your logo to see it full size.' : ''}
      </span>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        {/* On the page's own background, so the owner sees it as visitors will: whole, never cropped or enlarged. */}
        <div className="flex items-center justify-center rounded-lg px-4 py-4" style={{ background: PUBLIC_PAGE_BACKGROUND, minHeight: 112, minWidth: 160, maxWidth: '100%' }}>
          {logoSrc !== null ? (
            <button type="button" onClick={() => setViewing(true)} aria-label="Open your logo full size" className="block rounded-md">
              <img
                src={logoSrc}
                alt={`${gym?.name ?? 'Your'} logo`}
                className="w-auto h-auto object-contain"
                style={{ maxHeight: 80, maxWidth: 'min(100%, 320px)' }}
                onLoad={(e) => g.setLoadedLogo({ src: logoSrc, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              />
            </button>
          ) : (
            <span className="text-2xl font-bold" style={{ color: PUBLIC_PAGE_INK }}>
              {gym?.name ?? ''}
            </span>
          )}
        </div>
        {g.logoStep !== null ? <span className="c-tag c-tag-plain">Not saved</span> : null}
      </div>
      {logoSrc === null ? (
        <span className="c-s14 c-t2">
          {g.logoStep === 'remove' ? 'Your logo will be removed when you save. Your website will then show your name.' : 'No logo yet. Your website shows your name.'}
        </span>
      ) : null}
      {mayChange ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            ref={pickerRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            aria-label="Choose a logo"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void g.pickLogo(file);
            }}
          />
          <button type="button" onClick={() => pickerRef.current?.click()} disabled={off} className="c-btn c-btn-sm c-btn-s">
            {g.preparingLogo ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
            {g.preparingLogo ? 'Getting your logo ready…' : draft.logo === null ? 'Choose logo' : 'Change logo'}
          </button>
          {/* A new logo chosen over the saved one: going back to the saved one is its own button, never Remove's. */}
          {draft.logo !== null && draft.logo.id === null && page?.logo ? (
            <button type="button" disabled={off} onClick={() => g.edit(keepSavedLogo(draft, page))} className="c-btn c-btn-sm c-btn-s">
              <Undo2 aria-hidden="true" className="w-4 h-4" /> Keep the saved logo
            </button>
          ) : null}
          {draft.logo !== null ? (
            <button type="button" disabled={off} onClick={() => g.edit(removeLogo(draft))} className="c-btn c-btn-sm c-btn-s">
              <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove logo
            </button>
          ) : null}
        </div>
      ) : null}
      {g.smallLogo !== null ? <span className="c-hint">{g.smallLogo}</span> : null}
      {g.logoNote !== null ? (
        <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
          {g.logoNote}
        </span>
      ) : null}
      {viewing && logoSrc !== null ? (
        <PhotoViewer
          photos={[{ key: 'logo', src: logoSrc, alt: `${gym?.name ?? 'Your'} logo`, caption: 'Your logo', backdrop: PUBLIC_PAGE_BACKGROUND }]}
          index={0}
          onIndex={() => undefined}
          onClose={() => setViewing(false)}
        />
      ) : null}
    </div>
  );
}

/** Ideas to start from (Kd's own list for the business's kind): a press puts one in the box, to change as the owner likes. */
function Ideas({ ideas, value, disabled, onPick, label }) {
  if (ideas.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label}>
      <span className="c-s14 c-w6 c-t1">{label}</span>
      <ul className="flex flex-col gap-2">
        {ideas.map((idea) => {
          const on = value.trim() === idea;
          return (
            <li key={idea}>
              <button type="button" disabled={disabled} aria-pressed={on} onClick={() => onPick(idea)} className={`c-wb-idea${on ? ' c-wb-idea-on' : ''}`}>
                <span className="c-s15 c-t1">{idea}</span>
                {on ? <Check aria-hidden="true" className="w-4 h-4 flex-none" strokeWidth={3} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The big line at the top of the website (Q3). */
export function HeadlineControls({ g, off, ideas }) {
  return (
    <div className="flex flex-col gap-4">
      <label className="c-field">
        <span className="c-label">Headline</span>
        <input
          aria-label="Headline"
          value={g.draft.headline}
          maxLength={GYM_PAGE_MAX_HEADLINE_CHARS}
          disabled={off}
          onChange={(e) => g.edit({ ...g.draft, headline: e.target.value })}
          placeholder="A fully equipped gym in your town"
          className="c-input"
        />
        <span className="c-hint">
          {g.draft.headline.length} of {GYM_PAGE_MAX_HEADLINE_CHARS} characters. Leave it empty to show only your name.
        </span>
      </label>
      <Ideas ideas={ideas} value={g.draft.headline} disabled={off} label="Ideas to start from" onPick={(headline) => g.edit({ ...g.draft, headline })} />
    </div>
  );
}

export function AboutControls({ g, off, ideas = [] }) {
  return (
    <div className="flex flex-col gap-4">
      <label className="c-field">
        <span className="c-label">About us</span>
        <textarea
          aria-label="About us"
          rows={6}
          maxLength={GYM_PAGE_MAX_ABOUT_CHARS}
          value={g.draft.about}
          disabled={off}
          onChange={(e) => g.edit({ ...g.draft, about: e.target.value })}
          placeholder="What your members like about you: the space, the coaches, the classes."
          className="c-area"
        />
        <span className="c-hint">
          {g.draft.about.length.toLocaleString('en')} of {GYM_PAGE_MAX_ABOUT_CHARS.toLocaleString('en')} characters
        </span>
      </label>
      <Ideas ideas={ideas} value={g.draft.about} disabled={off} label="Ideas to start from" onPick={(about) => g.edit({ ...g.draft, about })} />
    </div>
  );
}

/** One place's photos (Q3; Kd, 2026-12-09: "photos for a relevant section ... 2 3 photo for each section"): the big one at
 *  the top, or a part's own three, each to move, remove, or (a part's) make the big one; every one optional. */
/** The photo whole, and the point of it that always shows on the website (Kd, 2026-12-10, at Q3's click-through: "i picked
 *  a 9:16 photo the photo was cuted"). A tap on the photo moves the point; the arrow keys move it too. */
function FocusChooser({ src, label, focus, notSaved = false, disabled, onChange }) {
  const point = focus ?? { x: 50, y: 50 };
  const tap = (e) => {
    // A press from the keyboard has no place on the photo: the arrow keys move the point instead.
    if (e.detail === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    onChange({ x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 });
  };
  const STEPS = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
  const nudge = (e) => {
    const step = STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    onChange({ x: point.x + step[0], y: point.y + step[1] });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="c-hint">Tap the part of the photo that must always show. On every screen your website trims the edges and keeps it in view.</span>
      <div className="relative self-start rounded-lg overflow-hidden" style={{ background: 'var(--raise)' }}>
        <img src={src} alt={label} className="block" style={{ maxWidth: '100%', maxHeight: 300, width: 'auto', height: 'auto' }} />
        <button
          type="button"
          disabled={disabled}
          onClick={tap}
          onKeyDown={nudge}
          className="c-focus-pick"
          aria-label={`What always shows in ${label.toLowerCase()}: ${point.x}% across, ${point.y}% down. Tap the photo or use the arrow keys to move it.`}
        />
        <span aria-hidden="true" className="c-focus-dot" style={{ left: `${point.x}%`, top: `${point.y}%` }} />
        {notSaved ? <span className="c-tag c-tag-plain absolute right-2 top-2 pointer-events-none">Not saved</span> : null}
      </div>
    </div>
  );
}

export function PhotoControls({ g, off, mayChange, place }) {
  const pickerRef = useRef(null);
  const [viewing, setViewing] = useState(null);
  /** The part's photo whose point is being chosen, by its key. The big photo's chooser is always open. */
  const [pointing, setPointing] = useState(null);
  const { draft } = g;
  const mine = photosIn(draft, place);
  const most = GYM_PAGE_PHOTOS_PER_PLACE[place];
  const top = place === 'main';
  const where = GYM_PAGE_PHOTO_PLACE_WORDS[place];
  const shown = g.photos.filter((photo) => photo.place === place);
  return (
    <div className="c-field">
      <span className="c-label">{top ? 'The big photo at the top' : `Photos for ${where}`}</span>
      <span className="c-hint">
        {top
          ? 'Optional. The first thing people see, under your headline. No photo? Leave this empty.'
          : `Optional. Up to ${most} photos of ${place === 'about' ? 'your place and your people' : place === 'memberships' ? 'what members get' : 'your facilities'}. No photos? Leave this empty.`}
      </span>
      {mine.length > 0 ? (
        <ul className="flex flex-col gap-3 pt-1" aria-label={top ? 'The big photo' : `Photos for ${where}`}>
          {mine.map((photo, index) => {
            const label = top ? 'The big photo' : `Photo ${index + 1} of ${mine.length}`;
            return (
              // One photo a row: the big one across the panel, a part's beside its own buttons; its point's chooser under it.
              <li key={photo.key} className="flex flex-col gap-2 min-w-0">
                {top && mayChange ? (
                  <FocusChooser
                    src={shown[index]?.src}
                    label={label}
                    focus={photo.focus}
                    notSaved={photo.id === null}
                    disabled={off}
                    onChange={(focus) => g.edit(setPhotoFocus(draft, photo.key, focus))}
                  />
                ) : null}
                <div className={top ? 'flex flex-col gap-2 min-w-0' : 'flex items-start gap-3 min-w-0'}>
                {/* The whole photo here, never cropped; a tap opens it full size. */}
                {top && mayChange ? null : (
                <button
                  type="button"
                  onClick={() => setViewing(index)}
                  aria-label={`Open ${label.toLowerCase()} full size`}
                  className="relative block rounded-lg overflow-hidden flex-none"
                  style={{ aspectRatio: top ? '16 / 9' : '4 / 3', width: top ? '100%' : 132, background: 'var(--raise)' }}
                >
                  <img src={shown[index]?.src} alt={label} loading="lazy" className="absolute inset-0 w-full h-full object-contain" />
                  {photo.id === null ? <span className="c-tag c-tag-plain absolute right-2 top-2">Not saved</span> : null}
                </button>
                )}
                {mayChange ? (
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {!top && mine.length > 1 ? (
                      <>
                        <button type="button" disabled={off || index === 0} onClick={() => g.edit(movePhoto(draft, photo.key, -1))} className="c-btn c-btn-sm c-btn-s" aria-label={`Move photo ${index + 1} earlier`}>
                          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={off || index === mine.length - 1}
                          onClick={() => g.edit(movePhoto(draft, photo.key, 1))}
                          className="c-btn c-btn-sm c-btn-s"
                          aria-label={`Move photo ${index + 1} later`}
                        >
                          <ArrowRight aria-hidden="true" className="w-4 h-4" />
                        </button>
                      </>
                    ) : null}
                    <button type="button" disabled={off} onClick={() => g.edit(removePhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={top ? 'Remove the big photo' : `Remove photo ${index + 1}`}>
                      <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove
                    </button>
                    {!top ? (
                      <button type="button" disabled={off} onClick={() => g.edit(makeTopPhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Make photo ${index + 1} the big photo at the top`}>
                        <Star aria-hidden="true" className="w-4 h-4" /> Make it the big photo
                      </button>
                    ) : null}
                    {!top ? (
                      <button
                        type="button"
                        disabled={off}
                        aria-expanded={pointing === photo.key}
                        onClick={() => setPointing(pointing === photo.key ? null : photo.key)}
                        className="c-btn c-btn-sm c-btn-s"
                        aria-label={`Choose what always shows in photo ${index + 1}`}
                      >
                        <Crosshair aria-hidden="true" className="w-4 h-4" /> Choose what shows
                      </button>
                    ) : null}
                  </div>
                ) : null}
                </div>
                {!top && mayChange && pointing === photo.key ? (
                  <div className="flex flex-col gap-2">
                    <FocusChooser src={shown[index]?.src} label={label} focus={photo.focus} disabled={off} onChange={(focus) => g.edit(setPhotoFocus(draft, photo.key, focus))} />
                    <button
                      type="button"
                      onClick={() => setPointing(null)}
                      className="c-btn c-btn-sm c-btn-s self-start"
                      aria-label={`Done choosing what shows in ${label.toLowerCase()}`}
                    >
                      <Check aria-hidden="true" className="w-4 h-4" /> Done
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {mayChange ? (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            ref={pickerRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple={!top}
            hidden
            aria-label={top ? 'Choose the big photo' : `Choose photos for ${where}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length > 0) void g.pickPhotos(files, place);
            }}
          />
          <button type="button" onClick={() => pickerRef.current?.click()} disabled={off || g.preparing || (!top && roomIn(draft, place) === 0)} className="c-btn c-btn-sm c-btn-s">
            {g.preparing ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
            {g.preparing ? 'Getting photos ready…' : top ? (mine.length === 0 ? 'Choose a photo' : 'Change photo') : 'Add photos'}
          </button>
          {top ? null : <span className="c-hint">{`${mine.length} of ${most} photos`}</span>}
        </div>
      ) : null}
      {g.photoProblem !== null ? (
        <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
          {g.photoProblem}
        </span>
      ) : null}
      {viewing !== null ? <PhotoViewer photos={shown} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

export function MembershipControls({ g, gym, off, guard }) {
  const lines = g.page?.memberships ?? [];
  const place = placeFor(gym?.slug, viewerPrivileges(gym), 'memberships');
  return (
    <div className="c-field">
      <span className="c-label">Memberships</span>
      <span className="c-hint">
        Ticked ones show on your website, each with a button to join or book a trial. People who press it are added to your leads. They pay
        when they visit.
      </span>
      {lines.length > 0 ? (
        <div className="flex flex-col" role="group" aria-label="Memberships">
          {lines.map((m) => (
            <Tick key={m.typeId} checked={g.draft.memberships.includes(m.typeId)} label={m.name} hint={m.price} disabled={off} onChange={() => g.edit(toggleMembership(g.draft, m.typeId))} />
          ))}
        </div>
      ) : (
        <p className="c-s14 c-t2">You have no memberships yet.</p>
      )}
      {lines.length === 0 && place === null ? (
        <p className="c-s14 c-t2">The owner can add them.</p>
      ) : (
        <PlaceLink to={place} guard={guard}>
          {lines.length === 0 ? 'Add memberships' : 'Open Memberships'}
        </PlaceLink>
      )}
    </div>
  );
}

export function FacilityControls({ g, off, mayChange }) {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(null);
  const { draft } = g;
  return (
    <div className="c-field">
      <span className="c-label">Facilities</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4" role="group" aria-label="Facilities">
        {FACILITY_CHOICES.map((choice) => (
          <Tick key={choice.key} checked={draft.facilities.includes(choice.key)} label={choice.label} disabled={off} onChange={() => g.edit(toggleFacility(draft, choice.key))} />
        ))}
        {/* The business's own: ticked while they are on the page; untick takes one off. */}
        {draft.ownFacilities.map((name) => (
          <Tick key={`own-${name}`} checked label={name} disabled={off} onChange={() => g.edit(removeOwnFacility(draft, name))} />
        ))}
      </div>
      {mayChange ? (
        <form
          className="flex flex-wrap items-center gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            const added = addFacility(draft, typed);
            setProblem(added.problem);
            if (added.problem === null) {
              g.edit(added.draft);
              setTyped('');
            }
          }}
        >
          <input
            aria-label="Add a facility"
            value={typed}
            maxLength={GYM_PAGE_MAX_OWN_FACILITY_CHARS}
            disabled={off}
            onChange={(e) => {
              setTyped(e.target.value);
              setProblem(null);
            }}
            placeholder="Add a facility, e.g. Boxing ring"
            className="c-input flex-grow min-w-0"
            style={{ width: 'auto' }}
          />
          <button type="submit" disabled={off || typed.trim() === ''} className="c-btn c-btn-sm c-btn-s">
            <Plus aria-hidden="true" className="w-4 h-4" /> Add
          </button>
        </form>
      ) : null}
      {problem !== null ? (
        <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
          {problem}
        </span>
      ) : null}
    </div>
  );
}

/** The opening hours are set in Settings, for the whole business: the page shows them. */
export function HoursNote({ gym, guard }) {
  const place = placeFor(gym?.slug, viewerPrivileges(gym), 'openingHours');
  return (
    <div className="flex flex-col gap-2">
      <p className="c-s14 c-t2">Your website shows your opening hours, and on a day you close, that day&apos;s closure note.</p>
      {place === null ? (
        <p className="c-s14 c-t2">The owner sets them in Settings.</p>
      ) : (
        <PlaceLink to={place} guard={guard}>
          Change opening hours
        </PlaceLink>
      )}
    </div>
  );
}

/** The top of the website: the name and town come from the business's details. */
export function TopNote({ gym, guard }) {
  const place = placeFor(gym?.slug, viewerPrivileges(gym), 'gymDetails');
  return (
    <div className="flex flex-col gap-2">
      <p className="c-s14 c-t2">Your name and town come from your business details.</p>
      {place === null ? null : (
        <PlaceLink to={place} guard={guard}>
          Change business details
        </PlaceLink>
      )}
    </div>
  );
}

/** Get in touch: the form adds people to Leads, and the same form can sit on the business's own website. */
export function ContactControls({ code }) {
  return (
    <div className="c-field">
      <p className="c-s14 c-t2">People who send this form are added to your leads.</p>
      <span className="c-label pt-2">Show this form on another website</span>
      <textarea aria-label="Code for another website" readOnly rows={4} value={code} className="c-area" onFocus={(e) => e.target.select()} style={{ fontFamily: 'monospace', fontSize: 14 }} />
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={code} label="Copy code" />
      </div>
      <span className="c-hint">
        Paste it into the other website where the form should appear. Website builders such as Wix, Squarespace and WordPress have an &ldquo;Embed&rdquo;
        or &ldquo;HTML&rdquo; block for this. The form works only while your website is live.
      </span>
    </div>
  );
}
