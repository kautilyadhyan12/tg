import { useId, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { REGISTERED_NAME_MAX, TAX_NUMBER_LABEL_MAX, TAX_NUMBER_MAX, taxNumberLabel } from '@app/shared';
import { registerService } from '../../api/registerApi';
import { errorCode, errorText, orgService } from '../../api/orgsApi';
import { ConfirmInline } from '../../components/console/ConsoleStates';
import { Refusal } from './MemberListTags';
import { SavedNote } from './SellProducts';
import { refreshConsoleOrgsAfterChange } from './consoleOrgs';
import {
  COMPOSITION_TICK,
  COMPOSITION_TICK_HINT,
  GST_REGISTRATION_TITLE,
  LICENCES_FULL,
  LICENCE_ABOUT,
  NUMBERS_NOT_YOURS,
  NUMBER_CHANGED_ELSEWHERE,
  NUMBER_SAVED,
  RECEIPTS_FROM_NOW,
  REGISTERED_NAME_HINT,
  asksGstRegistration,
  canAddLicence,
  gstAnswerOf,
  gstRegistrationChoices,
  gstRegistrationOf,
  gstRegistrationStart,
  gstRegistrationLine,
  heldDetails,
  withGstRegistration,
  isLicenceNumber,
  licencePatch,
  noTaxNumbers,
  numberRemovedNote,
  ownSavedNote,
  ownNumberHint,
  ownNumberLine,
  ownNumberMissing,
  ownNumberPatch,
} from './taxNumbersView';

// AT THE TOP OF EVERY RECEIPT (30a-i; Kd, 2026-12-26): the first part of the Taxes box on Sell and on Memberships. The
// business's own tax number with its registered name, typed once and shown by every tax that shares it; then its licence
// numbers, each said to be no tax. Each is saved by itself, by whoever may change the business's details; everybody else
// reads them. With the taxes' rows under it, the box shows every number a receipt does.

const keyOf = (n) => `${n.kind}:${n.label ?? ''}:${n.value}`;
const ROW = 'flex flex-col gap-2 md:flex-row md:items-center md:justify-between';

function Buttons({ busy, same = false, save = 'Save', onCancel }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="c-btn c-btn-p c-btn-lg" disabled={busy || same}>
        {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        {busy ? 'Saving…' : save}
      </button>
      <button type="button" className="c-btn c-btn-s c-btn-lg" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

/** The business's own number and its registered name. Emptying a number it has asks first. */
function OwnForm({ own, registeredName, gstRegistration, country, busy, error, fresh, onSave, onCancel }) {
  const id = useId();
  const [number, setNumber] = useState(own.value ?? '');
  const [name, setName] = useState(registeredName ?? '');
  // India (30a-ii): whether the business is registered for GST, answered once; its papers are named by it. A business
  // that already has its GSTIN starts on Yes.
  const asksPick = asksGstRegistration(country);
  const [pick, setPick] = useState(gstRegistrationStart(gstRegistration ?? null, own.value));
  const answer = gstAnswerOf(pick);
  const noNumber = asksPick && answer !== 'yes';
  // After a save refused because another page changed these, a box this person has not typed in takes the newest, so
  // pressing Save again never takes off what they did not touch.
  const [from, setFrom] = useState({ fresh, number: own.value ?? '', name: registeredName ?? '', pick: gstRegistrationStart(gstRegistration ?? null, own.value) });
  if (from.fresh !== fresh) {
    const next = { fresh, number: own.value ?? '', name: registeredName ?? '', pick: gstRegistrationStart(gstRegistration ?? null, own.value) };
    if (number.trim() === from.number) setNumber(next.number);
    if (name.trim() === from.name) setName(next.name);
    if (pick === from.pick) setPick(next.pick);
    setFrom(next);
  }
  const [asking, setAsking] = useState(false);
  const typedNumber = noNumber ? '' : number;
  const same = typedNumber.trim() === (own.value ?? '') && name.trim() === (registeredName ?? '') && (!asksPick || pick === (gstRegistration ?? null));
  const takesOff = own.value !== null && typedNumber.trim() === '';
  const typed = { number: typedNumber, registeredName: name, ...(asksPick ? { gstRegistration: pick } : {}) };
  return (
    <form
      className="flex flex-col gap-3"
      aria-label={own.name === null ? 'Registered name' : `${own.name} and registered name`}
      onSubmit={(e) => {
        e.preventDefault();
        if (same || busy) return;
        if (takesOff && !asking) setAsking(true);
        else onSave(typed);
      }}
    >
      {asksPick ? (
        <fieldset className="flex flex-col gap-2 m-0 p-0 border-0" disabled={busy}>
          <legend className="c-label p-0">{GST_REGISTRATION_TITLE}</legend>
          <div className="c-choices">
            {gstRegistrationChoices().map((choice) => (
              <label key={choice.value} className={`c-choice${answer === choice.value ? ' c-choice-on' : ''}`}>
                <input type="radio" name={`${id}-pick`} value={choice.value} checked={answer === choice.value} onChange={() => { setPick(gstRegistrationOf(choice.value, pick === 'composition')); setAsking(false); }} />
                <span className="flex flex-col min-w-0">
                  <span className="c-s15 c-w6 c-t1">{choice.name}</span>
                  <span className="c-s14 c-t2">{choice.line}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {own.name !== null && !noNumber ? (
        <div className="c-field">
          <label className="c-label" htmlFor={`${id}-number`}>
            {own.name}
          </label>
          <input id={`${id}-number`} className="c-input" style={{ maxWidth: 280 }} value={number} maxLength={TAX_NUMBER_MAX} disabled={busy} autoComplete="off" spellCheck={false} aria-describedby={`${id}-number-hint`} onChange={(e) => { setNumber(e.target.value); setAsking(false); }} />
          <p id={`${id}-number-hint`} className="c-hint m-0">{ownNumberHint(country)}</p>
        </div>
      ) : null}
      {asksPick && answer === 'yes' ? (
        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-3 min-h-11 c-s15 c-t1">
            <input type="checkbox" className="w-[18px] h-[18px] mt-0.5 flex-shrink-0" style={{ accentColor: 'var(--accent)' }} checked={pick === 'composition'} disabled={busy} aria-describedby={`${id}-composition-hint`} onChange={(e) => setPick(gstRegistrationOf('yes', e.target.checked))} />
            <span>{COMPOSITION_TICK}</span>
          </label>
          <p id={`${id}-composition-hint`} className="c-hint m-0">{COMPOSITION_TICK_HINT}</p>
        </div>
      ) : null}
      <div className="c-field">
        <label className="c-label" htmlFor={`${id}-name`}>
          Registered name
        </label>
        <input id={`${id}-name`} className="c-input" style={{ maxWidth: 420 }} value={name} maxLength={REGISTERED_NAME_MAX} disabled={busy} aria-describedby={`${id}-name-hint`} onChange={(e) => setName(e.target.value)} />
        <p id={`${id}-name-hint`} className="c-hint m-0">{REGISTERED_NAME_HINT}</p>
      </div>
      <p className="c-hint m-0">{RECEIPTS_FROM_NOW}</p>
      {error !== null ? <Refusal>{error}</Refusal> : null}
      {asking ? (
        <ConfirmInline
          newLook
          question={`Remove ${own.name} ${own.value} from your receipts? Every tax that shows it will show no number. Receipts you've already given keep it.`}
          confirmLabel="Remove"
          busy={busy}
          onConfirm={() => onSave(typed)}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <Buttons busy={busy} same={same} onCancel={onCancel} />
      )}
    </form>
  );
}

/** A licence number: its name on the receipt and the number. `number` null adds one. */
function LicenceForm({ number, busy, error, onSave, onCancel }) {
  const id = useId();
  const adding = number === null;
  const named = adding || isLicenceNumber(number);
  const [label, setLabel] = useState(number?.label ?? '');
  const [value, setValue] = useState(number?.value ?? '');
  const same = !adding && value.trim() === number.value && (!named || label.trim() === number.label);
  return (
    <form
      className="flex flex-col gap-3"
      aria-label={adding ? 'Add a licence number' : `Change ${taxNumberLabel(number)}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!same && !busy) onSave(named ? { label, value } : { value });
      }}
    >
      {adding ? <p className="c-s15 c-w6 c-t1 m-0">Add a licence number</p> : null}
      {named ? <p className="c-s14 c-t1 m-0">{LICENCE_ABOUT}</p> : null}
      {named ? (
        <div className="c-field">
          <label className="c-label" htmlFor={`${id}-label`}>
            Name on the receipt
          </label>
          <input id={`${id}-label`} className="c-input" style={{ maxWidth: 280 }} value={label} maxLength={TAX_NUMBER_LABEL_MAX} disabled={busy} placeholder="Business license" onChange={(e) => setLabel(e.target.value)} />
        </div>
      ) : null}
      <div className="c-field">
        <label className="c-label" htmlFor={`${id}-value`}>
          {named ? 'Number' : taxNumberLabel(number)}
        </label>
        <input id={`${id}-value`} className="c-input" style={{ maxWidth: 280 }} value={value} maxLength={TAX_NUMBER_MAX} disabled={busy} autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} />
      </div>
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <Buttons busy={busy} same={same} save={adding ? 'Add licence number' : 'Save'} onCancel={onCancel} />
    </form>
  );
}

/** `org`: the business as the console holds it; its `taxDetails` is sent only to whoever may change them. `locked`: the
 *  page is read only, or a tax's own form is open. */
export default function ReceiptTop({ gymId, org, country, page, locked, onPage, savedHere = 0 }) {
  const [opened, setOpen] = useState(null);
  const [state, setState] = useState({ busy: false, error: null, done: null, at: null });
  // What the last save here answered, until the console has read the business again.
  const [saved, setSaved] = useState(null);
  const known = org?.taxDetails ?? null;
  const held = heldDetails(page.tax, saved !== null && saved.over === known ? saved.now : withGstRegistration(known, org?.gstRegistration));
  // Whoever may change the business's details may change these, with or without the taxes themselves.
  const may = page.tax.canNumber && held !== null;
  const own = ownNumberLine(page.tax, country);
  const missing = ownNumberMissing(country);
  const list = noTaxNumbers(page.tax, country);
  const registeredName = held?.registeredName ?? null;
  const gst = gstRegistrationLine(held, country, page.tax.rates, org?.gstRegistration ?? null);
  // The line somebody had open was changed or removed on another page: its form is closed and the list says so, never
  // a box that shows no form and lets nothing be pressed.
  const lost = opened?.key !== undefined && !list.some((n) => keyOf(n) === opened.key);
  const open = lost ? null : opened;
  const off = locked || state.busy || open !== null;

  // What a form is judged against is what the page held when it OPENED: the page reads again whenever the window is
  // come back to, and what it holds at Save would be the newest compared with itself. After a refusal it is the newest.
  const base = open?.held ?? held;
  // A tax saved lower on this same page changed the numbers: this page holds the newest, and an open form starts there.
  const [seenSaved, setSeenSaved] = useState(savedHere);
  if (savedHere !== seenSaved) {
    setSeenSaved(savedHere);
    if (opened !== null) setOpen({ ...opened, held });
  }
  const baseOwn = base === null ? own : ownNumberLine({ numbers: base.numbers }, country);
  const show = (what) => {
    setOpen(what === null ? null : { ...what, held });
    setState({ busy: false, error: null, done: null, at: null });
  };
  const save = async (patch, done, at) => {
    if (patch.problem !== null) {
      setState({ busy: false, error: patch.problem, done: null, at });
      return;
    }
    setState({ busy: true, error: null, done: null, at });
    try {
      const res = await orgService.updateOrg(gymId, { taxDetails: patch.body });
      setSaved({ over: known, now: withGstRegistration(res.data.taxDetails, res.data.gstRegistration) });
      refreshConsoleOrgsAfterChange();
      await registerService.get(gymId).then(onPage, () => undefined);
      setOpen(null);
      // A licence number changed is another line now: what happened is said under the list.
      setState({ busy: false, error: null, done, at: at === 'own' ? 'own' : 'list' });
    } catch (err) {
      // Changed on another page meanwhile: the box shows the newest, and what was typed stays in its form.
      if (errorCode(err) === 'tax_moved_on') {
        refreshConsoleOrgsAfterChange();
        // The newest of both, read here: the numbers from this page's read and the registered name from the business's.
        const [now, mine] = await Promise.all([registerService.get(gymId).catch(() => null), orgService.getMine().catch(() => null)]);
        if (now !== null) onPage(now);
        const theirs = mine?.data?.orgs?.find((o) => o.id === gymId) ?? null;
        const details = withGstRegistration(theirs?.taxDetails ?? null, theirs?.gstRegistration);
        const newest = now === null || details === null ? null : heldDetails(now.tax, details);
        setOpen((was) => (was === null ? was : { ...was, held: newest, fresh: (was.fresh ?? 0) + 1 }));
      }
      setState({ busy: false, error: errorText(err, "We couldn't save that. Try again."), done: null, at });
    }
  };
  const errorAt = (at) => (state.at === at ? state.error : null);
  const doneAt = (at) => (state.done !== null && state.at === at ? <SavedNote>{state.done}</SavedNote> : null);

  // Nothing to read and nothing this person may add.
  if (!may && own.value === null && list.length === 0) return null;

  return (
    <div className="flex flex-col gap-2" role="group" aria-label="Shown on every receipt">
      <h3 className="c-grp-t m-0">Shown on every receipt</h3>
      {own.name !== null || may ? (
        <div className="c-item" data-testid="own-tax-number">
          {open?.what === 'own' ? (
            <OwnForm own={baseOwn} registeredName={base?.registeredName ?? null} gstRegistration={base?.gstRegistration ?? null} fresh={open.fresh ?? 0} country={country} busy={state.busy} error={errorAt('own')} onSave={(typed) => void save(ownNumberPatch(base, country, page.tax.rates, typed), ownSavedNote(baseOwn, base?.registeredName ?? null, typed), 'own')} onCancel={() => show(null)} />
          ) : (
            <div className={ROW}>
              <div className="flex flex-col min-w-0">
                <p className="c-s15 c-w6 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>
                  {own.value !== null ? `${own.name} ${own.value}` : gst?.pick === 'not_registered' ? 'Not registered for GST' : (missing?.title ?? 'Registered name')}
                </p>
                {registeredName !== null ? <p className="c-s14 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>{`Registered name: ${registeredName}`}</p> : null}
                {gst !== null && (held !== null || gst.pick !== null) ? <p className="c-s14 c-t1 m-0" data-testid="gst-registration">{gst.pick === 'not_registered' ? 'Your receipts are plain receipts, with no GSTIN.' : gst.line}</p> : null}
                {gst?.warn != null ? <p className="c-s14 c-w6 m-0" style={{ color: 'var(--warn)' }} role="note">{gst.warn}</p> : null}
                {own.value === null && missing !== null && gst?.pick !== 'not_registered' ? <p className="c-s14 c-t2 m-0">{missing.line}</p> : null}
              </div>
              {may ? (
                <div className="flex flex-wrap gap-2 flex-shrink-0">
                  <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={off} onClick={() => show({ what: 'own' })} aria-label={(gst?.button ?? null) !== null || (own.value === null && missing !== null && gst?.pick !== 'not_registered') ? undefined : `Edit ${own.name ?? 'registered name'}`}>
                    {gst?.button ?? (own.value === null && missing !== null && gst?.pick !== 'not_registered' ? missing.button : 'Edit')}
                  </button>
                </div>
              ) : null}
            </div>
          )}
          {doneAt('own')}
        </div>
      ) : null}

      {list.length > 0 ? (
        <ul className="c-items">
          {list.map((number) => {
            const key = keyOf(number);
            const name = taxNumberLabel(number);
            const mine = open?.key === key ? open.what : null;
            return (
              <li key={key} className="c-item" data-testid="number-with-no-tax">
                {mine === 'edit' ? (
                  <LicenceForm number={number} busy={state.busy} error={errorAt(key)} onSave={(next) => void save(licencePatch(base, country, page.tax.rates, number, next), NUMBER_SAVED, key)} onCancel={() => show(null)} />
                ) : (
                  <div className={ROW}>
                    <div className="flex flex-col min-w-0">
                      <p className="c-s15 c-w6 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>{`${name} ${number.value}`}</p>
                      <p className="c-s14 c-t2 m-0">{isLicenceNumber(number) ? 'A licence number. Not a tax.' : 'None of your taxes uses this number.'}</p>
                    </div>
                    {may ? (
                      <div className="flex flex-wrap gap-2 flex-shrink-0">
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={off} onClick={() => show({ key, what: 'edit' })} aria-label={`Edit ${name}`}>
                          Edit
                        </button>
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={off} onClick={() => show({ key, what: 'remove' })} aria-label={`Remove ${name}`}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
                {mine === 'remove' ? (
                  <>
                    <ConfirmInline newLook question={`Remove ${name} ${number.value}? New receipts won't show it. Receipts you've already given keep it.`} confirmLabel="Remove" busy={state.busy} onConfirm={() => void save(licencePatch(base, country, page.tax.rates, number, null), numberRemovedNote(`${name} ${number.value}`), 'list')} onCancel={() => show(null)} />
                    {errorAt('list') !== null ? <Refusal>{errorAt('list')}</Refusal> : null}
                  </>
                ) : null}
                {doneAt(key)}
              </li>
            );
          })}
        </ul>
      ) : null}
      {doneAt('list')}
      {lost ? <Refusal>{state.error ?? NUMBER_CHANGED_ELSEWHERE}</Refusal> : null}

      {!may && page.canManage ? <p className="c-s14 c-t2 m-0">{NUMBERS_NOT_YOURS}</p> : null}
      {may && open?.what === 'add' ? (
        <div className="c-item" style={{ background: 'var(--raise)' }}>
          <LicenceForm number={null} busy={state.busy} error={errorAt('list')} onSave={(next) => void save(licencePatch(base, country, page.tax.rates, null, next), `${next.label.trim()} added. New receipts show it.`, 'list')} onCancel={() => show(null)} />
        </div>
      ) : null}
      {may && open?.what !== 'add' ? (
        <div className="flex flex-col gap-1">
          <button type="button" className="c-btn c-btn-s self-start" disabled={off || !canAddLicence(page.tax)} onClick={() => show({ what: 'add' })}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add a licence number
          </button>
          {canAddLicence(page.tax) ? null : <p className="c-s14 c-t2 m-0">{LICENCES_FULL}</p>}
        </div>
      ) : null}
    </div>
  );
}
