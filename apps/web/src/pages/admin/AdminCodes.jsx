import { useId, useRef, useState } from 'react';
import {
  ADMIN_CODE_DAYS_LEAST,
  ADMIN_CODE_NOTE_MOST,
  ADMIN_CODES_AT_ONCE,
  ADMIN_TRIAL_DAYS_MOST,
  GYM_TRIAL_DAYS,
} from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import DatePick from '../../components/console/DatePick';
import { CopyButton } from '../console/GymPageParts';
import { ADMIN_TABLE, addDays, codeForWords, codeName, codeStateWords, dateWords, myZone, todayIn } from './adminView';
import { useBackToWindow, usePages } from './useRead';

// FREE TRIAL CODES (ROADMAP Stage 2 item 14d; Kd, 2026-12-29), for businesses only, typed on the website where a business
// chooses its plan. Two kinds: a longer first free trial, for whichever business types it, and a second free trial for one
// owner. A code is shown on the press that makes it and never again, so its box stays until Kd presses Done.

const FIRST_PAGE = 50;
const readCodes = (after) => adminService.trialCodes(after === null ? {} : { after }).then((page) => ({ rows: page.codes, next: page.next }));
const whole = (typed) => (/^\d{1,3}$/.test(typed.trim()) ? Number(typed.trim()) : null);

/** The id one press is sent with. The same press sent again after a lost answer keeps it, so its codes are made once; an
 *  answer of any kind ends it. */
function usePress() {
  const id = useRef(null);
  return async (send) => {
    id.current ??= crypto.randomUUID();
    try {
      const answer = await send(id.current);
      id.current = null;
      return answer;
    } catch (err) {
      if (err?.response) id.current = null;
      throw err;
    }
  };
}
const LOST = "We couldn't reach the server. Please try again.";

/** What a press made: the codes, to copy now. */
function Made({ codes, line, onDone }) {
  return (
    <div className="c-callout c-callout-good flex-col items-start" role="status">
      <p className="c-s15 c-w6 m-0">{codes.length === 1 ? 'Your code' : `Your ${String(codes.length)} codes`}</p>
      <ul className="c-s16 c-w7 c-num" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: '8px 20px', maxHeight: 220, overflowY: 'auto' }}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <p className="c-s14 m-0">{line}</p>
      <p className="c-s14 m-0">{codes.length === 1 ? "Copy it now: it can't be shown again." : "Copy them now: they can't be shown again."}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <CopyButton text={codes.join('\n')} label={codes.length === 1 ? 'Copy code' : 'Copy all'} />
        <button type="button" className="c-btn c-btn-sm c-btn-s" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function LongerTrial({ onMade, onShut }) {
  const id = useId();
  const zone = myZone();
  const today = todayIn(zone);
  const [days, setDays] = useState('30');
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const [lastDay, setLastDay] = useState(addDays(today, 30));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [made, setMade] = useState(null);
  const press = usePress();
  const daysWrong = whole(days) === null || whole(days) < ADMIN_CODE_DAYS_LEAST || whole(days) > ADMIN_TRIAL_DAYS_MOST;
  const countWrong = whole(count) === null || whole(count) < 1 || whole(count) > ADMIN_CODES_AT_ONCE;
  const make = async (e) => {
    e.preventDefault();
    if (busy || daysWrong || countWrong) return;
    setBusy(true);
    setProblem(null);
    try {
      const answer = await press((pressId) => adminService.makeTrialCodes({ pressId, days: whole(days), count: whole(count), note: note.trim(), lastDay, zone }));
      setMade({ codes: answer.codes, days: whole(days), until: answer.usableUntil });
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, LOST));
    } finally {
      setBusy(false);
      onMade();
    }
  };
  return (
    <section className="c-card c-stack-s" style={{ padding: 16 }} aria-label="A longer first free trial">
      <h3 className="c-s15 c-w6 m-0">A longer first free trial</h3>
      <p className="c-s14 c-t2 m-0">For a new business. Its free trial lasts the days you choose here, not {GYM_TRIAL_DAYS}. Each code works for one business.</p>
      {made !== null ? (
        <Made
          codes={made.codes}
          line={`Each gives one new business ${String(made.days)} free days, and can be used until ${dateWords(made.until)}.`}
          onDone={() => {
            setMade(null);
            setNote('');
          }}
        />
      ) : (
        <form onSubmit={(e) => void make(e)} className="c-stack-s" noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'start' }}>
            <div className="c-field">
              <label className="c-label" htmlFor={`${id}-days`}>Days of free trial</label>
              <input id={`${id}-days`} className="c-input" inputMode="numeric" maxLength={3} value={days} aria-invalid={daysWrong} onChange={(e) => setDays(e.target.value)} />
              {daysWrong ? <p className="c-err m-0">Type a number from {ADMIN_CODE_DAYS_LEAST} to {ADMIN_TRIAL_DAYS_MOST}.</p> : null}
            </div>
            <div className="c-field">
              <label className="c-label" htmlFor={`${id}-count`}>How many codes</label>
              <input id={`${id}-count`} className="c-input" inputMode="numeric" maxLength={2} value={count} aria-invalid={countWrong} onChange={(e) => setCount(e.target.value)} />
              {countWrong ? <p className="c-err m-0">Type a number from 1 to {ADMIN_CODES_AT_ONCE}.</p> : null}
            </div>
            <div className="c-field">
              <span className="c-label">Last day to use them</span>
              <DatePick label="Last day to use them" value={lastDay} min={today} max={addDays(today, ADMIN_TRIAL_DAYS_MOST)} today={today} onChange={setLastDay} floating />
            </div>
            <div className="c-field">
              <label className="c-label" htmlFor={`${id}-note`}>Note (only you see it)</label>
              <input id={`${id}-note`} className="c-input" maxLength={ADMIN_CODE_NOTE_MOST} placeholder="Gyms in Pune" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="c-btn c-btn-p c-btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy || daysWrong || countWrong}>
            {busy ? 'Making…' : whole(count) === 1 ? 'Make code' : 'Make codes'}
          </button>
        </form>
      )}
      {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
    </section>
  );
}

