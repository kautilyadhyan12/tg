import { useCallback, useEffect, useState } from 'react';
import { Check, FileText, Loader2 } from 'lucide-react';
import { businessAgreedNow } from '@app/shared';
import { LegalDocumentBody } from '../../pages/LegalPage';
import { errorCode, errorText, orgService } from '../../api/orgsApi';
import { SETTINGS_SECTION } from '../../pages/console/consolePlaces';
import {
  BUSINESS_DOC_NAMES,
  acceptedSaid,
  docStatusLine,
  docTag,
  docVersionLine,
  isAnOwner,
  readerTitle,
  termsAsk,
  termsSideLine,
  tickWords,
  todayIn,
} from '../../pages/console/businessTermsView';
import { AskSheet } from './ConsoleBoxes';
import PlaceLink from './PlaceLink';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';

// KWAZO'S BUSINESS TERMS, ACCEPTED FOR A BUSINESS (ROADMAP Stage 4 item 15c), as business software asks for them: a tick
// at sign-up, each document's name a link to read it; and when a version changes, the email (15d) and a line above the
// console's pages, never a box that opens by itself (Kd, 2026-12-04, `rulings/2026-12-04-15d.md`).
//   TermsDocument       one document to read, with Close
//   AgreeTick           "I agree to KWAZO's Business Terms and Data Processing Agreement for Iron Gym."
//   BusinessTermsLine   the console, for owners while a version waits: the line above the page, Review and accept
//   BusinessTermsPanel  Settings' own section, for owners: each document, who accepted which version and when, and
//                       the tick and Accept while a version waits

/** One document in a box over the page, from its top, with Close. */
export function TermsDocument({ which, onClose, testId = 'terms-document' }) {
  return (
    <AskSheet
      title={readerTitle(which)}
      sub={docVersionLine(which)}
      testId={testId}
      onClose={onClose}
      wide
      footer={
        <button type="button" onClick={onClose} className="c-btn c-btn-s" data-autofocus>
          Close
        </button>
      }
    >
      <div className="c-legal-doc" data-testid={`terms-text-${which}`}>
        <LegalDocumentBody which={which} newTab />
      </div>
    </AskSheet>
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

/** The one tick, never ticked for them: "I agree to KWAZO's Business Terms and Data Processing Agreement for Iron
 *  Gym." `keys` the documents, `renewed` when they are new versions of ones accepted before. */
export function AgreeTick({ keys, renewed = false, forName, checked, onChange, disabled = false }) {
  const [reading, setReading] = useState(null);
  const words = tickWords(keys.length, renewed, forName);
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
          {words.before}{' '}
          {keys.map((key, i) => (
            <span key={key}>
              {i > 0 ? ' and ' : null}
              <DocLink which={key} onOpen={setReading} />
            </span>
          ))}
          {words.after}
        </span>
      </label>
      {reading !== null ? <TermsDocument which={reading} onClose={() => setReading(null)} testId="terms-tick-read" /> : null}
    </>
  );
}

/** The two reads, the console's and Settings', share one answer per business: an Accept in Settings takes the line
 *  above the page away. */
const known = new Map();
const watchers = new Set();
function publish(gymId, terms) {
  known.set(gymId, terms);
  for (const watch of watchers) watch(gymId, terms);
}

/** The business's acceptance, read for an owner, and Accept. A read that fails is `failed`. */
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

  return { terms, failed, busy, problem, changed, done, accept, retry: () => setTries((n) => n + 1) };
}

/** Where they are accepted: Settings' own section. */
function termsPlace(org) {
  return typeof org?.slug === 'string' && org.slug !== '' ? `/console/${org.slug}/settings#${SETTINGS_SECTION.businessTerms}` : null;
}

/** The console, for the business's owners while a version waits: a line above every page, as the console's other
 *  banners, with Review and accept, which opens Settings' section. It stays until an owner accepts. Nothing for anybody
 *  else, and nothing when the read fails: Settings' own section says so. */
export function BusinessTermsLine({ org }) {
  const owner = isAnOwner(org);
  const state = useBusinessTerms(org?.id ?? null, owner);
  if (!owner) return null;
  const ask = termsAsk(state.terms, org.name, todayIn(org.timezone));
  if (ask === null) return null;
  return (
    <div className="c-banner-at">
      <div role="status" data-testid="business-terms-line" className="c-banner c-banner-info">
        <FileText aria-hidden="true" className="c-banner-ic" />
        <p className="c-banner-text c-s14 c-t1 m-0">{ask.banner}</p>
        <div className="c-banner-acts">
          <PlaceLink to={termsPlace(org)} className="c-btn c-btn-sm c-btn-s">
            Review and accept
          </PlaceLink>
        </div>
      </div>
    </div>
  );
}

/** Settings' section, for the business's owners, as business software lists its agreements: each document, its
 *  version, who accepted it and when, and Read; while a version waits, what changed, the tick and Accept. */
export function BusinessTermsPanel({ org }) {
  const state = useBusinessTerms(org.id, true);
  const [reading, setReading] = useState(null);
  const [ticked, setTicked] = useState(false);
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
          <div className="flex flex-col gap-4" data-testid="business-terms-accept">
            <p className="c-s15 c-t1 m-0">{ask.line}</p>
            <AgreeTick keys={ask.keys} renewed={ask.renewed} forName={org.name} checked={ticked} onChange={setTicked} disabled={state.busy} />
            {state.problem !== null ? (
              <p role="alert" className="c-err m-0">
                {state.problem}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void state.accept()} disabled={!ticked || state.busy} className="c-btn c-btn-p">
                {state.busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
                Accept
              </button>
              {state.changed ? (
                <button type="button" onClick={() => window.location.reload()} className="c-btn c-btn-s">
                  Reload the page
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      {reading !== null ? <TermsDocument which={reading} onClose={() => setReading(null)} testId="business-terms-read" /> : null}
    </SettingsCard>
  );
}
