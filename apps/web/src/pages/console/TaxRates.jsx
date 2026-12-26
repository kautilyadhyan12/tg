import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { registerService } from '../../api/registerApi';
import { errorCode, errorText } from '../../api/orgsApi';
import { ConfirmInline } from '../../components/console/ConsoleStates';
import ReceiptTop from './ReceiptTop';
import { Refusal } from './MemberListTags';
import { SavedNote } from './SellProducts';
import { draftKey } from './useFirstProblem';
import { refreshConsoleOrgsAfterChange } from './consoleOrgs';
import { numberRemovedWith, withNameTyped, withNumberRead, withNumberTyped, rateNumberBody, rateNumberHint, rateNumberLabel, rateNumberLine, rateNumberNote, rateNumberProblem, rateNumberShown } from './taxNumbersView';
import {
  RATE_CHANGE_NOTE,
  rateChangeNote,
  RATE_HINT,
  TOO_MANY_RATES,
  chargeChoices,
  chargedWords,
  draftFromRate,
  emptyRateDraft,
  rateBody,
  rateLabel,
  rateLeavesOut,
  rateProblems,
  rateRemoveBlock,
  rateUses,
  taxLine,
  taxModes,
  taxNameHint,
} from './sellView';
import { TAX_NUMBER_MAX, TAX_RATES_MAX } from '@app/shared';

// TAXES (spec Part 3 §14.3 and §14.9; ROADMAP 18b-iii, 30a-i): ONE box, the same on Sell and on Memberships and nowhere
// else (Kd, 2026-12-26), since products and memberships both charge them. First what is at the top of every receipt (the
// business's own tax number and its licence numbers, `ReceiptTop`), then the taxes it charges, then whether its prices
// hold the tax. Changed by staff who may change prices; everybody else reads it.
// `addAsk` is a number a button elsewhere raises to open the Add form. `use` is the page it is
// drawn on. Each rate's Choose box ticks the products and the memberships that charge it, the
// same box on both pages (Kd's click-through of 30a-i: a rate ticked for the products alone read
// as if the memberships charged it). A rate just added opens that box by itself (his earlier one:
// a rate added and charged on nothing read as if it were done).
//
// A TAX AND ITS NUMBER ARE ONE THING (30a-i; Kd, 2026-12-26): each row shows the number receipts print for it, and the
// form that asks a tax's name and rate asks its number. A tax that shares the business's own number shows that one.

const LINE = { borderTop: '1px solid var(--line)' };
const BAD = { color: 'var(--bad)' };

/** `nested`: drawn inside another form, so it is a group, not a form of its own, and Enter
 *  saves the rate rather than the form around it. `country`: the gym's, whose own tax the
 *  name box suggests (18b-iv). `tax`: its rates and numbers; the number is asked of whoever may change it.
 *  `onNumber`: the form was opened to type the number, so the cursor is there. */
