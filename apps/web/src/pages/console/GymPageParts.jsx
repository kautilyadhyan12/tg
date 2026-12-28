import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, ExternalLink, ImagePlus, Loader2, Plus, Star, Trash2, Undo2 } from 'lucide-react';
import {
  GYM_CONTACT_EMAIL_MAX_CHARS,
  GYM_CONTACT_PHONE_MAX_CHARS,
  GYM_PAGE_ANSWER_CHARS,
  GYM_PAGE_HIGHLIGHT_LINE_CHARS,
  GYM_PAGE_HIGHLIGHT_TITLE_CHARS,
  GYM_PAGE_MAX_HIGHLIGHTS,
  GYM_PAGE_MAX_QUESTIONS,
  GYM_PAGE_OFFER_LINE_CHARS,
  GYM_PAGE_OFFER_MAX_DAYS,
  GYM_PAGE_OFFER_TITLE_CHARS,
  GYM_PAGE_QUESTION_CHARS,
  dayAfter,
  GYM_PAGE_LINKS,
  GYM_PAGE_LINK_MAX_CHARS,
  GYM_PAGE_LINK_WORDS,
  GYM_POSTAL_ADDRESS_MAX_CHARS,
  GYM_PAGE_MAX_ABOUT_CHARS,
  GYM_PAGE_MAX_HEADLINE_CHARS,
  GYM_PAGE_MAX_OWN_FACILITY_CHARS,
  GYM_PAGE_PHOTO_PLACE_WORDS,
  GYM_PAGE_WHEEL_ALONE,
  GYM_PAGE_MAX_SECTIONS,
  GYM_PAGE_SECTION_TITLE_CHARS,
  GYM_PAGE_SECTION_WORDS_CHARS,
  GYM_PAGE_COACH_NAME_CHARS,
  GYM_PAGE_COACH_ROLE_CHARS,
  GYM_PAGE_COACH_WORDS_CHARS,
  GYM_PAGE_MAX_COACHES,
  coachSpot,
  coachesWords,
  isCoachSpot,
  oneLine,
  photosPerSpot,
  showsWheel,
} from '@app/shared';
import { Question } from '../../components/console/ConsoleBoxes';
import PhotoViewer from '../../components/common/PhotoViewer';
import DatePick from '../../components/console/DatePick';
import PickList from '../../components/console/PickList';
import PlaceLink from '../../components/console/PlaceLink';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import { orgService } from '../../api/orgsApi';
import { squareSellState } from './membershipTypesView';
import { closureDateLabel } from './hoursView';
import { PUBLIC_PAGE_BACKGROUND, PUBLIC_PAGE_INK } from '../gymPublicView';
import { wheelWords } from '../gymPageLooks';
import {
  FACILITY_CHOICES,
  addFacility,
  addHighlight,
  addQuestion,
  addCoach,
  addSection,
  coachOf,
  coachOnStaff,
  coachSeen,
  editCoach,
  editContact,
  editSection,
  editHighlight,
  editLink,
  editOffer,
  editQuestion,
  hasHighlight,
  hasQuestion,
  hasSection,
  hidePart,
  keepSavedLogo,
  makeTopPhoto,
  moveItem,
  movePhoto,
  offerEnded,
  photosIn,
  pickCoachPerson,
  removeCoach,
  removeHighlight,
  removeLogo,
  removeOffer,
  removeOwnFacility,
  removePhoto,
  removeQuestion,
  removeSection,
  roomIn,
  sectionOf,
  showPart,
  startOffer,
  toggleCoachAgreed,
  toggleFacility,
  toggleMembership,
  MEMBERSHIPS_HINT,
  onlinePayment,
  payableOnline,
  togglePayOnline,
  toggleReach,
  websiteNote,
  whatsappDigits,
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
      className="c-wb-tick flex items-start gap-3 min-h-11 text-left"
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

/** The website's link, to copy, and to open while it is live. `link`: the one shown and copied (with its word, Q5);
 *  `open`: the website's own address, opened. */
export function LinkRow({ link, open = link, shown }) {
  return (
    <div className="c-field">
      <span className="c-label">Link to your website</span>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Link to your website" readOnly value={link} className="c-input flex-grow min-w-0" style={{ width: 'auto' }} onFocus={(e) => e.target.select()} />
        <CopyButton text={link} label="Copy link" />
        {shown ? (
          <a href={open} target="_blank" rel="noopener noreferrer" className="c-btn c-btn-sm c-btn-s">
            <ExternalLink aria-hidden="true" className="w-4 h-4" /> Open
          </a>
        ) : null}
      </div>
      <span className="c-hint">
        Put it in your Instagram bio and your WhatsApp messages. On your Google Business Profile, add it as your website, so people who search
        for you on Google find it.
      </span>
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
          aria-invalid={g.problems?.headline !== undefined}
          aria-describedby={g.problems?.headline !== undefined ? 'headline-problem' : undefined}
        />
        <span className="c-hint">
          {g.draft.headline.length} of {GYM_PAGE_MAX_HEADLINE_CHARS} characters. Leave it empty to show only your name.
        </span>
        <Problem id="headline-problem" text={g.problems?.headline} />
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
          aria-invalid={g.problems?.about !== undefined}
          aria-describedby={g.problems?.about !== undefined ? 'about-problem' : undefined}
        />
        <span className="c-hint">
          {g.draft.about.length.toLocaleString('en')} of {GYM_PAGE_MAX_ABOUT_CHARS.toLocaleString('en')} characters
        </span>
        <Problem id="about-problem" text={g.problems?.about} />
      </label>
      <Ideas ideas={ideas} value={g.draft.about} disabled={off} label="Ideas to start from" onPick={(about) => g.edit({ ...g.draft, about })} />
    </div>
  );
}

/** One place's photos (Q3; Kd, 2026-12-09: "photos for a relevant section ... 2 3 photo for each section"): the big one at
 *  the top, or a part's own three, each to move, remove, or (a part's) make the big one; every one optional. */
export function PhotoControls({ g, off, mayChange, place, title = null }) {
  const pickerRef = useRef(null);
  const [viewing, setViewing] = useState(null);
  const { draft } = g;
  const mine = photosIn(draft, place);
  const most = photosPerSpot(place);
  const top = place === 'main';
  const wheel = place === 'wheel';
  // A coach has one photo, changed as the top's is (Q11).
  const coach = isCoachSpot(place);
  const single = top || coach;
  // A section of the business's own is named by its title (Q10), a coach by their name.
  const section = !coach && !Object.hasOwn(GYM_PAGE_PHOTO_PLACE_WORDS, place);
  const named = title !== null && oneLine(title) !== '' ? oneLine(title) : null;
  const where = coach ? (named ?? 'this person') : section ? (named ?? 'this section') : wheel ? wheelWords(draft.look).name : GYM_PAGE_PHOTO_PLACE_WORDS[place];
  const shown = g.photos.filter((photo) => photo.place === place);
  const pickedHere = (g.pickedFor ?? place) === place;
  const gettingReady = g.preparing && pickedHere;
  return (
    <div className="c-field" id={wheel ? 'wheel-photos' : undefined} style={wheel ? { scrollMarginTop: 72 } : undefined}>
      <span className="c-label">{top ? 'The big photo at the top' : coach ? `Photo of ${where}` : `Photos for ${where}`}</span>
      <span className="c-hint">
        {top
          ? 'Optional. The first thing people see, under your headline. No photo? Leave this empty.'
          : coach
            ? 'Optional. A clear photo of their face, which they agreed to. With no photo, their initials are shown.'
            : wheel
              ? `Optional. Up to ${most} photos that ${wheelWords(draft.look).do} at the top of your website. Until you add ${GYM_PAGE_WHEEL_ALONE}, our pictures fill the rest of ${where}.`
            : `Optional. Up to ${most} photos of ${section ? 'what this section is about' : place === 'about' ? 'your place and your people' : place === 'memberships' ? 'what members get' : place === 'faq' ? 'what people ask about' : 'your facilities'}. No photos? Leave this empty.`}
      </span>
      {wheel && mine.length > 0 && !showsWheel(draft.look) ? <span className="c-hint">Visitors don&apos;t see these photos now. They show only when your look is 3D gallery, Showroom or Drive.</span> : null}
      {mine.length > 0 ? (
        <ul className="flex flex-col gap-3 pt-1" aria-label={top ? 'The big photo' : `Photos for ${where}`}>
          {mine.map((photo, index) => {
            const label = top ? 'The big photo' : coach ? `The photo of ${where}` : `Photo ${index + 1} of ${mine.length}`;
            return (
              // One photo a row: the big one across the panel, a part's beside its own buttons.
              <li key={photo.key} className={top ? 'flex flex-col gap-2 min-w-0' : 'flex items-start gap-3 min-w-0'}>
                {/* The whole photo at its own shape, as the website shows it, never cropped; a tap opens it full size. */}
                <div className="flex flex-col items-start gap-1.5 flex-none max-w-full">
                  <button type="button" onClick={() => setViewing(index)} aria-label={`Open ${label.toLowerCase()} full size`} className="block rounded-lg overflow-hidden max-w-full">
                    <img src={shown[index]?.src} alt={label} loading="lazy" className="block w-auto h-auto" style={{ maxHeight: top ? 260 : 132, maxWidth: top ? '100%' : 132 }} />
                  </button>
                  {photo.id === null ? <span className="c-tag c-tag-plain">Not saved</span> : null}
                </div>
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
                    <button type="button" disabled={off} onClick={() => g.edit(removePhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={top ? 'Remove the big photo' : coach ? `Remove the photo of ${where}` : `Remove photo ${index + 1}`}>
                      <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove
                    </button>
                    {/* A section's photos stay in it (Q10): removing the section removes exactly its own photos. */}
                    {!top && !section && !coach && !wheel ? (
                      <button type="button" disabled={off} onClick={() => g.edit(makeTopPhoto(draft, photo.key))} className="c-btn c-btn-sm c-btn-s" aria-label={`Make photo ${index + 1} the big photo at the top`}>
                        <Star aria-hidden="true" className="w-4 h-4" /> Make it the big photo
                      </button>
                    ) : null}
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
            multiple={!single}
            hidden
            aria-label={top ? 'Choose the big photo' : coach ? `Choose a photo of ${where}` : `Choose photos for ${where}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length > 0) void g.pickPhotos(files, place);
            }}
          />
          <button type="button" onClick={() => pickerRef.current?.click()} disabled={off || g.preparing || (!single && roomIn(draft, place) === 0)} className="c-btn c-btn-sm c-btn-s">
            {gettingReady ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ImagePlus aria-hidden="true" className="w-4 h-4" />}
            {gettingReady ? 'Getting photos ready…' : single ? (mine.length === 0 ? 'Choose a photo' : 'Change photo') : 'Add photos'}
          </button>
          {single ? null : <span className="c-hint">{`${mine.length} of ${most} photos`}</span>}
        </div>
      ) : null}
      {g.photoProblem !== null && pickedHere ? (
        <span className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
          {g.photoProblem}
        </span>
      ) : null}
      {viewing !== null ? <PhotoViewer photos={shown} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

/** Square's state for selling, read for whoever may turn Online payment on or off: null until it is known. */
function useSaleState(gymId, wanted) {
  const [payments, setPayments] = useState(null);
  useEffect(() => {
    if (!wanted || !gymId) return undefined;
    let live = true;
    orgService
      .getGymPayments(gymId)
      .then((res) => live && setPayments(res.data.payments))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [gymId, wanted]);
  return { state: wanted ? squareSellState(payments) : null, canConnect: payments?.canConnect === true, reconnect: payments?.allowFor?.includes('app_payments') === true };
}

export function MembershipControls({ g, gym, off, guard }) {
  const lines = g.page?.memberships ?? [];
  const privileges = viewerPrivileges(gym);
  const place = placeFor(gym?.slug, privileges, 'memberships');
  // Online payment is the website's own setting, saved with it (Q4; Kd, 2026-12-19).
  const maySwitch = g.page?.mayChange === true;
  const anyPayable = lines.some(payableOnline);
  const sale = useSaleState(gym?.id, maySwitch && anyPayable);
  const paymentsTo = placeFor(gym?.slug, privileges, 'payments');
  return (
    <div className="c-field">
      <span className="c-label">Memberships</span>
      <span className="c-hint">{MEMBERSHIPS_HINT}</span>
      {lines.length > 0 ? (
        <ul className="c-sale-list" aria-label="Memberships">
          {lines.map((m) => {
            const on = g.draft.payOnline.includes(m.typeId);
            const pay = onlinePayment(m, { on, sale: sale.state, canConnect: sale.canConnect, reconnect: sale.reconnect, maySwitch });
            return (
              <li key={m.typeId} className="c-sale-box" data-membership-line={m.typeId}>
                <Tick checked={g.draft.memberships.includes(m.typeId)} label={m.name} hint={m.price} disabled={off} onChange={() => g.edit(toggleMembership(g.draft, m.typeId))} />
                {pay.tag === null ? (
                  <p className="c-s14 c-t2 m-0">{pay.line}</p>
                ) : (
                  <div className="c-sale-row">
                    <span className="flex flex-col gap-1 min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="c-s15 c-w6 c-t1">Online payment</span>
                        <span className={`c-tag c-tag-${pay.tag.tone}`}>{pay.tag.words}</span>
                      </span>
                      <span className="c-s14 c-t2">{pay.line}</span>
                    </span>
                    {pay.switch ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`Online payment for ${m.name}`}
                        disabled={off || pay.locked}
                        onClick={() => g.edit(togglePayOnline(g.draft, m.typeId))}
                        className={on ? 'c-switch c-switch-on' : 'c-switch'}
                      />
                    ) : null}
                  </div>
                )}
                {pay.button !== null ? (
                  <PlaceLink to={paymentsTo} guard={guard}>
                    {pay.button}
                  </PlaceLink>
                ) : null}
              </li>
            );
          })}
        </ul>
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
      {/* One of the business's own saved before, holding payment details (Q6): untick it to remove it. */}
      <Problem id="own-facilities-problem" text={g.problems?.['own-facilities']} />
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

/** What a box says is wrong with what was typed in it. */
function Problem({ id, text }) {
  if (text === undefined) return null;
  return (
    <span id={id} className="c-hint" role="alert" style={{ color: 'var(--bad)' }}>
      {text}
    </span>
  );
}

const LINK_HINTS = {
  instagram: 'instagram.com/yourname or @yourname',
  facebook: 'facebook.com/yourpage',
  tiktok: 'tiktok.com/@yourname',
  youtube: 'youtube.com/@yourname',
  website: 'www.yourbusiness.com',
};

/** How people reach you (Q9-a): the address, phone and email Settings keeps, each shown only once its own tick is pressed,
 *  and the business's links. A detail typed here is saved to Settings too, which the boxes say. */
export function ReachControls({ g, off, gym }) {
  const { draft, problems } = g;
  const empty = (key) => draft.contact[key].trim() === '';
  const box = (key, label, hint, field) => (
    <div className="c-field">
      <label className="c-field">
        <span className="c-label">{label}</span>
        {field}
      </label>
      <span className="c-hint">{hint}</span>
      <Problem id={`reach-${key}-problem`} text={problems[key]} />
      <Tick checked={draft.reach[key]} label="Show on your website" disabled={off || empty(key)} onChange={() => g.edit(toggleReach(draft, key))} />
    </div>
  );
  const typed = (key) => ({
    value: draft.contact[key],
    disabled: off,
    onChange: (e) => g.edit(editContact(draft, key, e.target.value)),
    'aria-invalid': problems[key] !== undefined,
    'aria-describedby': problems[key] !== undefined ? `reach-${key}-problem` : undefined,
  });
  return (
    <div className="flex flex-col gap-6">
      {box(
        'address',
        'Address',
        'Your business address in Settings. It is also printed at the foot of the emails you send.',
        <textarea aria-label="Address" rows={2} maxLength={GYM_POSTAL_ADDRESS_MAX_CHARS} className="c-area" placeholder="Street, town and postcode" {...typed('address')} />,
      )}
      <div className="flex flex-col gap-1">
        {box(
          'phone',
          'Phone',
          'Your business phone in Settings. Members also press it in the app to call you.',
          <input aria-label="Phone" type="tel" autoComplete="off" maxLength={GYM_CONTACT_PHONE_MAX_CHARS} className="c-input" placeholder="+1 512 555 0142" {...typed('phone')} />,
        )}
        <Tick
          checked={draft.reach.whatsapp}
          label="This number is on WhatsApp"
          hint={
            draft.reach.whatsapp && whatsappDigits(draft, g.page, gym) === null
              ? "Your website can't show a WhatsApp button for this number. Write it with its country code, starting with +."
              : 'Your website shows a WhatsApp button that opens a chat with this number.'
          }
          disabled={off || empty('phone')}
          onChange={() => g.edit(toggleReach(draft, 'whatsapp'))}
        />
      </div>
      {box(
        'email',
        'Email',
        'Your business email in Settings. Members also see it in the app.',
        <input aria-label="Email" type="email" autoComplete="off" maxLength={GYM_CONTACT_EMAIL_MAX_CHARS} className="c-input" placeholder="hello@yourbusiness.com" {...typed('email')} />,
      )}
      <div className="c-field">
        <span className="c-label">Your links</span>
        <span className="c-hint">Each link shows as a button on your website. Leave a box empty to show none.</span>
        <div className="flex flex-col gap-3 pt-1">
          {GYM_PAGE_LINKS.map((link) => {
            const note = link === 'website' && problems[link] === undefined ? websiteNote(draft) : null;
            const about = problems[link] !== undefined ? `reach-${link}-problem` : note !== null ? `reach-${link}-note` : undefined;
            return (
              <div key={link} className="c-field">
                <label className="c-field">
                  <span className="c-s15 c-w5 c-t1">{GYM_PAGE_LINK_WORDS[link]}</span>
                  <input
                    aria-label={GYM_PAGE_LINK_WORDS[link]}
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={GYM_PAGE_LINK_MAX_CHARS}
                    value={draft.links[link]}
                    disabled={off}
                    onChange={(e) => g.edit(editLink(draft, link, e.target.value))}
                    placeholder={LINK_HINTS[link]}
                    aria-invalid={problems[link] !== undefined}
                    aria-describedby={about}
                    className="c-input"
                  />
                </label>
                <Problem id={`reach-${link}-problem`} text={problems[link]} />
                {note !== null ? (
                  <span id={`reach-${link}-note`} className="c-hint">
                    {note}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── THE BUSINESS'S OWN WORDS (Q9-b) ───────────────────────────────────────────

/** Ideas from Kd's list, each added by a press, never for the owner; one added already says so. */
function AddIdeas({ ideas, label, has, full, disabled, onAdd, words }) {
  if (ideas.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label}>
      <span className="c-s14 c-w6 c-t1">{label}</span>
      <span className="c-hint">Words in [square brackets] are for you to fill in.</span>
      <ul className="flex flex-col gap-2">
        {ideas.map((idea) => {
          const added = has(idea);
          const [first, second] = words(idea);
          return (
            <li key={first}>
              <button type="button" disabled={disabled || added || full} aria-pressed={added} onClick={() => onAdd(idea)} className={`c-wb-idea${added ? ' c-wb-idea-on' : ''}`}>
                <span className="flex flex-col gap-0.5 text-left min-w-0">
                  <span className="c-s15 c-w6 c-t1">{first}</span>
                  <span className="c-s14 c-t2">{second}</span>
                </span>
                {added ? <Check aria-hidden="true" className="w-4 h-4 flex-none" strokeWidth={3} /> : <Plus aria-hidden="true" className="w-4 h-4 flex-none" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Move up, Move down and Remove for one item of a list. */
function ItemButtons({ index, count, name, off, onMove, onRemove }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {count > 1 ? (
        <>
          <button type="button" disabled={off || index === 0} onClick={() => onMove(-1)} className="c-btn c-btn-sm c-btn-s" aria-label={`Move ${name} up`}>
            <ArrowUp aria-hidden="true" className="w-4 h-4" />
          </button>
          <button type="button" disabled={off || index === count - 1} onClick={() => onMove(1)} className="c-btn c-btn-sm c-btn-s" aria-label={`Move ${name} down`}>
            <ArrowDown aria-hidden="true" className="w-4 h-4" />
          </button>
        </>
      ) : null}
      <button type="button" disabled={off} onClick={onRemove} className="c-btn c-btn-sm c-btn-s" aria-label={`Remove ${name}`}>
        <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove
      </button>
    </div>
  );
}

/** Why choose us (Q9-b): up to four highlights, each a short title and one line. */
export function HighlightControls({ g, off, ideas = [] }) {
  const { draft, problems } = g;
  const full = draft.highlights.length >= GYM_PAGE_MAX_HIGHLIGHTS;
  return (
    <div className="flex flex-col gap-5">
      <div className="c-field">
        <span className="c-label">Your highlights</span>
        <span className="c-hint">
          {draft.highlights.length} of {GYM_PAGE_MAX_HIGHLIGHTS}. Each shows on your website with its title in bold.
        </span>
        {draft.highlights.length > 0 ? (
          <ol className="flex flex-col gap-4 pt-1" aria-label="Your highlights">
            {draft.highlights.map((h, i) => {
              const name = `highlight ${i + 1}`;
              const problem = problems[`highlight-${i}`];
              return (
                <li key={i} className="c-wb-item flex flex-col gap-2">
                  <label className="c-field">
                    <span className="c-s15 c-w5 c-t1">Title</span>
                    <input
                      aria-label={`Title of ${name}`}
                      value={h.title}
                      maxLength={GYM_PAGE_HIGHLIGHT_TITLE_CHARS}
                      disabled={off}
                      onChange={(e) => g.edit(editHighlight(draft, i, 'title', e.target.value))}
                      placeholder="Strength equipment"
                      aria-invalid={problem !== undefined}
                      aria-describedby={problem !== undefined ? `highlight-${i}-problem` : undefined}
                      className="c-input"
                    />
                  </label>
                  <label className="c-field">
                    <span className="c-s15 c-w5 c-t1">Line under it (optional)</span>
                    <input
                      aria-label={`Line under ${name}`}
                      value={h.line}
                      maxLength={GYM_PAGE_HIGHLIGHT_LINE_CHARS}
                      disabled={off}
                      onChange={(e) => g.edit(editHighlight(draft, i, 'line', e.target.value))}
                      placeholder="Free weights, racks and resistance machines"
                      className="c-input"
                    />
                  </label>
                  <Problem id={`highlight-${i}-problem`} text={problem} />
                  <ItemButtons
                    index={i}
                    count={draft.highlights.length}
                    name={name}
                    off={off}
                    onMove={(by) => g.edit(moveItem(draft, 'highlights', i, by))}
                    onRemove={() => g.edit(removeHighlight(draft, i))}
                  />
                </li>
              );
            })}
          </ol>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" disabled={off || full} onClick={() => g.edit(addHighlight(draft))} className="c-btn c-btn-sm c-btn-s">
            <Plus aria-hidden="true" className="w-4 h-4" /> Add a highlight
          </button>
          {full ? <span className="c-hint">Your website shows up to {GYM_PAGE_MAX_HIGHLIGHTS}. Remove one to add another.</span> : null}
        </div>
      </div>
      <AddIdeas
        ideas={ideas}
        label="Ideas to add"
        has={(idea) => hasHighlight(draft, idea)}
        full={full}
        disabled={off}
        words={(idea) => [idea.title, idea.line]}
        onAdd={(idea) => g.edit(addHighlight(draft, idea))}
      />
    </div>
  );
}

/** The special offer (Q9-b): a title, a line and its last day. Words only: prices and Join stay as they are. */
export function OfferControls({ g, off }) {
  const { draft, problems, today } = g;
  const offer = draft.offer;
  if (offer === null) {
    return (
      <div className="c-field">
        <span className="c-label">Special offer</span>
        <span className="c-hint">For example, no joining fee until the end of the month. It shows at the top of your website until its last day.</span>
        <button type="button" disabled={off} onClick={() => g.edit(startOffer(draft, today))} className="c-btn c-btn-sm c-btn-s self-start">
          <Plus aria-hidden="true" className="w-4 h-4" /> Add an offer
        </button>
      </div>
    );
  }
  const ended = offerEnded(offer, today);
  return (
    <div className="flex flex-col gap-4">
      <label className="c-field">
        <span className="c-label">Title</span>
        <input
          aria-label="Title of the offer"
          value={offer.title}
          maxLength={GYM_PAGE_OFFER_TITLE_CHARS}
          disabled={off}
          onChange={(e) => g.edit(editOffer(draft, 'title', e.target.value))}
          placeholder="No joining fee this month"
          aria-invalid={problems.offer !== undefined}
          aria-describedby={problems.offer !== undefined ? 'offer-problem' : undefined}
          className="c-input"
        />
      </label>
      <label className="c-field">
        <span className="c-label">More about it (optional)</span>
        <input
          aria-label="More about the offer"
          value={offer.line}
          maxLength={GYM_PAGE_OFFER_LINE_CHARS}
          disabled={off}
          onChange={(e) => g.edit(editOffer(draft, 'line', e.target.value))}
          placeholder="Join before the end of the month and pay no joining fee."
          className="c-input"
        />
      </label>
      <Problem id="offer-problem" text={problems.offer} />
      <div className="c-field">
        <span className="c-label">Last day of the offer</span>
        <DatePick
          label="Last day of the offer"
          value={offer.ends}
          min={today}
          max={dayAfter(today, GYM_PAGE_OFFER_MAX_DAYS)}
          today={today}
          onChange={(ends) => g.edit(editOffer(draft, 'ends', ends))}
          disabled={off}
        />
        <span className="c-hint">Visitors see it until the end of this day, then it comes off your website by itself.</span>
        <Problem id="offer-ends-problem" text={problems['offer-ends']} />
        {ended && problems['offer-ends'] === undefined ? (
          <span className="c-err" role="status">
            This offer ended on {closureDateLabel(offer.ends)}. Visitors no longer see it. Pick a new last day or remove it.
          </span>
        ) : null}
      </div>
      <p className="c-s14 c-t2">Your prices stay as they are. Give the offer when people join at the front desk.</p>
      <button type="button" disabled={off} onClick={() => g.edit(removeOffer(draft))} className="c-btn c-btn-sm c-btn-s self-start">
        <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove the offer
      </button>
    </div>
  );
}

/** Questions and answers (Q9-b): up to eight, in the order visitors read them. */
export function QuestionControls({ g, off, ideas = [] }) {
  const { draft, problems } = g;
  const full = draft.questions.length >= GYM_PAGE_MAX_QUESTIONS;
  return (
    <div className="flex flex-col gap-5">
      <div className="c-field">
        <span className="c-label">Your questions and answers</span>
        <span className="c-hint">
          {draft.questions.length} of {GYM_PAGE_MAX_QUESTIONS}. Visitors press a question to read its answer.
        </span>
        {draft.questions.length > 0 ? (
          <ol className="flex flex-col gap-4 pt-1" aria-label="Your questions and answers">
            {draft.questions.map((q, i) => {
              const name = `question ${i + 1}`;
              const problem = problems[`question-${i}`];
              return (
                <li key={i} className="c-wb-item flex flex-col gap-2">
                  <label className="c-field">
                    <span className="c-s15 c-w5 c-t1">Question</span>
                    <input
                      aria-label={`Question ${i + 1}`}
                      value={q.question}
                      maxLength={GYM_PAGE_QUESTION_CHARS}
                      disabled={off}
                      onChange={(e) => g.edit(editQuestion(draft, i, 'question', e.target.value))}
                      placeholder="Can I visit before joining?"
                      aria-invalid={problem !== undefined}
                      aria-describedby={problem !== undefined ? `question-${i}-problem` : undefined}
                      className="c-input"
                    />
                  </label>
                  <label className="c-field">
                    <span className="c-s15 c-w5 c-t1">Answer</span>
                    <textarea
                      aria-label={`Answer to question ${i + 1}`}
                      rows={3}
                      value={q.answer}
                      maxLength={GYM_PAGE_ANSWER_CHARS}
                      disabled={off}
                      onChange={(e) => g.edit(editQuestion(draft, i, 'answer', e.target.value))}
                      aria-invalid={problem !== undefined}
                      aria-describedby={problem !== undefined ? `question-${i}-problem` : undefined}
                      className="c-area"
                    />
                  </label>
                  <Problem id={`question-${i}-problem`} text={problem} />
                  <ItemButtons
                    index={i}
                    count={draft.questions.length}
                    name={name}
                    off={off}
                    onMove={(by) => g.edit(moveItem(draft, 'questions', i, by))}
                    onRemove={() => g.edit(removeQuestion(draft, i))}
                  />
                </li>
              );
            })}
          </ol>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" disabled={off || full} onClick={() => g.edit(addQuestion(draft))} className="c-btn c-btn-sm c-btn-s">
            <Plus aria-hidden="true" className="w-4 h-4" /> Add a question
          </button>
          {full ? <span className="c-hint">Your website shows up to {GYM_PAGE_MAX_QUESTIONS}. Remove one to add another.</span> : null}
        </div>
      </div>
      <AddIdeas
        ideas={ideas}
        label="Questions people often ask"
        has={(idea) => hasQuestion(draft, idea)}
        full={full}
        disabled={off}
        words={(idea) => [idea.question, idea.answer]}
        onAdd={(idea) => g.edit(addQuestion(draft, idea))}
      />
    </div>
  );
}

/** Get in touch: the form adds people to Leads, and the same form can sit on the business's own website. */
// ── SECTIONS OF THE BUSINESS'S OWN (Q10) ──────────────────────────────────────

/** One section of the business's own: its title, its words and up to three photos, and Remove, asked first. `onRemoved` is
 *  told once it is gone from the draft (the part's box closes). */
export function SectionControls({ g, off, mayChange, id, onRemoved = null }) {
  const { draft, problems } = g;
  const [asking, setAsking] = useState(false);
  const one = sectionOf(draft, id);
  if (one === null) return null;
  const title = oneLine(one.title);
  const problem = problems[`section-${id}`];
  const named = title === '' ? 'this section' : title;
  return (
    <div className="flex flex-col gap-4">
      <label className="c-field">
        <span className="c-label">Title</span>
        <input
          aria-label={title === '' ? 'Title of the new section' : `Title of ${title}`}
          value={one.title}
          maxLength={GYM_PAGE_SECTION_TITLE_CHARS}
          disabled={off}
          onChange={(e) => g.edit(editSection(draft, id, 'title', e.target.value))}
          placeholder="Kids classes"
          aria-invalid={problem !== undefined}
          aria-describedby={problem !== undefined ? `section-${id}-problem` : undefined}
          className="c-input"
        />
        <span className="c-hint">Its heading on your website, and its name in your website&apos;s menu.</span>
        <Problem id={`section-${id}-problem`} text={problem} />
      </label>
      <label className="c-field">
        <span className="c-label">What it says</span>
        <textarea
          aria-label={`What it says about ${named}`}
          rows={5}
          maxLength={GYM_PAGE_SECTION_WORDS_CHARS}
          value={one.words}
          disabled={off}
          onChange={(e) => g.edit(editSection(draft, id, 'words', e.target.value))}
          placeholder="Who it is for, the days and times, and how to join in."
          className="c-area"
        />
        <span className="c-hint">
          {one.words.length.toLocaleString('en')} of {GYM_PAGE_SECTION_WORDS_CHARS.toLocaleString('en')} characters
        </span>
      </label>
      <PhotoControls g={g} off={off} mayChange={mayChange} place={id} title={one.title} />
      {mayChange ? (
        <button type="button" disabled={off} onClick={() => setAsking(true)} className="c-btn c-btn-s c-btn-sm c-btn-wrap self-start">
          <Trash2 aria-hidden="true" className="w-4 h-4" /> Remove {named}
        </button>
      ) : null}
      {asking ? (
        <Question
          title={title === '' ? 'Remove this section?' : `Remove ${title}?`}
          confirmLabel="Remove section"
          cancelLabel="Keep it"
          onConfirm={() => {
            setAsking(false);
            g.edit(removeSection(draft, id));
            onRemoved?.();
          }}
          onCancel={() => setAsking(false)}
        >
          <p className="c-s15 c-t2">Its words and photos are deleted for good when you save. Hiding it instead keeps them for later.</p>
        </Question>
      ) : null}
    </div>
  );
}

/** Add a section: one of the ideas for the business's kind (a title only), or one of its own. `onAdded(id)` is told the new
 *  section's id. */
export function AddSection({ g, off, ideas = [], onAdded = null }) {
  const { draft } = g;
  const full = draft.sections.length >= GYM_PAGE_MAX_SECTIONS;
  const add = (title) => {
    const added = addSection(draft, title);
    if (added.id === null) return;
    g.edit(added.draft);
    onAdded?.(added.id);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={off || full} onClick={() => add('')} className="c-btn c-btn-sm c-btn-s">
          <Plus aria-hidden="true" className="w-4 h-4" /> Add a section
        </button>
        <span className="c-hint">
          {full
            ? `Your website shows up to ${GYM_PAGE_MAX_SECTIONS} sections of your own. Remove one to add another.`
            : `${draft.sections.length} of ${GYM_PAGE_MAX_SECTIONS} sections of your own`}
        </span>
      </div>
      {ideas.length > 0 ? (
        <div className="flex flex-col gap-2" role="group" aria-label="Section ideas">
          <span className="c-s14 c-w6 c-t1">Ideas to add</span>
          <ul className="flex flex-col gap-2">
            {ideas.map((idea) => {
              const added = hasSection(draft, idea);
              return (
                <li key={idea}>
                  <button type="button" disabled={off || added || full} aria-pressed={added} onClick={() => add(idea)} className={`c-wb-idea${added ? ' c-wb-idea-on' : ''}`}>
                    <span className="c-s15 c-w6 c-t1">{idea}</span>
                    {added ? <Check aria-hidden="true" className="w-4 h-4 flex-none" strokeWidth={3} /> : <Plus aria-hidden="true" className="w-4 h-4 flex-none" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** The question "More sections": every section of the business's own, each in its own box, and Add a section. */
export function SectionsControls({ g, off, mayChange, ideas = [] }) {
  const { draft } = g;
  return (
    <div className="flex flex-col gap-5">
      {draft.sections.length > 0 ? (
        <ol className="flex flex-col gap-4" aria-label="Your sections">
          {draft.sections.map((one) => (
            <li key={one.id} className="c-wb-item">
              <SectionControls g={g} off={off} mayChange={mayChange} id={one.id} />
            </li>
          ))}
        </ol>
      ) : null}
      {mayChange ? <AddSection g={g} off={off} ideas={ideas} /> : null}
    </div>
  );
}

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

/** The person a part's words are about, inside a sentence: "a trainer", "a team member". */
const aOne = (one) => (/^[aeiou]/i.test(one) ? `an ${one}` : `a ${one}`);

/** One coach (Q11): who they are, from the staff or typed, the name, role and words the website shows, their photo, and the
 *  tick that they agreed to be on the website, without which nobody sees them. */
export function CoachControls({ g, gym, off, mayChange, id, index, count }) {
  const { draft, page, problems } = g;
  const [asking, setAsking] = useState(false);
  const c = coachOf(draft, id);
  if (c === null) return null;
  const words = coachesWords(gym?.orgType);
  const staff = page?.staff ?? [];
  const name = oneLine(c.name);
  const who = name === '' ? `this ${words.one}` : name;
  const problem = problems[`coach-${id}`];
  const onStaff = coachOnStaff(c, page);
  const seen = draft.parts.includes('coaches') && coachSeen(c, page);
  // Somebody linked who has left, and is not on the list any more, is still named in the list as they were.
  const listed = c.staffUserId === null || staff.some((s) => s.userId === c.staffUserId);
  // Why visitors do not see them, where the tick under it does not say so itself.
  let why = null;
  if (!onStaff) why = 'Not shown: no longer on your staff.';
  else if (c.agreed && name === '') why = 'Not shown until it has a name.';
  else if (c.agreed && !seen) why = `Not shown: ${words.title} is hidden.`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="c-s16 c-w6 c-t1 mr-auto">{name === '' ? `New ${words.one}` : name}</span>
        <span className={seen ? 'c-tag c-tag-good' : 'c-tag c-tag-plain'}>{seen ? 'Shown' : 'Not shown'}</span>
      </div>
      {why !== null ? <p className="c-s14 c-t2">{why}</p> : null}
      <div className={c.agreed ? undefined : 'c-callout'}>
        <Tick
          checked={c.agreed}
          label={`${name === '' ? `This ${words.one}` : name} agreed to be on our website`}
          hint="Ask them first. Until this is ticked, visitors don’t see them."
          disabled={off}
          onChange={() => g.edit(toggleCoachAgreed(draft, id))}
        />
      </div>
      <div className="c-field">
        <span className="c-label" aria-hidden="true">
          Who is it
        </span>
        <PickList
          chips={false}
          label={`Who ${who} is`}
          options={[
            { value: '', label: 'Someone not on your staff list' },
            ...(listed ? [] : [{ value: c.staffUserId, label: name === '' ? 'Somebody who has left' : `${name} (has left)` }]),
            ...staff.map((s) => ({ value: s.userId, label: s.name })),
          ]}
          value={c.staffUserId ?? ''}
          disabled={off}
          onChange={(userId) => g.edit(pickCoachPerson(draft, id, staff.find((s) => s.userId === userId) ?? null, staff))}
        />
        <span className="c-hint">
          {c.staffUserId === null
            ? `Pick them if they are on your staff, so they come off your website when they leave.`
            : 'They come off your website by themselves if they leave your staff.'}
        </span>
      </div>
      <label className="c-field">
        <span className="c-label">Name on your website</span>
        <input
          className="c-input"
          aria-label={name === '' ? `Name of the new ${words.one}` : `Name of ${name}`}
          value={c.name}
          maxLength={GYM_PAGE_COACH_NAME_CHARS}
          disabled={off}
          placeholder="Sam O."
          onChange={(e) => g.edit(editCoach(draft, id, 'name', e.target.value))}
          aria-invalid={problem !== undefined}
          aria-describedby={problem !== undefined ? `coach-${id}-problem` : undefined}
        />
        <span className="c-hint">As visitors will read it. A first name and an initial is enough.</span>
        <Problem id={`coach-${id}-problem`} text={problem} />
      </label>
      <label className="c-field">
        <span className="c-label">Role</span>
        <input
          className="c-input"
          aria-label={`Role of ${who}`}
          value={c.role}
          maxLength={GYM_PAGE_COACH_ROLE_CHARS}
          disabled={off}
          placeholder={`Head ${words.one}`}
          onChange={(e) => g.edit(editCoach(draft, id, 'role', e.target.value))}
        />
        <span className="c-hint">Optional.</span>
      </label>
      <label className="c-field">
        <span className="c-label">About them</span>
        <textarea
          className="c-area"
          aria-label={`About ${who}`}
          rows={3}
          value={c.words}
          maxLength={GYM_PAGE_COACH_WORDS_CHARS}
          disabled={off}
          placeholder="What they teach, and how long they have done it."
          onChange={(e) => g.edit(editCoach(draft, id, 'words', e.target.value))}
        />
        <span className="c-hint">
          Optional. {c.words.length.toLocaleString('en')} of {GYM_PAGE_COACH_WORDS_CHARS.toLocaleString('en')} characters
        </span>
      </label>
      <PhotoControls g={g} off={off} mayChange={mayChange} place={coachSpot(id)} title={c.name} />
      {mayChange ? (
        <ItemButtons index={index} count={count} name={who} off={off} onMove={(by) => g.edit(moveItem(draft, 'coaches', index, by))} onRemove={() => setAsking(true)} />
      ) : null}
      {asking ? (
        <Question
          title={name === '' ? `Remove this ${words.one}?` : `Remove ${name}?`}
          confirmLabel="Remove"
          cancelLabel="Keep them"
          onConfirm={() => {
            setAsking(false);
            g.edit(removeCoach(draft, id));
          }}
          onCancel={() => setAsking(false)}
        >
          <p className="c-s15 c-t2">Their name, words and photo come off your website and are deleted when you save.</p>
        </Question>
      ) : null}
    </div>
  );
}

/** The question and the part's box for the coaches (Q11): each coach in a box of their own, and Add. */
export function CoachesControls({ g, gym, off, mayChange }) {
  const { draft } = g;
  const words = coachesWords(gym?.orgType);
  const full = draft.coaches.length >= GYM_PAGE_MAX_COACHES;
  const add = () => {
    const added = addCoach(draft);
    if (added.id !== null) g.edit(added.draft);
  };
  return (
    <div className="flex flex-col gap-5">
      {draft.coaches.length > 0 ? (
        <ol className="flex flex-col gap-4" aria-label={words.title}>
          {draft.coaches.map((c, index) => (
            <li key={c.id} id={`coach-box-${c.id}`} className="c-wb-item">
              <CoachControls g={g} gym={gym} off={off} mayChange={mayChange} id={c.id} index={index} count={draft.coaches.length} />
            </li>
          ))}
        </ol>
      ) : null}
      {mayChange ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={off || full} onClick={add} className="c-btn c-btn-sm c-btn-s">
            <Plus aria-hidden="true" className="w-4 h-4" /> Add {aOne(words.one)}
          </button>
          <span className="c-hint">
            {full
              ? `Your website shows up to ${GYM_PAGE_MAX_COACHES} people here. Remove one to add another.`
              : `${draft.coaches.length} of ${GYM_PAGE_MAX_COACHES} people`}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The classes (Q11): the next seven days of the timetable, read from Classes, with nothing to type here. `asked`: in the
 *  questions, where the tick shows or hides the part (the part's own box has Hide this part). */
export function ClassesControls({ g, gym, off, guard, asked = false }) {
  const { draft, page } = g;
  const count = page?.timetable?.classes.length ?? 0;
  const words = coachesWords(gym?.orgType);
  const place = placeFor(gym?.slug, viewerPrivileges(gym), count === 0 ? 'addClass' : 'classes');
  const shown = draft.parts.includes('classes');
  return (
    <div className="flex flex-col gap-3">
      <p className="c-s15 c-t2">
        {count === 0
          ? 'You have no classes in the next 7 days. Visitors don’t see this part until there are some.'
          : 'Your website shows your classes for the next 7 days, as Classes has them, and moves on by itself each day.'}
      </p>
      <p className="c-s14 c-t2">{`A class’s ${words.one} is named only if they are shown under ${words.title}. Video links of online classes are never shown.`}</p>
      {place === null ? (
        <p className="c-s14 c-t2">Staff who manage the timetable add classes in Classes.</p>
      ) : (
        <PlaceLink to={place} guard={guard}>
          {count === 0 ? 'Add a class' : 'Open Classes'}
        </PlaceLink>
      )}
      {asked ? (
        <Tick
          checked={shown}
          label="Show your classes on your website"
          disabled={off}
          onChange={() => g.edit(shown ? hidePart(draft, 'classes') : showPart(draft, 'classes'))}
        />
      ) : null}
    </div>
  );
}
