import { useState } from 'react';
import { Flag } from 'lucide-react';
import { REPORT_PAGE_WORDS as W, WEBSITE_REPORT_DETAILS_CHARS, WEBSITE_REPORT_REASONS, WEBSITE_REPORT_REASON_WORDS } from '@app/shared';
import { errorStatus, errorText } from '../api/apiErrors';
import { lookOf, robotCheckTheme } from './gymPageLooks';
import { useRobotCheck } from './useRobotCheck';

// Report this page, at the foot of every business's website (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12, at the click-through:
// "they should press a button that will report it and their reason ... no email button will be shown the email adress they know
// how to email"). The box opens under the press: what is wrong, from a fixed list, a few words if they like, and Send report.
// The page reported is the one it was sent from; nobody is asked who they are. The support address is written under it, as
// words, for anybody who would rather email; the person handling complaints is named.

function ReportForm({ page, report, preview, onClose }) {
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [trap, setTrap] = useState('');
  const [problem, setProblem] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const { boxRef, token, failed, reset } = useRobotCheck(preview ? null : page.robotCheckKey, {
    appearance: 'interaction-only',
    theme: robotCheckTheme(lookOf(page).look),
  });

  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    if (reason === null) {
      setProblem(W.needsReason);
      return;
    }
    if (preview) {
      setProblem('This is a preview, so nothing was sent.');
      return;
    }
    if (token === null) {
      setProblem(failed ? 'The robot check could not load. Email us instead, at the address below.' : 'Tick the box to show you’re not a robot.');
      return;
    }
    setSending(true);
    try {
      await report({ reason, ...(details.trim() === '' ? {} : { details: details.trim() }), ...(trap === '' ? {} : { trap }), robotToken: token });
      setSent(true);
    } catch (err) {
      reset();
      setProblem(errorStatus(err) === 429 ? 'Too many reports from here. Please try again later, or email us.' : errorText(err, W.failed));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="pg-report-box" role="status">
        <p className="pg-report-h">{W.done}</p>
        <p className="pg-footer-text">{W.handledBy}</p>
        <div className="pg-report-actions">
          <button type="button" className="pg-btn pg-btn-2" onClick={onClose}>
            {W.close}
          </button>
        </div>
      </div>
    );
  }
  return (
    <form id="pg-report-box" className="pg-report-box" aria-label={W.heading} onSubmit={(e) => void send(e)} noValidate>
      <p className="pg-report-h">{W.heading}</p>
      <fieldset className="pg-report-reasons">
        <legend className="pg-footer-text">{W.question}</legend>
        {WEBSITE_REPORT_REASONS.map((key) => (
          <label key={key} className="pg-report-reason">
            <input
              type="radio"
              name="pg-report-reason"
              value={key}
              checked={reason === key}
              onChange={() => {
                setReason(key);
                setProblem(null);
              }}
            />
            <span>{WEBSITE_REPORT_REASON_WORDS[key]}</span>
          </label>
        ))}
      </fieldset>
      <label className="pg-report-reason pg-report-more" htmlFor="pg-report-details">
        {W.details}
      </label>
      <textarea id="pg-report-details" className="pg-report-text" rows={3} maxLength={WEBSITE_REPORT_DETAILS_CHARS} value={details} onChange={(e) => setDetails(e.target.value)} />
      {/* A field no person sees; a robot filling every field fills it. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <label htmlFor="pg-report-hp">Leave this field empty</label>
        <input id="pg-report-hp" name="rp_hp" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
      </div>
      <div ref={boxRef} data-testid="report-robot-check" />
      {problem !== null ? (
        <p className="pg-footer-text pg-report-problem" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="pg-report-actions">
        <button type="submit" className="pg-btn" disabled={sending}>
          {sending ? W.sending : W.send}
        </button>
        <button type="button" className="pg-btn pg-btn-2" onClick={onClose}>
          {W.close}
        </button>
      </div>
      <p className="pg-footer-text">{W.emailInstead}</p>
      <p className="pg-footer-text">{W.handledBy}</p>
    </form>
  );
}

/** `report(body)` sends it, for this page; null in Your website's preview, where nothing is sent. */
export default function WebsiteReport({ page, report = null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pg-report">
      <button type="button" className="pg-footer-a" aria-expanded={open} aria-controls="pg-report-box" onClick={() => setOpen((was) => !was)}>
        <Flag aria-hidden="true" className="pg-ic" /> {W.button}
      </button>
      {open ? <ReportForm page={page} report={report} preview={report === null} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
