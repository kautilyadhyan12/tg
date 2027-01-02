import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Dumbbell, Loader2, ShieldAlert } from 'lucide-react';
import { OWNER_ALERT_WORDS as W } from '@app/shared';
import { ownerAlertService } from '../api/ownerAlertApi';
import { errorStatus } from '../api/orgsApi';
import { useConsoleLook } from '../components/console/useConsoleLook';
import { changesList, doneLine, factRows, openWords, ownerAlertTokenFromHash, putRightTo } from './ownerAlertView';

// THE PAGE AN OWNER ALERT EMAIL'S BUTTON OPENS, `/owner-alert#<token>` (owner alerts, Kd 2026-12-04;
// rulings/2026-12-05-owner-alerts.md). Every owner of a business is emailed when its Square account, owners,
// staff or staff permissions change or its member list is downloaded; this page asks "Was this you?" (or, to the
// other owners, "Do you recognise this activity?") over what was done, by whom, when (in the reader's own time) and
// in which browser, as security alerts do. Yes changes nothing; No signs that person out of KWAZO on all devices.
// Public: the token is
// the proof, after "#" so no server sees it in an address, kept in memory and taken out of the address bar at
// once. Opening the page changes nothing, so a mail program that opens links cannot sign anybody out. Once it is
// done, the page says where the change is put right. Drawn in the console's third look.

export default function OwnerAlert() {
  const look = useConsoleLook();
  const [token] = useState(() => (typeof window === 'undefined' ? null : ownerAlertTokenFromHash(window.location.hash)));
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash !== '') window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  // null while loading; then the server's page, or { state: 'not_valid' }.
  const [page, setPage] = useState(token === null ? { state: 'not_valid' } : null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  // Yes, it was me / Yes, I recognise it: nothing to do, said on the page; the server is not asked.
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (token === null) return undefined;
    let live = true;
    ownerAlertService.read(token).then(
      (data) => {
        if (!live) return;
        setLoadError(null);
        setPage(data);
      },
      (err) => {
        if (!live) return;
        if (errorStatus(err) === 404) setPage({ state: 'not_valid' });
        else setLoadError(W.loadFailed);
      },
    );
    return () => {
      live = false;
    };
  }, [token, attempt]);

  const stop = async () => {
    if (busy || page?.state !== 'open') return;
    setBusy(true);
    setProblem(null);
    try {
      setPage(await ownerAlertService.stop(token));
    } catch (err) {
      if (errorStatus(err) === 404) setPage({ state: 'not_valid' });
      else setProblem(W.stopFailed);
    } finally {
      setBusy(false);
    }
  };

  let card;
  if (page === null && loadError === null) {
    card = (
      <p className="c-s15 c-t1 flex items-center gap-2" role="status">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading…
      </p>
    );
  } else if (page === null) {
    card = (
      <>
        <p role="alert" className="c-err">
          {loadError}
        </p>
        <button type="button" className="c-btn c-btn-lg c-btn-p c-door-wide" onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>
          {W.tryAgain}
        </button>
      </>
    );
  } else if (page.state === 'open' && confirmed) {
    card = (
      <p className="c-strip c-strip-good c-s15 c-w6" role="status">
        <CheckCircle2 aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--good)' }} />
        <span className="c-strip-words">{W.confirmed}</span>
      </p>
    );
  } else if (page.state === 'open') {
    const words = openWords(page);
    const changes = changesList(page);
    card = (
      <>
        <span className="c-invite-ic" aria-hidden="true">
          <ShieldAlert size={22} />
        </span>
        <div className="c-stack-xs">
          <h1 className="c-h1">{words.title}</h1>
          <p className="c-s15 c-t1">{words.noticed}</p>
        </div>
        <dl className="c-setpay-facts">
          {factRows(page).map((row) => (
            <div key={row.label} className="c-setpay-fact">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {changes !== null ? (
          <div className="c-stack-xs">
            <h2 className="c-h2">{W.changes}</h2>
            <ol className="c-s15 c-t1 c-stack-xs list-decimal pl-5">
              {changes.items.map((item, i) => (
                // Lines repeat in a run (the same permission ticked again), so each is its place in the list.
                <li key={i}>{item}</li>
              ))}
            </ol>
            {changes.rest !== null ? <p className="c-s14 c-t2">{changes.rest}</p> : null}
          </div>
        ) : null}
        {problem !== null ? (
          <p role="alert" className="c-err">
            {problem}
          </p>
        ) : null}
        <div className="c-stack-s">
          <button type="button" onClick={() => setConfirmed(true)} disabled={busy} className="c-btn c-btn-lg c-btn-s c-door-wide">
            {words.yes}
          </button>
          <button type="button" onClick={() => void stop()} disabled={busy} className="c-btn c-btn-lg c-btn-ds c-door-wide">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
            {words.no}
          </button>
        </div>
        <p className="c-s14 c-t2">{words.explain}</p>
      </>
    );
  } else if (page.state === 'done') {
    card = (
      <>
        <p className="c-strip c-strip-good c-s15 c-w6" role="status">
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--good)' }} />
          <span className="c-strip-words">{doneLine(page)}</span>
        </p>
        <div className="c-stack-xs">
          <h2 className="c-h2">{W.nextTitle}</h2>
          <p className="c-s15 c-t1">{W.putRight[page.putBack]}</p>
        </div>
        <Link to={putRightTo(page)} className="c-btn c-btn-lg c-btn-p c-door-wide">
          {W.putRightButton[page.putBack]}
        </Link>
        <p className="c-s14 c-t2">{W.signInFirst}</p>
      </>
    );
  } else {
    const [title, text] =
      page.state === 'closed' && page.reason === 'expired'
        ? [W.expiredTitle, W.expired]
        : page.state === 'closed'
          ? [W.notOwnerTitle, page.reason === 'no_access' ? W.noAccess : W.notOwner]
          : [W.notValidTitle, W.notValid];
    card = (
      <>
        <div className="c-stack-xs">
          <h1 className="c-h1">{title}</h1>
          <p className="c-s15 c-t1">{text}</p>
        </div>
        <Link to="/login" className="c-btn c-btn-lg c-btn-p c-door-wide">
          {W.signIn}
        </Link>
      </>
    );
  }

  return (
    <div className={`c-console t-${look} c-door-page`}>
      <div className="c-door-side">
        <main className="c-door-col c-stack-m">
          <div className="c-door-brand">
            <span className="c-gymicon" aria-hidden="true">
              <Dumbbell size={18} />
            </span>
            <span className="c-s16 c-w7 c-t1">KWAZO</span>
          </div>
          <div className="c-card c-stack-m c-door-card">{card}</div>
        </main>
      </div>
    </div>
  );
}
