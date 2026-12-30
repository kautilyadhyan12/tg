import { useId, useState } from 'react';
import { ChevronDown, Ticket } from 'lucide-react';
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
import { ADMIN_TABLE, addDays, codeForWords, codeName, codeStateWords, dateWords, myZone, secondCodeWords, todayIn } from './adminView';
import { usePress } from './useRead';

// FREE TRIAL CODES (ROADMAP Stage 2 item 14d), at the top of Businesses, where Kd uses them (Kd, 2026-12-29: "codes in different
// place business in different place not helpful for navigation"): one line saying how many are not used, which opens in place.
// For businesses only, typed on the website where a business chooses its plan. A code stays in the list, to copy, until it is
// used or cancelled, or its last day has passed (Kd, the same day: "if i dont copy them they are gone").

const whole = (typed) => (/^\d{1,3}$/.test(typed.trim()) ? Number(typed.trim()) : null);
const FAILED = "That didn't work. Please try again.";

/** What a press made, said where it was pressed: the codes, each to copy, and that they stay. */
export function MadeCodes({ codes, line }) {
  return (
    <div className="c-callout c-callout-good flex-col items-start" role="status">
      <ul className="c-s16 c-w7 c-num" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: '8px 20px', maxHeight: 120, overflowY: 'auto' }}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <p className="c-s14 m-0">{line}</p>
      <CopyButton text={codes.join('\n')} label={codes.length === 1 ? 'Copy code' : 'Copy all'} />
    </div>
  );
}

function ForNewBusiness({ onMade, onShut }) {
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
    setMade(null);
    try {
      const answer = await press({ days: whole(days), count: whole(count), note: note.trim(), lastDay, zone }, adminService.makeTrialCodes);
      setMade({ codes: answer.codes, days: whole(days), until: answer.usableUntil });
      setNote('');
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, FAILED));
    } finally {
      setBusy(false);
      onMade();
    }
  };
  return (
    <>
      <p className="c-s14 c-t2 m-0">Its first free trial lasts the days you choose here, not {GYM_TRIAL_DAYS}. Each code works for one business.</p>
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
            <DatePick label="Last day to use them" value={lastDay} min={today} max={addDays(today, ADMIN_TRIAL_DAYS_MOST)} today={today} onChange={setLastDay} />
          </div>
          <div className="c-field">
            <label className="c-label" htmlFor={`${id}-note`}>Note (only you see it)</label>
            <input id={`${id}-note`} className="c-input" maxLength={ADMIN_CODE_NOTE_MOST} placeholder="Gyms in Pune" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <button type="submit" className="c-btn c-btn-p c-btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy || daysWrong || countWrong}>
          {busy ? 'Making…' : whole(count) === 1 || countWrong ? 'Make code' : 'Make codes'}
        </button>
      </form>
      {made !== null ? (
        <MadeCodes
          codes={made.codes}
          line={`${made.codes.length === 1 ? 'It gives' : 'Each gives'} one new business ${String(made.days)} free days, and works until ${dateWords(made.until)}. ${made.codes.length === 1 ? 'It stays' : 'They stay'} in your list below until used.`}
        />
      ) : null}
      {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
    </>
  );
}

