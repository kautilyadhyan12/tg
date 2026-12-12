import { useState } from 'react';
import { Flag, Mail } from 'lucide-react';
import { COMPLAINTS_CONTACT, REPORT_PAGE_WORDS } from '@app/shared';
import { reportMailto } from './gymPublicView';

// Report this page, at the foot of every business's website (ROADMAP Stage 2 item 29, Q6; Kd, 2026-12-12): a visitor tells
// KWAZO about a page that is false or harmful, uses others' words or photos, or asks to be paid outside KWAZO. The box opens
// under the press and names who takes complaints, as India's rules ask, with an email ready to send and the address to copy
// for a computer with no email app. Nothing is sent from the page itself.

/** The page's own address, as the visitor sees it in the bar, for the email to name. `address` in Your website's preview. */
const pageAddress = (address) => address ?? (typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`);

export default function WebsiteReport({ address = null }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const at = pageAddress(address);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(COMPLAINTS_CONTACT.email);
      setCopied(true);
    } catch {
      // A browser that will not copy: the address is in the box to copy by hand.
    }
  };
  return (
    <div className="pg-report">
      <button type="button" className="pg-footer-a" aria-expanded={open} aria-controls="pg-report-box" onClick={() => setOpen((was) => !was)}>
        <Flag aria-hidden="true" className="pg-ic" /> {REPORT_PAGE_WORDS.button}
      </button>
      {open ? (
        <div id="pg-report-box" className="pg-report-box" role="region" aria-label={REPORT_PAGE_WORDS.heading}>
          <p className="pg-report-h">{REPORT_PAGE_WORDS.heading}</p>
          <p className="pg-footer-text">{REPORT_PAGE_WORDS.line}</p>
          <p className="pg-footer-text">{REPORT_PAGE_WORDS.how}</p>
          <p className="pg-footer-text">{REPORT_PAGE_WORDS.handledBy}</p>
          <div className="pg-report-actions">
            <a className="pg-btn" href={reportMailto(at)}>
              <Mail aria-hidden="true" className="pg-ic" /> {REPORT_PAGE_WORDS.email}
            </a>
            <button type="button" className="pg-btn pg-btn-2" onClick={copy}>
              {REPORT_PAGE_WORDS.copy}
            </button>
            <button type="button" className="pg-btn pg-btn-2" onClick={() => setOpen(false)}>
              {REPORT_PAGE_WORDS.close}
            </button>
          </div>
          {copied ? (
            <p className="pg-footer-text" role="status">
              {REPORT_PAGE_WORDS.copied}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
