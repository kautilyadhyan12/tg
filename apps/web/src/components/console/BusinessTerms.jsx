import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, FileText, Loader2, X } from 'lucide-react';
import { businessAgreedNow } from '@app/shared';
import { LegalDocumentBody } from '../../pages/LegalPage';
import { errorCode, errorText, orgService } from '../../api/orgsApi';
import {
  BUSINESS_DOC_NAMES,
  READ_TO_END,
  acceptedSaid,
  docStatusLine,
  docTag,
  docVersionLine,
  isAnOwner,
  readerSub,
  readerTitle,
  termsAsk,
  termsSideLine,
  todayIn,
} from '../../pages/console/businessTermsView';
import { AskSheet } from './ConsoleBoxes';
import { useShellBoxWaiting } from './shellBoxes';
import { useReadDocs } from './useReadDocs';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';

// KWAZO'S BUSINESS TERMS, ACCEPTED FOR A BUSINESS (ROADMAP Stage 4 item 15c), as apps ask for an agreement: a box
// with the document written in it, and Agree only once it has been read to its end; one document after the other.
//   TermsReader          the box: on Create, when an owner opens the console while a version waits, and in Settings
//   BusinessTermsPopup   the console, for owners: the box on opening; after Later, a reminder above the page
//   BusinessTermsPanel   Settings' own section, for owners: each document, who accepted which version and when

/** One document in the box, from its top. Tells the box once it has been read to its end: the box (the `.c-ask`
 *  that scrolls) is at its foot, or has nothing to scroll. */