function ForOwner({ onMade, onShut }) {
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
    setMade(null);
    try {
      const answer = await press({ email: email.trim(), note: note.trim() }, adminService.makeSecondTrialCode);
      setMade({ ...answer, email: email.trim() });
      setEmail('');
      setNote('');
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, FAILED));
    } finally {
      setBusy(false);
      onMade();
    }
  };
  return (
    <>
      <p className="c-s14 c-t2 m-0">For an owner who opens a second business. It gives {GYM_TRIAL_DAYS} free days, and works for that owner only.</p>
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
      {made !== null ? <MadeCodes codes={[made.code]} line={`${secondCodeWords(made.email, made)} It stays in your list below until used.`} /> : null}
      {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
    </>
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
      setProblem(errorText(err, FAILED));
    } finally {
      setBusy(false);
    }
  };
  const name = code.code ?? (code.firstLetters === null ? 'this code' : codeName(code.firstLetters));
  return (
    <>
      <tr className="c-s14" style={{ borderTop: '1px solid var(--line)' }}>
        <td className="c-w6 c-num" style={{ padding: '10px 8px 10px 16px', whiteSpace: 'nowrap' }}>{code.code ?? (code.firstLetters === null ? 'Not kept' : codeName(code.firstLetters))}</td>
        <td style={{ padding: '10px 8px' }}>{codeForWords(code)}</td>
        <td style={{ padding: '10px 8px', overflowWrap: 'anywhere' }}>{code.note}</td>
        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{dateWords(code.madeAt)}</td>
        <td style={{ padding: '10px 8px' }}>{codeStateWords(code)}</td>
        <td style={{ padding: '6px 16px 6px 8px' }}>
          {code.state === 'unused' ? (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {code.code !== null ? <CopyButton text={code.code} label="Copy" name={`Copy ${code.code}`} /> : null}
              <button type="button" className="c-btn c-btn-s c-btn-sm" aria-expanded={asking} aria-label={`Cancel ${name}`} onClick={() => setAsking(!asking)}>
                Cancel
              </button>
            </div>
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

/** The codes, newest first, in a box of their own height: many codes never push the businesses off the screen. */
function CodeList({ list, onChanged, onShut }) {
  if (list.error) {
    return (
      <p className="c-s14 m-0">
        {list.error}{' '}
        <button type="button" className="c-btn c-btn-link" onClick={list.reload}>
          Try again
        </button>
      </p>
    );
  }
  if (list.rows.length === 0) return <p className="c-s14 c-t2 m-0">{list.loading ? 'Loading…' : "You haven't made any codes yet."}</p>;
  return (
    <div style={{ ...ADMIN_TABLE, position: 'relative', overflowY: 'auto', maxHeight: 340, border: '1px solid var(--line)', borderRadius: 14 }} tabIndex={0} role="group" aria-label="Codes you made">
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr className="c-th" style={{ textAlign: 'left' }}>
            <th style={{ padding: '12px 8px 12px 16px' }}>Code</th>
            <th style={{ padding: '12px 8px' }}>For</th>
            <th style={{ padding: '12px 8px' }}>Note</th>
            <th style={{ padding: '12px 8px' }}>Made</th>
            <th style={{ padding: '12px 8px' }}>Used?</th>
            <th style={{ padding: '12px 16px 12px 8px' }}>
              <span className="sr-only">Copy or cancel</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.rows.map((code) => (
            <CodeRow key={code.id} code={code} onChanged={onChanged} onShut={onShut} />
          ))}
        </tbody>
      </table>
      {list.next !== null ? (
        <button type="button" className="c-btn c-btn-s c-btn-sm" style={{ margin: 12 }} disabled={list.more} onClick={list.showMore}>
          {list.more ? 'Loading…' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

const FOR = [
  { id: 'new', label: 'A new business' },
  { id: 'owner', label: 'An owner who had a free trial' },
];

/** The line at the top of Businesses, and what it opens. `unused`: how many can still be used, null until counted. `list` is
 *  `usePages`'s, kept by the page, so that a code made under a business shows here too. */
export default function TrialCodes({ unused, list, onMade, onShut }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState('new');
  const changed = (code) => {
    list.change(code);
    onMade();
  };
  return (
    <section className="c-card" aria-label="Free trial codes">
      <button
        type="button"
        className="c-s15"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '14px 16px', background: 'none', border: 0, color: 'var(--t1)', cursor: 'pointer', textAlign: 'left', borderRadius: 'inherit' }}
      >
        <Ticket size={18} aria-hidden="true" style={{ color: 'var(--accent)', flex: 'none' }} />
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', flexGrow: 1 }}>
          <span className="c-w6">Free trial codes</span>
          {unused !== null ? <span className="c-t2">{unused === 0 ? 'None waiting to be used' : `${unused.toLocaleString('en')} not used yet`}</span> : null}
        </span>
        <span className={`c-btn c-btn-sm ${open ? 'c-btn-s' : 'c-btn-soft'}`} style={{ flex: 'none' }}>
          {open ? 'Hide' : 'Make a code'}
          <ChevronDown size={18} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
        </span>
      </button>
      {open ? (
        <div id={id} className="c-stack-s" style={{ padding: '4px 16px 16px' }}>
          <p className="c-s14 c-t2 m-0">Send a code to a business. It types the code on the website, in the box where it starts its free trial or chooses its plan.</p>
          <div className="c-field">
            <span className="c-label" id={`${id}-for`}>Who is the code for?</span>
            <div role="group" aria-labelledby={`${id}-for`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {FOR.map((f) => (
                <button key={f.id} type="button" aria-pressed={who === f.id} className={who === f.id ? 'c-chip c-chip-on' : 'c-chip'} onClick={() => setWho(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {who === 'new' ? <ForNewBusiness onMade={onMade} onShut={onShut} /> : <ForOwner onMade={onMade} onShut={onShut} />}
          <h3 className="c-s15 c-w6" style={{ margin: '8px 0 0' }}>
            Your codes
          </h3>
          <CodeList list={list} onChanged={changed} onShut={onShut} />
        </div>
      ) : null}
    </section>
  );
}
