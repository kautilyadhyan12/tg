import { useCallback, useState } from 'react';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import { ADMIN_TABLE, changeWords, dateTimeWords } from './adminView';
import { useRead } from './useRead';

// WHAT YOU DID (ROADMAP Stage 2 item 14c; Kd, 2026-12-29): every change made on the admin page, newest first, 50 at a time.

const read = () => adminService.changes();

export default function AdminChanges({ onShut }) {
  const first = useRead(read, onShut, "We couldn't load what you did.");
  // The pages after the first belong to the first page they were opened from: read again, they start again.
  const [moreState, setMore] = useState({ after: null });
  const none = { changes: [], next: undefined, loading: false, error: null };
  const more = moreState.after === first.data ? { ...none, ...moreState } : none;
  const next = more.next === undefined ? (first.data?.next ?? null) : more.next;
  const showMore = useCallback(async () => {
    const after = first.data;
    const start = { changes: more.changes, next, after };
    setMore({ ...start, loading: true, error: null });
    try {
      const page = await adminService.changes({ before: next });
      setMore((m) => (m.after === after ? { after, changes: [...start.changes, ...page.changes], next: page.next, loading: false, error: null } : m));
    } catch (err) {
      if (isDoorShut(err)) onShut();
      else setMore((m) => (m.after === after ? { ...start, loading: false, error: errorText(err, "We couldn't load more.") } : m));
    }
  }, [first.data, more.changes, next, onShut]);
  const changes = first.data === null ? [] : [...first.data.changes, ...more.changes];
  return (
    <>
      <div>
        <h2 className="c-s16 c-w6" style={{ margin: 0 }}>
          What you did
        </h2>
        <p className="c-hint" style={{ margin: '4px 0 0' }}>
          Every change you made on this page, newest first.
        </p>
      </div>
      {first.error ? (
        <div className="c-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="c-s15">{first.error}</span>
          <button type="button" className="c-btn c-btn-s" onClick={first.reload}>
            Try again
          </button>
        </div>
      ) : null}
      {first.data === null && first.loading ? <p className="c-hint">Loading…</p> : null}
      {first.data !== null && changes.length === 0 ? <p className="c-s15">You haven&apos;t changed anything here yet.</p> : null}
      {changes.length > 0 ? (
        <div className="c-card" style={ADMIN_TABLE}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr className="c-th" style={{ textAlign: 'left' }}>
                <th style={{ padding: '12px 16px' }}>When</th>
                <th style={{ padding: '12px 8px' }}>What you did</th>
                <th style={{ padding: '12px 16px 12px 8px' }}>Email</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.id} className="c-s14" style={{ borderTop: '1px solid var(--line)' }}>
                  <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>{dateTimeWords(c.at)}</td>
                  <td style={{ padding: '10px 8px' }}>{changeWords(c)}</td>
                  <td className="c-t2" style={{ padding: '10px 16px 10px 8px' }}>{c.person?.email ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {more.error ? <p role="alert" className="c-s14" style={{ margin: 0, color: 'var(--bad)' }}>{more.error}</p> : null}
      {next !== null ? (
        <button type="button" className="c-btn c-btn-s" style={{ alignSelf: 'flex-start' }} disabled={more.loading} onClick={() => void showMore()}>
          {more.loading ? 'Loading…' : 'Show more'}
        </button>
      ) : null}
    </>
  );
}