function RateForm({ draft, setDraft, busy, error, onSave, onCancel, tax, nested = false, onNumber = false, country = null }) {
  const problems = draft.pressed ? rateProblems(draft, country) : {};
  const numberProblem = rateNumberProblem(tax, country, draft);
  const id = useId();
  const numberRef = useRef(null);
  useEffect(() => {
    if (onNumber) numberRef.current?.focus();
  }, [onNumber]);
  const set = (patch) => setDraft((was) => ({ ...was, ...patch }));
  const Box = nested ? 'div' : 'form';
  const how = nested
    ? {
        role: 'group',
        onKeyDown: (e) => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            onSave();
          }
        },
      }
    : {
        onSubmit: (e) => {
          e.preventDefault();
          onSave();
        },
      };
  return (
    <Box className="c-item gap-4" style={{ background: 'var(--raise)' }} aria-label={draft.id === null ? 'Add a tax' : 'Change tax'} {...how}>
      <div className="c-field">
        <label className="c-label" htmlFor={`${id}-name`}>
          Tax name
        </label>
        <input id={`${id}-name`} className="c-input" style={{ maxWidth: 280 }} value={draft.name} maxLength={60} disabled={busy} onChange={(e) => setDraft((was) => withNameTyped(tax, country, was, e.target.value))} placeholder={taxNameHint(country)} />
        {problems.name ? <p className="c-s14 m-0" style={BAD}>{problems.name}</p> : null}
      </div>
      <div className="c-field">
        <label className="c-label" htmlFor={`${id}-rate`}>
          Rate (%)
        </label>
        <input id={`${id}-rate`} className="c-input" style={{ maxWidth: 160 }} inputMode="decimal" value={draft.rate} disabled={busy} onChange={(e) => set({ rate: e.target.value })} />
        {problems.rate ? <p className="c-s14 m-0" style={BAD}>{problems.rate}</p> : null}
      </div>
      {tax.canNumber ? (
        <div className="c-field">
          <label className="c-label" htmlFor={`${id}-number`}>
            {rateNumberLabel(country, draft)}
          </label>
          <input id={`${id}-number`} ref={numberRef} className="c-input" style={{ maxWidth: 280 }} value={rateNumberShown(tax, country, draft)} maxLength={TAX_NUMBER_MAX} disabled={busy} autoComplete="off" spellCheck={false} aria-describedby={`${id}-number-hint`} onChange={(e) => setDraft((was) => withNumberTyped(tax, country, was, e.target.value))} />
          <p id={`${id}-number-hint`} className="c-hint m-0">{rateNumberHint(tax, country, draft)}</p>
          {numberProblem !== null ? <p className="c-s14 m-0" style={BAD} role="alert">{numberProblem}</p> : null}
        </div>
      ) : null}
      <p className="c-hint m-0">{draft.id === null ? RATE_HINT : rateChangeNote(tax.rates.find((r) => r.id === draft.id))}</p>
      <div className="flex flex-wrap gap-2">
        <button type={nested ? 'button' : 'submit'} className="c-btn c-btn-p c-btn-lg" disabled={busy} onClick={nested ? onSave : undefined}>
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {busy ? 'Saving…' : draft.id === null ? 'Add tax' : 'Save tax'}
        </button>
        <button type="button" className="c-btn c-btn-s c-btn-lg" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error !== null ? <Refusal>{error}</Refusal> : null}
    </Box>
  );
}

/** A tax rate added from inside another form (a product's, a membership type's): the box
 *  opens where Add a tax rate was pressed, and the new rate is picked there at once.
 *  `tax`: the gym's rates and numbers, and whether this person may change a number. `onPage` takes the
 *  Sell page the server answers with; `onAdded` the new rate. */
/** `onTyped(true)` once something is typed in it, `onTyped(false)` while it is empty. */
export function NewRateInline({ gymId, tax, country = null, onPage = null, onAdded, onCancel, onTyped = null }) {
  const [draft, setDraft] = useState(emptyRateDraft);
  const typed = draftKey(draft) !== draftKey(emptyRateDraft());
  useEffect(() => {
    if (onTyped !== null) onTyped(typed);
  }, [typed, onTyped]);
  const [state, setState] = useState({ busy: false, error: null });
  const save = async () => {
    if (Object.keys(rateProblems(draft, country)).length > 0 || rateNumberProblem(tax, country, draft) !== null) {
      setDraft((was) => ({ ...was, pressed: (was.pressed || 0) + 1 }));
      return;
    }
    const body = rateNumberBody(tax, country, draft, rateBody(draft));
    setState({ busy: true, error: null });
    try {
      const page = await registerService.addTaxRate(gymId, body);
      const made = page.tax.rates.find((r) => r.name.toLowerCase() === body.name.toLowerCase());
      if (onPage !== null) onPage(page);
      // The console's one read of the business holds its numbers too.
      refreshConsoleOrgsAfterChange();
      setState({ busy: false, error: null });
      if (made !== undefined) onAdded(made);
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't add that tax. Try again.") });
      // Its number was changed on another page meanwhile: the form shows the newest.
      if (errorCode(err) === 'tax_moved_on') {
        registerService.get(gymId).then((now) => {
          if (onPage !== null) onPage(now);
          setDraft((was) => withNumberRead(now.tax, country, was));
        }, () => undefined);
      }
    }
  };
  return <RateForm nested tax={tax} country={country} draft={draft} setDraft={setDraft} busy={state.busy} error={state.error} onSave={() => void save()} onCancel={onCancel} />;
}

