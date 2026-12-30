import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Eye, EyeOff, Loader2, Pencil } from 'lucide-react';
import { GYM_PAGE_PART_WORDS, WEBSITE_TAKEN_DOWN_WORDS, coachesWords, gymPageSectionIdSchema, isCoachSpot, isPhotoPlace, partWords, showsWheel } from '@app/shared';
import { orgService } from '../../api/orgsApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { AskSheet, Question } from '../../components/console/ConsoleBoxes';
import { GymPageView } from '../GymPublicPage';
import { embedCode, gymPageUrl } from '../gymPublicView';
import { ColourPicker, LookPicker, LookSwitch, ScreenSwitch, StillHere, WheelLine } from './GymPageLook';
import {
  AboutControls,
  AddSection,
  ClassesControls,
  CoachesControls,
  ContactControls,
  FacilityControls,
  HeadlineControls,
  HighlightControls,
  HoursNote,
  LinkRow,
  LogoControls,
  MembershipControls,
  OfferControls,
  PhotoControls,
  QuestionControls,
  ReachControls,
  SectionControls,
  SectionsControls,
  Tick,
  TopNote,
} from './GymPageParts';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import { pageSuggestions } from './pageWords';
import { useConsoleOrg } from './useConsoleOrg';
import { useGymPageDraft } from './useGymPageDraft';
import { useBackAsks } from './useBackAsks';
import { useLeaveGuard } from './useLeaveGuard';
import {
  askDraft,
  builderPage,
  coachesToAsk,
  coachesWaiting,
  draftProblems,
  hiddenParts,
  hidePart,
  leaveSaveWords,
  movePart,
  pageChanged,
  pageDraft,
  photosIn,
  problemPart,
  sectionOf,
  showPart,
} from './gymPageView';
import { CardBox, CardPanel, CardPreview, VisitsBox } from './WebsiteCardBox';
import { useCardSketch, useWebsiteCard } from './useWebsiteCard';
import { copiedLink, ownLink } from './websiteCard';
import { dayOf } from '../../utils/dayAndTime';
import { getItem, removeItem, setItem } from '../../utils/storage';

// YOUR WEBSITE (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11): the business's own website, built full screen, one
// question at a time, with the real website building beside the questions (Kd, 2026-12-09: "like chatgpt ... it asks the
// business one question at a time and the site builds beside it ... at the end here is your website ... press any part to
// change it"). Every question can be skipped, and each part has its own photos (Kd, 2026-12-09). Then, and every time
// after, the website is shown whole: pressing a part opens its own box in the side panel, where it also moves up or down
// or is hidden. Nothing is online until Publish; Save changes and Take offline after. Only the owner changes it (the
// server's `org.manage`); other staff who keep leads see it and copy its link.

const QUESTIONS = [
  { key: 'headline', part: 'top', title: 'Your headline', line: 'The big words at the top of your website. Pick an idea and change it as you like.', fields: ['headline'] },
  { key: 'logo', part: 'top', title: 'Your logo', line: 'It goes in the bar at the top of your website, and beside your name in the app. No logo? Skip this, and your name is shown there.', fields: ['logo'] },
  { key: 'main', part: 'top', title: 'The big photo at the top', line: 'The first photo people see. No photo? Skip this.', fields: ['photos'] },
  { key: 'about', part: 'about', title: 'About us', line: 'A few lines about your business, and up to 3 photos. Pick an idea and change it as you like.', fields: ['about', 'photos'] },
  {
    key: 'highlights',
    part: 'highlights',
    title: 'Why choose us',
    line: 'Up to 4 things that make your business stand out. Press an idea to add it, or write your own.',
    fields: ['highlights'],
  },
  { key: 'memberships', part: 'memberships', title: 'Your memberships', line: 'Each one you tick shows with a button to join or book a trial. Add up to 3 photos too.', fields: ['memberships', 'photos'] },
  { key: 'offer', part: 'offer', title: 'A special offer', line: 'Running an offer? It shows at the top of your website until its last day. No offer? Skip this.', fields: ['offer'] },
  {
    key: 'classes',
    part: 'classes',
    title: 'Your classes',
    line: 'Your website can show your timetable for the next 7 days, straight from Classes. There is nothing to type here.',
    fields: ['parts'],
  },
  { key: 'facilities', part: 'facilities', title: 'Your facilities', line: 'What people will find when they visit, with up to 3 photos.', fields: ['facilities', 'ownFacilities', 'photos'] },
  {
    key: 'coaches',
    part: 'coaches',
    // Called by the business's kind's own word (Q11): "Your trainers", "Your teachers", "Your team".
    title: (gym) => (gym?.orgType === 'clinic' ? 'Your team' : `Your ${coachesWords(gym?.orgType).title.toLowerCase()}`),
    line: (gym) =>
      `Add each ${coachesWords(gym?.orgType).one} with a photo and a few lines, up to 12. Nobody is shown until you tick that they agreed. Rather not? Skip this.`,
    fields: ['coaches', 'parts', 'photos'],
  },
  {
    key: 'questions',
    part: 'faq',
    title: 'FAQ',
    line: 'Answer what people ask before they join. Press a question to add it, then fill in its answer. Add up to 3 photos too.',
    fields: ['questions', 'photos'],
  },
  {
    key: 'sections',
    part: 'sections',
    title: 'Sections of your own',
    line: 'Anything else to show, such as kids classes? Add up to 6 sections, each with its words and up to 3 photos. Nothing to add? Skip this.',
    fields: ['sections', 'parts', 'photos'],
  },
  {
    key: 'reach',
    part: 'contact',
    title: 'Contact details',
    line: 'Tick what your website shows. Nothing here is shown until you tick it. Add your links too.',
    fields: ['reach', 'links', 'contact'],
  },
  { key: 'look', part: 'top', title: 'Pick a look', line: 'How your website looks, and its colour. You can change both at any time.', fields: ['look', 'colour', 'photos'] },
];

