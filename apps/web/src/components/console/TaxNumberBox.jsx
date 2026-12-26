import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { TAX_DETAILS_WORDS, TAX_NUMBER_MAX, readTaxDetails, taxNumberLabel } from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { refreshConsoleOrgsAfterChange } from '../../pages/console/consoleOrgs';
import { orgTaxDetails } from '../../pages/console/taxNumbersView';

// THE BUSINESS'S TAX NUMBER, TYPED ON THE RECEIPT THAT IS MISSING IT (spec Part 3 §14.9; ROADMAP 30a-i), as its postal
// address is (`PostalAddressBox`). It is the one the Taxes box on Sell and on Memberships holds, saved by the same route. `kind` is the country's own;
// `onSaved` runs once the server has it.

export default function TaxNumberBox({ gym, kind, onSaved, onCancel }) {
  const id = useId();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    if (text.trim() === '' || saving) return;
    const was = orgTaxDetails(gym);
    const read = readTaxDetails({ registeredName: null, numbers: [{ kind, label: null, value: text }] }, gym.country);
    if (!read.ok) {
      setError(TAX_DETAILS_WORDS[read.problem]);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await orgService.updateOrg(gym.id, { taxDetails: { ...was, numbers: [...was.numbers, ...read.details.numbers], was } });
      // The rest of the console reads the business again, so the Taxes box shows the number too.
      refreshConsoleOrgsAfterChange();
      onSaved();
    } catch (err) {
      if (errorCode(err) === 'tax_moved_on') refreshConsoleOrgsAfterChange();
      setError(errorText(err, "We couldn't save the number. Please try again."));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-2 w-full" style={{ maxWidth: 420 }} data-testid="tax-number-box">
      <label className="c-label" htmlFor={id}>
        {taxNumberLabel({ kind, label: null, value: '', taxRateId: null })}
      </label>
      <input
        id={id}
        type="text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        maxLength={TAX_NUMBER_MAX}
        autoComplete="off"
        spellCheck={false}
        disabled={saving}
        className="c-input"
      />
      {error !== null ? (
        <p className="c-s14 c-t1 m-0" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={text.trim() === '' || saving} className="c-btn c-btn-p">
          {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" disabled={saving} className="c-btn c-btn-s" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
