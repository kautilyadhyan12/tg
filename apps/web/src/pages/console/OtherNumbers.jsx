import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { TAX_NUMBER_LABEL_MAX, TAX_NUMBER_MAX, taxNumberLabel } from '@app/shared';
import { registerService } from '../../api/registerApi';
import { errorCode, errorText, orgService } from '../../api/orgsApi';
import { ConfirmInline } from '../../components/console/ConsoleStates';
import { Refusal } from './MemberListTags';
import { SavedNote } from './SellProducts';
import { refreshConsoleOrgsAfterChange } from './consoleOrgs';
import { numbersWithNoTax, otherNumberPatch } from './taxNumbersView';

// THE NUMBERS ON RECEIPTS THAT NO TAX HERE USES (30a-i; Kd, 2026-12-26: "added them in settings page not showing in tax in
// membership and sell"): under the taxes on Sell and on Memberships, so that page and Settings show the same numbers.
// Changed or taken off here by whoever may, with Settings' own save and its rule.

const keyOf = (n) => `${n.kind}:${n.label ?? ''}:${n.value}`;

function NumberForm({ number, busy, error, onSave, onCancel }) {
  const id = useId();
  const named = number.kind === 'other';
  const [label, setLabel] = useState(number.label ?? '');
  const [value, setValue] = useState(number.value);
  const same = value.trim() === number.value && (!named || label.trim() === number.label);
  return (
    <form
      className="flex flex-col gap-3"
      aria-label={`Change ${taxNumberLabel(number)}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!same && !busy) onSave(named ? { label, value } : { value });
      }}
    >
      {named ? (
        <div className="c-field">
          <label className="c-label" htmlFor={`${id}-label`}>
            Name on the receipt
          </label>
          <input id={`${id}-label`} className="c-input" style={{ maxWidth: 280 }} value={label} maxLength={TAX_NUMBER_LABEL_MAX} disabled={busy} onChange={(e) => setLabel(e.target.value)} />
        </div>
      ) : null}
      <div className="c-field">
        <label className="c-label" htmlFor={`${id}-value`}>
          {named ? 'Number' : taxNumberLabel(number)}
        </label>
        <input id={`${id}-value`} className="c-input" style={{ maxWidth: 280 }} value={value} maxLength={TAX_NUMBER_MAX} disabled={busy} autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} />
      </div>
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="c-btn c-btn-p" disabled={busy || same}>
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** `org`: the business as the console holds it; its `taxDetails` is sent only to whoever may change them. */
export default function OtherNumbers({ gymId, org, country, page, locked, onPage }) {
  const [open, setOpen] = useState(null);
  const [state, setState] = useState({ busy: false, error: null, done: null });
  // What the last save here answered, until the console has read the business again.
  const [saved, setSaved] = useState(null);
  const list = numbersWithNoTax(page.tax, country);
  if (list.length === 0 && state.done === null) return null;

  const known = org?.taxDetails ?? null;
  const held = saved !== null && saved.over === known ? saved.now : known;
  const may = page.canManage && page.tax.canNumber && held !== null;

  const send = async (number, next, done) => {
    const patch = otherNumberPatch(held, country, page.tax.rates, number, next);
    if (patch.problem !== null) {
      setState({ busy: false, error: patch.problem, done: null });
      return;
    }
    setState({ busy: true, error: null, done: null });
    try {
      const res = await orgService.updateOrg(gymId, { taxDetails: patch.body });
      setSaved({ over: known, now: res.data.taxDetails });
      refreshConsoleOrgsAfterChange();
      await registerService.get(gymId).then(onPage, () => undefined);
      setOpen(null);
      setState({ busy: false, error: null, done });
    } catch (err) {
      if (errorCode(err) === 'tax_moved_on') {
        refreshConsoleOrgsAfterChange();
        registerService.get(gymId).then(onPage, () => undefined);
      }
      setState({ busy: false, error: errorText(err, "We couldn't save that. Try again."), done: null });
    }
  };
  const show = (what) => {
    setOpen(what);
    setState({ busy: false, error: null, done: null });
  };

  return (
    <div className="flex flex-col gap-3 pt-4" style={{ borderTop: '1px solid var(--line)' }} role="group" aria-label="Other numbers on your receipts">
      <div className="flex flex-col gap-1">
        <h3 className="c-h3 m-0">Other numbers on your receipts</h3>
        {list.length > 0 ? <p className="c-s14 c-t2 m-0">These don&apos;t belong to a tax above. Every new receipt shows them.</p> : null}
      </div>
      {state.done !== null ? <SavedNote>{state.done}</SavedNote> : null}
      {list.length > 0 ? (
        <ul className="c-items">
          {list.map((number) => {
            const key = keyOf(number);
            const name = taxNumberLabel(number);
            const mine = open?.key === key ? open.what : null;
            return (
              <li key={key} className="c-item" data-testid="number-with-no-tax">
                {mine === 'edit' ? (
                  <NumberForm number={number} busy={state.busy} error={state.error} onSave={(next) => void send(number, next, "Saved. New receipts show it. Receipts you've already given don't change.")} onCancel={() => show(null)} />
                ) : (
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <p className="c-s15 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>
                      <span className="c-w6">{name}</span> {number.value}
                    </p>
                    {may ? (
                      <div className="flex flex-wrap gap-2 flex-shrink-0">
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || open !== null} onClick={() => show({ key, what: 'edit' })} aria-label={`Edit ${name}`}>
                          Edit
                        </button>
                        <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={locked || state.busy || open !== null} onClick={() => show({ key, what: 'remove' })} aria-label={`Remove ${name}`}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
                {mine === 'remove' ? (
                  <>
                    <ConfirmInline newLook question={`Remove ${name} ${number.value}? New receipts won't show it. Receipts you've already given keep it.`} confirmLabel="Remove" busy={state.busy} onConfirm={() => void send(number, null, `${name} removed.`)} onCancel={() => show(null)} />
                    {state.error !== null ? <Refusal>{state.error}</Refusal> : null}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
