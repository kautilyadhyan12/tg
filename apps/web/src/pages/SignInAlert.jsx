import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Dumbbell, Loader2, ShieldAlert, Smartphone } from 'lucide-react';
import { SIGN_IN_ALERT_WORDS as W } from '@app/shared';
import { signInAlertService } from '../api/signInAlertApi';
import { errorStatus } from '../api/orgsApi';
import { consoleLook } from './console/consoleMenu';
import { doneLine, factRows, nextLine, signInAlertTokenFromHash } from './signInAlertView';
import { SIGN_IN_AGAIN } from './signInAgain';

// THE PAGE A NEW SIGN-IN ALERT EMAIL'S BUTTON OPENS, `/sign-in-alert#<token>` (Kd 2026-12-06;
// rulings/2026-12-06-new-sign-in-alert.md). An account signed in on a browser or phone it has never used is emailed;
// this page asks "Was this you?" over the sign-in's details (the time in the reader's own zone), as the industry's
// new sign-in alerts do. Yes changes nothing; No signs the account out of KWAZO on all devices, then says how to put it
// right. Public: the token is the proof, after "#" so no server sees it in an address, kept in memory and taken out of
// the address bar at once. Opening the page changes nothing, so a mail program that opens links cannot sign anybody
// out. Drawn in the console's third look, as the owner alert's page is.

/** How to sign in again: members in the phone app first; the website's Sign in opens the console only, and says so. */
function SignInAgain() {
  return (
    <>
      <p className="c-strip c-strip-plain c-s15 c-w6">
        <Smartphone aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--accent)' }} />
        <span className="c-strip-words">{SIGN_IN_AGAIN.app}</span>
      </p>
      <Link to="/login" className="c-btn c-btn-lg c-btn-s c-door-wide">
        {SIGN_IN_AGAIN.business}
      </Link>
    </>
  );
}

export default function SignInAlert() {
  const location = useLocation();
  const [token] = useState(() => (typeof window === 'undefined' ? null : signInAlertTokenFromHash(window.location.hash)));
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash !== '') window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  // null while loading; then the server's page, or { state: 'not_valid' }.
  const [page, setPage] = useState(token === null ? { state: 'not_valid' } : null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  // Yes, it was me: nothing to do, said on the page; the server is not asked.
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (token === null) return undefined;
    let live = true;
    signInAlertService.read(token).then(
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
      setPage(await signInAlertService.stop(token));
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
    card = (
      <>
        <span className="c-invite-ic" aria-hidden="true">
          <ShieldAlert size={22} />
        </span>
        <div className="c-stack-xs">
          <h1 className="c-h1">{W.pageTitle}</h1>
          <p className="c-s15 c-t1">{W.noticed(page.newDevice)}</p>
        </div>
        <dl className="c-setpay-facts">
          {factRows(page).map((row) => (
            <div key={row.label} className="c-setpay-fact">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {problem !== null ? (
          <p role="alert" className="c-err">
            {problem}
          </p>
        ) : null}
        <div className="c-stack-s">
          <button type="button" onClick={() => setConfirmed(true)} disabled={busy} className="c-btn c-btn-lg c-btn-s c-door-wide">
            {W.yes}
          </button>
          <button type="button" onClick={() => void stop()} disabled={busy} className="c-btn c-btn-lg c-btn-ds c-door-wide">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
            {W.no}
          </button>
        </div>
        <p className="c-s14 c-t2">{W.noExplain}</p>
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
          <p className="c-s15 c-t1">{nextLine(page)}</p>
        </div>
        <SignInAgain />
      </>
    );
  } else {
    const [title, text] = page.state === 'closed' ? [W.expiredTitle, W.expired] : [W.notValidTitle, W.notValid];
    card = (
      <>
        <div className="c-stack-xs">
          <h1 className="c-h1">{title}</h1>
          <p className="c-s15 c-t1">{text}</p>
        </div>
        <SignInAgain />
      </>
    );
  }

  return (
    <div className={`c-console t-${consoleLook(location.search, import.meta.env.DEV)} c-door-page`}>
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