function ReaderPage({ which, line, problem, onRead }) {
  const endRef = useRef(null);
  useEffect(() => {
    const box = endRef.current?.closest('.c-ask') ?? null;
    if (box === null) return undefined;
    box.scrollTop = 0;
    const check = () => {
      if (box.scrollHeight - box.scrollTop - box.clientHeight <= 24) onRead(which);
    };
    check();
    box.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      box.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [which, onRead]);
  return (
    <>
      {line === null ? null : <p className="c-s15 c-w6 c-t1">{line}</p>}
      <div className="c-legal-doc" data-testid={`terms-text-${which}`}>
        <LegalDocumentBody which={which} newTab />
      </div>
      {problem === null ? null : (
        <p role="alert" className="c-err">
          {problem}
        </p>
      )}
      <span ref={endRef} aria-hidden="true" />
    </>
  );
}

/** The box: each of `keys` in turn, its words in the box, Agree once read to its end. `mode` 'read' shows one
 *  document with Close. The last Agree calls `onAgree`; Later or Cancel (`cancelLabel`), and the X, change nothing.
 *  `readBefore` and `onReadDoc` (`useReadDocs`) keep what was read for the next time the box opens. */
export function TermsReader({
  keys,
  line = null,
  mode = 'agree',
  finalLabel = 'Agree',
  cancelLabel = 'Cancel',
  onAgree,
  onClose,
  busy = false,
  problem = null,
  changed = false,
  testId = 'terms-reader',
  readBefore = [],
  onReadDoc = null,
}) {
  const [step, setStep] = useState(0);
  // Every document read to its end, so one read before Back stays read.
  const [readKeys, setReadKeys] = useState(() => new Set(readBefore));
  // Kept in a ref so `onRead` stays the same: a new one would send the document back to its top.
  const tellRead = useRef(onReadDoc);
  useEffect(() => {
    tellRead.current = onReadDoc;
  });
  const onRead = useCallback((key) => {
    setReadKeys((was) => (was.has(key) ? was : new Set(was).add(key)));
    tellRead.current?.(key);
  }, []);
  const hintId = useId();
  const which = keys[step];
  const last = step === keys.length - 1;
  const read = mode === 'read' || readKeys.has(which);
  const footer =
    mode === 'read' ? (
      <button type="button" onClick={onClose} className="c-btn c-btn-s" data-autofocus>
        Close
      </button>
    ) : (
      <>
        <button
          type="button"
          onClick={() => (last ? void onAgree() : setStep(step + 1))}
          disabled={!read || busy}
          aria-describedby={read ? undefined : hintId}
          className="c-btn c-btn-p"
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          {last ? finalLabel : 'Agree and continue'}
        </button>
        {changed ? (
          <button type="button" onClick={() => window.location.reload()} className="c-btn c-btn-s">
            Reload the page
          </button>
        ) : step === 0 ? (
          <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-s" data-autofocus>
            {cancelLabel}
          </button>
        ) : (
          <button type="button" onClick={() => setStep(step - 1)} disabled={busy} className="c-btn c-btn-s">
            Back
          </button>
        )}
        {read ? null : (
          <p id={hintId} className="c-s14 c-t2 m-0 self-center md:order-first md:mr-auto">
            {READ_TO_END}
          </p>
        )}
      </>
    );
  return (
    <AskSheet
      title={readerTitle(which)}
      sub={readerSub(which, step + 1, keys.length)}
      testId={testId}
      onClose={onClose}
      busy={busy}
      wide
      outsideCloses={false}
      footer={footer}
    >
      <ReaderPage key={which} which={which} line={step === 0 ? line : null} problem={problem} onRead={onRead} />
    </AskSheet>
  );
}

/** The two reads, the console's and Settings', share one answer per business: an Agree in one is seen by the other. */
const known = new Map();
const watchers = new Set();
function publish(gymId, terms) {
  known.set(gymId, terms);
  for (const watch of watchers) watch(gymId, terms);
}

/** The business's acceptance, read for an owner, and Agree. A read that fails is `failed`. */
function useBusinessTerms(gymId, owner) {
  const [terms, setTerms] = useState(() => known.get(gymId) ?? null);
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [changed, setChanged] = useState(false);
  const [done, setDone] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const watch = (id, next) => {
      if (id === gymId) setTerms(next);
    };
    watchers.add(watch);
    return () => {
      watchers.delete(watch);
    };
  }, [gymId]);

  useEffect(() => {
    if (!owner || gymId === null) return undefined;
    let live = true;
    // As Overview's reads: whatever goes wrong is a failed read, never a page that stops drawing.
    Promise.resolve()
      .then(() => orgService.getBusinessTerms(gymId))
      .then((res) => {
        if (!live) return;
        const read = res?.data?.businessTerms ?? null;
        if (read === null) throw new Error('no answer');
        setFailed(null);
        publish(gymId, read);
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
      setDone(true);
      publish(gymId, res.data.businessTerms);
    } catch (err) {
      setProblem(errorText(err, "We couldn't accept them. Please try again."));
      setChanged(errorCode(err) === 'business_terms_changed');
    } finally {
      setBusy(false);
    }
  }, [gymId]);

  const clear = useCallback(() => {
    setProblem(null);
    setChanged(false);
  }, []);

  return { terms, failed, busy, problem, changed, done, accept, clear, retry: () => setTries((n) => n + 1) };
}

/** A line above the page, as the console's other banners: a picture, one sentence, and its buttons. */
function TermsLine({ testId, icon, text, children }) {
  return (
    <div className="c-banner-at">
      <div role="status" data-testid={testId} className="c-banner c-banner-info">
        {icon}
        <p className="c-banner-text c-s14 c-t1 m-0">{text}</p>
        <div className="c-banner-acts">{children}</div>
      </div>
    </div>
  );
}

/** The console, for the business's owners while a version waits: the box when the console opens, once the plan prompt
 *  and the size question are not. Later closes it for this visit and leaves a line above the page with Review and
 *  accept; it opens again the next time the console is opened. Nothing for anybody else, and nothing when the read
 *  fails: Settings' own section says so. */
