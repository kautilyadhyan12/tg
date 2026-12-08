import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Check, Clock, Loader2, MapPin } from 'lucide-react';
import { ENQUIRY_SOURCE_WORDS, ENQUIRY_WORDS, GYM_ENQUIRY_MAX_MESSAGE_CHARS, JOIN_WORDS, LEAD_SOURCES, joinButtonWords } from '@app/shared';
import { orgService, errorCode, errorStatus, errorText, gymLogoUrl, gymPhotoUrl } from '../api/orgsApi';
import { EMPTY_ENQUIRY, PUBLIC_PAGE_BACKGROUND, PUBLIC_PAGE_INK, enquiryBody, enquiryProblem, facilityLines, hoursView } from './gymPublicView';
import { useRobotCheck } from './useRobotCheck';
import PhotoViewer from '../components/common/PhotoViewer';

// A gym's own page, `/gyms/{slug}` (ROADMAP 20c-iv-a; spec Part 3 §16.3): the gym's
// logo (Q2) and name, town, photos (20c-iv-b), opening hours, "About us" and facilities, the memberships it shows with Join (Q1, §16.11),
// and a form that makes the person one of its leads. Public: no sign-in. `?embed=1` is the form alone, for the
// frame a gym puts in its own website. Whatever happened to the message, a sent form
// says the same thanks.

// The public pages' own look (this page and a member's invite page): light, whatever the
// app's look, as a business's website around it may be.
export const INK = PUBLIC_PAGE_INK;
export const MUTED = '#5E5A52';
export const LINE = '#E4E1DA';
export const ACCENT = '#E8590C';

const inputClass = 'w-full rounded-xl px-3.5 py-3 text-[15px] outline-none focus:ring-2';
const inputStyle = { border: `1px solid ${LINE}`, background: '#fff', color: INK, '--tw-ring-color': ACCENT };

