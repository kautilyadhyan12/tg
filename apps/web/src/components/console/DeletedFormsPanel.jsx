import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { DELETED_FORMS_SEARCH_MAX } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import { agreementSignedBy } from '../../pages/console/agreementView';
import {
  deletedFormDeskLine,
  deletedFormKeptLine,
  deletedFormPerson,
  deletedFormSignedLine,
  deletedFormWhat,
  deletedFormsAbout,
  deletedFormsEmptyLine,
  deletedFormsNotOwner,
  deletedFormsShownLine,
  deletedFormsSummary,
  DELETED_FORMS_NOT_OWNER_LINE,
  signedFormsKept,
} from '../../pages/console/deletedFormsView';
import { noteDay } from '../../pages/console/memberListPeople';
import { useCameBack } from '../../pages/console/useCameBack';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// SIGNED FORMS OF DELETED MEMBERS (ROADMAP 18u-iii; rulings/2026-10-23-18u-i.md; the third look,
// V11-e; board `SettingsDeletedForms`). The desk waivers and membership agreements of people
// deleted for good, kept six years as the business's proof, for the gym's own owner alone, as the
// server gates it; anybody else who manages Settings reads who can. Nothing here changes or
// removes a form: the nightly purge ends each one. The list comes 50 at a time; it scrolls in its
// own box, never taller than the window, and says how many of how many are shown.