function SecondTrial({ onMade, onShut }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [made, setMade] = useState(null);
  const press = usePress();
  const make = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setProblem("Type the owner's whole email address.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const answer = await press((pressId) => adminService.makeSecondTrialCode({ pressId, email: email.trim(), note: note.trim() }));
      setMade({ ...answer, email: email.trim() });
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, LOST));
    } finally {
      setBusy(false);
      onMade();
    }
  };
  return (
    <section className="c-card c-stack-s" style={{ padding: 16 }} aria-label="A second free trial for one owner">
      <h3 className="c-s15 c-w6 m-0">A second free trial for one owner</h3>
      <p className="c-s14 c-t2 m-0">
        For an owner who has had a free trial and opens a second business. It gives {GYM_TRIAL_DAYS} days and works for that owner only. If a business&apos;s own trial
        ended, you can also press Start trial again on Businesses: that needs no code.
      </p>
      {made !== null ? (
        <Made
          codes={[made.code]}
          line={`It works once, for ${made.email} only, until ${dateWords(made.usableUntil)}.${made.hasAccount ? '' : ' Nobody has an account with this email yet: the code works once they sign in with it.'}`}
          onDone={() => {
            setMade(null);
            setEmail('');
            setNote('');
          }}
        />
      ) : (
        <form onSubmit={(e) => void make(e)} className="c-stack-s" noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'start' }}>
            <div className="c-field">
              <label className="c-label" htmlFor={`${id}-email`}>Owner's email</label>
              <input id={`${id}-email`} className="c-input" type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="c-field">
              <label className="c-label" htmlFor={`${id}-note`}>Note (only you see it)</label>
              <input id={`${id}-note`} className="c-input" maxLength={ADMIN_CODE_NOTE_MOST} placeholder="Raj, second studio" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="c-btn c-btn-p c-btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy || email.trim() === ''}>
            {busy ? 'Making…' : 'Make code'}
          </button>
        </form>
      )}
      {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
    </section>
  );
}

