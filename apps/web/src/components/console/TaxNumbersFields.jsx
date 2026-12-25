import { Plus } from 'lucide-react';
import { REGISTERED_NAME_MAX, TAX_NUMBER_LABEL_MAX, TAX_NUMBER_MAX, taxNumberKindLabel } from '@app/shared';
import Select from '../common/Select';
import { SETTINGS_SECTION } from '../../pages/console/consolePlaces';
import { REGISTERED_NAME_HINT, TAX_NUMBERS_FULL, addTaxRow, canAddTaxRow, changeTaxRow, isOwnTax, ownTaxLabels, pickTaxKind, removeTaxRow, taxKindOptions, taxKindPicked, taxNumbersHint, taxesChargedLine } from '../../pages/console/taxNumbersView';
import PlaceLink from './PlaceLink';

// THE TAX NUMBERS AND THE REGISTERED NAME ON A BUSINESS'S RECEIPTS, inside Settings' details form and saved with it
// (spec Part 3 §14.9; ROADMAP 30a-i). `draft` is `taxDraft`'s; `onChange` takes the next one. `rates` are the taxes set on
// Sell and Memberships: each is named here with the button to them (`ratesTo`), and has its own place in the Type list.

export default function TaxNumbersFields({ draft, country, rates = [], ratesTo = null, guard = false, onChange }) {
  const own = ownTaxLabels(country, rates);
  const charged = taxesChargedLine(rates);
  return (
    <>
      <div className="c-field" id={SETTINGS_SECTION.taxNumbers} style={{ scrollMarginTop: 16 }} role="group" aria-label="Tax numbers">
        <span className="c-label">Tax numbers</span>
        <span className="c-hint">{taxNumbersHint(country)}</span>
        {charged !== null ? (
          <span className="flex flex-wrap items-center gap-2" data-testid="taxes-charged">
            <span className="c-s14 c-t1">{charged}</span>
            <PlaceLink to={ratesTo} guard={guard}>
              Open tax rates
            </PlaceLink>
          </span>
        ) : null}
        {draft.rows.map((row) => {
          const kinds = taxKindOptions(country, row, own);
          const name = row.kind !== 'other' ? taxNumberKindLabel(row.kind) : row.label.trim() !== '' ? row.label.trim() : 'Other number';
          return (
            <div key={row.id} className="c-item" data-testid="tax-number-row">
              <div className="c-tax-row">
                <div className="c-field">
                  <span className="c-label">Type</span>
                  <Select newLook value={taxKindPicked(row, own)} onChange={(picked) => onChange(changeTaxRow(draft, row.id, pickTaxKind(row, picked, own)))} options={kinds} ariaLabel="Type of tax number" />
                </div>
                {row.kind === 'other' && !isOwnTax(row, own) ? (
                  <label className="c-field">
                    <span className="c-label">Name on the receipt</span>
                    <input type="text" value={row.label} onChange={(e) => onChange(changeTaxRow(draft, row.id, { label: e.target.value, named: false, typing: true }))} maxLength={TAX_NUMBER_LABEL_MAX} placeholder="Business license" className="c-input" />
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
          <button type="button" className="c-btn c-btn-s self-start" onClick={() => onChange(addTaxRow(draft, country, rates))}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            {draft.rows.length === 0 ? 'Add a tax number' : 'Add another number'}
          </button>
        ) : (
          <span className="c-hint">{TAX_NUMBERS_FULL}</span>
        )}
      </div>

      <label className="c-field">
        <span className="c-label">Registered name</span>
        <input type="text" value={draft.registeredName} onChange={(e) => onChange({ ...draft, registeredName: e.target.value })} maxLength={REGISTERED_NAME_MAX} aria-label="Registered name" className="c-input" />
        <span className="c-hint">{REGISTERED_NAME_HINT}</span>
      </label>
    </>
  );
}
