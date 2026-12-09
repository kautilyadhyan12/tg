import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, EyeOff, Loader2, Pencil, Plus } from 'lucide-react';
import { GYM_PAGE_PART_WORDS, orgWords } from '@app/shared';
import { orgService } from '../../api/orgsApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { Question } from '../../components/console/ConsoleBoxes';
import { GymPageView } from '../GymPublicPage';
import { embedCode, gymPageUrl } from '../gymPublicView';
import { ColourPicker, LookPicker, LookSwitch, ScreenSwitch } from './GymPageLook';
import {
  AboutControls,
  ContactControls,
  FacilityControls,
  HoursNote,
  LinkRow,
  LogoControls,
  MembershipControls,
  PhotoControls,
  ShowTick,
  TopNote,
} from './GymPageParts';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import { useConsoleOrg } from './useConsoleOrg';
import { useGymPageDraft } from './useGymPageDraft';
import { useLeaveGuard } from './useLeaveGuard';
import { hiddenParts, hidePart, movePart, pageDraft, previewPage, setupDraft, showPart } from './gymPageView';

// YOUR PAGE (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11): the business's own page, set up on the page itself (Kd,
// 2026-12-09: "set up your site in the site itself ... add remove edit etc just like canva templates"; then "ask the
// business they fill up things and are shown the page at last after that there they can edit"). A page never saved starts
// with six short steps, each one skippable; then, and every time after, Your page is the page as visitors see it, each
// part with its Edit bar: Edit opens its box under the bar, and the part moves up or down or is hidden; Add section brings
// a hidden one back. Everything waits for Save, pinned at the foot of the window. Only the owner changes it (the server's
// `org.manage`); other staff who keep leads see the page and copy its link.

const STEPS = [
  { key: 'look', title: 'Pick a look', line: 'How your page looks to visitors. You can change it any time.' },
  { key: 'logo', title: 'Add your logo', line: 'It goes in the bar at the top of your page. With no logo, your name is shown there.' },
  { key: 'about', title: 'Tell people about you', line: 'A few lines on what people like about your place.' },
  { key: 'memberships', title: 'Choose the memberships to show', line: 'Each one shows with a button to join or book a trial.' },
  { key: 'facilities', title: 'Tick your facilities', line: 'What people will find when they visit.' },
  { key: 'photos', title: 'Add photos', line: 'The first one is the big photo at the top of your page.' },
];

/** What each step changes, put back as it was when the step began if the step is skipped. */
const STEP_FIELDS = {
  look: ['look', 'colour'],
  logo: ['logo'],
  about: ['about'],
  memberships: ['memberships'],
  facilities: ['facilities', 'ownFacilities'],
  photos: ['photos'],
};

export default function ConsoleGymPage() {
  const { orgSlug } = useParams();
  const { loading, error, org, notFound, reload } = useConsoleOrg(orgSlug);
  if (loading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your page…" newLook />
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={error} onRetry={reload} newLook />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find an organisation you run at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your organisations
          </Link>
        </section>
      </div>
    );
  }
  return <YourPage key={org.id} org={org} />;
}