const CHARGE_GROUPS = [
  { use: 'products', title: 'Products', none: 'You have no products yet. Add them on the Sell page.', note: null },
  {
    use: 'memberships',
    title: 'Memberships',
    none: 'You have no membership types yet. Add them on the Memberships page.',
    note: 'Members who already hold a membership keep the tax it was sold with. New memberships charge what you tick here.',
  },
];

/** Tick what charges one rate: the gym's products and its membership types, in one box. */
function ChargeBox({ gymId, page, rate, onPage, onDone, onCancel }) {
  const groups = CHARGE_GROUPS.map((g) => ({ ...g, choices: chargeChoices(page, rate, g.use) }));
  const choices = groups.flatMap((g) => g.choices);
  const [ticked, setTicked] = useState(() => new Set(choices.filter((c) => c.on).map((c) => c.id)));
  const [state, setState] = useState({ busy: false, error: null });
  const changedTicks = choices.some((c) => c.on !== ticked.has(c.id));
  const toggle = (id) =>
    setTicked((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const save = async () => {
    setState({ busy: true, error: null });
    try {
      // Each group is sent whole, and only where a tick in it changed: pressed again after a failure, the half that
      // was saved is not sent twice.
      for (const g of groups) {
        if (!g.choices.some((c) => c.on !== ticked.has(c.id))) continue;
        onPage(await registerService.chargeTaxRate(gymId, rate.id, { use: g.use, ids: g.choices.filter((c) => ticked.has(c.id)).map((c) => c.id) }));
      }
      onDone(chargedWords(rate, choices.filter((c) => ticked.has(c.id)).map((c) => c.name)));
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't save that. Try again.") });
    }
  };
  return (
    <div className="c-item gap-3" style={{ background: 'var(--raise)', paddingBottom: 0 }} role="group" aria-label={`What charges ${rateLabel(rate)}`}>
      <p className="c-s15 c-w6 c-t1 m-0">{`What do you charge ${rateLabel(rate)} on?`}</p>
      {groups.map((g) => (
        <div key={g.use} role="group" aria-label={g.title} className="flex flex-col">
          <p className="c-label m-0">{g.title}</p>
          {g.choices.length === 0 ? (
            <p className="c-s14 c-t2 m-0 py-2">{g.none}</p>
          ) : (
            <ul className="list-none m-0 p-0 flex flex-col">
              {g.choices.map((c) => (
                <li key={c.id}>
                  <label className="flex items-start gap-3 c-s15 c-t1 py-2" style={{ minHeight: 44 }}>
                    <input type="checkbox" className="mt-1" checked={ticked.has(c.id)} disabled={state.busy} onChange={() => toggle(c.id)} />
                    <span className="flex flex-col">
                      {c.name}
                      {c.note !== null ? <span className="c-hint">{c.note}</span> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {g.note !== null && g.choices.length > 0 ? <p className="c-hint m-0">{g.note}</p> : null}
        </div>
      ))}
      {/* A long list keeps Save and Cancel on screen at its foot. */}
      <div className="c-box-foot" style={{ background: 'var(--raise)' }}>
        <button type="button" className="c-btn c-btn-p c-btn-lg" disabled={state.busy || choices.length === 0} onClick={() => void save()}>
          {state.busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {state.busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="c-btn c-btn-s c-btn-lg" disabled={state.busy} onClick={onCancel}>
          Cancel
        </button>
        {changedTicks ? (
          <span className="c-s14 c-t2" role="status">
            Not saved yet.
          </span>
        ) : null}
        {state.error !== null ? (
          <div className="w-full">
            <Refusal>{state.error}</Refusal>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TaxMode({ gymId, page, locked, onPage }) {
  const was = page.tax.included ? 'included' : 'added';
  const [mode, setMode] = useState(was);
  const [state, setState] = useState({ saving: false, error: null, saved: false });
  const group = useId();
  const changed = mode !== was;
  const save = async () => {
    setState({ saving: true, error: null, saved: false });
    try {
      const now = await registerService.saveTaxMode(gymId, { included: mode === 'included' });
      setState({ saving: false, error: null, saved: true });
      onPage(now);
    } catch (err) {
      setState({ saving: false, error: errorText(err, "We couldn't save that. Try again."), saved: false });
    }
  };
  return (
    <div className="flex flex-col gap-3 pt-4" style={LINE}>
      <fieldset className="flex flex-col gap-3" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="c-h3" style={{ marginBottom: 12 }}>How the tax is charged</legend>
        <div className="c-choices">
        {taxModes(page.currency, page.tax.rates[0] ?? null).map((m) => (
          <label key={m.value} className={`c-choice c-s15${mode === m.value ? ' c-choice-on' : ''}`}>
            <input
              type="radio"
              className="mt-1"
              name={group}
              value={m.value}
              checked={mode === m.value}
              disabled={locked || state.saving}
              onChange={() => {
                setMode(m.value);
                setState({ saving: false, error: null, saved: false });
              }}
            />
            <span className="flex flex-col gap-1">
              <span className="c-w6">{m.label}</span>
              <span className="c-s14 c-t2">{m.hint}</span>
            </span>
          </label>
        ))}
        </div>
      </fieldset>
      {/* While a choice waits for Save, Save stays on screen. */}
      <div className={changed ? 'c-box-foot' : 'flex flex-wrap items-center gap-3'}>
        <button type="button" className="c-btn c-btn-p c-btn-lg" disabled={locked || !changed || state.saving} onClick={() => void save()}>
          {state.saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {state.saving ? 'Saving…' : 'Save'}
        </button>
        <p className="c-s14 c-t2 m-0" role="status">
          {state.saved && !changed ? 'Saved. New sales and new memberships use this. Members who already hold a membership keep how it was sold.' : changed ? 'Not saved yet.' : 'Nothing changed yet.'}
        </p>
        {state.error !== null ? (
          <div className="w-full">
            <Refusal>{state.error}</Refusal>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function TaxRates({ gymId, org = null, country = null, page, locked, lockedNote = null, addAsk = 0, onPage }) {
  const canManage = page.canManage;
  const rates = page.tax.rates;
  const full = rates.length >= TAX_RATES_MAX;
  const [draft, setDraft] = useState(null);
  // Counts this page's own saves of a tax: the part above then knows the numbers it holds are its own page's newest.
  const [savedHere, setSavedHere] = useState(0);
  const [state, setState] = useState({ busy: false, error: null, done: null });
  const [asking, setAsking] = useState(null);
  const [choosing, setChoosing] = useState(null);
  // The rate the last sentence said is about: it is said under that rate, where its box was.
  const [noteAt, setNoteAt] = useState(null);
  // A rate somebody else removed while its Edit was open: the form goes with it, so nothing stays greyed out.
  if (draft !== null && draft.id !== null && !state.busy && !rates.some((r) => r.id === draft.id)) setDraft(null);
  // A rate the list no longer has is spoken of at the top.
  const noteHere = noteAt !== null && rates.some((r) => r.id === noteAt) ? noteAt : null;

  // A button elsewhere on the page asked for the Add form: open it once for each ask.
  const [asked, setAsked] = useState(0);
  if (addAsk !== asked) {
    setAsked(addAsk);
    if (draft === null && canManage && !locked && !full) setDraft(emptyRateDraft());
  }

  const clear = () => {
    setNoteAt(null);
    setState({ busy: false, error: null, done: null });
  };
  // `at`: the rate a refusal is said under; `doneAt`: where it is said once done (null: the top).
  const run = async (work, done, at = null, doneAt = at) => {
    setNoteAt(at);
    setState({ busy: true, error: null, done: null });
    try {
      const now = await work();
      onPage(now);
      setSavedHere((n) => n + 1);
      refreshConsoleOrgsAfterChange();
      setNoteAt(doneAt);
      setState({ busy: false, error: null, done: typeof done === 'function' ? done(now) : done });
      return true;
    } catch (err) {
      setState({ busy: false, error: errorText(err, "We couldn't save that. Try again."), done: null });
      const moved = errorCode(err) === 'tax_moved_on';
      registerService.get(gymId).then((now) => {
        onPage(now);
        // Its number was changed on another page: the form starts again from the newest, and what was typed stays.
        if (moved) setDraft((was) => withNumberRead(now.tax, country, was));
      }, () => undefined);
      return false;
    }
  };
  const save = async () => {
    if (draft === null) return;
    if (Object.keys(rateProblems(draft, country)).length > 0 || rateNumberProblem(page.tax, country, draft) !== null) {
      setDraft((was) => ({ ...was, pressed: true }));
      return;
    }
    const body = rateNumberBody(page.tax, country, draft, rateBody(draft));
    const label = rateLabel(body);
    if (draft.id === null) {
      // A new rate charges nothing yet: its Choose box opens under it straight away.
      setState({ busy: true, error: null, done: null });
      try {
        const now = await registerService.addTaxRate(gymId, body);
        onPage(now);
        setSavedHere((n) => n + 1);
        refreshConsoleOrgsAfterChange();
        const made = now.tax.rates.find((r) => r.name.toLowerCase() === body.name.toLowerCase());
        setState({ busy: false, error: null, done: `${label} added. Now tick what charges it.` });
        setDraft(null);
        setNoteAt(made === undefined ? null : made.id);
        if (made !== undefined) setChoosing(made.id);
      } catch (err) {
        setState({ busy: false, error: errorText(err, "We couldn't save that. Try again."), done: null });
        if (errorCode(err) === 'tax_moved_on') {
          registerService.get(gymId).then((now) => {
            onPage(now);
            setDraft((was) => withNumberRead(now.tax, country, was));
          }, () => undefined);
        }
      }
      return;
    }
    const was = rates.find((r) => r.id === draft.id);
    // Only its number was changed: what is said is about receipts, never about a new rate.
    const onlyNumber = was !== undefined && was.name === body.name && was.pcm === body.pcm;
    const before = was === undefined ? null : rateNumberLine(page.tax, country, was);
    const said = (now) => rateNumberNote(before, rateNumberLine(now.tax, country, { id: draft.id, name: body.name }));
    const ok = await run(() => registerService.changeTaxRate(gymId, draft.id, body), onlyNumber ? said : `${label} saved. ${RATE_CHANGE_NOTE}`, draft.id);
    if (ok) setDraft(null);
  };
  const cancel = () => {
    setDraft(null);
    clear();
  };

  // Opens a tax's form: `onNumber` puts the cursor in its number.
  const edit = (rate, onNumber = false) => {
    setDraft({ ...draftFromRate(rate), onNumber });
    setAsking(null);
    setChoosing(null);
    clear();
  };

  return (
    <section className="c-card c-touch-44 p-4 md:p-6 flex flex-col gap-4" aria-label="Taxes" id="tax">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="c-h2">Taxes</h2>
          <p className="c-s14 c-t2 m-0">The taxes your business charges. Sell and Memberships share this one list.</p>
        </div>
      </div>
      {canManage && locked && lockedNote !== null ? <p className="c-s14 c-t2 m-0">{lockedNote}</p> : null}

      <ReceiptTop savedHere={savedHere} gymId={gymId} org={org} country={country} page={page} locked={locked || draft !== null || state.busy} onPage={onPage} />

      <div className="flex flex-col gap-2" role="group" aria-label="Taxes you charge">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="c-grp-t m-0">Taxes you charge</h3>
        {canManage ? (
          <button type="button" className="c-btn c-btn-p" disabled={locked || full || state.busy || draft !== null} onClick={() => { setDraft(emptyRateDraft()); setAsking(null); clear(); }}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add a tax
          </button>
        ) : null}
      </div>
      {canManage && full ? <p className="c-s14 c-t2 m-0">{TOO_MANY_RATES}</p> : null}
      {rates.length > 0 || draft === null ? <p className="c-s14 c-t2 m-0">{taxLine(page.tax)}</p> : null}
      {draft !== null && draft.id === null ? <RateForm tax={page.tax} country={country} draft={draft} setDraft={setDraft} busy={state.busy} error={state.error} onSave={() => void save()} onCancel={cancel} /> : null}
      {state.done !== null && noteHere === null ? <SavedNote>{state.done}</SavedNote> : null}
      {state.error !== null && draft === null && noteHere === null ? <Refusal>{state.error}</Refusal> : null}

      {rates.length > 0 ? (
        <ul className="c-items">
          {rates.map((rate) => {
            const block = rateRemoveBlock(rate);
            const number = rateNumberLine(page.tax, country, rate);
            const goes = numberRemovedWith(page.tax, country, rate);
            const mayNumber = canManage && page.tax.canNumber;
            return (
              <li key={rate.id} className="c-item" data-testid="tax-rate-row">
                {draft !== null && draft.id === rate.id ? (
                  <RateForm tax={page.tax} onNumber={draft.onNumber === true} country={country} draft={draft} setDraft={setDraft} busy={state.busy} error={state.error} onSave={() => void save()} onCancel={cancel} />
                ) : (
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div className="flex flex-col min-w-0">
                      <p className="c-s15 c-w6 c-t1 m-0">{rateLabel(rate)}</p>
                      <p className="c-s14 c-t1 m-0 flex flex-wrap items-center gap-2" style={{ overflowWrap: 'anywhere' }} data-testid="tax-rate-number">
                        {number ?? 'No tax number on your receipts.'}
                        {number === null && mayNumber ? (
                          <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || draft !== null} onClick={() => edit(rate, true)} aria-label={`Add the tax number of ${rate.name}`}>
                            Add tax number
                          </button>
                        ) : null}
                      </p>
                      <p className="c-s14 c-t2 m-0">{[rateUses(rate), rateLeavesOut(rate)].filter((words) => words !== null).join(' ')}</p>
                    </div>
                    {canManage ? (
                      <div className="flex flex-wrap gap-2 flex-shrink-0">
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || draft !== null} onClick={() => { setChoosing(rate.id); setAsking(null); clear(); }} aria-label={`Choose what's taxed with ${rate.name}`}>
                          Choose what&apos;s taxed
                        </button>
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || draft !== null} onClick={() => edit(rate)} aria-label={`Edit ${rate.name}`}>
                          Edit
                        </button>
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || draft !== null} onClick={() => { setAsking(rate.id); setChoosing(null); clear(); }} aria-label={`Remove ${rate.name}`}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
                {state.done !== null && noteHere === rate.id ? <SavedNote>{state.done}</SavedNote> : null}
                {state.error !== null && draft === null && noteHere === rate.id ? <Refusal>{state.error}</Refusal> : null}
                {choosing === rate.id && canManage && !locked ? (
                  <ChargeBox
                    gymId={gymId}
                    page={page}
                    rate={rate}
                    onPage={onPage}
                    onDone={(words) => {
                      setChoosing(null);
                      setNoteAt(rate.id);
                      setState({ busy: false, error: null, done: words });
                    }}
                    onCancel={() => setChoosing(null)}
                  />
                ) : null}
                {asking === rate.id ? (
                  block !== null ? (
                    <div className="flex flex-col gap-2">
                      <Refusal>{block}</Refusal>
                      <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={() => setAsking(null)}>
                        OK
                      </button>
                    </div>
                  ) : (
                    <ConfirmInline
                      newLook
                      question={`Remove ${rate.name}? Nothing charges it now. Sales and bills already made keep it.${goes === null ? '' : ` ${goes} comes off new receipts too.`}`}
                      confirmLabel="Remove"
                      busy={state.busy}
                      onConfirm={() => {
                        setAsking(null);
                        void run(() => registerService.removeTaxRate(gymId, rate.id), `${rate.name} removed.`, rate.id, null);
                      }}
                      onCancel={() => setAsking(null)}
                    />
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      </div>

      {canManage ? <TaxMode gymId={gymId} page={page} locked={locked} onPage={onPage} /> : null}
    </section>
  );
}
