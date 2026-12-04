import { useCallback, useEffect, useState } from 'react';
import { Check, FileText, Loader2 } from 'lucide-react';
import { BUSINESS_DOCUMENT_KEYS, businessAgreedNow } from '@app/shared';
import { LegalPaper } from '../../pages/LegalPage';
import { errorCode, errorText, orgService } from '../../api/orgsApi';
import {
  BUSINESS_DOC_NAMES,
  acceptedSaid,
  docStatusLine,
  docVersionLine,
  isAnOwner,
  termsAsk,
  termsSideLine,
  todayIn,
} from '../../pages/console/businessTermsView';
import { SidePanel } from './ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';

// KWAZO'S BUSINESS TERMS, ACCEPTED FOR A BUSINESS (ROADMAP Stage 4 item 15c).
//   BusinessTermsTick   the one tick above Create
//   BusinessTermsBox    Overview, for its owners, while a version waits to be accepted
//   BusinessTermsPanel  Settings' own section, for its owners: what was accepted, by whom and when
// Each document opens over the page that asked, in the same tab, so nothing typed is lost.

/** One document, read over the page: the same words as its public page. */
export function BusinessDocumentPanel({ which, onClose }) {
  return (
    <SidePanel
      title={BUSINESS_DOC_NAMES[which]}
      sub={docVersionLine(which)}
      onClose={onClose}
      saveLabel={null}
      cancelLabel="Close"
      testId={`business-doc-${which}`}
    >
      <LegalPaper which={which} />
    </SidePanel>
  );
}

/** A document's name, pressed to read it. */
function DocLink({ which, onOpen }) {
  return (
    <button
      type="button"
      className="c-lk c-w6"
      onClick={(event) => {
        // Inside the tick's label: reading never ticks the box.
        event.preventDefault();
        onOpen(which);
      }}
    >
      {BUSINESS_DOC_NAMES[which]}
    </button>
  );
}

/** "I agree to KWAZO's Business Terms and Data Processing Agreement on behalf of this gym." */
export function BusinessTermsTick({ checked, onChange, itWord, disabled = false }) {
  const [reading, setReading] = useState(null);
  return (
    <>
      <label className="flex items-start gap-2.5 c-s15 c-t1" data-testid="terms-tick">
        <input
          type="checkbox"
          className="mt-0.5 w-[18px] h-[18px] flex-shrink-0"
          style={{ accentColor: 'var(--accent)' }}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
        />
        <span>
          I agree to KWAZO&apos;s <DocLink which="businessTerms" onOpen={setReading} /> and{' '}
          <DocLink which="dataAgreement" onOpen={setReading} /> on behalf of this {itWord}.
        </span>
      </label>
      {reading !== null ? <BusinessDocumentPanel which={reading} onClose={() => setReading(null)} /> : null}
    </>
  );
}

/** The business's acceptance, read for an owner, and Accept. A read that fails is `failed`. */
function useBusinessTerms(gymId, owner) {
  const [terms, setTerms] = useState(null);
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [changed, setChanged] = useState(false);
  const [done, setDone] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!owner) return undefined;
    let live = true;
    // As Overview's other reads: whatever goes wrong is a failed read, never a page that stops drawing.
    Promise.resolve()
      .then(() => orgService.getBusinessTerms(gymId))
      .then((res) => {
        if (!live) return;
        const read = res?.data?.businessTerms ?? null;
        if (read === null) throw new Error('no answer');
        setTerms(read);
        setFailed(null);
      })
      .catch((err) => {
        if (live) setFailed(errorText(err, "We couldn't load KWAZO's Business Terms."));
      });
    return () => {
      live = false;
    };
  }, [gymId, owner, tries]);

  const accept = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    setChanged(false);
    try {
      const res = await orgService.acceptBusinessTerms(gymId, businessAgreedNow());
      setTerms(res.data.businessTerms);
      setDone(true);
    } catch (err) {
      setProblem(errorText(err, "We couldn't accept them. Please try again."));
      setChanged(errorCode(err) === 'business_terms_changed');
    } finally {
      setBusy(false);
    }
  }, [gymId]);

  return { terms, failed, busy, problem, changed, done, accept, retry: () => setTries((n) => n + 1) };
}

/** Read the two documents, then Accept for the business; a refusal is said above the button. Settings lists the
 *  documents by name already, so it draws no Read buttons. */
