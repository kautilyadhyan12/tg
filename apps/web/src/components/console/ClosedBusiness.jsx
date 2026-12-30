import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { CLOSED_PAGE, LEGAL_FACTS, legalDayText } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import { refreshConsoleOrgsAfterChange } from '../../pages/console/consoleOrgs';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';

// A BUSINESS KWAZO HAS CLOSED (ROADMAP Stage 2 item 14b; Kd, 2026-12-30): the one page its owners and staff see, on every address of
// its console, in place of the menu and everything in it. When it was closed, why, what that means and who to write to. The server
// answers nothing else of the business's either (`closedGate.ts`); opened again, this page gives way when they come back to it.

/** The business's own day of an instant, `YYYY-MM-DD`. */
function dayThere(iso, timeZone) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat('en-CA', options).format(new Date(iso));
  }
}

export default function ClosedBusiness({ org }) {
  const [state, setState] = useState({ loading: true, error: null, closure: null });
  const read = useCallback(async () => {
    try {
      const res = await orgService.getClosure(org.id);
      return { loading: false, error: null, closure: res.data };
    } catch (err) {
      // Not closed any more: the list of their businesses says so, and the console comes back.
      if (err?.response?.status === 404) refreshConsoleOrgsAfterChange();
      return { loading: false, error: errorText(err, "We couldn't load why this business is closed."), closure: null };
    }
  }, [org.id]);
  useEffect(() => {
    let left = false;
    void read().then((next) => {
      if (!left) setState(next);
    });
    return () => {
      left = true;
    };
  }, [read]);
  const again = () => {
    setState({ loading: true, error: null, closure: null });
    void read().then(setState);
  };
  return (
    <div className="c-page">
      <section className="c-card c-stack-s" style={{ padding: 24, maxWidth: 640 }} data-testid="business-closed">
        <span className="c-empty-ic" aria-hidden="true">
          <Lock size={26} />
        </span>
        <h1 className="c-h1" style={{ overflowWrap: 'anywhere' }}>{CLOSED_PAGE.title(org.name)}</h1>
        {state.loading ? <ConsoleLoading newLook /> : null}
        {state.error !== null ? <ConsoleFailed newLook message={state.error} onRetry={again} /> : null}
        {state.closure !== null ? (
          <p className="c-s15 c-w6 c-t1 m-0">{CLOSED_PAGE.why({ day: legalDayText(dayThere(state.closure.closedAt, org.timezone)), reason: state.closure.reason })}</p>
        ) : null}
        {CLOSED_PAGE.lines.map((line) => (
          <p key={line} className="c-s15 c-t1 m-0">
            {line}
          </p>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {LEGAL_FACTS.supportEmail === null ? null : (
            <a href={`mailto:${LEGAL_FACTS.supportEmail}?subject=${encodeURIComponent(CLOSED_PAGE.title(org.name))}`} className="c-btn c-btn-p">
              Write to KWAZO
            </a>
          )}
          <Link to="/console" className="c-btn c-btn-s">
            Your organisations
          </Link>
        </div>
      </section>
    </div>
  );
}