function CodeRow({ code, onChanged, onShut }) {
  // The question under the row, or what went wrong.
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const cancel = async () => {
    setBusy(true);
    setProblem(null);
    try {
      onChanged(await adminService.cancelTrialCode(code.id));
      setAsking(false);
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, LOST));
    } finally {
      setBusy(false);
    }
  };
  const name = code.firstLetters === null ? 'this code' : codeName(code.firstLetters);
  return (
    <>
      <tr className="c-s14" style={{ borderTop: '1px solid var(--line)' }}>
        <td className="c-w6 c-num" style={{ padding: '10px 8px 10px 16px', whiteSpace: 'nowrap' }}>{code.firstLetters === null ? 'Not kept' : codeName(code.firstLetters)}</td>
        <td style={{ padding: '10px 8px' }}>{codeForWords(code)}</td>
        <td style={{ padding: '10px 8px', overflowWrap: 'anywhere' }}>{code.note}</td>
        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{dateWords(code.madeAt)}</td>
        <td style={{ padding: '10px 8px' }}>{codeStateWords(code)}</td>
        <td style={{ padding: '6px 16px 6px 8px', textAlign: 'right' }}>
          {code.state === 'unused' ? (
            <button type="button" className="c-btn c-btn-s c-btn-sm" aria-expanded={asking} aria-label={`Cancel ${name}`} onClick={() => setAsking(!asking)}>
              Cancel
            </button>
          ) : null}
        </td>
      </tr>
      {asking && code.state === 'unused' ? (
        <tr>
          <td colSpan={6} style={{ background: 'var(--raise)' }}>
            <div className="c-stack-xs" role="group" aria-label={`Cancel ${name}?`} style={{ padding: 16, position: 'sticky', left: 0, width: '100cqw', maxWidth: 640, boxSizing: 'border-box' }}>
              <p className="c-s15 c-w6 m-0">Cancel {name}?</p>
              <p className="c-s14 c-t2 m-0">Nobody can use it after this, even if you have sent it to a business.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="c-btn c-btn-sm c-btn-d" disabled={busy} onClick={() => void cancel()}>
                  {busy ? 'Cancelling…' : 'Cancel this code'}
                </button>
                <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={() => setAsking(false)}>
                  Keep it
                </button>
              </div>
              {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

export default function AdminCodes({ onShut }) {
  const list = usePages({ key: 'codes', read: readCodes, onShut, failed: "We couldn't load the codes.", failedMore: "We couldn't load more codes." });
  // Back at the window, a business may have used one meanwhile.
  useBackToWindow(list.lastRead, () => {
    if (list.rows.length <= FIRST_PAGE) list.reload();
  });
  return (
    <>
      <div>
        <h2 className="c-s16 c-w6" style={{ margin: 0 }}>
          Free trial codes
        </h2>
        <p className="c-hint" style={{ margin: '4px 0 0' }}>
          You send a code to a business. It types the code on the website, in the box where it starts its free trial or chooses its plan.
        </p>
      </div>
      <LongerTrial onMade={list.reload} onShut={onShut} />
      <SecondTrial onMade={list.reload} onShut={onShut} />
      <h3 className="c-s15 c-w6" style={{ margin: 0 }}>
        Codes you made
      </h3>
      {list.error ? (
        <div className="c-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="c-s15">{list.error}</span>
          <button type="button" className="c-btn c-btn-s" onClick={list.reload}>
            Try again
          </button>
        </div>
      ) : null}
      {list.loading && list.rows.length === 0 ? <p className="c-hint">Loading…</p> : null}
      {!list.loading && !list.error && list.rows.length === 0 ? <p className="c-s15 m-0">You haven&apos;t made any codes yet.</p> : null}
      {list.rows.length > 0 ? (
        <div className="c-card" style={ADMIN_TABLE}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr className="c-th" style={{ textAlign: 'left' }}>
                <th style={{ padding: '12px 8px 12px 16px' }}>Code</th>
                <th style={{ padding: '12px 8px' }}>For</th>
                <th style={{ padding: '12px 8px' }}>Note</th>
                <th style={{ padding: '12px 8px' }}>Made</th>
                <th style={{ padding: '12px 8px' }}>Where it stands</th>
                <th style={{ padding: '12px 16px 12px 8px' }}>
                  <span className="sr-only">Cancel</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((code) => (
                <CodeRow key={code.id} code={code} onChanged={list.change} onShut={onShut} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {list.next !== null ? (
        <button type="button" className="c-btn c-btn-s" style={{ alignSelf: 'flex-start' }} disabled={list.more} onClick={list.showMore}>
          {list.more ? 'Loading…' : 'Show more'}
        </button>
      ) : null}
    </>
  );
}