function AcceptPart({ gymName, state, onRead = null }) {
  return (
    <>
      {onRead === null ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {BUSINESS_DOCUMENT_KEYS.map((which) => (
            <button key={which} type="button" onClick={() => onRead(which)} className="c-btn c-btn-s">
              <FileText size={16} aria-hidden="true" />
              Read the {BUSINESS_DOC_NAMES[which]}
            </button>
          ))}
        </div>
      )}
      {state.problem !== null ? (
        <p role="alert" className="c-err">
          {state.problem}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void state.accept()} disabled={state.busy} className="c-btn c-btn-p">
          {state.busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          Accept for {gymName}
        </button>
        {state.changed ? (
          <button type="button" onClick={() => window.location.reload()} className="c-btn c-btn-s">
            Reload the page
          </button>
        ) : null}
      </div>
    </>
  );
}

function AcceptedLine({ gymName, testId }) {
  return (
    <p role="status" className="c-s14 c-w6 c-pay-good flex items-center gap-2" data-testid={testId}>
      <Check aria-hidden="true" size={16} />
      {acceptedSaid(gymName)}
    </p>
  );
}

/** Overview, at the top, for the business's owners while a version waits to be accepted. Nothing for
 *  anybody else, and nothing when the read fails: Settings' own section says so and offers Try again. */
export function BusinessTermsBox({ org }) {
  const owner = isAnOwner(org);
  const state = useBusinessTerms(org.id, owner);
  const [reading, setReading] = useState(null);
  if (!owner) return null;
  if (state.done) return <AcceptedLine gymName={org.name} testId="business-terms-done" />;
  const ask = termsAsk(state.terms, org.name, todayIn(org.timezone));
  if (ask === null) return null;
  return (
    <section data-testid="business-terms-box" className="c-card c-ov-ask p-5 flex flex-col gap-3" aria-label={ask.title}>
      <div className="flex items-start gap-3">
        <span className="c-pay-ic c-pay-ic-accent" aria-hidden="true">
          <FileText size={20} />
        </span>
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="c-s15 c-w6 c-t1">{ask.title}</h2>
          <p className="c-s14 c-t2">{ask.line}</p>
        </div>
      </div>
      <AcceptPart gymName={org.name} state={state} onRead={setReading} />
      {reading !== null ? <BusinessDocumentPanel which={reading} onClose={() => setReading(null)} /> : null}
    </section>
  );
}

/** Settings' section, for the business's owners: each document, the version accepted, by whom and when,
 *  and Accept while a version waits. */
export function BusinessTermsPanel({ org }) {
  const state = useBusinessTerms(org.id, true);
  const [reading, setReading] = useState(null);
  useSettingsState({ line: termsSideLine(state.terms), attention: state.failed !== null && state.terms === null });
  const title = "KWAZO's Business Terms";
  const sub = `The agreement between ${org.name} and KWAZO, and how KWAZO looks after your members' information. Only owners can see and accept it.`;
  if (state.terms === null) {
    return (
      <SettingsCard title={title} sub={sub}>
        {state.failed !== null ? (
          <ConsoleFailed message={state.failed} onRetry={state.retry} newLook />
        ) : (
          <ConsoleLoading label="Loading KWAZO's Business Terms…" newLook />
        )}
      </SettingsCard>
    );
  }
  return (
    <SettingsCard title={title} sub={sub}>
      <div className="flex flex-col gap-5 pb-4">
        <ul className="flex flex-col gap-4" data-testid="business-terms-lines">
          {state.terms.documents.map((doc) => (
            <li key={doc.key} className="flex flex-col gap-1">
              <button type="button" className="c-lk c-s15 c-w6 self-start" onClick={() => setReading(doc.key)}>
                {BUSINESS_DOC_NAMES[doc.key]}
              </button>
              <span className="c-s14 c-t2">{docVersionLine(doc.key)}</span>
              <span className="c-s14 c-t1">{docStatusLine(doc, org.timezone)}</span>
            </li>
          ))}
        </ul>
        {state.done ? <AcceptedLine gymName={org.name} testId="business-terms-settings-done" /> : null}
        {state.terms.toAccept ? (
          <div className="flex flex-col gap-3">
            <AcceptPart gymName={org.name} state={state} />
          </div>
        ) : null}
      </div>
      {reading !== null ? <BusinessDocumentPanel which={reading} onClose={() => setReading(null)} /> : null}
    </SettingsCard>
  );
}