function Facts({ facts }) {
  return (
    <dl className="c-setpay-facts">
      {facts.map((fact) => (
        <div key={fact.label} className="c-setpay-fact">
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SignedForm({ gymId, form, when, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    orgService
      .getDeletedForm(gymId, form.kind, form.id)
      .then((res) => {
        if (live) setData(res.data);
      })
      .catch((err) => {
        if (live) setError(errorText(err, "We couldn't open this form."));
      });
    return () => {
      live = false;
    };
  }, [gymId, form.kind, form.id]);

  const desk = data === null ? null : deskLineOf(data);
  return (
    <div role="group" aria-label={`${deletedFormWhat(form)} signed for ${deletedFormPerson(form)}`} className="c-setdf-open">
      {error !== null ? (
        <ConsoleFailed message={error} newLook />
      ) : data === null ? (
        <ConsoleLoading label="Opening the form…" newLook />
      ) : (
        <>
          <div className="c-stack-xs">
            <p className="c-s15 c-w6 c-t1">{agreementSignedBy(data.signed, when)}</p>
            {desk !== null ? <p className="c-s14 c-t1">{desk}</p> : null}
          </div>
          {data.kind === 'agreement' ? <Facts facts={data.signed.facts} /> : null}
          <div
            role="region"
            aria-label={data.kind === 'waiver' ? `${data.gymName}'s waiver, as signed` : `${data.gymName}'s terms, as signed`}
            tabIndex={0}
            className="c-set-read c-setdf-terms c-s14 c-t1"
          >
            {data.signed.text}
          </div>
          <p className="c-s14 c-t2">{deletedFormKeptLine(data, when)}</p>
        </>
      )}
      <button type="button" onClick={onClose} className="c-btn c-btn-s self-start">
        Close
      </button>
    </div>
  );
}

const deskLineOf = (data) => deletedFormDeskLine({ by: data.signed.by, via: data.kind === 'agreement' ? data.signed.via : 'desk' });

export default function DeletedFormsPanel({ org, isOwner }) {
  const gymId = org.id;
  const searchId = useId();
  const [forms, setForms] = useState(null);
  const [total, setTotal] = useState(0);
  // Where Show more starts: after the last form shown; null on the last page.
  const [next, setNext] = useState(null);
  const [kept, setKept] = useState(null);
  const [typed, setTyped] = useState('');
  const [searched, setSearched] = useState('');
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  // The newest read wins: a slower answer to an older search is dropped.
  const readNumber = useRef(0);
  const [timezone, setTimezone] = useState(org.timezone);
  const when = useCallback((iso) => noteDay(iso, timezone), [timezone]);

  const read = useCallback(
    (q, after) => {
      const number = ++readNumber.current;
      return orgService
        .getDeletedForms(gymId, { q, after })
        .then((res) => {
          if (number !== readNumber.current) return;
          setTimezone(res.data.timezone);
          setForms((before) => (after === null || before === null ? res.data.forms : [...before, ...res.data.forms]));
          setTotal(res.data.total);
          setNext(res.data.next);
          setSearched(q);
          setLoadError(null);
          if (q === '') setKept(res.data.total);
        })
        .catch((err) => {
          if (number === readNumber.current) setLoadError(errorText(err, "We couldn't load the signed forms."));
        })
        .finally(() => {
          if (number === readNumber.current) setBusy(false);
        });
    },
    [gymId],
  );

  useEffect(() => {
    if (!isOwner) return undefined;
    void read('', null);
    return () => {
      readNumber.current += 1;
    };
  }, [isOwner, read]);

  useSettingsState({
    line: isOwner ? (deletedFormsSummary(kept) ?? undefined) : DELETED_FORMS_NOT_OWNER_LINE,
    attention: isOwner && loadError !== null && forms === null,
  });

  // A press says it is working at once; the first read, from the effect, shows Loading instead.
  const press = (q, after) => {
    setBusy(true);
    setLoadError(null);
    void read(q, after);
  };
  // Somebody may have deleted a member for good in another tab: read again on coming back.
  useCameBack(isOwner, () => void read(searched, null));
  const search = (event) => {
    event.preventDefault();
    setOpenId(null);
    press(typed.trim(), null);
  };
  const clear = () => {
    setTyped('');
    setOpenId(null);
    press('', null);
  };

  if (!isOwner) {
    return (
      <SettingsCard title={say('Signed forms of deleted members')}>
        <p className="c-s14 c-t1 c-setdf-pad">{deletedFormsNotOwner(org.name)}</p>
      </SettingsCard>
    );
  }

  const shown = forms === null ? null : deletedFormsShownLine(forms.length, total);
  return (
    <SettingsCard title={say('Signed forms of deleted members')} sub={kept === null || kept === 0 ? null : `${signedFormsKept(kept)}.`}>
      <div className="c-stack-s c-setdf-pad">
        <p className="c-s14 c-t1">{deletedFormsAbout(org.name)}</p>
        {forms === null && loadError !== null ? (
          <ConsoleFailed message={loadError} onRetry={() => press(searched, null)} newLook />
        ) : forms === null ? (
          <ConsoleLoading label="Loading…" newLook />
        ) : (
          <>
            {kept !== 0 || searched !== '' ? (
              <form onSubmit={search} role="search" className="c-setdf-search">
                <div className="c-field c-setdf-find">
                  <label htmlFor={searchId} className="c-label">
                    Search by name
                  </label>
                  <span className="c-setdf-box">
                    <Search aria-hidden="true" className="c-setdf-ic" />
                    <input
                      id={searchId}
                      type="search"
                      value={typed}
                      onChange={(event) => setTyped(event.target.value)}
                      maxLength={DELETED_FORMS_SEARCH_MAX}
                      placeholder={say('Name of the member or who signed')}
                      className="c-input c-input-icon"
                    />
                  </span>
                </div>
                <div className="c-flow-s">
                  <button type="submit" disabled={busy} className="c-btn c-btn-s">
                    Search
                  </button>
                  {searched !== '' ? (
                    <button type="button" onClick={clear} disabled={busy} className="c-btn c-btn-s">
                      Clear
                    </button>
                  ) : null}
                </div>
              </form>
            ) : null}

            {forms.length === 0 ? (
              <p className="c-s14 c-t2">{deletedFormsEmptyLine(searched)}</p>
            ) : (
              // Six years of deletions, 50 at a time: never taller than the window, it scrolls in its own box.
              <ul className="c-setdf-list" aria-label="Signed forms" data-testid="signed-forms">
                {forms.map((form) => {
                  const key = `${form.kind}-${form.id}`;
                  const open = openId === key;
                  return (
                    <li key={key} className="c-setdf">
                      <div className="c-setdf-h">
                        <div className="c-setdf-words">
                          <p className="c-s15 c-w6 c-t1">{deletedFormPerson(form)}</p>
                          <p className="c-s14 c-t1">
                            {deletedFormWhat(form)}. {deletedFormSignedLine(form, when)}
                          </p>
                          <p className="c-s14 c-t2">{deletedFormKeptLine(form, when)}</p>
                        </div>
                        {open ? null : (
                          <button type="button" onClick={() => setOpenId(key)} className="c-btn c-btn-s">
                            View
                          </button>
                        )}
                      </div>
                      {open ? <SignedForm gymId={gymId} form={form} when={when} onClose={() => setOpenId(null)} /> : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {loadError !== null ? <ConsoleFailed message={loadError} newLook /> : null}
            {next !== null ? (
              <div className="c-setnames-more">
                {shown !== null ? <span className="c-s14 c-t2">{shown}</span> : null}
                <button type="button" onClick={() => press(searched, next)} disabled={busy} className="c-btn c-btn-s">
                  {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                  Show more
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </SettingsCard>
  );
}
