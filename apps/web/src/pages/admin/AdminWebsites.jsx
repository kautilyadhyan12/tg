import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { WEBSITE_REPORT_REASON_WORDS, WEBSITE_TAKEN_DOWN_WORDS as W } from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import { dateTimeWords, dateWords } from './adminView';

// BUSINESS WEBSITES (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12): a complaint about a business's website is acted on here in
// a minute. Kd pastes the website's address from the complaint, or types the business's name, and takes the website down:
// visitors then read that the page isn't available, Google drops it, and its owners are emailed. Only he puts it back. Each
// press asks first, in a box under the business, and says what happened in the same place.

const STATUS_CLASS = { live: 'c-tag c-tag-good', not_live: 'c-tag', taken_down: 'c-tag c-tag-bad' };

/** What a press of Take this website down did, in one sentence: whether it took it down, and whether its owners were told. */
function takenWords(name, done) {
  if (!done.took) return W.alreadyDown(name);
  if (done.owners === 0) return W.takenNoOwner(name);
  return done.emailed === done.owners ? W.takenDone(name) : W.takenNotEmailed(name, done.owners - done.emailed);
}

function Row({ page, onChanged, onShut }) {
  // The box under the business: the question, or what happened.
  const [box, setBox] = useState(null);
  const [busy, setBusy] = useState(false);
  const down = page.status === 'taken_down';
  const act = async () => {
    setBusy(true);
    try {
      if (down) {
        const done = await adminService.putBack(page.gymId);
        onChanged(done.page);
        setBox({ kind: 'done', text: W.putDone(page.name) });
      } else {
        const done = await adminService.takeDown(page.gymId);
        onChanged(done.page);
        setBox({ kind: 'done', text: takenWords(page.name, done) });
      }
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setBox({ kind: 'error', text: errorText(err, "That didn't save. Nothing was changed; please try again.") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="c-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flexGrow: 1 }}>
          <span className="c-s15 c-w6">
            {page.name}
            {page.city ? <span className="c-t2 c-w4">{` · ${page.city}`}</span> : null}
          </span>
          <a className="c-s14 c-t2" href={page.address} style={{ overflowWrap: 'anywhere' }}>
            {page.address}
          </a>
        </div>
        <span className={STATUS_CLASS[page.status]}>
          {W.status[page.status]}
          {down && page.takenDownAt ? ` · ${dateWords(page.takenDownAt)}` : ''}
        </span>
        <button
          type="button"
          className={`c-btn c-btn-sm ${down ? 'c-btn-s' : 'c-btn-d'}`}
          disabled={busy}
          aria-expanded={box?.kind === 'ask'}
          onClick={() => setBox({ kind: 'ask' })}
        >
          {down ? W.put : W.take}
        </button>
      </div>
      {box?.kind === 'ask' ? (
        <div className="c-callout flex-col items-start" role="group" aria-label={down ? W.putAsk(page.name) : W.takeAsk(page.name)}>
          <p className="c-s15 c-w6 m-0">{down ? W.putAsk(page.name) : W.takeAsk(page.name)}</p>
          <p className="c-s14 c-t2 m-0">{down ? W.putWill : W.takeWill}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className={`c-btn c-btn-sm ${down ? 'c-btn-p' : 'c-btn-d'}`} disabled={busy} onClick={() => void act()}>
              {down ? W.put : W.take}
            </button>
            <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={() => setBox(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {box !== null && box.kind !== 'ask' ? (
        <p className="c-s14 m-0" role={box.kind === 'error' ? 'alert' : 'status'} style={{ color: box.kind === 'error' ? 'var(--bad)' : undefined }}>
          {box.text}
        </p>
      ) : null}
    </li>
  );
}

/** One report: when, what the visitor chose and wrote, and its website with Take this website down; Mark as done. */
function ReportCard({ report, onChanged, onDone, onShut }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const done = async () => {
    setBusy(true);
    try {
      await adminService.reportDone(report.id);
      onDone(report.id);
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "That didn't save. Please try again."));
      setBusy(false);
    }
  };
  return (
    <li className="c-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="c-s14 c-t2 m-0">
        {dateTimeWords(report.at)} · <span className="c-t1 c-w6">{WEBSITE_REPORT_REASON_WORDS[report.reason]}</span>
      </p>
      <p className="c-s15 m-0" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
        {report.details === '' ? W.reportNoWords : `“${report.details}”`}
      </p>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        <Row page={report.page} onChanged={onChanged} onShut={onShut} />
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={() => void done()}>
          {W.reportDone}
        </button>
        {problem !== null ? (
          <span className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
            {problem}
          </span>
        ) : null}
      </div>
    </li>
  );
}

/** Reports to look at, the newest first (Q6; Kd, 2026-12-12: a visitor presses Report this page and gives a reason). */
function Reports({ onShut, onChanged }) {
  const [list, setList] = useState(null);
  const [problem, setProblem] = useState(null);
  const [said, setSaid] = useState(null);
  useEffect(() => {
    let gone = false;
    adminService.reports().then(
      (res) => {
        if (!gone) setList(res);
      },
      (err) => {
        if (gone) return;
        if (isDoorShut(err)) onShut();
        setProblem(errorText(err, "We couldn't read the reports. Please try again."));
      },
    );
    return () => {
      gone = true;
    };
  }, [onShut]);
  const changed = (page) => {
    setList((was) => (was === null ? was : { ...was, reports: was.reports.map((r) => (r.page.gymId === page.gymId ? { ...r, page } : r)) }));
    onChanged(page);
  };
  const done = (id) => {
    setList((was) => (was === null ? was : { ...was, reports: was.reports.filter((r) => r.id !== id) }));
    setSaid(W.reportDoneSaid);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 className="c-s15 c-w6" style={{ margin: 0 }}>
        {W.reportsHeading}
      </h3>
      {problem !== null ? (
        <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
          {problem}
        </p>
      ) : null}
      {said !== null ? (
        <p className="c-s14 m-0" role="status">
          {said}
        </p>
      ) : null}
      {list !== null && list.reports.length === 0 ? <p className="c-s14 c-t2 m-0">{W.reportsNone}</p> : null}
      {list !== null && list.reports.length > 0 ? (
        <ul style={{ display: 'flex', flexDirection: 'column', gap: 10, listStyle: 'none', padding: 0, margin: 0 }}>
          {list.reports.map((report) => (
            <ReportCard key={report.id} report={report} onChanged={changed} onDone={done} onShut={onShut} />
          ))}
        </ul>
      ) : null}
      {list?.more ? <p className="c-s14 c-t2 m-0">{W.reportsMore}</p> : null}
    </div>
  );
}

export default function AdminWebsites({ onShut }) {
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState(null);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const look = async (q) => {
    setBusy(true);
    setProblem(null);
    try {
      setFound({ q, ...(await adminService.websites(q)) });
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "We couldn't search. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  const find = (e) => {
    e.preventDefault();
    void look(typed.trim());
  };
  // Opened, it lists the websites changed most recently: a complaint is acted on without knowing the address (Kd, 2026-12-12:
  // "how in earth am i going to know the link ?").
  useEffect(() => {
    let gone = false;
    adminService.websites('').then(
      (res) => {
        if (!gone) setFound((was) => was ?? { q: '', ...res });
      },
      (err) => {
        if (gone) return;
        if (isDoorShut(err)) onShut();
        setProblem(errorText(err, "We couldn't list the websites. Type a name and press Find."));
      },
    );
    return () => {
      gone = true;
    };
  }, [onShut]);
  const changed = (page) => setFound((was) => (was === null ? was : { ...was, pages: was.pages.map((one) => (one.gymId === page.gymId ? page : one)) }));
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 className="c-s16 c-w6" style={{ margin: 0 }}>
          {W.heading}
        </h2>
        <p className="c-hint" style={{ margin: '4px 0 0' }}>
          {W.line}
        </p>
      </div>
      <Reports onShut={onShut} onChanged={changed} />
      <form onSubmit={(e) => void find(e)} style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 560 }}>
        <label className="c-label" htmlFor="admin-website-search">
          {W.searchLabel}
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            id="admin-website-search"
            className="c-input"
            type="search"
            value={typed}
            maxLength={200}
            onChange={(e) => setTyped(e.target.value)}
            style={{ flexGrow: 1, minWidth: 0, width: 'auto' }}
          />
          <button type="submit" className="c-btn c-btn-p c-btn-sm" disabled={busy}>
            <Search size={16} aria-hidden="true" />
            {W.search}
          </button>
        </div>
        <span className="c-hint">{W.searchHint}</span>
      </form>
      {problem !== null ? (
        <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
          {problem}
        </p>
      ) : null}
      {found !== null && found.pages.length === 0 ? <p className="c-s15 m-0">{found.q === '' ? W.noneYet : W.none(found.q)}</p> : null}
      {found !== null && found.q === '' && found.pages.length > 0 ? <p className="c-s14 c-t2 m-0">{W.newest}</p> : null}
      {found !== null && found.pages.length > 0 ? (
        <ul style={{ display: 'flex', flexDirection: 'column', gap: 10, listStyle: 'none', padding: 0, margin: 0 }}>
          {found.pages.map((page) => (
            <Row key={page.gymId} page={page} onChanged={changed} onShut={onShut} />
          ))}
        </ul>
      ) : null}
      {found?.more && found.q !== '' ? <p className="c-s14 c-t2 m-0">{W.more}</p> : null}
    </section>
  );
}
