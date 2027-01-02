// PAY ONLINE ON A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7; spec Part 3 §16.11). Inside a membership's Join box:
// the person's name, email and phone, that they are 18 or over, the business's agreement read and ticked, then a code to
// their email, then Square's own secure page. Square sends them back to the website, where `JoinReturn` says how it went.
// Nothing is given until Square says it is paid: the server decides, and this page only asks it.
import { useEffect, useRef, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { WEBSITE_JOIN_WORDS, formatMinor } from '@app/shared';
import { errorCode, errorStatus, errorText } from '../api/apiErrors';
import { lookOf, robotCheckTheme } from './gymPageLooks';
import { Field } from './pageForm';
import { V, inputClass, inputStyle } from './pageFormLook';
import { leaveFor } from './leavePage';
import { useRobotCheck } from './useRobotCheck';
import { EMPTY_PAY_ONLINE, codeProblem, dueToday, payBody, payOnlineProblem, returnWords, thenWords } from './websiteJoinView';

const newKey = () => crypto.randomUUID();

function PrimaryButton({ busy, busyWords, children, ...rest }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full py-3.5 text-[16px] font-semibold flex items-center justify-center gap-2 disabled:cursor-wait"
      style={{ background: V.fill, color: V.onFill, minHeight: 48, borderRadius: V.round }}
      {...rest}
    >
      {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
      {busy ? busyWords : children}
    </button>
  );
}

/** Words that read as a link, for a second thing to do beside the main button. */
function LinkButton({ onClick, children, disabled = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="pg-link-btn text-[15px] text-left self-start disabled:opacity-60">
      {children}
    </button>
  );
}

/** `join`: the website's calls, bound to this page (`quote`, `code`, `pay`). The line is read first, as this visitor
 *  would pay for it today, then the form. */
export function PayOnline({ page, m, join, idPrefix }) {
  const [quote, setQuote] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let gone = false;
    join.quote({ typeId: m.typeId, name: '' }).then(
      (res) => {
        if (!gone) setQuote(res.data);
      },
      (err) => {
        if (!gone) setLoadError(errorText(err, 'We couldn’t load this membership. Please try again.'));
      },
    );
    return () => {
      gone = true;
    };
  }, [join, m.typeId]);

  if (loadError !== null) {
    return (
      <p className="text-[15px] font-medium" role="alert" style={{ color: V.bad }}>
        {loadError}
      </p>
    );
  }
  if (quote === null) {
    return (
      <p className="pg-text flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>
    );
  }
  return <PayOnlineForm page={page} m={m} join={join} idPrefix={idPrefix} quote={quote} setQuote={setQuote} />;
}

