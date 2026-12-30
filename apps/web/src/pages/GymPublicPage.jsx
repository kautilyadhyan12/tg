import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Loader2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import {
  ENQUIRY_SOURCE_WORDS,
  ENQUIRY_WORDS,
  GYM_ENQUIRY_MAX_MESSAGE_CHARS,
  GYM_PAGE_LINK_WORDS,
  GYM_PAGE_PART_WORDS,
  GYM_PAGE_PHOTO_PLACE_WORDS,
  showsWheel,
  JOIN_WORDS,
  LEAD_SOURCES,
  WEBSITE_JOIN_PAID_PARAM,
  WEBSITE_JOIN_WORDS,
  coachOfSpot,
  coachSpot,
  gymContactTel,
  isCoachSpot,
  joinButtonWords,
  partWords,
} from '@app/shared';
import { errorCode, errorStatus, errorText } from '../api/apiErrors';
import { websiteApi } from '../api/publicPageApi';
import { EMPTY_ENQUIRY, dayWords, drawnPhoto, enquiryBody, enquiryProblem, facilityLines, hoursPieces, hoursView, offerEndsWords, pageLinkList, weekView } from './gymPublicView';
import { lookOf, menuPlan, movingLook, pageColours, pageParts, robotCheckTheme } from './gymPageLooks';
import { DESIGNS } from './websiteDesigns';
import { MotionProvider, lessMotion, useComingIn, useMotion } from './websiteMotion';
import { stageStops } from './websiteStops';
import Jump from './websiteJump';
import { useRobotCheck } from './useRobotCheck';
import PhotoViewer from '../components/common/PhotoViewer';
import { SHAPE_UNKNOWN, coachShape, photoRow, shapeOf } from './websiteFrames';
import { cardsAcross, columnsFor, longPrice, longWords, mainPhotoPlan, orderOpen, photoSide, priceWidth, slidesOnPhone, teamAs, wordsToRead } from './websiteLayout';
import PageLinkIcon from './PageLinkIcon';
import WebsiteReport from './WebsiteReport';
import { Field } from './pageForm';
import { V, inputClass, inputStyle } from './pageFormLook';
import { JoinReturn, PayOnline, PayOnlinePreview } from './WebsitePayOnline';
import { paidParam } from './websiteJoinView';
import { keepVisit, visitOf, withFrom, withoutFrom } from './websiteVisit';
import { joinPlace, onceLoaded, placeOf, readerOf, typedEarly, useLive } from './websiteDrawn';
import './gymPage.css';
import './websiteLayout.css';
import './websiteMoving.css';
import './websiteStage.css';
import './websitePull.css';
import './websiteXray.css';
import './websiteCutouts.css';
import './websiteLiquid.css';
import './websiteFlyover.css';
import './websiteGallery.css';
import './websiteDots.css';
import './websiteWorld.css';

// A gym's own page, `/gyms/{slug}` (ROADMAP 20c-iv-a; spec Part 3 §16.3): a menu bar with the gym's logo (Q2) or name, its
// headline, name, town and today's hours, its big photo, "About us", the memberships it shows with Join (Q1, §16.11),
// facilities, each of those three with its own photos (20c-iv-b; Q3), the week's opening hours, and a form that makes the
// person one of its leads. Drawn in
// the look and colour the business picked (Q3). Public: no sign-in. `?embed=1` is the form alone, for the frame a gym puts
// in its own website. Whatever happened to the message, a sent form says the same thanks. `GymPageView` draws it, here and
// in Your page's preview.

// The public pages' own look (a member's invite page and the others that import these): light, whatever the app's look.
// This page draws its look's colours instead, and the form takes them where it is put on this page.
export { ACCENT, INK, LINE, MUTED } from './pageFormLook';

/** The form: on the business's own page, and on a member's invite page (20e-ii-a), where
 *  `send` posts to that link and "How did you hear about us?" is not asked. `page` gives
 *  the business's name and the robot check's key. Under a membership's Join (Q1) it asks no
 *  message, and `doneText` is what it says once sent. `idPrefix` keeps two forms on one page apart.
 *  `preview`: in Your page's preview (Q3), where the form is checked as visitors' is and nothing is sent. `wide`: in the
 *  website's Get in touch, its short fields two to a row and a shorter message box (Q10). */