function YourPage({ org }) {
  const words = orgWords(org.orgType);
  const readOnly = consoleIsReadOnly(org);
  const start = useCallback((page) => (page.setUp === false && page.mayChange && !readOnly ? setupDraft(page) : pageDraft(page)), [readOnly]);
  const g = useGymPageDraft(org.id, words, start);
  const { page } = g;
  const mayChange = page?.mayChange === true && !readOnly;
  const off = g.busy || g.preparing || g.preparingLogo || !mayChange;
  /** The first steps: shown for a page never saved, to its owner, until they are done or skipped. */
  const [setupOver, setSetupOver] = useState(false);
  const [step, setStep] = useState(0);
  const inSetup = page !== null && page.setUp === false && mayChange && !setupOver;

  // Leaving with changes not saved asks first, in the middle of the window.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(null);
  const ask = useCallback((to) => setLeaving({ go: typeof to === 'function' ? to : null, to: typeof to === 'string' ? to : null }), []);
  useLeaveGuard(mayChange && g.changed, ask, pathname);

  /** Phone or Computer, on a screen wide enough to draw a computer's page; a phone's screen draws the phone's. */
  const [wide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 900);
  const [size, setSize] = useState(wide ? 'computer' : 'phone');

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const link = page === null ? '' : gymPageUrl(origin, page.slug);
  const code = page === null ? '' : embedCode(origin, page.slug, org.name ?? '');

  let body;
  if (g.loadError !== null) {
    body = <p className="c-s15 c-t2">{g.loadError}</p>;
  } else if (page === null) {
    body = (
      <p className="c-s14 c-t2 flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>
    );
  } else if (inSetup) {
    body = (
      <Setup
        g={g}
        org={org}
        off={off}
        mayChange={mayChange}
        step={step}
        onStep={setStep}
        onDone={() => {
          setSetupOver(true);
          window.scrollTo?.(0, 0);
        }}
      />
    );
  } else {
    body = <Editor g={g} org={org} off={off} mayChange={mayChange} link={link} code={code} size={size} />;
  }

  return (
    <>
      {inSetup ? body : (
        <div className="c-page c-pged">
          <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-6">
            <div className="flex flex-col gap-1.5 min-w-0">
              <p className="c-eyebrow">People</p>
              <h1 className="c-h1">Your page</h1>
              <p className="c-sub">The page anyone can open from your link. People who send its form are added to your leads.</p>
            </div>
            {wide && page !== null ? <ScreenSwitch value={size} onChange={setSize} /> : null}
          </header>
          {body}
        </div>
      )}
      {leaving !== null ? (
        <Question
          title="Leave this page?"
          confirmLabel="Leave this page"
          cancelLabel="Stay here"
          onConfirm={() => {
            setLeaving(null);
            if (leaving.go !== null) leaving.go();
            else navigate(leaving.to);
          }}
          onCancel={() => setLeaving(null)}
        >
          <p className="c-s15 c-t2">Your changes to your page are not saved. If you leave now, they will be lost.</p>
        </Question>
      ) : null}
    </>
  );
}

/** The first steps, one at a time: Back, Skip and Next pinned at the foot; Skip leaves the step as it was. */
function Setup({ g, org, off, mayChange, step, onStep, onDone }) {
  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const [began, setBegan] = useState(() => ({ step, draft: g.draft }));
  const go = (next) => {
    setBegan({ step: next, draft: g.draft });
    onStep(next);
    window.scrollTo?.(0, 0);
  };
  const forward = () => (last ? onDone() : go(step + 1));
  const skip = () => {
    const was = began.step === step ? began.draft : g.draft;
    const kept = Object.fromEntries(STEP_FIELDS[current.key].map((field) => [field, was[field]]));
    g.edit({ ...g.draft, ...kept });
    forward();
  };
  const controls = {
    look: (
      <div className="flex flex-col gap-5">
        <div className="c-field">
          <span className="c-label">Look</span>
          <LookPicker value={g.draft.look} colour={g.draft.colour} disabled={off} onChange={(look) => g.edit({ ...g.draft, look })} />
        </div>
        <div className="c-field">
          <span className="c-label">Colour</span>
          <span className="c-hint">Used for your buttons and highlights.</span>
          <ColourPicker value={g.draft.colour} look={g.draft.look} disabled={off} onChange={(colour) => g.edit({ ...g.draft, colour })} />
        </div>
      </div>
    ),
    logo: <LogoControls g={g} gym={org} off={off} mayChange={mayChange} />,
    about: <AboutControls g={g} off={off} />,
    memberships: <MembershipControls g={g} gym={org} off={off} guard />,
    facilities: <FacilityControls g={g} off={off} mayChange={mayChange} />,
    photos: <PhotoControls g={g} off={off} mayChange={mayChange} />,
  };
  return (
    <div className="c-page" data-testid="page-setup">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex flex-col gap-1.5 min-w-0">
          <p className="c-eyebrow">
            Set up your page · Step {step + 1} of {STEPS.length}
          </p>
          <h1 className="c-h1">{current.title}</h1>
          <p className="c-sub">{current.line}</p>
        </div>
        <button type="button" onClick={onDone} className="c-btn c-btn-s self-start md:self-auto">
          Skip to my page
        </button>
      </header>
      <section className="c-card p-5 md:p-6 flex flex-col gap-4 c-narrow" aria-label={current.title}>
        {controls[current.key]}
      </section>
      <div className="c-save-stuck flex flex-wrap items-center gap-3">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)} className="c-btn c-btn-s c-btn-lg">
            Back
          </button>
        ) : null}
        <button type="button" onClick={skip} className="c-btn c-btn-s c-btn-lg">
          Skip
        </button>
        <button type="button" onClick={forward} disabled={g.preparing || g.preparingLogo} className="c-btn c-btn-p c-btn-lg">
          {last ? 'See my page' : 'Next'}
        </button>
        <span className="c-s14 c-t2">Nothing is on your page until you see it and press Save.</span>
      </div>
    </div>
  );
}