function PayOnlineForm({ page, m, join, idPrefix, quote, setQuote }) {
  const [form, setForm] = useState(EMPTY_PAY_ONLINE);
  const [step, setStep] = useState('details');
  /** The line as quoted with their name: what Pay sends back. */
  const [line, setLine] = useState(null);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  const [said, setSaid] = useState(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reading, setReading] = useState(false);
  /** One key for the code they were sent: Pay pressed twice opens one payment page. */
  const [requestKey, setRequestKey] = useState(null);
  // As at sign-in: most people pass without a tap; the box shows only for those who must, in the same place on both steps.
  const { boxRef, token: robotToken, reset: resetRobot } = useRobotCheck(page.robotCheckKey, {
    action: 'sign_in',
    appearance: 'interaction-only',
    theme: robotCheckTheme(lookOf(page).look),
  });

  const shown = line ?? quote.line;
  const agreement = quote.line.agreement;
  const agreementName = agreement === null ? null : WEBSITE_JOIN_WORDS.agreementName(page.name, agreement.name);
  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setProblem(null);
  };
  const email = form.email.trim().toLowerCase();
  const howPaid = quote.cashApp ? WEBSITE_JOIN_WORDS.cashApp : WEBSITE_JOIN_WORDS.noCashApp;
  const then = thenWords(shown, page.name, page.country);
  const due = dueToday(shown, page.country);

  /** What they are joining changed while they typed: the box shows it as it is now, to read and tick again. */
  const startAgain = (fresh, words) => {
    if (fresh !== null) setQuote(fresh);
    setForm((f) => ({ ...f, agreed: false }));
    setLine(null);
    setStep('details');
    setProblem(words);
  };

  /** The code to their email, with the line quoted again with their name: its agreement must still be the one they ticked. */
  const sendCode = async () => {
    if (busy) return;
    const wrong = payOnlineProblem(form, agreement);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    try {
      const fresh = (await join.quote({ typeId: m.typeId, name: form.fullName.trim() })).data;
      if ((fresh.line.agreement?.id ?? null) !== (agreement?.id ?? null) || fresh.line.firstPayment.amountMinor !== quote.line.firstPayment.amountMinor) {
        startAgain(fresh, WEBSITE_JOIN_WORDS.changed);
        return;
      }
      const sent = (await join.code({ email, ...(robotToken === null ? {} : { robotToken }) })).data;
      resetRobot();
      setLine(fresh.line);
      setRequestKey(newKey());
      setCode('');
      setSaid(sent.message);
      setProblem(null);
      setStep('code');
    } catch (err) {
      resetRobot();
      const robot = errorCode(err) === 'robot_check' || errorCode(err) === 'robot_failed';
      setProblem(robot ? 'Tick the box to show you’re not a robot, then press Email me a code again.' : errorText(err, 'We couldn’t send the code. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  /** Pay: Square's secure page opens in this tab, and sends them back here once they have paid. */
  const pay = async () => {
    if (busy || line === null) return;
    const wrong = codeProblem(code);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    try {
      const payment = (await join.pay(payBody(line, form, code, requestKey ?? newKey()))).data.payment;
      if (payment.state === 'open' && payment.url !== null) {
        setLeaving(true);
        leaveFor(payment.url);
        return;
      }
      setProblem(returnWords(payment).line ?? WEBSITE_JOIN_WORDS.changed);
      setBusy(false);
    } catch (err) {
      setBusy(false);
      const why = errorCode(err);
      if (why === 'changed' || why === 'agreement_changed') {
        const fresh = await join.quote({ typeId: m.typeId, name: '' }).then(
          (res) => res.data,
          () => null,
        );
        startAgain(fresh, errorText(err, WEBSITE_JOIN_WORDS.changed));
        return;
      }
      setProblem(errorStatus(err) === 429 ? 'Too many tries. Please wait a few minutes and try again.' : errorText(err, 'We couldn’t open the payment page. Please try again.'));
    }
  };

  const submit = (e) => {
    e.preventDefault();
    void (step === 'code' ? pay() : sendCode());
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="pay-online">
      <div className="flex flex-col gap-1 py-3 border-y" style={{ borderColor: V.line }}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[16px] font-semibold" style={{ color: V.ink }}>
            {WEBSITE_JOIN_WORDS.dueToday}
          </p>
          <p className="text-[20px] font-bold" style={{ color: V.ink }} data-testid="due-today">
            {due.amount}
          </p>
        </div>
        {due.detail !== null ? (
          <p className="text-[15px]" style={{ color: V.muted }}>
            {due.detail}
          </p>
        ) : null}
        {then !== null ? (
          <p className="text-[15px]" style={{ color: V.muted }}>
            {then}
          </p>
        ) : null}
      </div>
      {step === 'code' ? (
        <>
          <p className="text-[15px]" role="status" style={{ color: V.ink }}>
            {said ?? WEBSITE_JOIN_WORDS.codeSent(email)}
          </p>
          <Field label="Code from the email" htmlFor={`${idPrefix}-code`}>
            <input
              id={`${idPrefix}-code`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ''));
                setProblem(null);
              }}
              className={`${inputClass} tracking-[0.3em] text-[20px]`}
              style={inputStyle}
            />
          </Field>
        </>
      ) : (
        <>
          <Field label="Name" htmlFor={`${idPrefix}-name`}>
            <input id={`${idPrefix}-name`} autoComplete="name" maxLength={120} value={form.fullName} onChange={set('fullName')} className={inputClass} style={inputStyle} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email *" htmlFor={`${idPrefix}-email`}>
              <input id={`${idPrefix}-email`} type="email" aria-required autoComplete="email" maxLength={254} value={form.email} onChange={set('email')} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Phone (optional)" htmlFor={`${idPrefix}-phone`}>
              <input id={`${idPrefix}-phone`} type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={set('phone')} className={inputClass} style={inputStyle} />
            </Field>
          </div>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={form.adult} onChange={set('adult')} className="mt-1 w-4 h-4" style={{ accentColor: V.accent }} />
            <span className="text-[16px]" style={{ color: V.ink }}>
              {WEBSITE_JOIN_WORDS.adult}
              <span className="block text-[14px]" style={{ color: V.muted }}>
                {WEBSITE_JOIN_WORDS.adultHint}
              </span>
            </span>
          </label>
          {agreement !== null ? (
            <div className="flex flex-col gap-2">
              <LinkButton onClick={() => setReading((r) => !r)}>{reading ? `Hide ${agreementName}` : `Read ${agreementName}`}</LinkButton>
              {reading ? (
                <div
                  className="rounded-xl px-3.5 py-3 text-[15px] whitespace-pre-wrap overflow-auto"
                  style={{ border: `1px solid ${V.fieldLine}`, background: V.field, color: V.ink, maxHeight: 260 }}
                  tabIndex={0}
                  role="region"
                  aria-label={agreementName}
                >
                  {/* The agreement's own lines first, as the signed copy has them: what they join, the price, the first payment. */}
                  <dl className="flex flex-col gap-1 mb-3">
                    {shown.facts.map((fact) => (
                      <div key={fact.label} className="flex flex-wrap gap-x-2">
                        <dt className="font-semibold">{fact.label}:</dt>
                        <dd>{fact.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {agreement.text}
                </div>
              ) : null}
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={form.agreed} onChange={set('agreed')} className="mt-1 w-4 h-4" style={{ accentColor: V.accent }} />
                <span className="text-[16px]" style={{ color: V.ink }}>
                  {WEBSITE_JOIN_WORDS.agree(agreementName)}
                </span>
              </label>
            </div>
          ) : null}
        </>
      )}
      <div ref={boxRef} data-testid="robot-check" />
      {problem !== null ? (
        <p className="text-[15px] font-medium" role="alert" style={{ color: V.bad }}>
          {problem}
        </p>
      ) : null}
      {step === 'code' ? (
        <PrimaryButton busy={busy} busyWords={leaving ? WEBSITE_JOIN_WORDS.toSquare : 'Checking…'}>
          <Lock aria-hidden="true" className="w-4 h-4" />
          {WEBSITE_JOIN_WORDS.pay(formatMinor(shown.firstPayment.amountMinor, shown.currency))}
        </PrimaryButton>
      ) : (
        <PrimaryButton busy={busy} busyWords="Sending…">
          {WEBSITE_JOIN_WORDS.sendCode}
        </PrimaryButton>
      )}
      <p className="text-[14px]" style={{ color: V.muted }}>
        {step === 'code' ? howPaid : `${WEBSITE_JOIN_WORDS.codeFirst} ${howPaid}`}
      </p>
      {step === 'code' ? (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <LinkButton onClick={() => void sendCode()} disabled={busy}>
            Send a new code
          </LinkButton>
          <LinkButton
            onClick={() => {
              setStep('details');
              setProblem(null);
            }}
            disabled={busy}
          >
            Change your details
          </LinkButton>
        </div>
      ) : null}
    </form>
  );
}

/** In Your website's preview: the same fields and ticks, checked as visitors' are, and nothing is sent. What they pay today
 *  and the agreement to tick are read from the server once the page is live. */
export function PayOnlinePreview({ idPrefix }) {
  const [form, setForm] = useState(EMPTY_PAY_ONLINE);
  const [said, setSaid] = useState(null);
  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setSaid(null);
  };
  const press = (e) => {
    e.preventDefault();
    setSaid(payOnlineProblem(form, null) ?? 'This is a preview, so nothing was sent.');
  };
  return (
    <form onSubmit={press} noValidate className="flex flex-col gap-4" data-testid="pay-online">
      <Field label="Name" htmlFor={`${idPrefix}-name`}>
        <input id={`${idPrefix}-name`} autoComplete="off" maxLength={120} value={form.fullName} onChange={set('fullName')} className={inputClass} style={inputStyle} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email *" htmlFor={`${idPrefix}-email`}>
          <input id={`${idPrefix}-email`} type="email" autoComplete="off" maxLength={254} value={form.email} onChange={set('email')} className={inputClass} style={inputStyle} />
        </Field>
        <Field label="Phone (optional)" htmlFor={`${idPrefix}-phone`}>
          <input id={`${idPrefix}-phone`} type="tel" autoComplete="off" maxLength={40} value={form.phone} onChange={set('phone')} className={inputClass} style={inputStyle} />
        </Field>
      </div>
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={form.adult} onChange={set('adult')} className="mt-1 w-4 h-4" style={{ accentColor: V.accent }} />
        <span className="text-[16px]" style={{ color: V.ink }}>
          {WEBSITE_JOIN_WORDS.adult}
          <span className="block text-[14px]" style={{ color: V.muted }}>
            {WEBSITE_JOIN_WORDS.adultHint}
          </span>
        </span>
      </label>
      {said !== null ? (
        <p className="text-[15px] font-semibold" role="status" style={{ color: V.ink }}>
          {said}
        </p>
      ) : null}
      <PrimaryButton busy={false} busyWords="">
        {WEBSITE_JOIN_WORDS.sendCode}
      </PrimaryButton>
    </form>
  );
}

const CHECK_EVERY_MS = 2000;
const CHECK_FOR_MS = 90_000;

/** Back from Square's page: a box over the website saying how the payment went, asked again every 2 seconds while Square
 *  has not said, for up to 90 seconds. `onClose` takes the payment out of the address. */
export function JoinReturn({ paymentId, status, onClose }) {
  const [payment, setPayment] = useState(null);
  const [gone, setGone] = useState(false);
  const [waitedOut, setWaitedOut] = useState(false);
  const [round, setRound] = useState(0);
  const headRef = useRef(null);

  useEffect(() => {
    let stop = false;
    let timer = null;
    const started = Date.now();
    const ask = () => {
      status(paymentId).then(
        (res) => {
          if (stop) return;
          const p = res.data.payment;
          setPayment(p);
          if (p.state !== 'open') return;
          if (Date.now() - started >= CHECK_FOR_MS) setWaitedOut(true);
          else timer = setTimeout(ask, CHECK_EVERY_MS);
        },
        (err) => {
          if (stop) return;
          if (errorStatus(err) === 404) setGone(true);
          else if (Date.now() - started >= CHECK_FOR_MS) setWaitedOut(true);
          else timer = setTimeout(ask, CHECK_EVERY_MS);
        },
      );
    };
    ask();
    return () => {
      stop = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [paymentId, status, round]);

  const words = gone ? { title: WEBSITE_JOIN_WORDS.not_found, line: null, done: true } : returnWords(payment);
  useEffect(() => {
    headRef.current?.focus?.({ preventScroll: true });
  }, [words.title]);
  const waiting = !words.done;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.55)' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="pg-paid-title" className="w-full max-w-md flex flex-col gap-3 p-6 rounded-2xl" style={{ background: 'var(--pg-surface, #fff)', color: V.ink }}>
        <h2 id="pg-paid-title" ref={headRef} tabIndex={-1} className="pg-h3 outline-none flex items-center gap-2" role="status">
          {waiting && !waitedOut ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : null}
          {waiting && waitedOut ? WEBSITE_JOIN_WORDS.stillConfirming : words.title}
        </h2>
        {words.line !== null ? <p className="pg-text">{words.line}</p> : null}
        {waiting && waitedOut ? <p className="pg-text">{WEBSITE_JOIN_WORDS.stillConfirmingLine}</p> : null}
        <div className="flex flex-wrap gap-3 pt-1">
          {waiting && waitedOut ? (
            <button
              type="button"
              className="pg-btn"
              onClick={() => {
                setWaitedOut(false);
                setRound((n) => n + 1);
              }}
            >
              Check again
            </button>
          ) : null}
          {words.done || waitedOut ? (
            <button type="button" className={waiting ? 'pg-btn pg-btn-2' : 'pg-btn'} onClick={onClose}>
              Close
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