export function EnquiryForm({
  page,
  send: post,
  askSource = true,
  askMessage = true,
  requireEmail = false,
  sendLabel = 'Send',
  doneText = null,
  idPrefix = 'enq',
  onSent = () => undefined,
  preview = false,
  wide = false,
}) {
  const [form, setForm] = useState(EMPTY_ENQUIRY);
  const [problem, setProblem] = useState(null);
  const [previewSaid, setPreviewSaid] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  /** On a page the server drew (Q14-a) the form can be typed in before the code that sends it has come: Send waits for the
   *  code, and what was typed is read from the boxes as it takes over, before anything is drawn again. */
  const live = useLive();
  const formRef = useRef(null);
  useLayoutEffect(() => {
    const box = (name) => formRef.current?.elements.namedItem(`${idPrefix}-${name}`);
    const typed = typedEarly(EMPTY_ENQUIRY, {
      fullName: box('name'),
      email: box('email'),
      phone: box('phone'),
      source: box('source'),
      message: box('message'),
      mayEmail: box('may-email'),
      trap: box('hp'),
    });
    if (typed !== null) setForm((f) => ({ ...f, ...typed }));
  }, [idPrefix]);
  /** Sent, the form is replaced by a shorter line: it is brought into view, where a long form left the person below it. */
  const doneRef = useRef(null);
  useEffect(() => {
    if (sentTo === null || doneRef.current === null) return;
    doneRef.current.scrollIntoView?.({ block: 'center' });
    doneRef.current.focus?.({ preventScroll: true });
  }, [sentTo]);
  // As at sign-in: most people pass the robot check without a tap, and its box shows only for those who must.
  const {
    boxRef,
    token: robotToken,
    failed: robotFailed,
    blocked: robotBlocked,
    reset: resetRobot,
  } = useRobotCheck(preview ? null : page.robotCheckKey, { appearance: 'interaction-only', theme: robotCheckTheme(lookOf(page).look) });
  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setProblem(null);
    setPreviewSaid(false);
  };

  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    const wrong = enquiryProblem(form, { requireEmail });
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    if (preview) {
      setPreviewSaid(true);
      return;
    }
    if (robotToken === null) {
      if (robotBlocked) setProblem(ENQUIRY_WORDS.robot_blocked(page.name));
      else setProblem(robotFailed ? ENQUIRY_WORDS.robot : 'Tick the box to show you’re not a robot.');
      return;
    }
    setSending(true);
    try {
      await post(enquiryBody(form, robotToken));
      setSentTo(form.fullName.trim().split(/\s+/)[0] ?? '');
      onSent();
    } catch (err) {
      resetRobot();
      // The page's own allowance says so in its own words; the address's is "from here".
      const busy = errorStatus(err) === 429 && errorCode(err) !== 'page_busy';
      setProblem(busy ? ENQUIRY_WORDS.too_many : errorText(err, 'We couldn’t send your message. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (sentTo !== null && doneText !== null) {
    return (
      <p ref={doneRef} tabIndex={-1} className="text-[16px] font-semibold py-2 outline-none" role="status" style={{ color: V.ink }}>
        {doneText}
      </p>
    );
  }
  if (sentTo !== null) {
    return (
      <div ref={doneRef} tabIndex={-1} className="flex flex-col gap-2 py-4 outline-none" role="status">
        <p className="text-lg font-bold" style={{ color: V.ink }}>
          Thanks{sentTo === '' ? '' : `, ${sentTo}`}.
        </p>
        <p className="text-[16px]" style={{ color: V.muted }}>
          {page.name} will be in touch.
        </p>
      </div>
    );
  }

  const noEmail = form.email.trim() === '';
  const nameField = (
    <Field label="Name" htmlFor={`${idPrefix}-name`}>
      <input id={`${idPrefix}-name`} autoComplete="name" maxLength={120} value={form.fullName} onChange={set('fullName')} className={inputClass} style={inputStyle} />
    </Field>
  );
  const emailField = (
    <Field label={requireEmail ? 'Email *' : 'Email'} htmlFor={`${idPrefix}-email`}>
      <input
        id={`${idPrefix}-email`}
        type="email"
        aria-required={requireEmail || undefined}
        autoComplete="email"
        maxLength={254}
        value={form.email}
        onChange={set('email')}
        className={inputClass}
        style={inputStyle}
      />
    </Field>
  );
  const phoneField = (
    <Field label={requireEmail ? 'Phone (optional)' : 'Phone'} htmlFor={`${idPrefix}-phone`}>
      <input id={`${idPrefix}-phone`} type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={set('phone')} className={inputClass} style={inputStyle} />
    </Field>
  );
  const sourceField = askSource ? (
    <Field label="How did you hear about us?" htmlFor={`${idPrefix}-source`}>
      <select id={`${idPrefix}-source`} value={form.source} onChange={set('source')} className={inputClass} style={inputStyle}>
        <option value="">Choose one (optional)</option>
        {LEAD_SOURCES.map((source) => (
          <option key={source} value={source}>
            {ENQUIRY_SOURCE_WORDS[source]}
          </option>
        ))}
      </select>
    </Field>
  ) : null;
  return (
    <form ref={formRef} onSubmit={send} noValidate className="pg-form flex flex-col gap-4">
      {/* On the website's Get in touch the four short fields sit two to a row where there is room, so the part is no taller
          than it need be (Kd, 2026-12-11: "now it is way too much big"); elsewhere the name has a row of its own. */}
      {wide ? (
        <div className="pg-form-two grid gap-4 sm:grid-cols-2">
          {nameField}
          {emailField}
          {phoneField}
          {sourceField}
        </div>
      ) : (
        <>
          {nameField}
          <div className="pg-form-two grid gap-4 sm:grid-cols-2">
            {emailField}
            {phoneField}
          </div>
        </>
      )}
      {requireEmail ? null : (
        <p className="text-[14px] -mt-2" style={{ color: V.muted }}>
          An email address or a phone number, so they can reach you.
        </p>
      )}
      {wide ? null : sourceField}
      {askMessage ? (
        <Field label="Message (optional)" htmlFor={`${idPrefix}-message`}>
          <textarea
            id={`${idPrefix}-message`}
            rows={wide ? 3 : 4}
            maxLength={GYM_ENQUIRY_MAX_MESSAGE_CHARS}
            value={form.message}
            onChange={set('message')}
            placeholder="What would you like to know?"
            className={inputClass}
            style={inputStyle}
          />
        </Field>
      ) : null}
      <label className="flex items-start gap-3 cursor-pointer">
        <input id={`${idPrefix}-may-email`} type="checkbox" checked={form.mayEmail} onChange={set('mayEmail')} className="mt-1 w-4 h-4" style={{ accentColor: V.accent }} />
        <span className="min-w-0 text-[16px]" style={{ color: V.ink }}>
          Happy to hear from {page.name} by email
          {form.mayEmail && noEmail ? (
            <span className="block text-[14px]" style={{ color: V.muted }}>
              Add your email address above.
            </span>
          ) : null}
        </span>
      </label>
      {/* A field no person sees or fills; a robot filling every field fills it. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        {/* A name and label no autofill knows, so a browser never fills it for a person. */}
        <label htmlFor={`${idPrefix}-hp`}>Leave this field empty</label>
        <input id={`${idPrefix}-hp`} name="enq_hp" tabIndex={-1} autoComplete="off" value={form.trap} onChange={set('trap')} />
      </div>
      <div ref={boxRef} data-testid="robot-check" />
      {problem !== null ? (
        <p className="text-[15px] font-medium" role="alert" style={{ color: V.bad }}>
          {problem}
        </p>
      ) : null}
      {previewSaid ? (
        <p className="text-[15px] font-semibold" role="status" style={{ color: V.ink }}>
          This is a preview, so nothing was sent.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={sending || !live}
        className="w-full py-3.5 text-[16px] font-semibold flex items-center justify-center gap-2 disabled:cursor-wait"
        style={{ background: V.fill, color: V.onFill, minHeight: 48, borderRadius: V.round }}
      >
        {sending ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        {sending ? 'Sending…' : sendLabel}
      </button>
      <p className="text-[14px]" style={{ color: V.muted }}>
        Your details go only to {page.name}, so they can reply.
      </p>
    </form>
  );
}

/** How far below the screen a waiting photo is asked for: near, so the top's own photo has the line to itself first. */
const NEAR = '150px 0px';

/** A photo on the page. On a page the server drew (Q14-a) its place is kept, at its own shape, until the page's code has come:
 *  on slow data a photo would take the line from that code, and Join's form would open later. Then the top's is fetched, and a
 *  `loading="lazy"` one as the visitor nears it (the browser's own waiting ends once a place has been filled, and all of them
 *  would come together, before the top's); each goes into its place whole, once it is here, so nothing moves. */
function PagePhoto({ photo, sizes, loading = undefined, onLoad = undefined }) {
  const live = useLive();
  const [came, setCame] = useState(live);
  const [near, setNear] = useState(loading !== 'lazy' || typeof IntersectionObserver === 'undefined');
  const imgRef = useRef(null);
  useEffect(() => {
    if (came || near) return undefined;
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((one) => one.isIntersecting)) setNear(true);
    }, { rootMargin: NEAR });
    watch.observe(imgRef.current);
    return () => watch.disconnect();
  }, [came, near]);
  const { src: full, srcSet: copies } = photo;
  useEffect(() => {
    if (came || !near) return undefined;
    const aside = new Image();
    // One that cannot be fetched goes in too: its words are shown in its place, as on any page.
    aside.onload = () => setCame(true);
    aside.onerror = () => setCame(true);
    aside.sizes = sizes;
    if (copies !== undefined) aside.srcset = copies;
    aside.src = full;
    return () => {
      aside.onload = null;
      aside.onerror = null;
    };
  }, [came, near, sizes, full, copies]);
  const { src, srcSet } = came ? photo : placeOf(photo);
  return <img ref={imgRef} src={src} srcSet={srcSet} sizes={sizes} alt={photo.alt} loading={loading} onLoad={onLoad} className={came ? undefined : 'pg-wait'} />;
}

/** Each photo's shape, for its frame and its place on the page: from its size, or, for one picked in Your website and not saved yet,
 *  read off the picture as it loads. */
function useShapes() {
  const [seen, setSeen] = useState({});
  const sized = (photo) => (shapeOf(photo) !== null ? photo : (seen[photo.key] ?? {}));
  const shape = (photo) => shapeOf(sized(photo)) ?? SHAPE_UNKNOWN;
  const learn = (photo) =>
    shapeOf(photo) !== null
      ? undefined
      : (e) => {
          const read = { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight };
          if (shapeOf(read) !== null) setSeen((was) => ({ ...was, [photo.key]: read }));
        };
  return { shape, sized, learn };
}

/** How many boxes stand on a row, for the styles: on a tablet, and on a computer. */
const rowsOf = ({ mid, big }) => ({ '--mid': mid, '--big': big });

/** The memberships the business shows (Q1), each with its button; the one pressed opens its form under it. Sent, the
 *  form says so in the same place. Nobody becomes a member by it: staff add them, and they pay at the front desk. `laid` puts
 *  the part and its `pictures` on the page. */
function Memberships({ page, send, preview, pictures = null, laid, join = null, pressed = null, moving = false, star = false }) {
  /** The line whose form is open; until one is opened or closed here, the one whose Join was pressed before the page's code
   *  came (`pressed`, Q14-a). */
  const [chosen, setOpen] = useState(undefined);
  const live = useLive();
  const open = chosen !== undefined ? chosen : live ? pressed : null;
  /** The line whose form was sent: its box keeps only the done line. */
  const [sent, setSent] = useState(null);
  /** Where a line takes payments online (Q7), its box opens on Pay online; `atDesk` is its other way, the form. */
  const [atDesk, setAtDesk] = useState(false);
  /** A moving design (Q13) shows four, then all of them: at a press, or when the one whose Join is open is further down. See
   *  all is a tick box, which the styles read (websiteMoving.css), so it works before the page's code has come; one ticked
   *  meanwhile is read as the code takes over, as what was typed in the form is (Q14-a). */
  const [all, setAll] = useState(false);
  const allBox = useRef(null);
  useLayoutEffect(() => {
    if (allBox.current?.checked === true) setAll(true);
  }, []);
  /** The box a Join opens stands under its row, which may be past the foot of the window. */
  const openBox = useRef(null);
  useEffect(() => {
    if (chosen) openBox.current?.scrollIntoView?.({ block: 'nearest', behavior: lessMotion() ? 'instant' : 'smooth' });
  }, [chosen]);
  const lines = page.memberships ?? [];
  if (lines.length === 0) return null;
  const whole = !moving || all || lines.length <= FIRST_PLANS || lines.findIndex((m) => m.typeId === open) >= FIRST_PLANS;
  const across = whole ? cardsAcross(lines.length) : { mid: 2, big: FIRST_PLANS };
  const wide = priceWidth(lines.map((m) => m.amount));
  const plans = (
    <>
      <ul className="pg-plans" data-all={moving ? (whole ? 'yes' : 'no') : undefined} data-long={longPrice(wide) ? 'yes' : undefined} style={{ ...rowsOf(across), '--wide': wide }}>
        {lines.map((m, i) => {
          const opened = open === m.typeId;
          const takesOnline = m.online === true && (join !== null || preview);
          const online = takesOnline && !atDesk;
          return (
            <li key={m.typeId} id={joinPlace(m.typeId)} ref={opened ? openBox : undefined} className={opened ? 'pg-plan pg-plan-open' : 'pg-plan'} style={opened ? { '--under-mid': orderOpen(i, across.mid), '--under-big': orderOpen(i, across.big) } : { '--nth': i * 10 }} data-testid="page-membership">
              {star && m.free ? (
                <span className="pg-burst" data-story aria-hidden="true">
                  Free!
                </span>
              ) : null}
              <div className="pg-plan-head">
                <h3 className="pg-h3">{m.name}</h3>
                <p className="pg-price">
                  <span className="pg-amount">{m.amount}</span>
                  {/* A space between, so the price is read out as one: the gap on screen is the layout's. */}
                  {m.per !== '' ? (
                    <>
                      {' '}
                      <span className="pg-per">{m.per}</span>
                    </>
                  ) : null}
                </p>
              </div>
              {m.details.length > 0 ? (
                <ul className="pg-ticks">
                  {m.details.map((line) => (
                    <li key={line}>
                      <Check aria-hidden="true" className="pg-ic" strokeWidth={2.6} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {m.description !== null ? <p className="pg-text">{m.description}</p> : null}
              {opened ? (
                <div className="pg-join" data-testid="join-box">
                  {sent === m.typeId ? null : (
                    <div className="pg-join-head">
                      <p className="pg-text">{online ? WEBSITE_JOIN_WORDS.intro(page.name) : JOIN_WORDS.intro(page.name, m.ask, m.free)}</p>
                      <button type="button" onClick={() => setOpen(null)} className="pg-link-btn">
                        Cancel
                      </button>
                    </div>
                  )}
                  {online ? (
                    <>
                      {preview ? <PayOnlinePreview idPrefix={`pay-${m.typeId}`} /> : <PayOnline page={page} m={m} join={join} idPrefix={`pay-${m.typeId}`} />}
                      <button type="button" onClick={() => setAtDesk(true)} className="pg-link-btn text-[15px] self-start">
                        {WEBSITE_JOIN_WORDS.atDesk(page.name)}
                      </button>
                    </>
                  ) : (
                  <EnquiryForm
                    page={page}
                    send={(body) => send({ ...body, ask: { kind: m.ask, typeId: m.typeId } })}
                    askSource={false}
                    askMessage={false}
                    requireEmail
                    sendLabel={joinButtonWords(m.ask, m.free)}
                    doneText={JOIN_WORDS.done(page.name, m.ask, m.free)}
                    idPrefix={`join-${m.typeId}`}
                    onSent={() => setSent(m.typeId)}
                    preview={preview}
                  />
                  )}
                  {takesOnline && atDesk && sent !== m.typeId ? (
                    <button type="button" onClick={() => setAtDesk(false)} className="pg-link-btn text-[15px] self-start">
                      {WEBSITE_JOIN_WORDS.payOnline}
                    </button>
                  ) : null}
                </div>
              ) : (
                <JoinButton
                  to={joinPlace(m.typeId)}
                  onPress={() => {
                    setSent(null);
                    setAtDesk(false);
                    setOpen(m.typeId);
                  }}
                >
                  {joinButtonWords(m.ask, m.free)}
                </JoinButton>
              )}
            </li>
          );
        })}
      </ul>
      {whole ? null : (
        <label className="pg-btn pg-btn-2 pg-more" data-story>
          <input
            ref={allBox}
            type="checkbox"
            onChange={() => setAll(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') setAll(true);
            }}
          />
          {`See all ${lines.length} memberships`}
        </label>
      )}
    </>
  );
  return laid('memberships', plans, pictures, { className: 'pg-open', label: JOIN_WORDS.heading });
}
/** How many memberships a moving design shows before See all. */
const FIRST_PLANS = 4;

/** A membership's own Join. A link to its membership, so a press before the page's code has come still goes somewhere and is
 *  remembered in the address (Q14-a); with the code there it is the button it looks like, and leaves the address alone. */
function JoinButton({ to, onPress, children }) {
  const press = (e) => {
    e.preventDefault();
    onPress();
  };
  return (
    <a
      href={`#${to}`}
      role="button"
      className="pg-btn"
      onClick={press}
      onKeyDown={(e) => {
        if (e.key === ' ') press(e);
      }}
    >
      {children}
    </a>
  );
}

/** A person's initials, where they have no photo. */
const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .map((word) => word[0].toUpperCase())
    .join('');

/** The coaches the business shows (Q11), each with their name, role and a few lines, and their photo, whole at its own shape, or their
 *  initials. One is a part like any other, the photo beside the words. More are cards on one row, their photos of one height; past
 *  four the row slides (`teamAs`). */
function Coaches({ title, coaches, photos, onOpen, tone, flip = false }) {
  const row = useRef(null);
  const { shape, sized, learn } = useShapes();
  const slide = (way) => row.current?.scrollBy?.({ left: way * row.current.clientWidth, behavior: lessMotion() ? 'instant' : 'smooth' });
  const team = coaches.map((c) => ({ c, photo: photos.find((one) => one.place === coachSpot(c.id)) }));
  // Somebody just added in Your website is brought into sight where the row slides.
  const drawn = useRef(team.length);
  useEffect(() => {
    if (team.length > drawn.current) row.current?.scrollTo?.({ left: row.current.scrollWidth, behavior: 'instant' });
    drawn.current = team.length;
  }, [team.length]);
  const shapes = team.filter((one) => one.photo !== undefined).map((one) => coachShape(shape(one.photo)));
  const as = teamAs(shapes, team.length);
  // Past four the row slides; four photos beside each other are too narrow under 1,000 px, and slide there.
  const slides = team.length > 4 ? 'yes' : team.length === 4 && shapes.length > 0 ? 'narrow' : undefined;
  const face = ({ c, photo }, sizes) => (
    <button type="button" className="pg-coach-face" onClick={() => onOpen(photo)} aria-label={`Open the photo of ${c.name} full size`}>
      <PagePhoto photo={{ ...photo, alt: c.name }} sizes={sizes} loading="lazy" onLoad={learn(photo)} />
    </button>
  );
  const said = (c, words = true) => (
    <div className="pg-coach-text">
      {c.waiting === true ? <span className="c-wb-wait">Not shown</span> : null}
      <h3 className="pg-h3">{c.name}</h3>
      {c.role !== '' ? <p className="pg-coach-role">{c.role}</p> : null}
      {words && c.words !== '' ? <p className="pg-text">{c.words}</p> : null}
    </div>
  );
  if (as === 'one') {
    const [one] = team;
    return (
      <section id="pg-coaches" className="pg-sec pg-split" data-tone={tone} data-flip={flip ? 'yes' : undefined} style={photoRow([sized(one.photo)], shapes)}>
        <div className="pg-col">
          <h2 className="pg-h2">{title}</h2>
          {said(one.c)}
        </div>
        <div className="pg-frames">
          <div className="pg-coach-one" style={{ '--r': shapes[0] }}>
            {face(one, FRAME_SIZES)}
          </div>
        </div>
      </section>
    );
  }
  if (as === 'alone' || as === 'plain') {
    return (
      <section id="pg-coaches" className="pg-sec pg-mid" data-tone={tone}>
        <TeamHead title={title} />
        <ul className="pg-team pg-team-plain" ref={row} data-slides={slides} style={rowsOf(cardsAcross(team.length))}>
          {team.map(({ c }) => (
            <li key={c.id} className="pg-coach pg-coach-plain">
              <span className="pg-coach-initials" aria-hidden="true">
                {initials(c.name)}
              </span>
              {said(c, false)}
              {c.words !== '' ? <p className="pg-text">{c.words}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  // Somebody with no photo has their initials in one of the others' usual shape.
  const usual = [...shapes].sort((a, b) => a - b)[Math.floor(shapes.length / 2)];
  const wide = team.map(({ photo }) => (photo === undefined ? usual : coachShape(shape(photo))));
  const together = (most) => wide.slice(0, most).reduce((all, r) => all + r, 0);
  return (
    <section id="pg-coaches" className="pg-sec pg-mid" data-tone={tone}>
      <TeamHead title={title} slides={slides} slide={slide} />
      <ul className={as === 'wide' ? 'pg-team pg-team-wide' : 'pg-team'} ref={row} data-slides={slides} style={{ '--in-three': Math.min(3, team.length), '--three': together(3), '--in-four': Math.min(4, team.length), '--four': together(4), '--most': Math.max(...wide), '--least': Math.min(...wide) }}>
        {team.map((one, i) => (
          <li key={one.c.id} className={as === 'wide' ? 'pg-coach pg-coach-wide' : 'pg-coach'} style={{ '--r': wide[i] }}>
            {one.photo !== undefined ? (
              face(one, '(min-width: 760px) 560px, 100vw')
            ) : (
              <span className="pg-coach-face" aria-hidden="true">
                <span className="pg-coach-initials">{initials(one.c.name)}</span>
              </span>
            )}
            {said(one.c)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The coaches' heading, and, where their row slides, its two arrows. */
function TeamHead({ title, slides, slide }) {
  return (
    <div className="pg-row-head">
      <h2 className="pg-h2">{title}</h2>
      {slides !== undefined ? (
        <div className="pg-arrows" data-slides={slides} data-story>
          <button type="button" onClick={() => slide(-1)} aria-label={`Previous ${title.toLowerCase()}`}>
            <ChevronLeft aria-hidden="true" className="pg-ic" />
          </button>
          <button type="button" onClick={() => slide(1)} aria-label={`Next ${title.toLowerCase()}`}>
            <ChevronRight aria-hidden="true" className="pg-ic" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The business's words, a paragraph each. */
function Paragraphs({ text }) {
  return (
    <div className="pg-words" data-read={wordsToRead(text) ? 'yes' : undefined}>
      {text
        .split(/\n+/)
        .filter((words) => words.trim() !== '')
        .map((words, i) => (
          <Fragment key={`${String(i)}:${words}`}>
            <p className="pg-text">{words}</p>
            {'\n'}
          </Fragment>
        ))}
    </div>
  );
}

/** The next seven days of classes (Q11): a button for each day, today's open, and that day's classes in time order, each with
 *  its time on the business's own clock, how long it runs and its coach where the website shows them. */
function Timetable({ title, timetable, reader, tone }) {
  const [at, setAt] = useState(0);
  const week = weekView(timetable, reader.now, reader);
  const day = week[at] ?? week[0];
  return (
    <section id="pg-classes" className="pg-sec pg-mid" data-tone={tone}>
      <h2 className="pg-h2">{title}</h2>
      <div className="pg-timetable">
        <div className="pg-days" role="group" aria-label="Pick a day">
          {week.map((d, i) => (
            <button key={d.day} type="button" aria-pressed={i === at} aria-label={d.full} onClick={() => setAt(i)} className={i === at ? 'pg-day pg-day-on' : 'pg-day'}>
              <span className="pg-day-name">{d.label}</span>
              <span className="pg-day-date" suppressHydrationWarning>
                {d.date}
              </span>
            </button>
          ))}
        </div>
        <h3 className="pg-h3 pg-day-head" aria-live="polite" suppressHydrationWarning>
          {day.full}
        </h3>
        {day.classes.length === 0 ? (
          <p className="pg-text">{at === 0 ? 'No more classes today.' : 'No classes on this day.'}</p>
        ) : (
          <ul className="pg-classes" data-clock={timetable.clockFormat} aria-label={`Classes on ${day.full}`}>
            {day.classes.map((c) => (
              <li key={c.key} className={c.cancelled ? 'pg-class pg-class-off' : 'pg-class'}>
                <span className="pg-class-time">{c.time}</span>
                <span className="pg-class-main">
                  <b className="pg-class-name">{c.name}</b>
                  <span className="pg-class-meta">{[c.length, c.coach !== null ? `with ${c.coach}` : null].filter(Boolean).join(' · ')}</span>
                </span>
                {c.cancelled || c.online ? (
                  <span className="pg-class-tags">
                    {c.cancelled ? <span className="pg-tag pg-tag-bad">Cancelled</span> : null}
                    {c.online ? <span className="pg-tag">Online</span> : null}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {day.cut ? <p className="pg-text">This day has more classes than are shown here. Get in touch to ask about the rest.</p> : null}
        {(timetable.kinds ?? []).length > 0 ? (
          <div className="pg-kinds">
            <h3 className="pg-h3">About our classes</h3>
            <dl className="pg-kinds-list">
              {timetable.kinds.map((kind) => (
                <div key={kind.name}>
                  <dt>{kind.name}</dt>
                  <dd className="pg-text">{kind.description}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
        <Jump to="pg-contact" className="pg-btn pg-btn-2 pg-btn-sm">
          Ask about a class
        </Jump>
      </div>
    </section>
  );
}

/** Each part's heading, as the menu and the part both say it. */
const PART_TITLES = { ...GYM_PAGE_PART_WORDS, memberships: JOIN_WORDS.heading };

/** What Your website says in a part with nothing in it yet: visitors never see the part until it has something (Q3). */
const EMPTY_PART = {
  about: 'Nothing written yet. Visitors don’t see this part until you write something or add a photo.',
  highlights: 'No highlights yet. Visitors don’t see this part until you add one.',
  memberships: 'No memberships ticked. Visitors don’t see this part until you tick one.',
  facilities: 'No facilities ticked. Visitors don’t see this part until you tick one or add a photo.',
  faq: 'No questions yet. Visitors don’t see this part until you add one or add a photo.',
  hours: 'There are no opening hours to show here.',
  classes: 'No classes in the next 7 days. Visitors don’t see this part until there are some in Classes.',
  coaches: 'Nobody added yet. Visitors don’t see this part until you add someone and tick that they agreed to be on your website.',
  coachesUnseen: 'Nobody here is shown to visitors: the people you added are no longer on your staff.',
  section: 'Nothing written yet. Visitors don’t see this section until you write something or add a photo.',
};
/** A section of the business's own with no title yet, in Your website only: Save waits for one. */
const UNTITLED_SECTION = 'Your section';


/** Your website's place for the offer while visitors see none: no offer, one with no title yet, or one that has ended. */
function EmptyOffer({ unseen, country }) {
  let words = 'No special offer. Visitors don’t see this until you add one.';
  if (unseen?.ended) words = `Your offer ended on ${dayWords(unseen.ends, undefined, { country })}. Visitors no longer see it.`;
  else if (unseen) words = 'Your offer shows here once it has a title.';
  return (
    <section id="pg-offer" className="pg-offer pg-offer-none">
      <div className="pg-offer-in">
        <p className="pg-offer-text">{words}</p>
      </div>
    </section>
  );
}

/** The special offer (Q9-b), a band at the very top, over the logo and the menu: its title, its line and its last day. Words
 *  only. The whole band is pressed to act on it, as a website's announcement bar is (Kd, at the click-through: "nothing
 *  happens when cliking in the offer"): `go` is the menu's own button, Join or Book a trial to the memberships, or Ask
 *  about this offer to the form. */
function OfferBand({ offer, go, reader }) {
  return (
    <section id="pg-offer" className="pg-offer" aria-label="Special offer">
      <Jump to={go.to} className="pg-offer-in">
        <span className="pg-offer-tag">Special offer</span>
        <span className="pg-offer-text">
          <b>{offer.title}</b>
          {offer.line !== '' ? <span>{offer.line}</span> : null}
        </span>
        <span className="pg-offer-ends" suppressHydrationWarning>
          {offerEndsWords(offer.ends, reader.now, reader)}
        </span>
        <span className="pg-offer-go">
          {go.words} <ArrowRight aria-hidden="true" className="pg-ic" />
        </span>
      </Jump>
    </section>
  );
}

/** The page in its look. `photos` are `{ key, src, alt, place }`: the big one at the top, or one of About us's,
 *  Memberships', Facilities' or FAQ's own (Q3, Q13-a); `logoSrc` the logo or null; `send(body)` posts the form. `preview`: Your
 *  website's drawing of what is not saved yet, where nothing is sent. `editor`: in the website builder,
 *  `{ part(name, node, empty), top(node), contact(node) }`, which put each part in its own frame to press; a part with
 *  nothing in it is drawn there with a line saying so, never on the page visitors see. The parts come in the business's
 *  order, a hidden one not at all (Q3). Every photo on it is shown whole at its own shape, and a tap shows it full size (Kd,
 *  2026-12-10). */
// ── HOW PEOPLE REACH THE BUSINESS (Q9-a; spec Part 3 §16.11) ──

/** A press that opens something outside the page: a link for visitors, the same words drawn and nothing opened in the
 *  console's preview. */
function Out({ href, preview, external = false, className, label = undefined, children }) {
  if (preview) {
    return (
      <span className={className} aria-label={label}>
        {children}
      </span>
    );
  }
  return (
    <a href={href} className={className} aria-label={label} {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
      {children}
    </a>
  );
}

/** The address, phone, WhatsApp and email the business ticked, each with where a press takes the visitor: one list, read by
 *  Get in touch and by the foot of the page, so the two never differ. */
function reachList(page) {
  const reach = page.reach ?? {};
  return [
    reach.address
      ? { key: 'address', Icon: MapPin, text: reach.address, act: 'Directions', label: `Get directions to ${reach.address}`, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(reach.address)}`, external: true }
      : null,
    reach.phone ? { key: 'phone', Icon: Phone, text: reach.phone, act: 'Call', label: `Call ${reach.phone}`, href: gymContactTel(reach.phone) } : null,
    reach.whatsapp ? { key: 'whatsapp', Icon: MessageCircle, text: 'WhatsApp', act: 'Chat', label: 'Chat on WhatsApp', href: `https://wa.me/${reach.whatsapp}`, external: true } : null,
    reach.email ? { key: 'email', Icon: Mail, text: reach.email, act: 'Email', label: `Email ${reach.email}`, href: `mailto:${reach.email}` } : null,
  ].filter((line) => line !== null);
}

/** An email address that may break after its @ where the line is short, rather than in the middle of a word. */
function Breakable({ text }) {
  const at = text.indexOf('@');
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at + 1)}
      <wbr />
      {text.slice(at + 1)}
    </>
  );
}

/** The address, phone, WhatsApp and email the business ticked, each one press away, and its links. */
function ReachLines({ page, preview }) {
  const lines = reachList(page);
  const links = pageLinkList(page);
  if (lines.length === 0 && links.length === 0) return null;
  return (
    <div className="pg-reach">
      {lines.length > 0 ? (
        <ul className="pg-reach-lines" aria-label={`How to reach ${page.name}`}>
          {lines.map(({ key, Icon, text, act, label, href, external }) => (
            <li key={key}>
              <Out href={href} preview={preview} external={external} className="pg-reach-line" label={label}>
                <Icon aria-hidden="true" className="pg-ic" />
                <span className="pg-reach-text">
                  <Breakable text={text} />
                </span>
                <span className="pg-reach-act" aria-hidden="true">
                  {act}
                </span>
              </Out>
            </li>
          ))}
        </ul>
      ) : null}
      {links.length > 0 ? (
        <ul className="pg-links" aria-label={`${page.name} online`}>
          {links.map(([link, href]) => (
            <li key={link}>
              <Out href={href} preview={preview} external className="pg-btn pg-btn-2 pg-btn-sm">
                <PageLinkIcon link={link} />
                {GYM_PAGE_LINK_WORDS[link]}
              </Out>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** How wide a part's photos and the top's are drawn, for the browser to pick the small copy or the photo (Q6): a part's up to half the
 *  page on a computer, alone or sharing a row across it; the top's up to the page's whole width on a phone and half of it on a computer. */
const FRAME_SIZES = '(min-width: 760px) 600px, 100vw';
const SHARED_SIZES = '(min-width: 760px) 600px, 80vw';
const MAIN_SIZES = '(min-width: 1000px) 560px, 100vw';
/** The main photo on its own across a moving design's page, up to its whole width. */
const WIDE_SIZES = '(min-width: 1230px) 1180px, 100vw';
/** What of a moving design comes in as it is reached (`useComingIn`). */
const PIECES =
  '.pg-sec > .pg-h2, .pg-col > .pg-h2, .pg-visit-head, .pg-row-head, .pg-words, .pg-frames, .pg-main > .pg-frame, .pg-highlight, .pg-plan, .pg-coach, .pg-col > .pg-coach-text, .pg-facilities, .pg-timetable, .pg-qa, .pg-box, .pg-close';

export function GymPageView({ page, photos, logoSrc, send, preview = false, moveAnyway = false, moveAgain = 0, onGaveUp = null, editor = null, report = null, join = null, overlay = null, drawn: serverDrew = null, pressed = null }) {
  const [viewing, setViewing] = useState(null);
  const { look, colour } = lookOf(page);
  const moving = movingLook(look);
  const design = moving ? DESIGNS[look] : null;
  const art = useMemo(() => design?.art(page.orgType), [design, page.orgType]);
  const Tick = design?.Tick ?? Check;
  const Around = design?.Around ?? null;
  const root = useRef(null);
  const { state: motion, gaveUp, moves } = useMotion(root, { look, moving, preview, anyway: moveAnyway, again: moveAgain });
  useEffect(() => {
    onGaveUp?.(gaveUp);
    return () => onGaveUp?.(false);
  }, [onGaveUp, gaveUp]);
  useComingIn(root, moves.on ? PIECES : null);
  const live = useLive();
  /** The clock the page's days are read against: the server's until the page's code has taken over its drawing (Q14-a), then
   *  the visitor's own. */
  const reader = readerOf(serverDrew, live, page.country ?? null);
  const hours = hoursView(page.hours, reader.now);
  const facilities = facilityLines(page);
  // A part the business hid is drawn nowhere: not its section, not the menu, not the top's buttons (Q3).
  const shows = pageParts(page);
  const lines = shows.includes('memberships') ? (page.memberships ?? []) : [];
  const hasAbout = (page.about ?? '').trim() !== '';
  const hasWeek = hours !== null && hours.week.length > 0;
  const main = photos.find((photo) => photo.place === 'main');
  // The business's own photos for 3D gallery's wheel, Showroom's walls and Drive's boards: no other look has a place for them.
  const onWheel = showsWheel(look) ? photos.filter((photo) => photo.place === 'wheel') : [];
  const { shape, sized, learn } = useShapes();
  const placed = (place) => photos.filter((photo) => photo.place === place);
  const highlights = shows.includes('highlights') ? (page.highlights ?? []) : [];
  const questions = shows.includes('faq') ? (page.questions ?? []) : [];
  // The business's own sections (Q10), by id: each a part of the page with its title, words and photos.
  const own = new Map((page.sections ?? []).filter((one) => shows.includes(one.id)).map((one) => [one.id, one]));
  const titleOf = (part) => (own.has(part) ? own.get(part).title || UNTITLED_SECTION : part === 'coaches' ? partWords('coaches', page.orgType) : PART_TITLES[part]);
  // The coaches the server sends are those it shows (Q11), and only while their part is; the next seven days of Classes too.
  const team = shows.includes('coaches') ? (page.coaches ?? []) : [];
  // A class's coach is named only by the name of a coach the page draws: the server sends no other, and the page never
  // draws one that arrives.
  const shownNames = new Set(team.map((c) => c.name));
  const sent = shows.includes('classes') ? (page.timetable ?? null) : null;
  const timetable = sent === null ? null : { ...sent, classes: sent.classes.map((c) => (c.coach !== null && !shownNames.has(c.coach) ? { ...c, coach: null } : c)) };
  // Your website draws those visitors do not see yet as well, each marked so; nobody else's page is ever given them.
  const people = editor !== null && shows.includes('coaches') ? (page.team ?? team) : team;
  const teamPhotos = photos.filter((photo) => isCoachSpot(photo.place) && people.some((c) => c.id === coachOfSpot(photo.place)));
  const has = {
    about: hasAbout || placed('about').length > 0,
    highlights: highlights.length > 0,
    memberships: lines.length > 0,
    facilities: facilities.length > 0 || placed('facilities').length > 0,
    faq: questions.length > 0 || placed('faq').length > 0,
    hours: hasWeek,
    classes: timetable !== null && timetable.classes.length > 0,
    coaches: team.length > 0,
    ...Object.fromEntries([...own.values()].map((one) => [one.id, one.words !== '' || placed(one.id).length > 0])),
  };
  /** Photos on one row, each whole at its own shape, all of one height; a press opens one full size. */
  const pictures = (list, words) =>
    list.length === 0 ? null : (
      <ul className="pg-frames" data-slides={slidesOnPhone(list.map(shape)) ? 'yes' : undefined} style={photoRow(list.map(sized), list.map(shape))} aria-label={words}>
        {list.map((photo) => (
          <li key={photo.key} style={{ '--r': shape(photo) }}>
            <button type="button" className="pg-frame" onClick={() => setViewing(viewable.indexOf(photo))} aria-label={`Open ${photo.alt} full size`}>
              <PagePhoto photo={photo} sizes={list.length === 1 ? FRAME_SIZES : SHARED_SIZES} loading="lazy" onLoad={learn(photo)} />
            </button>
          </li>
        ))}
      </ul>
    );
  const drawn = shows.filter((part) => has[part] || editor !== null);
  // The photos the full-size view steps through: only those drawn, in the order they are drawn, the wheel's first, then the big one (Q3).
  const viewable = [
    ...onWheel,
    ...(main === undefined ? [] : [main]),
    ...drawn.flatMap((part) => (part === 'memberships' && lines.length === 0 ? [] : part === 'coaches' ? teamPhotos : placed(part))),
  ];
  // The menu's button: Join where a line can be joined, Book a trial where all are trials, else the form.
  const offer = lines.some((m) => m.ask === 'join') ? 'Join' : lines.length > 0 ? 'Book a trial' : null;
  // Every part the page draws, and in the menu bar those whose names fit, Get in touch always (Q11).
  const partLinks = shows.filter((part) => has[part]).map((part) => [`pg-${part}`, titleOf(part)]);
  const touch = offer !== null ? [['pg-contact', 'Get in touch']] : [];
  const marks = menuPlan(
    partLinks.map(([to, words]) => [to.slice(3), words]),
    touch.map(([, words]) => words),
  );
  const menu = [...partLinks.map(([to, words], i) => [to, words, marks[i]]).filter(([, , from]) => from !== null), ...touch.map(([to, words]) => [to, words, 760])];
  const empty = (part) => (
    <section id={`pg-${part}`} className="pg-sec pg-mid" data-tone="page">
      <h2 className="pg-h2">{titleOf(part)}</h2>
      <p className="pg-text">{EMPTY_PART[own.has(part) ? 'section' : part === 'coaches' && (page.coachesUnseen ?? 0) > 0 ? 'coachesUnseen' : part]}</p>
    </section>
  );
  // ── Where each part's photos go (websiteLayout.js) ──
  /** The parts visitors see: in Your website one with nothing in it yet is drawn too, and never changes where the others stand. */
  const visible = drawn.filter((part) => has[part]);
  const plan =
    moving && main !== undefined
      ? mainPhotoPlan({
          parts: visible,
          shapesOf: (part) => placed(part).map(shape),
          words: hasAbout,
        })
      : null;
  /** The photos drawn in a part's own section. */
  const photosIn = (name) => {
    if (name !== 'about' || plan === null) return placed(name);
    if (plan.together) return [main, ...placed('about')];
    return plan.own === 'inside' ? placed('about') : [];
  };
  /** Photos that stand by a part and are another's own: the main photo, or About us's by the reasons. */
  const photosBy = (name) => {
    if (plan === null) return [];
    if (plan.beside === name) return [main];
    return plan.own === 'highlights' && name === 'highlights' ? placed('about') : [];
  };
  const sideOf = (list) => photoSide(list.map(shape));
  const photoBeside = (name) =>
    name === 'coaches' ? team.length === 1 && teamPhotos.some((photo) => coachOfSpot(photo.place) === team[0].id) : sideOf(photosIn(name)) === 'beside' || sideOf(photosBy(name)) === 'beside';
  /** Beside its words, a part's photos are on the right, the next part's on the left, and so on down the page. */
  const turned = new Map();
  const topRight = !moving && look !== 'photo' && main !== undefined && sideOf([main]) === 'beside' ? 1 : 0;
  for (const name of visible) if (photoBeside(name)) turned.set(name, (turned.size + topRight) % 2 === 1);
  const flip = (name) => (turned.get(name) ? 'yes' : undefined);
  const rowOf = (list) => photoRow(list.map(sized), list.map(shape));
  const photosWords = (name) => `${GYM_PAGE_PHOTO_PLACE_WORDS[name] ?? titleOf(name)} photos`;
  const picturesOf = (name) => pictures(photosIn(name), photosWords(name));
  const footLinks = pageLinkList(page);
  const footReach = reachList(page);
  const reachable = footLinks.length > 0 || footReach.length > 0;
  // In a moving design the week's hours, where they come last, stand beside the form, as Kd approved them in the demo, but for a business
  // whose ways to reach it stand there; in the others they are a part of their own above it (Kd, 2026-12-11).
  const hoursBeside = moving && visible.at(-1) === 'hours' && !reachable;
  /** Every part is a band across the window, its background the other one of the look's two from the part's before it. */
  const bands = [...visible.filter((name) => name !== 'hours' || !hoursBeside), 'contact'];
  const toneOf = (name) => {
    if (name === 'highlights') return 'colour';
    return (bands.indexOf(name) + (moving ? 0 : 1)) % 2 === 1 ? 'other' : 'page';
  };
  /** Whether a part shares its band with photos that are another's own (`withPhotos`). */
  const joined = (name) => plan !== null && (plan.beside === name || plan.own === name || (plan.own === 'under' && name === 'about'));
  /** One part: its heading, what is in it, and its photos: beside them; or its heading in the middle, and its photos in one row
   *  under them, as wide as every other part. `long`: more words than a photo is tall. */
  const laid = (name, inside, pics, { long = false, className = '', label = undefined } = {}) => {
    const list = photosIn(name);
    const side = sideOf(list);
    const split = side === 'beside' && name !== 'memberships';
    const classes = ['pg-sec', className, split ? 'pg-split' : photoBeside(name) && name !== 'memberships' ? '' : 'pg-mid'].filter(Boolean).join(' ');
    const head = <h2 className="pg-h2">{titleOf(name)}</h2>;
    const body = (
      <>
        {head}
        {inside}
      </>
    );
    return (
      <section id={`pg-${name}`} className={classes} aria-label={label} data-tone={joined(name) ? undefined : toneOf(name)} data-flip={split ? flip(name) : undefined} data-long={split && long ? 'yes' : undefined} style={split ? rowOf(list) : undefined}>
        {split ? <div className="pg-col">{body}</div> : body}
        {name === 'memberships' && side === 'beside' ? (
          <div className="pg-split pg-help" data-flip={flip(name)} style={rowOf(list)}>
            <div className="pg-col">
              <h3 className="pg-h2">Not sure which one?</h3>
              <p className="pg-text">Send a message and {page.name} will help you choose.</p>
              <Jump to="pg-contact" className="pg-btn">
                Ask a question
              </Jump>
            </div>
            {pics}
          </div>
        ) : (
          pics
        )}
      </section>
    );
  };
  const facilitiesIn = rowsOf({ mid: columnsFor(facilities.length, [4, 3]), big: columnsFor(facilities.length, [6, 5, 4]) });
  const sections = {
    about: has.about ? laid('about', hasAbout ? <Paragraphs text={page.about} /> : null, picturesOf('about'), { long: longWords(page.about ?? '') }) : null,
    highlights: has.highlights
      ? laid(
          'highlights',
          <ul
            className="pg-highlights"
            data-as={photoBeside('highlights') ? 'rows' : 'cards'}
            style={rowsOf(cardsAcross(highlights.length))}
          >
            {highlights.map((h, i) => (
              <li key={`${String(i)}:${h.title}`} className="pg-highlight">
                <Check aria-hidden="true" className="pg-ic" strokeWidth={2.6} />
                <span className="pg-highlight-text">
                  <b className="pg-h3">{h.title}</b>
                  {h.line !== '' ? <span className="pg-text">{h.line}</span> : null}
                </span>
              </li>
            ))}
          </ul>,
          null,
        )
      : null,
    memberships: (
      <Memberships
        page={{ ...page, memberships: lines }}
        send={send}
        preview={preview}
        pictures={picturesOf('memberships')}
        laid={laid}
        join={preview ? null : join}
        pressed={pressed}
        moving={moving}
        star={look === 'comic'}
      />
    ),
    classes: has.classes ? <Timetable title={titleOf('classes')} timetable={timetable} reader={reader} tone={toneOf('classes')} /> : null,
    coaches: people.length > 0 ? <Coaches title={titleOf('coaches')} coaches={people} photos={teamPhotos} onOpen={(photo) => setViewing(viewable.indexOf(photo))} tone={toneOf('coaches')} flip={turned.get('coaches') === true} /> : null,
    faq: has.faq
      ? laid(
          'faq',
          questions.length > 0 ? (
            <div className="pg-faq">
              {questions.map((q, i) => (
                <details key={`${String(i)}:${q.question}`} className="pg-qa">
                  <summary>
                    <span>{q.question}</span>
                    <ChevronDown aria-hidden="true" className="pg-ic pg-qa-ic" />
                  </summary>
                  <p className="pg-text">{q.answer}</p>
                </details>
              ))}
            </div>
          ) : null,
          picturesOf('faq'),
        )
      : null,
    facilities: has.facilities
      ? laid(
          'facilities',
          facilities.length > 0 ? (
            <ul className="pg-facilities" style={facilitiesIn}>
              {facilities.map((line) => (
                <li key={line}>
                  <Tick aria-hidden="true" className="pg-ic" strokeWidth={2.6} />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          ) : null,
          picturesOf('facilities'),
        )
      : null,
    ...Object.fromEntries(
      [...own.values()].map((one) => [one.id, has[one.id] ? laid(one.id, one.words !== '' ? <Paragraphs text={one.words} /> : null, picturesOf(one.id), { long: longWords(one.words) }) : null]),
    ),
    hours: hasWeek ? (
      <section id="pg-hours" className={hoursBeside ? 'pg-box' : 'pg-sec pg-mid pg-week'} data-tone={hoursBeside ? undefined : toneOf('hours')}>
        <h2 className="pg-h2">Opening hours</h2>
        <dl className="pg-hours">
          {hours.week.map((day) => (
            <div key={day.label} className={day.today ? 'pg-today' : undefined}>
              <dt>
                {day.label}
                {day.today ? (
                  <span className="pg-now" data-story>
                    Today
                  </span>
                ) : null}
              </dt>
              <dd>
                {hoursPieces(day.line).map((one, i, all) => (
                  <Fragment key={one}>
                    <span className="pg-times">{i < all.length - 1 ? `${one},` : one}</span>{' '}
                  </Fragment>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null,
  };
  /** Whether there is anything to draw in a part: in Your website, people visitors do not see yet too. */
  const holds = (name) => has[name] || (name === 'coaches' && people.length > 0);
  const part = (name) => (editor === null ? sections[name] : editor.part(name, holds(name) ? sections[name] : empty(name), !holds(name)));
  // In Your website the whole of Get in touch is one frame, but where the week's hours, a part of their own, stand in it: then the form is.
  const form = (
    <div className="pg-box">
      <EnquiryForm page={page} send={send} preview={preview} wide />
    </div>
  );
  // Get in touch as wide as every other part, as a business website's contact part is (Kd, 2026-12-11, at Q10's click-through:
  // "get in touch box seems long out of context shape"): its heading, the week's hours and how to reach the business on the left, the
  // form on the right, both ending on one line; one under the other on a phone.
  const contact = (
    <section id="pg-contact" className="pg-sec pg-contact" data-tone={toneOf('contact')}>
      <div className="pg-visit" data-side={hoursBeside || reachable ? 'yes' : 'no'}>
        <div className="pg-visit-side">
          <div className="pg-visit-head">
            <h2 className="pg-h2">Get in touch</h2>
            <p className="pg-contact-line">Have a question? Send a message and {page.name} will get back to you.</p>
          </div>
          {hoursBeside ? part('hours') : null}
          {reachable ? (
            <div className="pg-box pg-box-reach">
              <ReachLines page={page} preview={preview} />
            </div>
          ) : null}
        </div>
        {editor !== null && hoursBeside ? editor.contact(form) : form}
      </div>
    </section>
  );
  // The foot's quick links: every part the page draws, those the menu bar has no room for included, then Get in touch, which
  // every page has.
  const quick = [...partLinks, ['pg-contact', 'Get in touch']];
  const topButtons =
    lines.length > 0 ? (
      <div className="pg-actions">
        <Jump to="pg-memberships" className="pg-btn">
          See memberships
        </Jump>
        <Jump to="pg-contact" className="pg-btn pg-btn-2 pg-top-touch">
          Get in touch
        </Jump>
      </div>
    ) : null;
  const top = (
    <header id="pg-top" className="pg-top">
      <div className={main !== undefined ? 'pg-hero pg-has-photo' : 'pg-hero'} data-side={main !== undefined ? sideOf([main]) : undefined} style={main !== undefined ? rowOf([main]) : undefined}>
        <div className="pg-hero-text">
          {/* The headline is the big line, with the business's name over it; with none, the name is (Q3). */}
          {(page.headline ?? '') !== '' ? (
            <>
              <p className="pg-kicker">{page.name}</p>
              <h1 className="pg-name pg-headline">{page.headline}</h1>
            </>
          ) : (
            <h1 className="pg-name">{page.name}</h1>
          )}
          {page.city || hours !== null ? (
            <p className="pg-meta">
              {page.city ? (
                <span>
                  <MapPin aria-hidden="true" className="pg-ic" /> {page.city}
                </span>
              ) : null}
              {hours !== null ? (
                <span>
                  <Clock aria-hidden="true" className="pg-ic" /> {hours.headline}
                </span>
              ) : null}
            </p>
          ) : null}
          {/* Get in touch once in sight at the top (Kd, 2026-12-10, at Q9-b's click-through: "there are way too many get in
              touch multiple time"): with no membership it is the menu's own button, so the top has none; with one, the
              top's second button gives way where the menu names its parts, Get in touch among them (gymPage.css). */}
          {topButtons}
        </div>
        {main !== undefined ? (
          <button type="button" onClick={() => setViewing(viewable.indexOf(main))} className="pg-photo-main" aria-label={`Open ${main.alt} full size`}>
            <PagePhoto photo={main} sizes={MAIN_SIZES} onLoad={learn(main)} />
          </button>
        ) : null}
      </div>
    </header>
  );

  /** What is said over a moving design's pictures: only what the page itself shows. */
  const shownFacilities = shows.includes('facilities') ? facilities : [];
  const stops = moving
    ? stageStops({
        name: page.name,
        about: shows.includes('about') ? (page.about ?? '') : '',
        memberships: lines,
        facilities: shownFacilities,
        address: page.reach?.address || null,
        today: shows.includes('hours') ? (hours?.headline ?? null) : null,
      })
    : [];
  const wheel = { photos: onWheel, shape, learn, open: (photo) => setViewing(viewable.indexOf(photo)) };
  const topMoving = moving ? (
    <header id="pg-top" className="pg-top">
      <design.First
        page={page}
        art={art}
        today={hours?.headline ?? null}
        open={shows.includes('hours') && (hours?.headline ?? '').startsWith('Open')}
        highlights={highlights}
        facilities={shownFacilities}
        stops={stops}
        wheel={wheel}
        buttons={topButtons}
      />
      {plan !== null && plan.beside === null && !plan.together ? (
        <div className="pg-main" style={rowOf([main])}>
          <button type="button" onClick={() => setViewing(viewable.indexOf(main))} className="pg-frame" style={{ '--r': shape(main) }} aria-label={`Open ${main.alt} full size`}>
            <PagePhoto photo={main} sizes={WIDE_SIZES} onLoad={learn(main)} />
          </button>
        </div>
      ) : null}
    </header>
  ) : null;
  /** A part with photos by it that are another's own, beside it or in a row under it. In Your website each of the two is pressed for
   *  itself. */
  const withPhotos = (name, node, list, frame, words) => {
    const pics = pictures(list, words);
    const split = sideOf(list) === 'beside';
    return (
      <div className={split ? 'pg-split' : 'pg-stack'} data-tone={toneOf(name)} data-flip={split ? flip(name) : undefined} data-long={split && name === 'about' && longWords(page.about ?? '') ? 'yes' : undefined} style={split ? rowOf(list) : undefined}>
        {node}
        {editor === null ? pics : frame(pics)}
      </div>
    );
  };
  const inAbout = (pics) => editor.part('about', pics, false);
  /** The parts in the business's order; in a moving design with its band after the memberships (after the first part where there are
   *  none). */
  const parts = () => {
    const out = [];
    const bandAfter = visible.includes('memberships') ? 'memberships' : visible[0];
    for (const name of drawn) {
      if (name === 'hours' && hoursBeside) continue;
      let node = part(name);
      if (plan !== null && plan.beside === name) node = withPhotos(name, node, [main], editor?.top, `${page.name} main photo`);
      if (plan !== null && plan.own === name) node = withPhotos(name, node, placed('about'), inAbout, photosWords('about'));
      if (plan !== null && plan.own === 'under' && name === 'about') node = withPhotos(name, node, placed('about'), inAbout, photosWords('about'));
      out.push(<Fragment key={name}>{node}</Fragment>);
      if (design !== null && name === bandAfter) out.push(<design.Band key="band" art={art} page={page} wheel={wheel} />);
    }
    return out;
  };

  // The special offer, at the very top over the logo and the menu, as a website's announcement bar is (Kd, 2026-12-10, at
  // Q9-b's click-through: "special offer coming below logo and other button"); the menu bar still stays at the top of the
  // window once it is scrolled past. In Your website its place shows even while there is none.
  // With no membership the menu's own button is Get in touch, just under the band: the band's says what it is for.
  const offerGo = offer !== null ? { to: 'pg-memberships', words: offer } : { to: 'pg-contact', words: 'Ask about this offer' };
  let offerBand = page.offer ? <OfferBand offer={page.offer} go={offerGo} reader={reader} /> : null;
  if (editor !== null) offerBand = editor.offer(offerBand ?? <EmptyOffer unseen={page.offerUnseen ?? null} country={page.country ?? null} />);

  const inside = (
    <>
      {editor === null ? (topMoving ?? top) : editor.top(topMoving ?? top)}

      <main className="pg-wrap">
        {parts()}
        {editor === null || hoursBeside ? contact : editor.contact(contact)}
        {moving ? <design.Close page={page} memberships={lines} art={art} /> : null}
      </main>
    </>
  );

  return (
    <div className="pg" style={pageColours(look, colour)}>
      <div ref={root} data-motion={motion} style={design?.rootStyle?.(art)} className={`pg-in pg-${look}${moving ? ' pg-moving' : ''}${preview ? '' : ' pg-full'}${editor !== null ? ' pg-editing' : ''}`}>
        {offerBand}

        <nav className="pg-nav" aria-label={`${page.name} menu`}>
          <div className="pg-nav-in">
            {/* The logo whole, at its own shape: never cropped, stretched or made bigger than it is. */}
            <Jump to="pg-top" className="pg-nav-logo">
              {logoSrc !== null ? <img src={logoSrc} alt={`${page.name} logo`} className="object-contain" /> : <span className="pg-nav-name">{page.name}</span>}
            </Jump>
            <div className="pg-nav-links" data-count={menu.length}>
              {menu.map(([to, words, from]) => (
                <Jump key={to} to={to} className={from > 760 ? `pg-nav-from-${String(from)}` : undefined}>
                  {words}
                </Jump>
              ))}
            </div>
            <Jump to={offer !== null ? 'pg-memberships' : 'pg-contact'} className="pg-btn pg-btn-sm">
              {offer ?? 'Get in touch'}
            </Jump>
          </div>
        </nav>

        <MotionProvider value={moves}>
          {Around === null ? (
            inside
          ) : (
            <Around art={art} page={page} wheel={wheel} stops={stops}>
              {inside}
            </Around>
          )}
        </MotionProvider>

        {/* The foot of the page, as a business's own website has it (Kd, 2026-12-11, at Q10's click-through: "not looking
            good not professional footer"): the business, the parts, how to reach it and where it is online, each a column
            of its own where it has something, then the copyright and Back to top along the bottom. */}
        <footer className="pg-footer">
          <div className="pg-footer-in">
            <div className="pg-footer-cols" data-cols={2 + (footReach.length > 0 ? 1 : 0) + (footLinks.length > 0 ? 1 : 0)}>
              <div className="pg-footer-col">
                <p className="pg-footer-name">{page.name}</p>
                {page.city ? <p className="pg-footer-text">{page.city}</p> : null}
                {hours?.headline ? <p className="pg-footer-text">{hours.headline}</p> : null}
              </div>
              <nav className="pg-footer-col" aria-label={`${page.name} quick links`}>
                <p className="pg-footer-h">Quick links</p>
                <ul className="pg-footer-list pg-footer-two">
                  {quick.map(([to, words]) => (
                    <li key={to}>
                      <Jump to={to} className="pg-footer-a">
                        {words}
                      </Jump>
                    </li>
                  ))}
                </ul>
              </nav>
              {footReach.length > 0 ? (
                <div className="pg-footer-col">
                  <p className="pg-footer-h">Contact</p>
                  <ul className="pg-footer-list" aria-label={`Contact ${page.name}`}>
                    {footReach.map(({ key, Icon, text, label, href, external }) => (
                      <li key={key}>
                        <Out href={href} preview={preview} external={external} className="pg-footer-a" label={label}>
                          <Icon aria-hidden="true" className="pg-ic" />
                          <span className="pg-footer-wrap">
                            <Breakable text={text} />
                          </span>
                        </Out>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {footLinks.length > 0 ? (
                <div className="pg-footer-col">
                  <p className="pg-footer-h">Find us online</p>
                  <ul className="pg-footer-list" aria-label={`${page.name} online`}>
                    {footLinks.map(([link, href]) => (
                      <li key={link}>
                        <Out href={href} preview={preview} external className="pg-footer-a">
                          <PageLinkIcon link={link} />
                          {GYM_PAGE_LINK_WORDS[link]}
                        </Out>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <div className="pg-footer-base">
              <p>
                © {reader.year} {page.name}
              </p>
              <WebsiteReport page={page} report={preview ? null : report} />
              <Jump to="pg-top" className="pg-footer-a">
                <ArrowUp aria-hidden="true" className="pg-ic" /> Back to top
              </Jump>
            </div>
          </div>
        </footer>
        {/* Back from Square's page (Q7): its box, in the page's look, once there is code to ask how the payment stands. */}
        {live ? overlay : null}
      </div>
      {/* Opened full size: the photo itself, never its small copy (Q6). */}
      {viewing !== null ? (
        <PhotoViewer photos={viewable.map((photo) => ({ ...photo, src: photo.full ?? photo.src }))} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
      ) : null}
    </div>
  );
}

/** The page's own background around a line said before it loads, or in place of it. */
function Plain({ children }) {
  const { look, colour } = lookOf(null);
  return (
    <div className="pg" style={pageColours(look, colour)}>
      <div className={`pg-in pg-${look} pg-full`}>
        <div className="pg-wrap">{children}</div>
      </div>
    </div>
  );
}

/** The console's own `/gyms/{slug}`: the website, read from the api's address. */
export default function GymPublicPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  return <Website slug={slug} embedded={params.get('embed') === '1'} />;
}

const consoleApi = websiteApi();

/** This tab's storage, or null where the browser refuses it. */
function sessionStore() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** A business's website (`/gyms/{slug}` in the console; `kwazo.fyi/{slug}`, its own bundle, `websiteMain.jsx`). `api`: where
 *  it reads the page from. `written`: the page's data the server sent inside the page, and how it drew it (Q14-a), or null to
 *  ask for it. `pressed`: the membership whose Join was pressed before the page's code came. */
export function Website({ slug, embedded = false, api = consoleApi, written = null, pressed = null }) {
  const [state, setState] = useState(() =>
    written === null ? { loading: true, page: null, error: null } : { loading: false, page: written.page, error: written.page === null ? ENQUIRY_WORDS.not_found : null },
  );
  /** Back from Square's page (Q7): the payment its address names, until the person closes the box. */
  const [paidId, setPaidId] = useState(() => (typeof window === 'undefined' ? null : paidParam(window.location.search)));
  /** Where this visit came from (Q5), read once: the word in the address, or the one this tab kept. */
  const [visit] = useState(() => (typeof window === 'undefined' ? { from: null, counted: true } : visitOf(slug, window.location.href, sessionStore())));
  const visitSent = useRef(visit.counted);
  // Pay online's calls, bound to this business; one object for the page's life, so a box is not reset as the page re-draws.
  const join = useMemo(
    () => ({
      quote: (body) => api.joinQuote(slug, body),
      code: (body) => api.joinCode(slug, body),
      pay: (body) => api.joinPay(slug, withFrom(body, visit.from)),
      status: (id) => api.joinStatus(slug, id),
    }),
    [api, slug, visit],
  );
  const closePaid = () => {
    setPaidId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete(WEBSITE_JOIN_PAID_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };

  useEffect(() => {
    if (written !== null) return undefined;
    let gone = false;
    api.getPage(slug).then(
      (res) => {
        if (!gone) setState({ loading: false, page: res.data.page, error: null });
      },
      (err) => {
        if (gone) return;
        setState({
          loading: false,
          page: null,
          error: errorStatus(err) === 404 ? ENQUIRY_WORDS.not_found : errorText(err, 'We couldn’t load this page. Please try again.'),
        });
      },
    );
    return () => {
      gone = true;
    };
  }, [slug, api, written]);

  // A tab left open, overnight say, reads the page again when the visitor comes back to it, at most once a minute: an offer
  // whose last day has passed comes off as the server sends it (Q9-b). Not read, the page stays as it was.
  useEffect(() => {
    let readAt = Date.now();
    let gone = false;
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - readAt < 60_000) return;
      readAt = Date.now();
      api.getPage(slug).then(
        (res) => {
          if (!gone) setState((s) => (s.page === null ? s : { ...s, page: res.data.page }));
        },
        () => {},
      );
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
    };
  }, [slug, api]);

  useEffect(() => {
    if (state.page !== null && typeof document !== 'undefined') document.title = state.page.name;
  }, [state.page]);

  // The word a visit came with comes off the address, so a link copied from the address bar is not counted as the card's.
  const shown = !embedded && state.page !== null;
  useEffect(() => {
    if (!shown) return undefined;
    return onceLoaded(() => {
      const bare = withoutFrom(window.location.href);
      if (bare !== null) window.history.replaceState(window.history.state, '', bare);
    });
  }, [shown]);

  // The visit is counted once the page is on the screen, never before and never in the way of it, once in this tab. The form
  // alone, inside the business's own website, is no visit.
  useEffect(() => {
    if (embedded || state.page === null) return;
    if (visitSent.current) return;
    visitSent.current = true;
    keepVisit(slug, visit.from, sessionStore());
    if (!visit.own) api.visit(slug, visit.from);
  }, [embedded, state.page, slug, api, visit]);

  if (state.loading) {
    return (
      <Plain>
        <p className="pg-text flex items-center gap-2">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
        </p>
      </Plain>
    );
  }
  if (state.page === null) {
    return (
      <Plain>
        <p className="pg-text">{state.error}</p>
      </Plain>
    );
  }

  const page = state.page;
  const send = (body) => api.sendEnquiry(slug, withFrom(body, visit.from));
  if (embedded) {
    // Inside the business's own website: the form alone, in the page's look.
    const { look, colour } = lookOf(page);
    return (
      <div className="pg pg-embed" style={pageColours(look, colour)}>
        <div className={`pg-in pg-${look}`}>
          <section className="flex flex-col gap-4">
            <h1 className="pg-h2">Get in touch with {page.name}</h1>
            <EnquiryForm page={page} send={send} />
          </section>
        </div>
      </div>
    );
  }

  const photos = page.photos.map((photo) => {
    const coach = isCoachSpot(photo.place) ? ((page.coaches ?? []).find((c) => c.id === coachOfSpot(photo.place))?.name ?? null) : null;
    const size = { width: photo.width, height: photo.height };
    if (coach !== null) return { key: photo.id, place: photo.place, ...size, ...drawnPhoto(api, slug, photo), alt: coach };
    const same = page.photos.filter((p) => p.place === photo.place);
    const where = GYM_PAGE_PHOTO_PLACE_WORDS[photo.place] ?? (page.sections ?? []).find((one) => one.id === photo.place)?.title ?? '';
    const alt = photo.place === 'main' ? page.name : photo.place === 'wheel' ? `${page.name}, photo ${same.indexOf(photo) + 1} of ${same.length}` : `${page.name}, ${where} photo ${same.indexOf(photo) + 1} of ${same.length}`;
    return { key: photo.id, place: photo.place, ...size, ...drawnPhoto(api, slug, photo), alt };
  });
  // The logo is drawn a few hundred pixels wide at most: its small copy where it has one (Q6).
  const logoSrc = page.logo ? api.logoUrl(slug, page.logo.id, page.logo.small === true) : null;
  return (
    <GymPageView
      page={page}
      photos={photos}
      logoSrc={logoSrc}
      send={send}
      report={(body) => api.report(slug, body)}
      join={join}
      drawn={written?.drawn ?? null}
      pressed={pressed}
      overlay={paidId !== null ? <JoinReturn paymentId={paidId} status={join.status} onClose={closePaid} /> : null}
    />
  );
}
