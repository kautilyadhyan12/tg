import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { ADMIN_CODE_NOTE_MOST, ADMIN_TRIAL_DAYS_MOST, CLOSE_REASON_LABELS, GYM_TRIAL_DAYS, GYM_TRIAL_SCANS } from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import DatePick from '../../components/console/DatePick';
import { ADMIN_TABLE, BUSINESS_FILTERS, addDays, businessPlanWords, calendarWords, dateWords, newDayWords, secondCodeWords } from './adminView';
import AdminLooks from './AdminLooks';
import BusinessClose from './AdminClose';
import TrialCodes, { MadeCodes } from './TrialCodes';
import { useBackToWindow, usePages, usePress, useRead } from './useRead';

// BUSINESSES (ROADMAP Stage 2 item 14d; Kd, 2026-12-29): every business with its owner, its members and its plan. On one that is
// on its free trial Kd moves the last day; on one whose trial ended and that never paid, the same box starts it again. The box
// opens under the business, says what the day picked will do before it is saved, and what happened after; for an ended trial it
// also makes a code for that owner. The free trial codes are at the top of the page (`TrialCodes.jsx`). Nobody is emailed.
// Close and Open again (14b, `AdminClose.jsx`) open under the business too, and the "have a look" warnings are above the codes
// (`AdminLooks.jsx`).

/** The businesses one read answers with: past it, Show more was pressed. */
const FIRST_PAGE = 50;
const countThem = () => adminService.businessesSummary();
const readLooks = () => adminService.looks();
/** The usual gifts, in days: on top of a running trial's last day, or from today for one that is over. */
const GIFTS = [7, 15, 30];

const readCodes = (after) => adminService.trialCodes(after === null ? {} : { after }).then((page) => ({ rows: page.codes, next: page.next }));

/** The other way back in for a business whose free trial ended: a code for its owner, whose email is known here. */
function OwnerCode({ business, onCodeMade, onShut }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [made, setMade] = useState(null);
  const press = usePress();
  const make = async () => {
    setBusy(true);
    setProblem(null);
    try {
      setMade(await press({ email: business.ownerEmail, note: business.name.slice(0, ADMIN_CODE_NOTE_MOST) }, adminService.makeSecondTrialCode));
      onCodeMade();
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="c-stack-xs" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <p className="c-s14 c-w6 m-0">Or send the owner a code</p>
      {made !== null ? (
        <MadeCodes codes={[made.code]} line={`${secondCodeWords(business.ownerEmail, made)} It stays in Free trial codes, at the top of this page, until used.`} />
      ) : (
        <>
          <p className="c-s14 c-t2 m-0">
            The trial starts again when {business.ownerEmail} types the code: {GYM_TRIAL_DAYS} free days.
          </p>
          <button type="button" className="c-btn c-btn-sm c-btn-s" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void make()}>
            {busy ? 'Making…' : 'Make a code for this owner'}
          </button>
        </>
      )}
      {problem !== null ? <p className="c-err m-0" role="alert">{problem}</p> : null}
    </div>
  );
}

function TrialBox({ business, onChanged, onCodeMade, onClose, onShut }) {
  const again = business.give === 'again';
  const from = again ? business.today : business.plan.lastDay;
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const furthest = addDays(business.today, ADMIN_TRIAL_DAYS_MOST);
  const box = useRef(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  const save = async () => {
    setBusy(true);
    setProblem(null);
    try {
      onChanged(await adminService.setTrialDay(business.id, { lastDay: picked, seen: again ? null : business.plan.lastDay }), again);
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "That didn't save. Please try again."));
      setBusy(false);
    }
  };
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={again ? `Start ${business.name}'s free trial again` : `${business.name}'s free trial`}
      className="c-stack-s"
      style={{ padding: 16, position: 'sticky', left: 0, width: '100cqw', maxWidth: 640, boxSizing: 'border-box', outline: 'none' }}
    >
      <h3 className="c-s15 c-w6 m-0">{again ? `Start ${business.name}'s free trial again` : `${business.name}'s free trial`}</h3>
      <p className="c-s14 c-t2 m-0">{again ? `${businessPlanWords(business)}. Its members have the free app only.` : `Last day now: ${calendarWords(from)}.`}</p>
      <div role="group" aria-label={again ? 'How many days from today' : 'How many more days'} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {GIFTS.map((n) => {
          const day = addDays(from, n);
          return day < business.today || day > furthest ? null : (
            <button key={n} type="button" aria-pressed={picked === day} className={picked === day ? 'c-chip c-chip-on' : 'c-chip'} onClick={() => setPicked(day)}>
              {again ? `${String(n)} days` : `${String(n)} more days`}
            </button>
          );
        })}
      </div>
      <div className="c-field" style={{ maxWidth: 260 }}>
        <span className="c-label">Or pick its last day</span>
        <DatePick label="Last day of the free trial" value={picked} min={business.today} max={furthest} today={business.today} onChange={setPicked} />
      </div>
      {picked === '' ? null : (
        <p className="c-s15 c-w6 m-0" role="status">
          {newDayWords(business, picked)}
        </p>
      )}
      <p className="c-s14 c-t2 m-0">
        {again
          ? `Its members get everything again, with ${String(GYM_TRIAL_SCANS)} photo scans each for the whole trial. Nobody is emailed, so tell the business yourself.`
          : 'Its own page shows the new day when it is next opened. Nobody is emailed, so tell the business yourself.'}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="c-btn c-btn-sm c-btn-p" disabled={busy || picked === '' || (!again && picked === from)} onClick={() => void save()}>
          {busy ? 'Saving…' : again ? 'Start free trial again' : 'Save last day'}
        </button>
        <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {problem !== null ? (
        <p className="c-err m-0" role="alert">
          {problem}
        </p>
      ) : null}
      {again && business.ownerEmail !== null ? <OwnerCode business={business} onCodeMade={onCodeMade} onShut={onShut} /> : null}
    </section>
  );
}

