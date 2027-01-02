import { Fragment, useCallback, useEffect, useState } from 'react';
import { Building2, CalendarDays, Globe, History, Lock, LogOut, Search, Users } from 'lucide-react';
import { adminService } from '../../api/adminApi';
import { errorText } from '../../api/orgsApi';
import { useAuth } from '../../context/AuthContext';
import SignOutOwed from '../../context/SignOutOwed';
import { useConsoleLook } from '../../components/console/useConsoleLook';
import { CodeStep, PasswordStep } from './AdminDoor';
import { ByDay, PersonDays } from './AdminDays';
import PersonBlock, { KeptBlock } from './AdminBlock';
import AdminBusinesses from './AdminBusinesses';
import AdminChanges from './AdminChanges';
import AdminWebsites from './AdminWebsites';
import { ADMIN_TABLE, PEOPLE_FILTERS, allowanceWords, dateTimeWords, dateWords, monthCostWords, myZone, openUntilWords, personName, planWords } from './adminView';
import { useBackToWindow, usePages, useRead } from './useRead';
import '../../components/console/console.css';

// THE ADMIN PAGE (ROADMAP Stage 2 item 14a-i; Kd, 2026-11-07 and 2026-11-08): Kd's own, on
// the website only. The people using the app, newest first, with who pays and what each person's plan
// gives them (14c), and Block for one who is abusive (14e, `AdminBlock.jsx`); every business with its plan, a longer free trial for one, and the free trial codes, all on Businesses (14d). Nothing here
// gives a person a plan, scans or features (Kd, 2026-12-29). A plain page in the console's look (Kd:
// "simple style is enough"). Its own door, never a gym's menu: a fresh sign-in code and his own
// password open it for 12 hours (AdminDoor.jsx). Anybody else reads that the page is not there:
// the server answers them "not found" whatever this page does.

/** The people one read answers with: past it, Show more was pressed. */
const FIRST_PAGE = 50;
const asked = (search, show) => ({ search, ...(show === null ? {} : { show }) });