/** The same words, photos or ticks, though the page was read again since. */
const sameAnswer = (a, b) => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameAnswer(a[key], b[key]));
};

// WHERE THEY STOPPED ANSWERING (33f-ii): the answers saved with Save for later are the website's own, on the server; the question
// they stopped on is kept by this browser, for this person, and is where Your website opens next.
const stoppedKey = (gymId) => `website_question_${gymId}`;
const stoppedAt = (gymId) => {
  const at = QUESTIONS.findIndex((q) => q.key === getItem(stoppedKey(gymId)));
  return at === -1 ? null : at;
};

/** The console's own menu and bars, covered while the website is built full screen: nothing behind it can be pressed. */
const CONSOLE_FRAME = '.c-rail, .c-topbar, .c-pagebar, .c-tabbar';

/** A part's name inside a sentence ("Change opening hours"): a word in capitals, FAQ, stays so. */
const inSentence = (title) => title.split(' ').map((w) => (w === w.toUpperCase() ? w : w.toLowerCase())).join(' ');

export default function ConsoleGymPage() {
  const { orgSlug } = useParams();
  const { loading, error, org, notFound, reload } = useConsoleOrg(orgSlug);
  if (loading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your website…" newLook />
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
          <p className="c-s15 c-t2">We couldn&apos;t find a business you own or work for at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your businesses
          </Link>
        </section>
      </div>
    );
  }
  return <Website key={org.id} org={org} />;
}

/** The whole window for the website: the console's menu and bars stay covered and the page behind does not scroll. */
function useWholeWindow(ref) {
  useEffect(() => {
    const own = ref.current;
    const frame = own?.closest('.c-console')?.querySelectorAll(CONSOLE_FRAME) ?? [];
    const covered = [...frame].filter((el) => !el.contains(own) && !el.inert);
    for (const el of covered) el.inert = true;
    const root = document.documentElement;
    const scroll = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      for (const el of covered) el.inert = false;
      root.style.overflow = scroll;
    };
  }, [ref]);
}

