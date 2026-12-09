import { useRef, useState } from 'react';
import { Check, Copy, ExternalLink, ImagePlus, Loader2, Plus, Star, Trash2, Undo2 } from 'lucide-react';
import { GYM_PAGE_MAX_ABOUT_CHARS, GYM_PAGE_MAX_OWN_FACILITY_CHARS, GYM_PAGE_MAX_PHOTOS } from '@app/shared';
import PhotoViewer from '../../components/common/PhotoViewer';
import PlaceLink from '../../components/console/PlaceLink';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import { PUBLIC_PAGE_BACKGROUND, PUBLIC_PAGE_INK } from '../gymPublicView';
import { FACILITY_CHOICES, addFacility, keepSavedLogo, makeMainPhoto, removeLogo, removeOwnFacility, removePhoto, toggleFacility, toggleMembership } from './gymPageView';

// What the owner changes on Your page, one part at a time (ROADMAP 20c-iv-a, Q1 to Q3): the same controls in the first
// steps and in each part's Edit box. `g` is the page's draft (`useGymPageDraft`); `off` holds every control while a
// Save is on its way or the person may not change the page; `guard` asks before a link leaves changes not saved.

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

/** Whether anyone with the link sees the page. */
export function ShowTick({ g, off }) {
  return (
    <Tick
      checked={g.draft.shown}
      label="Show my page"
      hint={g.draft.shown ? 'Anyone with the link can see it and send you a message.' : 'While it is off, the link shows "This page isn\'t available."'}
      disabled={off}
      onChange={(shown) => g.edit({ ...g.draft, shown })}
    />
  );
}

/** The page's link, to copy, and to open while the page is on. */
export function LinkRow({ link, shown }) {
  return (
    <div className="c-field">
      <span className="c-label">Link to your page</span>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Link to your page" readOnly value={link} className="c-input flex-grow min-w-0" style={{ width: 'auto' }} onFocus={(e) => e.target.select()} />
        <CopyButton text={link} label="Copy link" />
        {shown ? (
          <a href={link} target="_blank" rel="noopener noreferrer" className="c-btn c-btn-sm c-btn-s">
            <ExternalLink aria-hidden="true" className="w-4 h-4" /> Open
          </a>
        ) : null}
      </div>
      <span className="c-hint">Put it in your Instagram bio, a WhatsApp message or on your website.</span>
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
        Shown in the bar at the top of your page, in place of your name. A PNG with a see-through background looks best.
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
          {g.logoStep === 'remove' ? 'Your logo will be removed when you save. Your page will then show your name.' : 'No logo yet. Your page shows your name.'}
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

export function AboutControls({ g, off }) {
  return (
    <label className="c-field">
      <span className="c-label">About us</span>
      <textarea
        aria-label="About us"
        rows={5}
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
  );
}

export function PhotoControls({ g, off, mayChange }) {
  const pickerRef = useRef(null);
  const [viewing, setViewing] = useState(null);
  const { draft } = g;
  return (
    <div className="c-field">
      <span className="c-label">Photos</span>
      <span className="c-hint">
        Show people your place: the floor, the equipment, the changing rooms. The main photo is the big one at the top of your page. On your
        page each photo is trimmed to fit its place; select one to see it whole.
      </span>
      {draft.photos.length > 0 ? (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1" aria-label="Your photos">
          {draft.photos.map((photo, index) => {
            const label = `Photo ${index + 1} of ${draft.photos.length}`;
            return (
              <li key={photo.key} className="flex flex-col gap-1.5">
                {/* The whole photo here, never cropped; a tap opens it full size. */}
                <button
                  type="button"
                  onClick={() => setViewing(index)}
                  aria-label={`Open photo ${index + 1} full size`}
                  className="relative block w-full rounded-lg overflow-hidden"
                  style={{ aspectRatio: '4 / 3', background: 'var(--raise)' }}
                >
                  <img src={g.photos[index].src} alt={index === 0 ? `${label}, the main photo` : label} loading="lazy" className="absolute inset-0 w-full h-full object-contain" />
                  {index === 0 ? <span className="c-tag c-tag-soft absolute left-2 top-2">Main photo</span> : null}
                  {photo.id === null ? <span className="c-tag c-tag-plain absolute right-2 top-2">Not saved</span> : null}
                </button>
                {mayChange ? (
                  <div className="flex flex-col items-start gap-1.5">
                    {/* Every tile two rows, so the grid stays even: the main photo says so where the others have the button. */}
                    {index > 0 ? (
                      <button type="button" disabled={off} onClick={() => g.edit(makeMainPhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Make photo ${index + 1} the main photo`}>
                        <Star aria-hidden="true" className="w-4 h-4" /> Make main photo
                      </button>
                    ) : (
                      <span className="c-s14 c-t2 flex items-center gap-1.5 h-8">
                        <Star aria-hidden="true" className="w-4 h-4" /> The main photo
                      </span>
                    )}
                    <button type="button" disabled={off} onClick={() => g.edit(removePhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Remove photo ${index + 1}`}>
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
              if (files.length > 0) void g.pickPhotos(files);
            }}
          />
          <button type="button" onClick={() => pickerRef.current?.click()} disabled={off || g.preparing || draft.photos.length >= GYM_PAGE_MAX_PHOTOS} className="c-btn c-btn-sm c-btn-s">
            {g.preparing ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
            {g.preparing ? 'Getting photos ready…' : 'Add photos'}
          </button>
          <span className="c-hint">
            {draft.photos.length} of {GYM_PAGE_MAX_PHOTOS} photos
          </span>
        </div>
      ) : null}
      {g.photoProblem !== null ? (
        <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
          {g.photoProblem}
        </span>
      ) : null}
      {viewing !== null ? <PhotoViewer photos={g.photos} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} /> : null}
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
        Ticked ones show on your page, each with a button to join or book a trial. People who press it are added to your leads. They pay when
        they visit.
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
      <p className="c-s14 c-t2">Your page shows your opening hours, and on a day you close, that day&apos;s closure note.</p>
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

/** The top of the page: the name and town come from the business's details; the big photo is the main photo. */
export function TopNote({ gym, guard }) {
  const place = placeFor(gym?.slug, viewerPrivileges(gym), 'gymDetails');
  return (
    <div className="flex flex-col gap-2">
      <p className="c-s14 c-t2">Your name and town come from your business details. The big photo is your main photo: choose it under Photos.</p>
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
      <span className="c-label pt-2">Show the form on your own website</span>
      <textarea aria-label="Code for your website" readOnly rows={4} value={code} className="c-area" onFocus={(e) => e.target.select()} style={{ fontFamily: 'monospace', fontSize: 14 }} />
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={code} label="Copy code" />
      </div>
      <span className="c-hint">
        Paste it into your website where the form should appear. Website builders such as Wix, Squarespace and WordPress have an &ldquo;Embed&rdquo;
        or &ldquo;HTML&rdquo; block for this. The form works only while your page is on.
      </span>
    </div>
  );
}
