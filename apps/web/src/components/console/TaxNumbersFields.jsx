import { Plus } from 'lucide-react';
import { REGISTERED_NAME_MAX, TAX_NUMBER_LABEL_MAX, TAX_NUMBER_MAX, taxNumberKindLabel } from '@app/shared';
import Select from '../common/Select';
import { SETTINGS_SECTION } from '../../pages/console/consolePlaces';
import { REGISTERED_NAME_HINT, addTaxRow, canAddTaxRow, changeTaxRow, removeTaxRow, taxKindOptions, taxNumbersHint } from '../../pages/console/taxNumbersView';

// THE TAX NUMBERS AND THE REGISTERED NAME ON A BUSINESS'S RECEIPTS, inside Settings' details form and saved with it
// (spec Part 3 §14.9; ROADMAP 30a-i). `draft` is `taxDraft`'s; `onChange` takes the next one.

export default function TaxNumbersFields({ draft, country, onChange }) {
  return (
    <>
      <div className="c-field" id={SETTINGS_SECTION.taxNumbers} style={{ scrollMarginTop: 16 }} role="group" aria-label="Tax numbers">
        <span className="c-label">Tax numbers</span>
        <span className="c-hint">{taxNumbersHint(country)}</span>
        {draft.rows.map((row) => {
          const kinds = taxKindOptions(country, row);
          const name = row.kind !== 'other' ? taxNumberKindLabel(row.kind) : row.label.trim() !== '' ? row.label.trim() : 'Other number';
          return (
            <div key={row.id} className="c-item" data-testid="tax-number-row">
              <div className="c-tax-row">
                <div className="c-field">
                  <span className="c-label">Type</span>
                  <Select newLook value={row.kind} onChange={(kind) => onChange(changeTaxRow(draft, row.id, { kind }))} options={kinds} ariaLabel="Type of tax number" />
                </div>
                {row.kind === 'other' ? (
                  <label className="c-field">
                    <span className="c-label">Name on the receipt</span>
                    <input type="text" value={row.label} onChange={(e) => onChange(changeTaxRow(draft, row.id, { label: e.target.value }))} maxLength={TAX_NUMBER_LABEL_MAX} placeholder="Business license" className="c-input" />
                  </label>
                ) : null}
                <div className="c-tax-num">
                  <label className="c-field">
                    <span className="c-label">Number</span>
                    <input type="text" value={row.value} onChange={(e) => onChange(changeTaxRow(draft, row.id, { value: e.target.value }))} maxLength={TAX_NUMBER_MAX} autoComplete="off" spellCheck={false} aria-label={name} className="c-input" />
                  </label>
                  <button type="button" className="c-btn c-btn-s" onClick={() => onChange(removeTaxRow(draft, row.id))} aria-label={`Remove ${name}`}>
                    Remove
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        {canAddTaxRow(draft) ? (
          <button type="button" className="c-btn c-btn-s self-start" onClick={() => onChange(addTaxRow(draft, country))}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            {draft.rows.length === 0 ? 'Add a tax number' : 'Add another number'}
          </button>
        ) : null}
      </div>

      <label className="c-field">
        <span className="c-label">Registered name</span>
        <input type="text" value={draft.registeredName} onChange={(e) => onChange({ ...draft, registeredName: e.target.value })} maxLength={REGISTERED_NAME_MAX} aria-label="Registered name" className="c-input" />
        <span className="c-hint">{REGISTERED_NAME_HINT}</span>
      </label>
    </>
  );
}