function Website({ org }) {
  const readOnly = consoleIsReadOnly(org);
  const ideas = useMemo(() => pageSuggestions(org), [org]);
  /** The question they stopped on, read as the page opens. A website visitors can see opens on itself. */
  const [stopped] = useState(() => stoppedAt(org.id));
  const goesOn = (p) => stopped !== null && p.mayChange === true && !readOnly && !p.shown;
  const opened = (p) => (goesOn(p) ? askDraft(QUESTIONS[stopped].key, pageDraft(p), p, org) : pageDraft(p));
  const g = useGymPageDraft(org.id, org.timezone, opened);
  const { page, draft } = g;
  const mayChange = page?.mayChange === true && !readOnly;
  const off = g.busy || g.preparing || g.preparingLogo || !mayChange;

  /** `welcome`, `ask` (the questions), `later` (they were just saved for later) or `site` (the whole website); a website never
   *  saved starts with the questions, and one saved for later goes on from the question they stopped on. */
  const [chosen, setChosen] = useState(null);
  const stage = chosen ?? (page === null ? null : goesOn(page) ? 'ask' : page.setUp === false && mayChange ? 'welcome' : 'site');
  const [step, setStep] = useState(stopped ?? 0);
  /** The draft the question on screen began with, put back if it is skipped, and the one with its suggestion in place. */
  const [startedOn, setBegan] = useState(null);
  const began = startedOn ?? (page !== null && goesOn(page) ? { step: stopped, draft: pageDraft(page), filled: opened(page) } : null);
  /** Why the last Save for later pressed at a question was refused. */
  const [laterError, setLaterError] = useState(null);
  /** The part pressed on the website, whose box is open in the side panel, or null. A section removed in another window,
   *  found when a Save is refused, closes its box (Q10). */
  const [pressed, setPart] = useState(null);
  const part = pressed !== null && gymPageSectionIdSchema.safeParse(pressed).success && sectionOf(draft, pressed) === null ? null : pressed;
  const [firstTime, setFirstTime] = useState(false);
  const [offline, setOffline] = useState(false);
  // The people a Save asks about first, and whether the website is live after it (`coachesToAsk`).
  const [agreeing, setAgreeing] = useState(null);

  const shellRef = useRef(null);
  const viewRef = useRef(null);
  const panelRef = useRef(null);
  useWholeWindow(shellRef);

  const question = stage === 'ask' ? QUESTIONS[step] : null;
  /** The draft with this question's answer as it was when the question began. */
  const withoutAnswer = () => {
    const was = began !== null && began.step === step ? began.draft : draft;
    const back = { ...draft, ...Object.fromEntries(question.fields.map((field) => [field, was[field]])) };
    // A photo put back is only this question's: the other places' photos stay as they are now. The sections' question's are
    // the photos of every section of the business's own.
    if (question.fields.includes('photos')) {
      const place = question.key === 'main' ? 'main' : question.key === 'look' ? 'wheel' : question.part;
      const mine = (p) =>
        question.key === 'sections' ? !isPhotoPlace(p.place) && !isCoachSpot(p.place) : question.key === 'coaches' ? isCoachSpot(p.place) : p.place === place;
      back.photos = [...draft.photos.filter((p) => !mine(p)), ...was.photos.filter(mine)];
    }
    return back;
  };
  /** What a save made at a question keeps: everything on screen, but for a suggestion they have not touched, which is still the
   *  app's words and not theirs. It is offered again when they come back. */
  const untouched = question !== null && began !== null && began.step === step && question.fields.every((field) => sameAnswer(draft[field], began.filled[field]));
  const keeping = untouched ? withoutAnswer() : draft;
  const losing = mayChange && page !== null && pageChanged(keeping, page);
  /** The part holding a box that cannot be saved as typed, or null. */
  const [stuck] = page === null ? [] : Object.keys(draftProblems(keeping, page, g.today));
  const stuckPart = stuck === undefined ? null : problemPart(stuck);

  // Leaving with changes not saved asks first, in the middle of the window.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(null);
  const ask = useCallback((to) => setLeaving({ go: typeof to === 'function' ? to : null, to: typeof to === 'string' ? to : null }), []);
  useLeaveGuard(losing, ask, pathname);
  useBackAsks(losing, ask, () => navigate(`/console/${org.slug}`));

  /** Phone or Computer, on a screen wide enough to draw a computer's website; a phone's screen draws the phone's. */
  const [wide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 900);
  const [size, setSize] = useState(wide ? 'computer' : 'phone');
  /** Pressed to see a moving design move on a device set to less motion (Q14-b). */
  const [moves, setMoves] = useState(false);
  /** Whether the design drawn could not be shown moving here, and how often they pressed to try again. */
  const [gaveUp, setGaveUp] = useState(false);
  const [tries, setTries] = useState(0);

  /** The business's opening hours, which the website shows and Settings holds. */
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

  /** The part the website shows lit: the one the question is about (for the sections, the newest one), or the one whose box
   *  is open. */
  const asked = question === null ? null : question.key === 'sections' ? (draft.sections.at(-1)?.id ?? null) : question.part;
  const lit = question !== null ? asked : stage === 'site' ? part : null;

  // Where the person looks. On a wide screen the website, beside the panel, scrolls by itself to the part asked about or
  // open, so its change is seen as it is made. On a phone the panel sits over the website: a part pressed brings its box
  // into sight, and Done goes back down to the part, to see the change.
  const lastPart = useRef(null);
  useEffect(() => {
    const view = viewRef.current;
    const body = view?.parentElement ?? null;
    const was = lastPart.current;
    lastPart.current = part;
    if (view === null || body === null) return;
    const partEl = (name) => (name === null || name === 'top' ? null : view.querySelector(`[data-part="${name}"]`));
    const below = (el, scroller) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    if (getComputedStyle(view).overflowY !== 'visible') {
      // A box opened starts at its top, wherever the panel was scrolled to (Add a section sits low in it; Q10).
      if (stage === 'site' && part !== null && part !== was) panelRef.current?.scrollTo?.({ top: 0 });
      if (lit === null) return;
      const target = partEl(lit);
      view.scrollTo?.({ top: target === null ? 0 : Math.max(0, below(target, view) - 16), behavior: 'smooth' });
    } else if (stage === 'site' && part !== null) {
      body.scrollTo?.({ top: 0, behavior: 'smooth' });
    } else if (stage === 'site' && was !== null) {
      body.scrollTo?.({ top: Math.max(0, below(partEl(was) ?? view, body) - 12), behavior: 'smooth' });
    }
  }, [lit, stage, part]);

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  // The website's own address, as the server has it (Q6: `kwazo.fyi/{slug}`); this console's own where it sends none.
  const link = page === null ? '' : page.address ? page.address : gymPageUrl(origin, page.slug);
  const code = page === null ? '' : embedCode(link, org.name ?? '');
  // The link copied carries its word (Q5), so its visits are counted as Your link's; the website's own address where it
  // cannot (an address this console does not draw cards for).
  const shared = useMemo(() => {
    if (page === null) return '';
    try {
      return copiedLink(link, page.slug);
    } catch {
      return link;
    }
  }, [link, page]);
  // Open is the business looking at its own website: never counted as one of its visitors.
  const own = useMemo(() => {
    if (page === null) return '';
    try {
      return ownLink(link, page.slug);
    } catch {
      return link;
    }
  }, [link, page]);
  /** Get your card (Q4): its choices in the panel, the card in the view beside it. */
  const card = useWebsiteCard({ org, slug: page?.slug ?? null, address: link, saved: page ?? null });
  const sketch = useCardSketch({ org, slug: page?.slug ?? null, address: link, live: Boolean(page?.shown && !page.takenDownAt), saved: page ?? null });
  /** A Change button on the card opens that part of the website; its way back and Done come back to the card. */
  const [backToCard, setBackToCard] = useState(false);
  const openPart = (name) => {
    card.close();
    setBackToCard(true);
    setPart(name);
  };
  const leavePart = () => {
    setPart(null);
    if (backToCard) {
      setBackToCard(false);
      card.resume();
    }
  };

  // A question opens with its suggestion in place where there is nothing yet; Skip puts back the draft from before it.
  // `base`: the draft it opens on, the one a Skip has just put back included (this render's `g.draft` is from before it).
  const goStep = (next, base = g.draft) => {
    const filled = askDraft(QUESTIONS[next].key, base, page, org);
    setBegan({ step: next, draft: base, filled });
    if (filled !== base) g.edit(filled);
    setStep(next);
    setChosen('ask');
    setLaterError(null);
  };
  const begin = () => goStep(0);
  const finish = () => {
    removeItem(stoppedKey(org.id));
    setChosen('site');
    setFirstTime(true);
    setPart(null);
  };
  const forward = (base = g.draft) => (step === QUESTIONS.length - 1 ? finish() : goStep(step + 1, base));
  const skip = () => {
    const back = withoutAnswer();
    g.edit(back);
    forward(back);
  };
  /** The whole website, from the middle of the questions. */
  const seeWebsite = () => {
    if (untouched) g.edit(keeping);
    removeItem(stoppedKey(org.id));
    setPart(null);
    setChosen('site');
  };

  /** Everything given so far saved, and the website left as it is: not published stays so. Refused, the question on screen is
   *  drawn again as it was. */
  const keepAnswers = async (agreed = []) => {
    const at = question;
    const kept = await g.save(page.shown, agreed, keeping);
    if (at !== null) {
      if (!kept.ok) goStep(step, kept.draft);
      else if (!page.shown) setItem(stoppedKey(org.id), at.key);
    }
    return kept;
  };
  const saveForLater = async () => {
    const kept = await keepAnswers();
    if (kept.ok) setChosen('later');
    else setLaterError(kept.error);
  };
  const goAway = (to) => {
    setLeaving(null);
    setAgreeing(null);
    if (to.go !== null) to.go();
    else navigate(to.to);
  };
  /** Saved, then gone; a save that is refused keeps the box, saying why. A website visitors can see first asks who agreed to be
   *  on it, as its own Save does. */
  const saveAndGo = async (to, agreed = null) => {
    const people = agreed === null ? coachesToAsk(keeping, page, page.shown) : [];
    if (people.length > 0) {
      setLeaving(null);
      setAgreeing({ people, shown: page.shown, leave: to });
      return;
    }
    const kept = await keepAnswers(agreed ?? []);
    if (kept.ok) goAway(to);
    else {
      setAgreeing(null);
      setLeaving({ ...to, error: kept.error });
    }
  };

  const stillHere = <StillHere look={draft.look} moves={moves} onMoves={setMoves} gaveUp={gaveUp} onAgain={() => setTries(tries + 1)} />;
  const controls = {
    headline: <HeadlineControls g={g} off={off} ideas={ideas.headlines} />,
    logo: <LogoControls g={g} gym={org} off={off} mayChange={mayChange} />,
    main: <PhotoControls g={g} off={off} mayChange={mayChange} place="main" />,
    about: (
      <>
        <AboutControls g={g} off={off} ideas={ideas.about} />
        <PhotoControls g={g} off={off} mayChange={mayChange} place="about" />
      </>
    ),
    memberships: (
      <>
        <MembershipControls g={g} gym={org} off={off} guard={g.changed} />
        <PhotoControls g={g} off={off} mayChange={mayChange} place="memberships" />
      </>
    ),
    facilities: (
      <>
        <FacilityControls g={g} off={off} mayChange={mayChange} />
        <PhotoControls g={g} off={off} mayChange={mayChange} place="facilities" />
      </>
    ),
    reach: <ReachControls g={g} off={off} gym={org} />,
    highlights: <HighlightControls g={g} off={off} ideas={ideas.highlights} />,
    offer: <OfferControls g={g} off={off} />,
    questions: (
      <>
        <QuestionControls g={g} off={off} ideas={ideas.questions} />
        <PhotoControls g={g} off={off} mayChange={mayChange} place="faq" />
      </>
    ),
    sections: <SectionsControls g={g} off={off} mayChange={mayChange} ideas={ideas.sections} />,
    classes: <ClassesControls g={g} gym={org} off={off} guard={g.changed} asked />,
    coaches: <CoachesControls g={g} gym={org} off={off} mayChange={mayChange} />,
    look: (
      <div className="flex flex-col gap-5">
        <div className="c-field">
          <span className="c-label">Look</span>
          <LookPicker value={draft.look} colour={draft.colour} orgType={org.orgType} disabled={off} onChange={(look) => g.edit({ ...draft, look })} />
          {stillHere}
        </div>
        {showsWheel(draft.look) ? <PhotoControls g={g} off={off} mayChange={mayChange} place="wheel" /> : null}
        <div className="c-field">
          <span className="c-label">Colour</span>
          <span className="c-hint">Used for your buttons and highlights.</span>
          <ColourPicker value={draft.colour} look={draft.look} disabled={off} onChange={(colour) => g.edit({ ...draft, colour })} />
        </div>
      </div>
    ),
  };

  /** A part's own box, when it is pressed on the website. */
  const partControls = {
    top: (
      <>
        <HeadlineControls g={g} off={off} ideas={ideas.headlines} />
        {showsWheel(draft.look) || photosIn(draft, 'wheel').length > 0 ? <PhotoControls g={g} off={off} mayChange={mayChange} place="wheel" /> : null}
        <PhotoControls g={g} off={off} mayChange={mayChange} place="main" />
        <LogoControls g={g} gym={org} off={off} mayChange={mayChange} />
        <TopNote gym={org} guard={g.changed} />
      </>
    ),
    about: controls.about,
    memberships: controls.memberships,
    facilities: controls.facilities,
    hours: <HoursNote gym={org} guard={g.changed} />,
    classes: <ClassesControls g={g} gym={org} off={off} guard={g.changed} />,
    coaches: controls.coaches,
    highlights: controls.highlights,
    offer: controls.offer,
    faq: controls.questions,
    contact: (
      <>
        <ReachControls g={g} off={off} gym={org} />
        <ContactControls code={code} />
      </>
    ),
  };
  /** A section of the business's own is called by its title, or "New section" until it has one (Q10). */
  const sectionTitle = (name) => {
    const one = sectionOf(draft, name);
    return one === null ? null : one.title.trim() === '' ? 'New section' : one.title.trim();
  };
  const partTitle = (name) =>
    name === 'top'
      ? 'The top of your website'
      : name === 'contact'
        ? 'Get in touch'
        : name === 'offer'
          ? 'Special offer'
          : Object.hasOwn(GYM_PAGE_PART_WORDS, name)
            ? partWords(name, org.orgType)
            : (sectionTitle(name) ?? '');
  /** A part's box: a named part's own, or a section's (Q10). */
  const boxOf = (name) =>
    partControls[name] ?? (sectionOf(draft, name) !== null ? <SectionControls g={g} off={off} mayChange={mayChange} id={name} onRemoved={() => setPart(null)} /> : null);
  /** The part whose box holds the first words that cannot be saved, for the bar's button that opens it. */
  const blockedPart = g.blocked ? problemPart(Object.keys(g.problems)[0]) : null;
  /** Whether a question has a box that cannot be saved as typed: Next waits for it, Skip puts it back. */
  const questionBlocked = (q) =>
    Object.keys(g.problems).some((key) => (q.key === 'sections' ? key.startsWith('section-') : problemPart(key) === (q.key === 'reach' ? 'contact' : q.part)));

  /** Each part of the website in its own frame: lit while it is asked about or open, and pressed to change it. */
  const framed = (name, node) => (
    <div className={`c-wb-part${lit === name ? ' c-wb-part-on' : ''}`} data-part={name} data-covered={mayChange && stage === 'site' ? '' : undefined}>
      {node}
      {mayChange && stage === 'site' ? (
        <button type="button" className="c-wb-hit" aria-label={`Change ${inSentence(partTitle(name))}`} onClick={() => setPart(name)}>
          <span className="c-wb-chip">
            <Pencil aria-hidden="true" className="w-4 h-4" /> Change
          </span>
        </button>
      ) : null}
    </div>
  );
  const editor = {
    top: (node) => framed('top', node),
    offer: (node) => framed('offer', node),
    part: (name, node) => framed(name, node),
    contact: (node) => framed('contact', node),
  };

  /** Save, first asking whether the people visitors would not see have agreed to be on the website. */
  const save = (shown) => {
    const people = coachesToAsk(draft, page, shown);
    if (people.length > 0) setAgreeing({ people, shown });
    else void g.save(shown);
  };
  /** Trainers open on the box of the person to tick, wherever in the list they are. */
  const openPerson = (open) => (id) => {
    open('coaches');
    requestAnimationFrame(() => document.getElementById(`coach-box-${id}`)?.scrollIntoView?.({ block: 'start' }));
  };
  /** The top's box, on the wheel's photos. */
  const openWheel = () => {
    setPart('top');
    requestAnimationFrame(() => document.getElementById('wheel-photos')?.scrollIntoView?.({ block: 'start' }));
  };
  const bar = { g, off, onSave: save, onOffline: () => setOffline(true), teamTitle: part === 'coaches' && !card.open ? null : partTitle('coaches') };

  let panel;
  let foot = null;
  if (g.loadError !== null) {
    panel = <p className="c-s15 c-t2">{g.loadError}</p>;
  } else if (page === null) {
    panel = (
      <p className="c-s15 c-t2 flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>
    );
  } else if (stage === 'welcome') {
    panel = (
      <div className="flex flex-col gap-4" data-testid="page-setup">
        <h1 className="c-h1">Let&apos;s build your website</h1>
        <p className="c-sub">
          Answer a few short questions. Your website changes as you answer, and nobody sees it until you press Publish. Every question can be
          skipped.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="button" onClick={begin} className="c-btn c-btn-p c-btn-lg">
            Start
          </button>
          <button type="button" onClick={() => setChosen('site')} className="c-btn c-btn-s c-btn-lg">
            Skip the questions
          </button>
        </div>
      </div>
    );
  } else if (stage === 'ask') {
    panel = (
      <div className="flex flex-col gap-5" data-testid="page-setup" aria-label={`Question ${step + 1} of ${QUESTIONS.length}`} role="group">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p className="c-eyebrow">
              Question {step + 1} of {QUESTIONS.length}
            </p>
            {page.shown ? null : (
              <button type="button" onClick={() => void saveForLater()} disabled={off || stuckPart !== null} className="c-btn c-btn-link c-touch">
                Save for later
              </button>
            )}
          </div>
          <div className="c-wb-progress" aria-hidden="true">
            <span style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="c-h1">{typeof question.title === 'function' ? question.title(org) : question.title}</h1>
          <p className="c-sub">{typeof question.line === 'function' ? question.line(org) : question.line}</p>
        </div>
        {laterError !== null ? (
          <p className="c-err m-0" role="alert">
            {laterError}
          </p>
        ) : null}
        {controls[question.key]}
        {/* Saved before, there is a whole website to see: nobody goes through the rest of the questions to reach it. */}
        {page.setUp ? (
          <button type="button" onClick={seeWebsite} disabled={off} className="c-btn c-btn-link c-touch self-start">
            See my website
          </button>
        ) : null}
      </div>
    );
    foot = (
      <div className="c-wb-foot">
        {step > 0 ? (
          <button type="button" onClick={() => goStep(step - 1)} className="c-btn c-btn-s c-btn-lg">
            Back
          </button>
        ) : null}
        <button type="button" onClick={skip} className="c-btn c-btn-s c-btn-lg">
          Skip
        </button>
        {/* A box whose words cannot be kept says why under it; Next waits for it, Skip puts the question back. */}
        <button
          type="button"
          onClick={() => forward()}
          disabled={g.preparing || g.preparingLogo || questionBlocked(question)}
          className="c-btn c-btn-p c-btn-lg ml-auto"
        >
          {step === QUESTIONS.length - 1 ? 'View my website' : 'Next'}
        </button>
      </div>
    );
  } else if (stage === 'later') {
    const at = QUESTIONS[step];
    const title = typeof at.title === 'function' ? at.title(org) : at.title;
    panel = (
      <div className="flex flex-col gap-4" data-testid="page-saved-for-later">
        <h1 className="c-h1">Your answers are saved</h1>
        <p className="c-sub">{`Nobody sees your website until you press Publish. Next time on this device, you go on from question ${step + 1}, ${title}.`}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="button" onClick={() => goStep(step)} className="c-btn c-btn-p c-btn-lg">
            Carry on
          </button>
          <Link to={`/console/${org.slug}`} className="c-btn c-btn-s c-btn-lg">
            Back to the console
          </Link>
        </div>
      </div>
    );
  } else if (stage === 'site' && card.open) {
    panel = <CardPanel state={card} changed={mayChange && g.changed} onBack={card.close} onChange={mayChange ? openPart : null} />;
    if (mayChange) {
      foot = (
        <PublishBar {...bar} onTeam={openPerson(openPart)} fixTitle={blockedPart === null ? null : partTitle(blockedPart)} onFix={() => openPart(blockedPart)} />
      );
    }
  } else if (part !== null && mayChange) {
    const at = draft.parts.indexOf(part);
    const title = partTitle(part);
    panel = (
      <div className="flex flex-col gap-5" role="group" aria-label={`Change ${inSentence(title)}`}>
        {/* The way back stays at the top of the panel while a long box scrolls (Kd, 2026-12-10: "there is no option to go back"). */}
        <div className="c-wb-partbar">
          <button type="button" onClick={leavePart} className="c-btn c-btn-s c-btn-sm">
            <ArrowLeft aria-hidden="true" className="w-4 h-4" /> {backToCard ? 'Back to your card' : 'All of your website'}
          </button>
        </div>
        <h1 className="c-h1">{title}</h1>
        {boxOf(part)}
        {at >= 0 ? (
          <div className="c-field">
            <span className="c-label">Where it is</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={off || at <= 0} onClick={() => g.edit(movePart(draft, part, -1))} className="c-btn c-btn-s c-btn-sm">
                <ArrowUp aria-hidden="true" className="w-4 h-4" /> Move up
              </button>
              <button type="button" disabled={off || at >= draft.parts.length - 1} onClick={() => g.edit(movePart(draft, part, 1))} className="c-btn c-btn-s c-btn-sm">
                <ArrowDown aria-hidden="true" className="w-4 h-4" /> Move down
              </button>
              <button
                type="button"
                disabled={off}
                onClick={() => {
                  g.edit(hidePart(draft, part));
                  setBackToCard(false);
                  setPart(null);
                }}
                className="c-btn c-btn-s c-btn-sm"
              >
                <EyeOff aria-hidden="true" className="w-4 h-4" /> Hide this part
              </button>
            </div>
            <span className="c-hint">A hidden part and its photos are not shown to visitors. You can show it again here, under Hidden parts.</span>
          </div>
        ) : null}
        <button type="button" onClick={leavePart} className="c-btn c-btn-p c-btn-sm self-start">
          <Check aria-hidden="true" className="w-4 h-4" /> Done
        </button>
      </div>
    );
    foot = (
      <PublishBar
        {...bar}
        onTeam={openPerson(setPart)}
        fixTitle={blockedPart === null ? null : partTitle(blockedPart)}
        onFix={part === blockedPart ? null : () => setPart(blockedPart)}
      />
    );
  } else {
    const hidden = hiddenParts(draft);
    panel = (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="c-h1">{firstTime ? 'Here is your website' : 'Your website'}</h1>
          <p className="c-sub">
            {mayChange ? 'Press any part of your website to change it.' : page.mayChange ? readOnlyNote(org.orgType) : 'Only the owner can change your website. You can copy its link.'}
          </p>
        </div>
        {page.takenDownAt ? (
          <div className="c-callout flex-col items-start" role="status" data-testid="website-taken-down">
            <p className="c-s15 m-0">{WEBSITE_TAKEN_DOWN_WORDS.banner(dayOf(page.takenDownAt, org.timezone))}</p>
            <p className="c-s14 c-t2 m-0">{WEBSITE_TAKEN_DOWN_WORDS.ask}</p>
          </div>
        ) : null}
        {/* Your card and the visits in boxes of their own, at the top, so a business sees them first (Kd, 2026-12-19). */}
        {page.takenDownAt ? null : <CardBox live={page.shown} onOpen={card.start} sketch={sketch} />}
        {page.setUp ? <VisitsBox gymId={org.id} /> : null}
        <LinkRow link={shared} open={own} shown={page.shown && !page.takenDownAt} />
        {/* The contact form's code, for everyone who opens Your website; the owner also finds it in Get in touch's box. */}
        {!mayChange ? <ContactControls code={code} /> : null}
        {mayChange ? (
          <div className="c-field">
            <span className="c-label">Look</span>
            <LookSwitch value={draft.look} disabled={off} onChange={(look) => g.edit({ ...draft, look })} />
            {stillHere}
            <WheelLine draft={draft} disabled={off} onOpen={openWheel} />
            <span className="c-label pt-2">Colour</span>
            <ColourPicker value={draft.colour} look={draft.look} disabled={off} onChange={(colour) => g.edit({ ...draft, colour })} />
          </div>
        ) : null}
        {mayChange ? (
          <div className="c-field">
            <span className="c-label">Sections of your own</span>
            <span className="c-hint">Anything else to show, such as kids classes, with its words and up to 3 photos.</span>
            <AddSection g={g} off={off} ideas={ideas.sections} onAdded={(id) => setPart(id)} />
          </div>
        ) : null}
        {mayChange && hidden.length > 0 ? (
          <div className="c-field">
            <span className="c-label">Hidden parts</span>
            <ul className="flex flex-col gap-2">
              {hidden.map((name) => (
                <li key={name} className="flex flex-wrap items-center gap-3">
                  <span className="c-s15 c-w5 c-t1 mr-auto">{partTitle(name)}</span>
                  <button type="button" disabled={off} onClick={() => g.edit(showPart(draft, name))} aria-label={`Show ${partTitle(name)}`} className="c-btn c-btn-s c-btn-sm">
                    <Eye aria-hidden="true" className="w-4 h-4" /> Show
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {hours.failed ? <p className="c-s14 c-t2">Your opening hours could not be loaded, so they are left out here.</p> : null}
        {mayChange ? (
          <button type="button" onClick={begin} disabled={off} className="c-btn c-btn-s c-btn-sm self-start">
            Answer the questions again
          </button>
        ) : null}
      </div>
    );
    if (mayChange) {
      foot = (
        <PublishBar {...bar} onTeam={openPerson(setPart)} fixTitle={blockedPart === null ? null : partTitle(blockedPart)} onFix={() => setPart(blockedPart)} />
      );
    }
  }

  const shown = page === null ? null : builderPage(draft, page, org, hours.value);

  return (
    <div ref={shellRef} className="c-wb" data-testid="website-builder">
      <header className="c-wb-bar">
        <Link to={`/console/${org.slug}`} className="c-btn c-btn-s c-btn-sm">
          <ArrowLeft aria-hidden="true" className="w-4 h-4" /> Console
        </Link>
        <span className="c-s16 c-w6 c-t1 c-ell">Your website</span>
        {/* Taken down by KWAZO (Q6) is never called Live: visitors see nothing. */}
        {page !== null ? (
          <span className={page.takenDownAt ? 'c-tag c-tag-bad' : page.shown ? 'c-tag c-tag-good' : 'c-tag c-tag-plain'}>
            {page.takenDownAt ? 'Taken down' : page.shown ? 'Live' : 'Not published'}
          </span>
        ) : null}
        {wide && page !== null ? (
          <span className="ml-auto">
            <ScreenSwitch value={size} onChange={setSize} />
          </span>
        ) : null}
      </header>
      <div className="c-wb-body">
        <aside className="c-wb-panel" aria-label="Build your website">
          <div ref={panelRef} className="c-wb-scroll">
            {panel}
          </div>
        </aside>
        <div ref={viewRef} className="c-wb-view">
          {stage === 'site' && card.open ? (
            <div className="c-card-wide">
              <CardPreview state={card} />
            </div>
          ) : shown !== null ? (
            <div className="c-pged-frame" data-testid="page-frame" data-size={size}>
              <GymPageView page={shown} photos={g.photos} logoSrc={g.logoSrc} send={null} preview moveAnyway={moves} moveAgain={tries} onGaveUp={setGaveUp} editor={editor} />
            </div>
          ) : null}
        </div>
        {/* Next or Publish, always in sight: under the panel on a wide screen, along the foot of the window on a phone. */}
        {foot}
      </div>
      {agreeing !== null ? (
        <AgreedBox
          people={agreeing.people}
          verb={page.shown ? 'Save' : 'Publish'}
          busy={g.busy}
          onSave={async (ids) => {
            if (agreeing.leave !== undefined) {
              await saveAndGo(agreeing.leave, ids);
              return;
            }
            await g.save(agreeing.shown, ids);
            setAgreeing(null);
          }}
          onClose={() => setAgreeing(null)}
        />
      ) : null}
      {offline ? (
        <Question
          title="Take your website offline?"
          confirmLabel="Take offline"
          cancelLabel="Keep it live"
          busy={g.busy}
          onConfirm={async () => {
            await g.save(false);
            setOffline(false);
          }}
          onCancel={() => setOffline(false)}
        >
          <p className="c-s15 c-t2">Anyone who opens its link is told the page isn&apos;t available. Your website stays here, ready to publish again.</p>
        </Question>
      ) : null}
      {leaving !== null ? (
        <Question
          title="Leave your website?"
          confirmLabel="Leave without saving"
          cancelLabel="Stay here"
          busy={g.busy}
          error={leaving.error ?? null}
          other={stuckPart !== null ? null : { label: leaveSaveWords(page).button, onPress: () => void saveAndGo({ go: leaving.go, to: leaving.to }), disabled: off }}
          onConfirm={() => goAway(leaving)}
          onCancel={() => setLeaving(null)}
        >
          <p className="c-s15 c-t2">Your changes to your website are not saved. If you leave now, they will be lost.</p>
          <p className="c-s15 c-t2">
            {stuckPart !== null
              ? `A box in ${stuckPart === 'top' ? 'the top of your website' : partTitle(stuckPart)} can't be saved as it is. Stay here to fix it, or leave without saving.`
              : leaveSaveWords(page).line}
          </p>
        </Question>
      ) : null}
    </div>
  );
}

/** Asked before a Save (Kd, 2026-12-24): people on the website only once they agreed to be, so a Save that would leave somebody just
 *  added off it says so and asks, as does one after a ticked person's name or photo changed, who may be somebody else now. One: yes or
 *  not yet. More: a tick for each. */
function AgreedBox({ people, verb, busy, onSave, onClose }) {
  const [said, setSaid] = useState([]);
  if (people.length === 1) {
    const [{ id, name: typed, agreed: again }] = people;
    const name = typed.trim();
    return (
      <AskSheet
        title={`Has ${name} agreed to be on your website?`}
        onClose={onClose}
        busy={busy}
        footer={
          <>
            <button type="button" onClick={() => void onSave([id])} disabled={busy} className="c-btn c-btn-lg c-btn-p">
              Yes, show them
            </button>
            <button type="button" onClick={() => void onSave([])} disabled={busy} className="c-btn c-btn-lg c-btn-s">
              Not yet
            </button>
          </>
        }
      >
        {again ? <p className="c-s15 c-t2 m-0">You changed the name or photo after ticking that they agreed, so please check with them again.</p> : null}
        <p className="c-s15 c-t2 m-0">Visitors then see {name}’s name, words and photo.</p>
        <p className="c-s15 c-t2 m-0">If not yet, your changes are still saved, and {name} isn’t shown on your website until you tick that they agreed.</p>
      </AskSheet>
    );
  }
  return (
    <AskSheet
      title="Who has agreed to be on your website?"
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={() => void onSave(said)} disabled={busy} className="c-btn c-btn-lg c-btn-p">
          {said.length === 0 ? `${verb} without showing them` : `${verb} and show ${said.length}`}
        </button>
      }
    >
      <p className="c-s15 c-t2 m-0">Visitors see the name, words and photo of each person you tick. The others are saved, and aren’t shown on your website.</p>
      {people.some((c) => c.agreed) ? <p className="c-s15 c-t2 m-0">Some have a new name or photo since you ticked that they agreed, so please check with them again.</p> : null}
      <div className="flex flex-col gap-1">
        {people.map(({ id, name }) => (
          <Tick key={id} checked={said.includes(id)} label={name.trim()} disabled={busy} onChange={(on) => setSaid(on ? [...said, id] : said.filter((one) => one !== id))} />
        ))}
      </div>
    </AskSheet>
  );
}

/** Whom the bar names: two, then how many more. */
const namesOf = (people) => {
  const names = people.map((c) => c.name.trim());
  return names.length <= 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
};

/** Publish, Save changes and Take offline, at the foot of the side panel, with a line saying where the website stands, and who is
 *  not shown on it though they are in Your website (`onTeam` opens the box of the first; `teamTitle` is null where the list is open already). */
function PublishBar({ g, off, onOffline, onSave, teamTitle, onTeam, fixTitle = null, onFix = null }) {
  const { page } = g;
  const live = page.shown;
  // Taken down by KWAZO (Q6): what is saved is kept, and visitors see none of it until it is back.
  const down = Boolean(page.takenDownAt);
  const where = fixTitle ?? 'Get in touch';
  const status =
    g.error ??
    (g.blocked ? `Your website can\u2019t be saved until a box in ${where} is fixed.` : null) ??
    g.done ??
    (down ? (g.changed ? WEBSITE_TAKEN_DOWN_WORDS.barChanged : WEBSITE_TAKEN_DOWN_WORDS.bar) : null) ??
    (live
      ? g.changed
        ? 'Not saved yet. Press Save changes to put them on your website.'
        : 'Your website is live.'
      : g.changed
        ? 'Not published yet. Press Publish to put your website online.'
        : 'Not published yet. Press Publish to put it online.');
  const waiting = live && !down && !g.changed && g.error === null ? coachesWaiting(g.draft, page) : [];
  const unseen = waiting.length === 0 ? '' : ` ${namesOf(waiting)} ${waiting.length === 1 ? 'isn’t' : 'aren’t'} shown until you tick that they agreed.`;
  return (
    <div className="c-wb-foot">
      <p
        className="c-s14 c-w5 w-full"
        role={g.error !== null || g.blocked ? 'alert' : 'status'}
        style={{ color: g.error !== null || g.blocked ? 'var(--bad)' : g.done !== null ? 'var(--good)' : 'var(--t2)' }}
      >
        {`${status}${unseen}`}
      </p>
      {waiting.length > 0 ? (
        <button type="button" onClick={() => onTeam(waiting[0].id)} className="c-btn c-btn-s">
          {teamTitle === null ? `Go to ${waiting[0].name.trim()}` : `Open ${teamTitle}`}
        </button>
      ) : null}
      {g.blocked && onFix !== null ? (
        <button type="button" onClick={onFix} className="c-btn c-btn-s">
          Open {where}
        </button>
      ) : null}
      {g.changed ? (
        <button type="button" onClick={() => g.cancel()} disabled={g.busy || g.preparing} className="c-btn c-btn-s">
          Cancel changes
        </button>
      ) : null}
      {live && !g.changed ? (
        <button type="button" onClick={onOffline} disabled={off} className="c-btn c-btn-d">
          Take offline
        </button>
      ) : null}
      {!live && g.changed ? (
        <button type="button" onClick={() => onSave(false)} disabled={off || g.blocked} className="c-btn c-btn-s">
          Save for later
        </button>
      ) : null}
      {!live || g.changed ? (
        <button type="button" onClick={() => onSave(true)} disabled={off || g.blocked} className="c-btn c-btn-p c-btn-lg ml-auto">
          {g.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {live ? 'Save changes' : 'Publish'}
        </button>
      ) : null}
    </div>
  );
}