function Field({ label, hint, children, htmlFor }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold" style={{ color: INK }}>
        {label}
      </label>
      {children}
      {hint ? (
        <p className="text-[13px]" style={{ color: MUTED }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The form: on the business's own page, and on a member's invite page (20e-ii-a), where
 *  `send` posts to that link and "How did you hear about us?" is not asked. `page` gives
 *  the business's name and the robot check's key. Under a membership's Join (Q1) it asks no
 *  message, and `doneText` is what it says once sent. `idPrefix` keeps two forms on one page apart. */
export function EnquiryForm({ page, send: post, askSource = true, askMessage = true, requireEmail = false, sendLabel = 'Send', doneText = null, idPrefix = 'enq', onSent = () => undefined }) {
  const [form, setForm] = useState(EMPTY_ENQUIRY);
  const [problem, setProblem] = useState(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  /** Sent, the form is replaced by a shorter line: it is brought into view, where a long form left the person below it. */
  const doneRef = useRef(null);
  useEffect(() => {
    if (sentTo === null || doneRef.current === null) return;
    doneRef.current.scrollIntoView?.({ block: 'center' });
    doneRef.current.focus?.({ preventScroll: true });
  }, [sentTo]);
  const { boxRef, token: robotToken, failed: robotFailed, blocked: robotBlocked, reset: resetRobot } = useRobotCheck(page.robotCheckKey);
  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setProblem(null);
  };

  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    const wrong = enquiryProblem(form, { requireEmail });
    if (wrong !== null) {
      setProblem(wrong);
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
      <p ref={doneRef} tabIndex={-1} className="text-[15px] font-semibold py-2 outline-none" role="status" style={{ color: INK }}>
        {doneText}
      </p>
    );
  }
  if (sentTo !== null) {
    return (
      <div ref={doneRef} tabIndex={-1} className="flex flex-col gap-2 py-4 outline-none" role="status">
        <p className="text-lg font-bold" style={{ color: INK }}>
          Thanks{sentTo === '' ? '' : `, ${sentTo}`}.
        </p>
        <p className="text-[15px]" style={{ color: MUTED }}>
          {page.name} will be in touch.
        </p>
      </div>
    );
  }

  const noEmail = form.email.trim() === '';
  return (
    <form onSubmit={send} noValidate className="flex flex-col gap-4">
      <Field label="Name" htmlFor={`${idPrefix}-name`}>
        <input id={`${idPrefix}-name`} autoComplete="name" maxLength={120} value={form.fullName} onChange={set('fullName')} className={inputClass} style={inputStyle} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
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
        <Field label={requireEmail ? 'Phone (optional)' : 'Phone'} htmlFor={`${idPrefix}-phone`}>
          <input id={`${idPrefix}-phone`} type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={set('phone')} className={inputClass} style={inputStyle} />
        </Field>
      </div>
      {requireEmail ? null : (
        <p className="text-[13px] -mt-2" style={{ color: MUTED }}>
          An email address or a phone number, so they can reach you.
        </p>
      )}
      {askSource ? (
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
      ) : null}
      {askMessage ? (
        <Field label="Message (optional)" htmlFor={`${idPrefix}-message`}>
          <textarea
            id={`${idPrefix}-message`}
            rows={4}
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
        <input type="checkbox" checked={form.mayEmail} onChange={set('mayEmail')} className="mt-1 w-4 h-4 accent-current" style={{ color: ACCENT }} />
        <span className="text-[15px]" style={{ color: INK }}>
          Happy to hear from {page.name} by email
          {form.mayEmail && noEmail ? (
            <span className="block text-[13px]" style={{ color: MUTED }}>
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
        <p className="text-sm font-medium" role="alert" style={{ color: '#B42318' }}>
          {problem}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-xl py-3.5 text-[15px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
        style={{ background: ACCENT, color: '#fff', minHeight: 48 }}
      >
        {sending ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        {sending ? 'Sending…' : sendLabel}
      </button>
      <p className="text-[13px]" style={{ color: MUTED }}>
        Your details go only to {page.name}, so they can reply.
      </p>
    </form>
  );
}

/** The memberships the business shows (Q1), each with its button; the one pressed opens its form under it. Sent, the
 *  form says so in the same place. Nobody becomes a member by it: staff add them, and they pay at the front desk. */
function Memberships({ slug, page }) {
  const [open, setOpen] = useState(null);
  /** The line whose form was sent: its box keeps only the done line. */
  const [sent, setSent] = useState(null);
  const lines = page.memberships ?? [];
  if (lines.length === 0) return null;
  return (
    <section className="rounded-2xl p-5 sm:p-6 flex flex-col gap-4" style={{ background: '#fff', border: `1px solid ${LINE}` }} aria-label={JOIN_WORDS.heading}>
      <h2 className="text-lg font-bold" style={{ color: INK }}>
        {JOIN_WORDS.heading}
      </h2>
      <ul className="flex flex-col gap-3">
        {lines.map((m) => {
          const opened = open === m.typeId;
          return (
            <li key={m.typeId} className="rounded-xl p-4 flex flex-col gap-3" style={{ border: `1px solid ${opened ? ACCENT : LINE}` }} data-testid="page-membership">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <h3 className="text-base font-bold" style={{ color: INK }}>
                    {m.name}
                  </h3>
                  <p className="text-[15px] font-semibold" style={{ color: INK }}>
                    {m.price}
                  </p>
                </div>
                {opened ? null : (
                  <button
                    type="button"
                    onClick={() => {
                      setSent(null);
                      setOpen(m.typeId);
                    }}
                    className="rounded-xl px-5 py-2.5 text-[15px] font-semibold"
                    style={{ background: ACCENT, color: '#fff', minHeight: 44 }}
                  >
                    {joinButtonWords(m.ask, m.free)}
                  </button>
                )}
              </div>
              {m.details.length > 0 ? (
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {m.details.map((line) => (
                    <li key={line} className="flex items-start gap-2 text-[15px]" style={{ color: INK }}>
                      <Check aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: ACCENT }} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {m.description !== null ? (
                <p className="text-[15px] whitespace-pre-line" style={{ color: MUTED }}>
                  {m.description}
                </p>
              ) : null}
              {opened ? (
                <div className="flex flex-col gap-3 pt-3" style={{ borderTop: `1px solid ${LINE}` }} data-testid="join-box">
                  {sent === m.typeId ? null : (
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[15px]" style={{ color: MUTED }}>
                        {JOIN_WORDS.intro(page.name, m.ask, m.free)}
                      </p>
                      <button type="button" onClick={() => setOpen(null)} className="text-[15px] font-semibold underline" style={{ color: INK }}>
                        Cancel
                      </button>
                    </div>
                  )}
                  <EnquiryForm
                    page={page}
                    send={(body) => orgService.sendGymEnquiry(slug, { ...body, ask: { kind: m.ask, typeId: m.typeId } })}
                    askSource={false}
                    askMessage={false}
                    requireEmail
                    sendLabel={joinButtonWords(m.ask, m.free)}
                    doneText={JOIN_WORDS.done(page.name, m.ask, m.free)}
                    idPrefix={`join-${m.typeId}`}
                    onSent={() => setSent(m.typeId)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The gym's photos, each shown whole, never cropped: the main one at its own shape
 *  (up to most of a screen tall), the rest in a row of boxes with space around them. A
 *  tap opens one full size. */
function Photos({ slug, page }) {
  const [open, setOpen] = useState(null);
  const photos = page.photos;
  const count = photos.length;
  if (count === 0) return null;
  const alt = (i) => `${page.name}, photo ${i + 1} of ${count}`;
  const shown = photos.map((photo, i) => ({ key: photo.id, src: gymPhotoUrl({ slug, photoId: photo.id }), alt: alt(i) }));
  const [main, ...rest] = photos;
  return (
    <section aria-label="Photos" className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen(0)}
        className="flex items-center justify-center w-full rounded-2xl overflow-hidden"
        style={{ background: LINE, maxHeight: '70vh', aspectRatio: `${main.width} / ${main.height}` }}
      >
        <img src={shown[0].src} alt={shown[0].alt} className="max-w-full max-h-full w-full h-full object-contain" />
      </button>
      {rest.length > 0 ? (
        <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
          {rest.map((photo, i) => (
            <button key={photo.id} type="button" onClick={() => setOpen(i + 1)} className="block rounded-xl overflow-hidden p-1" style={{ aspectRatio: '1 / 1', background: LINE }}>
              <img src={shown[i + 1].src} alt={shown[i + 1].alt} loading="lazy" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      ) : null}
      {open !== null ? <PhotoViewer photos={shown} index={open} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

export default function GymPublicPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const embedded = params.get('embed') === '1';
  const [state, setState] = useState({ loading: true, page: null, error: null });

  useEffect(() => {
    let gone = false;
    orgService.getPublicGymPage(slug).then(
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
  }, [slug]);

  useEffect(() => {
    if (state.page !== null && typeof document !== 'undefined') document.title = state.page.name;
  }, [state.page]);

  const shell = (children) => (
    // Its own background in a frame too: the app's is dark, and the page behind a frame
    // is the gym's website, whatever colour that is.
    <div className={embedded ? 'min-h-screen p-4' : 'min-h-screen px-4 py-8 sm:py-12'} style={{ background: embedded ? '#FFFFFF' : PUBLIC_PAGE_BACKGROUND, color: INK }}>
      <div className="mx-auto w-full max-w-2xl flex flex-col gap-6">{children}</div>
    </div>
  );

  if (state.loading) {
    return shell(
      <p className="flex items-center gap-2 text-sm" style={{ color: MUTED }}>
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>,
    );
  }
  if (state.page === null) {
    return shell(
      <p className="text-[15px]" style={{ color: MUTED }}>
        {state.error}
      </p>,
    );
  }

  const page = state.page;
  if (embedded) {
    return shell(
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-bold" style={{ color: INK }}>
          Get in touch with {page.name}
        </h1>
        <EnquiryForm page={page} send={(body) => orgService.sendGymEnquiry(slug, body)} />
      </section>,
    );
  }

  const hours = hoursView(page.hours);
  const facilities = facilityLines(page);
  const card = 'rounded-2xl p-5 sm:p-6 flex flex-col gap-3';
  const cardStyle = { background: '#fff', border: `1px solid ${LINE}` };
  return shell(
    <>
      <header className="flex flex-col gap-2">
        {/* The logo whole, at its own shape: never cropped, stretched or made bigger than it is. */}
        {page.logo ? (
          <img
            src={gymLogoUrl({ slug, logoId: page.logo.id })}
            alt={`${page.name} logo`}
            className="self-start w-auto h-auto object-contain mb-2"
            style={{ maxHeight: 80, maxWidth: 'min(100%, 320px)' }}
          />
        ) : null}
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight" style={{ color: INK }}>
          {page.name}
        </h1>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]" style={{ color: MUTED }}>
          {page.city ? (
            <span className="flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="w-4 h-4" /> {page.city}
            </span>
          ) : null}
          {hours !== null ? (
            <span className="flex items-center gap-1.5">
              <Clock aria-hidden="true" className="w-4 h-4" /> {hours.headline}
            </span>
          ) : null}
        </div>
      </header>

      <Photos slug={slug} page={page} />

      {page.about.trim() !== '' ? (
        <section className={card} style={cardStyle}>
          <h2 className="text-lg font-bold" style={{ color: INK }}>About us</h2>
          <p className="text-[15px] whitespace-pre-line" style={{ color: MUTED }}>
            {page.about}
          </p>
        </section>
      ) : null}

      <Memberships slug={slug} page={page} />

      {facilities.length > 0 ? (
        <section className={card} style={cardStyle}>
          <h2 className="text-lg font-bold" style={{ color: INK }}>Facilities</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {facilities.map((line) => (
              <li key={line} className="flex items-start gap-2 text-[15px]">
                <Check aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: ACCENT }} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hours !== null && hours.week.length > 0 ? (
        <section className={card} style={cardStyle}>
          <h2 className="text-lg font-bold" style={{ color: INK }}>Opening hours</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[15px]">
            {hours.week.map((day) => (
              <div key={day.label} className="contents" style={day.today ? { fontWeight: 700 } : undefined}>
                <dt style={{ color: day.today ? INK : MUTED }}>{day.label}</dt>
                <dd style={{ color: INK }}>{day.line}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className={card} style={cardStyle}>
        <h2 className="text-lg font-bold" style={{ color: INK }}>Get in touch</h2>
        <EnquiryForm page={page} send={(body) => orgService.sendGymEnquiry(slug, body)} />
      </section>
    </>,
  );
}