function People({ onShut }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState(null);
  const read = useCallback(
    (after) => adminService.people({ ...asked(search, show), ...(after === null ? {} : { after }) }).then((page) => ({ rows: page.people, next: page.next, extra: page.kept })),
    [search, show],
  );
  const list = usePages({ key: `${show ?? 'everyone'}:${search}`, read, onShut, failed: "We couldn't load the people.", failedMore: "We couldn't load more people." });
  const zone = myZone();
  const count = useCallback(() => adminService.peopleSummary({ zone }), [zone]);
  const summary = useRead(count, onShut, "We couldn't count the people.");
  // What is open under one person's row, their days or the box that blocks or unblocks them, and what the last press did.
  const [opened, setOpened] = useState(null);
  const [said, setSaid] = useState(null);
  const open = (id, what) => {
    setSaid(null);
    setOpened(opened?.id === id && opened.what === what ? null : { id, what });
  };
  const blockDone = (person, text) => {
    list.change(person);
    summary.reload();
    setOpened(null);
    setSaid({ id: person.id, text });
  };

  // Back at the window, somebody may have bought it meanwhile: read again, unless he has opened more of the list.
  useBackToWindow(list.lastRead, () => {
    if (opened === null && list.rows.length <= FIRST_PAGE) list.reload();
  });

  // A new search starts again from the top.
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  return (
          <>
            <div>
              <h2 className="c-s16 c-w6" style={{ margin: 0 }}>
                People using the app
              </h2>
              <p className="c-hint" style={{ margin: '4px 0 0' }}>
                Newest first. Press Days to see what somebody used each day, or Block to stop somebody using KWAZO.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div role="group" aria-label="Show people" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {PEOPLE_FILTERS.filter((f) => !f.onlyWithSome || show === f.show || summary.data?.[f.count] > 0).map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    aria-pressed={show === f.show}
                    className={show === f.show ? 'c-chip c-chip-on' : 'c-chip'}
                    onClick={() => setShow(f.show)}
                  >
                    {f.label}
                    {summary.data !== null ? <span data-testid={`count-${f.count}`}>{summary.data[f.count].toLocaleString('en')}</span> : null}
                  </button>
                ))}
              </div>
              {summary.data !== null ? (
                <p className="c-s14 c-t2" style={{ margin: 0 }}>
                  AI cost this month: <span className="c-t1 c-w6">{monthCostWords(summary.data.aiCostMicro)}</span>
                </p>
              ) : null}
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
              <span className="sr-only">Search by name or email</span>
              <input
                className="c-input"
                type="search"
                placeholder="Search by name or email"
                value={typed}
                maxLength={100}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>

            {list.error ? (
              <div className="c-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="c-s15">{list.error}</span>
                <button type="button" className="c-btn c-btn-s" onClick={list.reload}>
                  Try again
                </button>
              </div>
            ) : null}

            {list.extra !== null ? (
              <KeptBlock
                key={list.extra.email}
                kept={list.extra}
                onShut={onShut}
                onLifted={(email) => {
                  setSaid({ id: email, text: `Done. ${email} can be used again.` });
                  list.reload();
                }}
              />
            ) : null}
            {said !== null && said.id === search.toLowerCase() ? (
              <p className="c-s14 c-w6 m-0" role="status">
                {said.text}
              </p>
            ) : null}

            <div className="c-card" style={{ ...ADMIN_TABLE, position: 'relative' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr className="c-th" style={{ textAlign: 'left' }}>
                    <th style={{ padding: '12px 8px 12px 16px' }}>Name</th>
                    <th style={{ padding: '12px 8px' }}>Email</th>
                    <th style={{ padding: '12px 8px' }}>Signed up</th>
                    <th style={{ padding: '12px 8px' }}>Last seen</th>
                    <th style={{ padding: '12px 8px' }}>Plan</th>
                    <th style={{ padding: '12px 8px' }}>Meal scans</th>
                    <th style={{ padding: '12px 8px' }}>Route plans</th>
                    <th style={{ padding: '12px 16px 12px 8px' }}>
                      <span className="sr-only">Days and Block</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((p) => (
                    <Fragment key={p.id}>
                    <tr className="c-s14" style={{ borderTop: '1px solid var(--line)' }}>
                      <td className="c-w6" style={{ padding: '10px 8px 10px 16px' }}>
                        {p.name}
                        {p.block !== null ? (
                          <span className="c-tag c-tag-bad" style={{ display: 'flex', width: 'fit-content', marginTop: 4, whiteSpace: 'nowrap' }}>
                            Blocked · {dateWords(p.block.at)}
                          </span>
                        ) : null}
                      </td>
                      <td style={{ padding: '10px 8px' }}>{p.email ?? 'No email'}</td>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{dateWords(p.signedUpAt)}</td>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{dateTimeWords(p.lastSeenAt)}</td>
                      <td style={{ padding: '10px 8px' }}>{planWords(p)}</td>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{allowanceWords(p.mealScans)}</td>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{allowanceWords(p.routePlans)}</td>
                      <td style={{ padding: '6px 16px 6px 8px' }}>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="c-btn c-btn-s c-btn-sm"
                            aria-expanded={opened?.id === p.id && opened.what === 'days'}
                            aria-label={`${p.name || p.email || 'This person'}'s days`}
                            onClick={() => open(p.id, 'days')}
                          >
                            Days
                          </button>
                          {p.you ? null : (
                            <button
                              type="button"
                              className="c-btn c-btn-s c-btn-sm"
                              aria-expanded={opened?.id === p.id && opened.what === 'block'}
                              aria-label={`${p.block === null ? 'Block' : 'Unblock'} ${personName(p)}`}
                              onClick={() => open(p.id, 'block')}
                            >
                              {p.block === null ? 'Block' : 'Unblock'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {opened?.id === p.id || said?.id === p.id ? (
                      <tr>
                        <td colSpan={8} style={{ background: 'var(--raise)' }}>
                          {opened?.id !== p.id ? (
                            <p className="c-s14 c-w6 m-0" role="status" style={{ padding: '12px 16px' }}>
                              {said.text}
                            </p>
                          ) : opened.what === 'days' ? (
                            <PersonDays person={p} onShut={onShut} onClose={() => setOpened(null)} />
                          ) : (
                            <PersonBlock person={p} onDone={blockDone} onShut={onShut} onClose={() => setOpened(null)} />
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
                  {search === '' ? PEOPLE_FILTERS.find((f) => f.show === show).nobody : `Nobody matches “${search}”.`}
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

export default function Admin() {
  const { user, logout } = useAuth();
  const look = useConsoleLook();
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState('people');
  const userId = user?.id ?? null;
  // The door's answer for this account and this asking: null while asking, 'none' when this
  // account is not the admin, else the door's state. An answer to an older asking is not shown.
  const key = `${String(userId)}:${String(attempt)}`;
  const [answer, setAnswer] = useState({ key: null, door: null, problem: '' });
  useEffect(() => {
    if (userId === null) return undefined;
    let cancelled = false;
    adminService
      .door()
      .then((state) => {
        if (!cancelled) setAnswer({ key, door: state ?? 'none', problem: '' });
      })
      .catch((err) => {
        if (!cancelled) setAnswer({ key, door: null, problem: errorText(err, "We couldn't reach the server. Please try again.") });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, key]);
  const door = answer.key === key ? answer.door : null;
  const problem = answer.key === key ? answer.problem : '';
  const setDoor = (state) => setAnswer({ key, door: state, problem: '' });
  const readAgain = useCallback(() => setAttempt((n) => n + 1), []);
  const lock = async () => {
    try {
      await adminService.lock();
    } finally {
      readAgain();
    }
  };

  let inside;
  if (userId === null) {
    inside = (
      <>
        <SignOutOwed />
        <CodeStep heading="Admin sign-in" line="We'll email you a sign-in code." />
      </>
    );
  } else if (problem) {
    inside = (
      <div className="c-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', maxWidth: 420 }}>
        <span className="c-s15">{problem}</span>
        <button type="button" className="c-btn c-btn-s" onClick={readAgain}>Try again</button>
      </div>
    );
  } else if (door === null) {
    inside = <p className="c-hint">Loading…</p>;
  } else if (door === 'none') {
    inside = (
      <section className="c-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 420 }}>
        <h2 className="c-s16 c-w6" style={{ margin: 0 }}>This page isn't available</h2>
        <p className="c-s14 c-t2" style={{ margin: 0 }}>You're signed in as {user.email ?? user.displayName}.</p>
        <button type="button" className="c-btn c-btn-s" onClick={() => void logout()}>Sign out</button>
      </section>
    );
  } else if (!door.open && !door.fresh) {
    inside = <CodeStep key={`code-${String(attempt)}`} heading="Sign in again" line="For your safety the admin page asks for a new sign-in code each time." email={user.email ?? ''} onSignedIn={readAgain} />;
  } else if (!door.open) {
    inside = <PasswordStep make={!door.passwordSet} onOpened={(state) => setDoor(state)} onStale={readAgain} />;
  } else {
    inside = (
      <>
        <div role="group" aria-label="Show" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" aria-pressed={view === 'people'} className={`c-btn c-btn-sm ${view === 'people' ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => setView('people')}>
            <Users size={16} aria-hidden="true" />
            People
          </button>
          <button type="button" aria-pressed={view === 'day'} className={`c-btn c-btn-sm ${view === 'day' ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => setView('day')}>
            <CalendarDays size={16} aria-hidden="true" />
            By day
          </button>
          <button type="button" aria-pressed={view === 'businesses'} className={`c-btn c-btn-sm ${view === 'businesses' ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => setView('businesses')}>
            <Building2 size={16} aria-hidden="true" />
            Businesses
          </button>
          <button type="button" aria-pressed={view === 'websites'} className={`c-btn c-btn-sm ${view === 'websites' ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => setView('websites')}>
            <Globe size={16} aria-hidden="true" />
            Business websites
          </button>
          <button type="button" aria-pressed={view === 'changes'} className={`c-btn c-btn-sm ${view === 'changes' ? 'c-btn-p' : 'c-btn-s'}`} onClick={() => setView('changes')}>
            <History size={16} aria-hidden="true" />
            What you did
          </button>
        </div>
        {view === 'people' ? <People onShut={readAgain} /> : null}
        {view === 'day' ? <ByDay onShut={readAgain} /> : null}
        {view === 'businesses' ? <AdminBusinesses onShut={readAgain} /> : null}
        {view === 'websites' ? <AdminWebsites onShut={readAgain} /> : null}
        {view === 'changes' ? <AdminChanges onShut={readAgain} /> : null}
      </>
    );
  }

  return (
    <div className={`c-console t-${look}`}>
      <main className="c-page c-admin" style={{ maxWidth: 1240, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h1 className="c-h1" style={{ margin: 0 }}>Admin</h1>
          {door !== null && door !== 'none' && door.open && door.openUntil ? (
            <span className="c-s14 c-t2" data-testid="open-until">Open until {openUntilWords(door.openUntil)}</span>
          ) : null}
          <span style={{ flexGrow: 1 }} />
          {door !== null && door !== 'none' && door.open ? (
            <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={() => void lock()}>
              <Lock size={16} aria-hidden="true" />
              Lock
            </button>
          ) : null}
          {userId !== null ? (
            <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={() => void logout()}>
              <LogOut size={16} aria-hidden="true" />
              Sign out
            </button>
          ) : null}
        </div>
        {inside}
      </main>
    </div>
  );
}