/** The page as visitors see it with what is not saved yet, each part under its Edit bar. */
function Editor({ g, org, off, mayChange, link, code, size }) {
  const { page, draft } = g;
  /** The part whose Edit box is open: a part's name, `top`, `contact`, `add`, or null. */
  const [open, setOpen] = useState(null);
  /** The business's opening hours, which the page shows and Settings holds. */
  const [hours, setHours] = useState({ value: null, failed: false });

  useEffect(() => {
    let gone = false;
    orgService.getHours(org.id).then(
      (res) => {
        if (!gone) setHours({ value: res.data.hours, failed: false });
      },
      () => {
        if (!gone) setHours({ value: null, failed: true });
      },
    );
    return () => {
      gone = true;
    };
  }, [org.id]);

  const shown = previewPage(draft, page, org, hours.value);
  const pictures = g.photos.map((photo, i) => ({ key: photo.key, src: photo.src, alt: `${shown.name}, photo ${i + 1} of ${g.photos.length}` }));
  const guard = g.changed;
  const toggle = (name) => setOpen((was) => (was === name ? null : name));

  const box = (name, title, children) =>
    open === name ? (
      <div className="c-pged-box" role="region" aria-label={`Edit ${title}`}>
        {children}
        <button type="button" onClick={() => setOpen(null)} className="c-btn c-btn-s c-btn-sm self-start">
          <Check aria-hidden="true" className="w-4 h-4" /> Done
        </button>
      </div>
    ) : null;

  const bar = (name, title, tools = null) => (
    <div className="c-pged-barwrap">
      <div className="c-pged-bar" role="group" aria-label={title}>
        <span className="c-pged-name c-s15 c-w6 c-t1 mr-auto">{title}</span>
        <button type="button" onClick={() => toggle(name)} aria-expanded={open === name} className="c-btn c-btn-s c-btn-sm">
          <Pencil aria-hidden="true" className="w-4 h-4" /> Edit
        </button>
        {tools}
      </div>
    </div>
  );

  const editor = mayChange
    ? {
        top: (node) => (
          <div className="c-pged-part" data-part="top">
            {bar('top', 'Top of your page')}
            {box(
              'top',
              'Top of your page',
              <>
                <LogoControls g={g} gym={org} off={off} mayChange={mayChange} />
                <TopNote gym={org} guard={guard} />
              </>,
            )}
            {node}
          </div>
        ),
        part: (name, node) => {
          const title = GYM_PAGE_PART_WORDS[name];
          const at = draft.parts.indexOf(name);
          const controls = {
            about: <AboutControls g={g} off={off} />,
            memberships: <MembershipControls g={g} gym={org} off={off} guard={guard} />,
            facilities: <FacilityControls g={g} off={off} mayChange={mayChange} />,
            photos: <PhotoControls g={g} off={off} mayChange={mayChange} />,
            hours: <HoursNote gym={org} guard={guard} />,
          };
          return (
            <div className="c-pged-part" data-part={name}>
              {bar(
                name,
                title,
                <>
                  <button type="button" disabled={off || at <= 0} onClick={() => g.edit(movePart(draft, name, -1))} aria-label={`Move ${title} up`} className="c-btn c-btn-s c-btn-sm">
                    <ArrowUp aria-hidden="true" className="w-4 h-4" /> <span className="c-pged-word">Up</span>
                  </button>
                  <button
                    type="button"
                    disabled={off || at >= draft.parts.length - 1}
                    onClick={() => g.edit(movePart(draft, name, 1))}
                    aria-label={`Move ${title} down`}
                    className="c-btn c-btn-s c-btn-sm"
                  >
                    <ArrowDown aria-hidden="true" className="w-4 h-4" /> <span className="c-pged-word">Down</span>
                  </button>
                  <button
                    type="button"
                    disabled={off}
                    onClick={() => {
                      if (open === name) setOpen(null);
                      g.edit(hidePart(draft, name));
                    }}
                    aria-label={`Hide ${title}`}
                    className="c-btn c-btn-s c-btn-sm"
                  >
                    <EyeOff aria-hidden="true" className="w-4 h-4" /> Hide
                  </button>
                </>,
              )}
              {box(name, title, controls[name])}
              {node}
            </div>
          );
        },
        contact: (node) => (
          <div className="c-pged-part" data-part="contact">
            {bar('contact', 'Get in touch')}
            {box('contact', 'Get in touch', <ContactControls code={code} />)}
            {node}
          </div>
        ),
        add: () => {
          const hidden = hiddenParts(draft);
          return (
            <div className="c-pged-part" data-part="add">
              <div className="c-pged-bar">
                <button type="button" onClick={() => toggle('add')} aria-expanded={open === 'add'} disabled={off} className="c-btn c-btn-s c-btn-sm">
                  <Plus aria-hidden="true" className="w-4 h-4" /> Add section
                </button>
              </div>
              {open === 'add' ? (
                <div className="c-pged-box" role="region" aria-label="Add section">
                  {hidden.length === 0 ? (
                    <p className="c-s14 c-t2">Every section is already on your page.</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {hidden.map((name) => (
                        <li key={name} className="flex flex-wrap items-center gap-3">
                          <span className="c-s15 c-w5 c-t1">{GYM_PAGE_PART_WORDS[name]}</span>
                          <button
                            type="button"
                            onClick={() => {
                              g.edit(showPart(draft, name));
                              setOpen(null);
                            }}
                            aria-label={`Add ${GYM_PAGE_PART_WORDS[name]}`}
                            className="c-btn c-btn-s c-btn-sm"
                          >
                            <Plus aria-hidden="true" className="w-4 h-4" /> Add
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <span className="c-hint">A section you add goes where this button is.</span>
                  <button type="button" onClick={() => setOpen(null)} className="c-btn c-btn-s c-btn-sm self-start">
                    <Check aria-hidden="true" className="w-4 h-4" /> Done
                  </button>
                </div>
              ) : null}
            </div>
          );
        },
      }
    : null;

  const status = g.error ?? g.done ?? (g.changed ? (page.setUp ? 'Not saved yet. Press Save to put your changes on your page.' : 'Not saved yet. Press Save to set up your page.') : page.shown ? 'Your page is on. Press Edit on any part to change it.' : 'Your page is off. Tick Show my page and press Save to put it online.');

  return (
    <>
      {!mayChange ? (
        <p className="c-s15 c-t2">{page.mayChange ? readOnlyNote(org.orgType) : 'Only the owner can change this page. You can copy its link.'}</p>
      ) : null}
      <section className="c-card p-5 md:p-6 c-pged-set" aria-label="Page settings">
        <div className="flex flex-col gap-5 min-w-0">
          {mayChange ? <ShowTick g={g} off={off} /> : null}
          <LinkRow link={link} shown={page.shown} />
        </div>
        {mayChange ? (
          <div className="flex flex-col gap-4 min-w-0">
            <div className="c-field">
              <span className="c-label">Look</span>
              <LookSwitch value={draft.look} onChange={(look) => g.edit({ ...draft, look })} />
            </div>
            <div className="c-field">
              <span className="c-label">Colour</span>
              <ColourPicker value={draft.colour} look={draft.look} disabled={off} onChange={(colour) => g.edit({ ...draft, colour })} />
            </div>
          </div>
        ) : null}
      </section>
      {mayChange ? null : <p className="c-s14 c-t2">Your page as visitors see it.</p>}
      {hours.failed ? <p className="c-s14 c-t2">Your opening hours could not be loaded, so they are left out here.</p> : null}
      <div className="c-pged-frame" data-testid="page-frame" data-size={size}>
        <GymPageView page={shown} photos={pictures} logoSrc={g.logoSrc} send={null} preview editor={editor} />
      </div>
      {mayChange ? (
        <div className="c-save-stuck flex flex-wrap items-center gap-3">
          <p
            className="c-s14 c-w5 w-full md:w-auto md:mr-auto"
            role={g.error !== null ? 'alert' : 'status'}
            style={{ color: g.error !== null ? 'var(--bad)' : g.done !== null ? 'var(--good)' : 'var(--t2)' }}
          >
            {status}
          </p>
          {g.changed ? (
            <button type="button" onClick={() => g.cancel()} disabled={g.busy || g.preparing} className="c-btn c-btn-s c-btn-lg">
              Cancel
            </button>
          ) : null}
          <button type="button" onClick={() => void g.save()} disabled={off || !g.changed} className="c-btn c-btn-p c-btn-lg">
            {g.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Save
          </button>
        </div>
      ) : null}
    </>
  );
}
