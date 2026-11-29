import { useEffect, useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import DatePick from '../../components/console/DatePick';
import { reportsService } from '../../api/reportsApi';
import { blobError, errorText } from '../../api/orgsApi';
import { saveFile } from './saveFile';
import { EXPORT_FAILED, SUMMARY_FAILED, exportedLine, paymentsSummaryLine, quickDays } from './paymentsDownloadView';

// Export payments on Reports (spec Part 3 §14.3; ROADMAP 18n): an Excel file of every
// payment, refund and product sale on the days picked, for the gym's accountant. The button
// sits under the Money heading and its box opens in its place, starting at the period Reports
// shows; the box says what the file will hold before it is made, and what happened once it
// has been. Shown only to staff who may record payments, as the money figures are. Opened from
// Payments overview's Export payments (`openFirst`), the box is open already.

export default function PaymentsDownload({ gymId, period, today, openFirst = false }) {
  const [open, setOpen] = useState(openFirst);
  const boxRef = useRef(null);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [summary, setSummary] = useState({ key: null, value: null, error: null });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const key = `${gymId} ${from} ${to}`;

  // Opened lower on the page, the box's Export button would be under the window's foot.
  useEffect(() => {
    if (open) boxRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  // Payments overview's Export payments pressed again while Reports is open opens the box too.
  const [askedFirst, setAskedFirst] = useState(openFirst);
  if (openFirst !== askedFirst) {
    setAskedFirst(openFirst);
    if (openFirst) setOpen(true);
  }

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    reportsService.paymentsSummary(gymId, { from, to }).then(
      (value) => live && setSummary({ key, value, error: null }),
      (err) => live && setSummary({ key, value: null, error: errorText(err, SUMMARY_FAILED) }),
    );
    return () => {
      live = false;
    };
  }, [open, gymId, from, to, key]);

  const show = () => {
    setFrom(period.from);
    setTo(period.to);
    setNote(null);
    setOpen(true);
  };
  const pickFrom = (day) => {
    setNote(null);
    setFrom(day);
    if (day > to) setTo(day);
  };
  const pickTo = (day) => {
    setNote(null);
    setTo(day);
    if (day < from) setFrom(day);
  };
  const download = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const file = await reportsService.downloadPayments(gymId, { from, to });
      saveFile(file.blob, file.filename);
      setNote({ ok: true, text: exportedLine(file.filename) });
    } catch (raw) {
      setNote({ ok: false, text: errorText(await blobError(raw), EXPORT_FAILED) });
    } finally {
      setBusy(false);
    }
  };

  const mine = summary.key === key ? summary : { value: null, error: null };

  return (
    <div className="flex flex-col gap-3">
      {open ? null : (
        <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={show}>
          <Download aria-hidden="true" className="w-4 h-4" />
          Export payments
        </button>
      )}
      {open ? (
        <section ref={boxRef} className="c-card p-4 md:p-5 flex flex-col gap-4" aria-label="Export payments" data-testid="payments-download">
          <div className="flex flex-col gap-1">
            <h3 className="c-h3">Export payments</h3>
            <p className="c-s14 c-t2 m-0">An Excel file of every membership payment, refund and product sale on these days, with its receipt number, for your accountant.</p>
          </div>
          <div role="radiogroup" aria-label="Quick choices" className="flex flex-wrap gap-2">
            {quickDays(today).map((q) => {
              const on = q.from === from && q.to === to;
              return (
                <button
                  key={q.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={on ? 'c-chip c-chip-on' : 'c-chip'}
                  onClick={() => {
                    setNote(null);
                    setFrom(q.from);
                    setTo(q.to);
                  }}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="c-label" aria-hidden="true">
                From
              </span>
              <DatePick newLook label="From" value={from} max={today} today={today} onChange={pickFrom} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="c-label" aria-hidden="true">
                To
              </span>
              <DatePick newLook label="To" value={to} max={today} today={today} onChange={pickTo} />
            </div>
          </div>
          {mine.error !== null ? (
            <p className="c-s14 m-0" style={{ color: 'var(--bad)' }} role="alert" data-testid="payments-download-line">
              {mine.error}
            </p>
          ) : (
            <p className="c-s14 c-t1 m-0" data-testid="payments-download-line" aria-live="polite">
              {mine.value === null ? 'Counting the payments on these days…' : paymentsSummaryLine(mine.value)}
            </p>
          )}
          {/* Export and Cancel stay at the foot of the window while the box is on it, above a phone's tabs. */}
          <div className="c-box-foot" data-testid="payments-download-foot">
            <button type="button" className="c-btn c-btn-p" onClick={download} disabled={busy || mine.value === null}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Download aria-hidden="true" className="w-4 h-4" />}
              Export
            </button>
            <button type="button" className="c-btn c-btn-ghost" onClick={() => setOpen(false)}>
              {note?.ok ? 'Done' : 'Cancel'}
            </button>
          </div>
          {note !== null ? (
            <p className="c-s14 m-0 c-t1" style={note.ok ? undefined : { color: 'var(--bad)' }} role={note.ok ? 'status' : 'alert'}>
              {note.text}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