export function BusinessTermsPopup({ org }) {
  const owner = isAnOwner(org);
  const state = useBusinessTerms(org?.id ?? null, owner);
  const waiting = useShellBoxWaiting();
  const readDocs = useReadDocs();
  const [later, setLater] = useState(false);
  const [open, setOpen] = useState(false);
  const [saidClosed, setSaidClosed] = useState(false);
  if (!owner) return null;
  if (state.done) {
    if (saidClosed) return null;
    return (
      <TermsLine testId="business-terms-done" icon={<Check aria-hidden="true" className="c-banner-ic c-pay-good" />} text={acceptedSaid(org.name)}>
        <button type="button" aria-label="Close" onClick={() => setSaidClosed(true)} className="c-icon-btn c-t2">
          <X aria-hidden="true" className="w-5 h-5" />
        </button>
      </TermsLine>
    );
  }
  const ask = termsAsk(state.terms, org.name, todayIn(org.timezone));
  if (ask === null) return null;
  return (
    <>
      {later ? (
        <TermsLine testId="business-terms-later" icon={<FileText aria-hidden="true" className="c-banner-ic" />} text={ask.banner}>
          <button type="button" onClick={() => setOpen(true)} className="c-btn c-btn-sm c-btn-s">
            Review and accept
          </button>
        </TermsLine>
      ) : null}
      {/* One box at a time: none while the plan prompt or the size question is open. */}
      {(!later || open) && !waiting ? (
        <TermsReader
          keys={ask.keys}
          line={ask.line}
          cancelLabel="Later"
          {...readDocs}
          busy={state.busy}
          problem={state.problem}
          changed={state.changed}
          onAgree={state.accept}
          onClose={() => {
            state.clear();
            setLater(true);
            setOpen(false);
          }}
          testId="business-terms-box"
        />
      ) : null}
    </>
  );
}

/** Settings' section, for the business's owners, as business software lists its agreements: each document, its
 *  version, who accepted it and when, Read, and Review and accept while a version waits. */
export function BusinessTermsPanel({ org }) {
  const state = useBusinessTerms(org.id, true);
  const readDocs = useReadDocs();
  const [reading, setReading] = useState(null);
  const [accepting, setAccepting] = useState(false);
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
  const ask = termsAsk(state.terms, org.name, todayIn(org.timezone));
  return (
    <SettingsCard title={title} sub={sub}>
      <div className="flex flex-col gap-5 pb-4">
        <ul className="c-bt-docs" data-testid="business-terms-lines">
          {state.terms.documents.map((doc) => {
            const tag = docTag(doc);
            return (
              <li key={doc.key} className="c-bt-doc" data-testid={`business-doc-${doc.key}`}>
                <span className="c-pay-ic c-pay-ic-accent flex-shrink-0" aria-hidden="true">
                  <FileText size={18} />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1 basis-56">
                  <span className="c-s15 c-w6 c-t1">{BUSINESS_DOC_NAMES[doc.key]}</span>
                  <span className="c-s14 c-t2">{docVersionLine(doc.key)}</span>
                  <span className="c-s14 c-t1">{docStatusLine(doc, org.timezone)}</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`c-tag c-tag-${tag.tone}`}>{tag.label}</span>
                  <button
                    type="button"
                    onClick={() => setReading(doc.key)}
                    aria-label={`Read the ${BUSINESS_DOC_NAMES[doc.key]}`}
                    className="c-btn c-btn-sm c-btn-s"
                  >
                    Read
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {state.done ? (
          <p role="status" className="c-s14 c-w6 c-pay-good flex items-center gap-2" data-testid="business-terms-settings-done">
            <Check aria-hidden="true" size={16} />
            {acceptedSaid(org.name)}
          </p>
        ) : null}
        {ask !== null ? (
          <div>
            <button type="button" onClick={() => setAccepting(true)} className="c-btn c-btn-p">
              Review and accept
            </button>
          </div>
        ) : null}
      </div>
      {reading !== null ? <TermsReader keys={[reading]} mode="read" onClose={() => setReading(null)} testId="business-terms-read" /> : null}
      {accepting && ask !== null ? (
        <TermsReader
          keys={ask.keys}
          line={ask.line}
          {...readDocs}
          busy={state.busy}
          problem={state.problem}
          changed={state.changed}
          onAgree={async () => {
            await state.accept();
          }}
          onClose={() => {
            state.clear();
            setAccepting(false);
          }}
          testId="business-terms-accept"
        />
      ) : null}
    </SettingsCard>
  );
}