export default function AdminBusinesses({ onShut }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState(null);
  const read = useCallback(
    (after) => adminService.businesses({ search, ...(plan === null ? {} : { plan }), ...(after === null ? {} : { after }) }).then((page) => ({ rows: page.businesses, next: page.next })),
    [search, plan],
  );
  const list = usePages({ key: `${plan ?? 'all'}:${search}`, read, onShut, failed: "We couldn't load the businesses.", failedMore: "We couldn't load more businesses." });
  const summary = useRead(countThem, onShut, "We couldn't count the businesses.");
  const codes = usePages({ key: 'codes', read: readCodes, onShut, failed: "We couldn't load the codes.", failedMore: "We couldn't load more codes." });
  const codeMade = () => {
    codes.reload();
    summary.reload();
  };
  const looks = useRead(readLooks, onShut, "We couldn't load what to have a look at.");
  // The business whose box is open, its free trial's or the one that closes or opens it, and what the last press did, said under it.
  const [opened, setOpened] = useState(null);
  const [said, setSaid] = useState(null);

  // Back at the window, one may have started or paid meanwhile: read again, unless a box is open or more of the list is.
  useBackToWindow(list.lastRead, () => {
    if (opened === null && list.rows.length <= FIRST_PAGE) list.reload();
    if (codes.rows.length <= FIRST_PAGE) codes.reload();
  });
  // A new search starts again from the top.
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const open = (id, what) => {
    setSaid(null);
    setOpened(opened?.id === id && opened.what === what ? null : { id, what });
  };
  /** Closed or opened again: the row as it now stands, the counts, and the warnings, where a closed one is no longer. */
  const closeDone = (business, text) => {
    list.change(business);
    summary.reload();
    looks.reload();
    setOpened(null);
    setSaid({ id: business.id, text });
  };
  const changed = (business, again) => {
    list.change(business);
    summary.reload();
    setOpened(null);
    setSaid({ id: business.id, text: again ? `Done. ${business.name}'s free trial has started again. Its last day is ${calendarWords(business.plan.lastDay)}.` : `Saved. ${business.name}'s free trial now ends on ${calendarWords(business.plan.lastDay)}.` });
  };

  return (
    <>
      <div>
        <h2 className="c-s16 c-w6" style={{ margin: 0 }}>
          Businesses
        </h2>
        <p className="c-hint" style={{ margin: '4px 0 0' }}>
          Newest first. Give a business a longer free trial, start one again after it ended, or close a business that breaks the rules.
        </p>
      </div>

      <AdminLooks
        looks={looks}
        onShut={onShut}
        onClosed={(business) => {
          list.change(business);
          summary.reload();
        }}
      />

      <TrialCodes unused={summary.data?.codesUnused ?? null} list={codes} onMade={codeMade} onShut={onShut} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div role="group" aria-label="Show businesses by plan" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {BUSINESS_FILTERS.filter((f) => !f.onlyWithSome || plan === f.plan || summary.data?.[f.count] > 0).map((f) => (
            <button key={f.label} type="button" aria-pressed={plan === f.plan} className={plan === f.plan ? 'c-chip c-chip-on' : 'c-chip'} onClick={() => setPlan(f.plan)}>
              {f.label}
              {summary.data !== null ? <span data-testid={`count-${f.count}`}>{summary.data[f.count].toLocaleString('en')}</span> : null}
            </button>
          ))}
        </div>
        {summary.error ? (
          <p className="c-s14" style={{ margin: 0 }}>
            {summary.error}{' '}
            <button type="button" className="c-btn c-btn-link" onClick={summary.reload}>
              Try again
            </button>
          </p>
        ) : null}
      </div>

      <label className="c-search" style={{ maxWidth: 420 }}>
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Search by business, city or owner</span>
        <input className="c-input" type="search" placeholder="Search by business, city or owner" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} />
      </label>

      {list.error ? (
        <div className="c-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="c-s15">{list.error}</span>
          <button type="button" className="c-btn c-btn-s" onClick={list.reload}>
            Try again
          </button>
        </div>
      ) : null}

      <div className="c-card" style={{ ...ADMIN_TABLE, position: 'relative' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr className="c-th" style={{ textAlign: 'left' }}>
              <th style={{ padding: '12px 8px 12px 16px' }}>Business</th>
              <th style={{ padding: '12px 8px' }}>Owner</th>
              <th style={{ padding: '12px 8px' }}>Signed up</th>
              <th style={{ padding: '12px 8px' }}>Members</th>
              <th style={{ padding: '12px 8px' }}>Plan</th>
              <th style={{ padding: '12px 16px 12px 8px' }}>
                <span className="sr-only">Change its free trial, or close it</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((b) => (
              <Fragment key={b.id}>
                <tr className="c-s14" style={{ borderTop: '1px solid var(--line)' }}>
                  <td style={{ padding: '10px 8px 10px 16px' }}>
                    <span className="c-w6">{b.name}</span>
                    {b.city ? <span className="c-t2" style={{ display: 'block' }}>{b.city}</span> : null}
                  </td>
                  <td style={{ padding: '10px 8px' }}>
                    {b.ownerName ?? 'Account deleted'}
                    {b.ownerEmail ? <span className="c-t2" style={{ display: 'block' }}>{b.ownerEmail}</span> : null}
                  </td>
                  <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{dateWords(b.signedUpAt)}</td>
                  <td style={{ padding: '10px 8px' }}>{b.members.toLocaleString('en')}</td>
                  <td style={{ padding: '10px 8px' }}>
                    {b.closure === null ? (
                      businessPlanWords(b)
                    ) : (
                      <>
                        <span className="c-w6">Closed {dateWords(b.closure.at)}</span>
                        {b.closure.reason === null ? null : <span className="c-t2" style={{ display: 'block' }}>{CLOSE_REASON_LABELS[b.closure.reason]}</span>}
                      </>
                    )}
                  </td>
                  <td style={{ padding: '6px 16px 6px 8px' }}>
                    <span style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {b.give === null ? null : (
                      <button
                        type="button"
                        className="c-btn c-btn-s c-btn-sm"
                        style={{ whiteSpace: 'nowrap' }}
                        aria-expanded={opened?.id === b.id && opened.what === 'trial'}
                        aria-label={b.give === 'again' ? `Start ${b.name}'s free trial again` : `Add days to ${b.name}'s free trial`}
                        onClick={() => open(b.id, 'trial')}
                      >
                        {b.give === 'again' ? 'Start trial again' : 'Add days'}
                      </button>
                    )}
                      <button
                        type="button"
                        className="c-btn c-btn-s c-btn-sm"
                        style={{ whiteSpace: 'nowrap' }}
                        aria-expanded={opened?.id === b.id && opened.what === 'close'}
                        aria-label={b.closure === null ? `Close ${b.name}` : `Open ${b.name} again`}
                        onClick={() => open(b.id, 'close')}
                      >
                        {b.closure === null ? 'Close' : 'Open again'}
                      </button>
                    </span>
                  </td>
                </tr>
                {opened?.id === b.id || said?.id === b.id ? (
                  <tr>
                    <td colSpan={6} style={{ background: 'var(--raise)' }}>
                      {opened?.id === b.id && opened.what === 'close' ? (
                        <BusinessClose business={b} onDone={closeDone} onClose={() => setOpened(null)} onShut={onShut} />
                      ) : opened?.id === b.id ? (
                        <TrialBox business={b} onChanged={changed} onCodeMade={codeMade} onClose={() => setOpened(null)} onShut={onShut} />
                      ) : (
                        <p className="c-s14 c-w6 m-0" role="status" style={{ padding: '12px 16px' }}>
                          {said.text}
                        </p>
                      )}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
        {list.loading ? <p className="c-hint" style={{ padding: 16, margin: 0 }}>Loading…</p> : null}
        {!list.loading && !list.error && list.rows.length === 0 ? (
          <p className="c-s15" style={{ padding: 16, margin: 0 }}>
            {search === '' ? BUSINESS_FILTERS.find((f) => f.plan === plan).nobody : `No business matches “${search}”.`}
          </p>
        ) : null}
      </div>
      {list.next !== null ? (
        <button type="button" className="c-btn c-btn-s" style={{ alignSelf: 'flex-start' }} disabled={list.more} onClick={list.showMore}>
          {list.more ? 'Loading…' : 'Show more'}
        </button>
      ) : null}
    </>
  );
}
