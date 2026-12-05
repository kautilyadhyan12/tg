import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Dumbbell, Loader2, ShieldAlert } from 'lucide-react';
import { OWNER_ALERT_WORDS as W, ownerAlertHappened } from '@app/shared';
import { ownerAlertService } from '../api/ownerAlertApi';
import { errorStatus } from '../api/orgsApi';
import { consoleLook } from './console/consoleMenu';
import { doneLine, openWords, ownerAlertTokenFromHash, putRightTo, whenText } from './ownerAlertView';

// THE PAGE AN OWNER ALERT EMAIL'S BUTTON OPENS, `/owner-alert#<token>` (owner alerts, Kd 2026-12-04;
// rulings/2026-12-05-owner-alerts.md). Every owner of a business is emailed when its Square account, owners,
// staff or staff permissions change or its member list is downloaded; this page says what was done, by whom,
// when and in which browser, and its one button signs that person out of KWAZO everywhere. Public: the token is
// the proof, after "#" so no server sees it in an address, kept in memory and taken out of the address bar at
// once. Opening the page changes nothing, so a mail program that opens links cannot sign anybody out. Once it is
// done, the page says where the change is put right. Drawn in the console's third look.

export default function OwnerAlert() {
  const location = useLocation();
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
  } else if (page.state === 'open') {
    const words = openWords(page);
    card = (
      <>
        <span className="c-invite-ic" aria-hidden="true">
          <ShieldAlert size={22} />
        </span>
        <div className="c-stack-xs">
          <h1 className="c-h1">{words.title}</h1>
          <p className="c-s15 c-t1">{words.happened}</p>
        </div>
        <dl className="c-setpay-facts">
          <div className="c-setpay-fact">
            <dt>{W.when}</dt>
            <dd>{whenText(page.at, page.timeZone)}</dd>
          </div>
          <div className="c-setpay-fact">
            <dt>{W.browser}</dt>
            <dd>{page.browser ?? W.noBrowser}</dd>
          </div>
        </dl>
        <p className="c-s14 c-t2">{words.explain}</p>
        {problem !== null ? (
          <p role="alert" className="c-err">
            {problem}
          </p>
        ) : null}
        <button type="button" onClick={() => void stop()} disabled={busy} className="c-btn c-btn-lg c-btn-ds c-door-wide">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
          {words.press}
        </button>
        <p className="c-s14 c-t2">{W.closeIfKnown}</p>
      </>
    );
  } else if (page.state === 'done') {
    card = (
      <>
        <p className="c-strip c-strip-good c-s15 c-w6" role="status">
          <CheckCircle2 aria-hidden="true" className="w-5 h-5 flex-none" style={{ color: 'var(--good)' }} />
          <span className="c-strip-words">{doneLine(page)}</span>
        </p>
        <p className="c-s14 c-t2">{page.isYou ? W.happenedYou(page.line, page.business) : ownerAlertHappened(page.actor, page.line, page.business)}</p>
        <div className="c-stack-xs">
          <h2 className="c-h2">{W.putRightTitle}</h2>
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
          ? [W.notOwnerTitle, W.notOwner]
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
