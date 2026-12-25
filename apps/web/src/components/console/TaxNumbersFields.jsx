import { Plus } from 'lucide-react';
import { REGISTERED_NAME_MAX, TAX_NUMBER_LABEL_MAX, TAX_NUMBER_MAX } from '@app/shared';
import { SETTINGS_SECTION } from '../../pages/console/consolePlaces';
import { REGISTERED_NAME_HINT, addOtherNumber, canAddOther, changeOtherNumber, removeOtherNumber, taxNumbersHint, taxRows, typeTaxNumber } from '../../pages/console/taxNumbersView';
import PlaceLink from './PlaceLink';

// THE TAX NUMBERS AND THE REGISTERED NAME ON A BUSINESS'S RECEIPTS, inside Settings' details form and saved with it
// (spec Part 3 §14.9; ROADMAP 30a-i). Every tax the business charges is here by its name and rate with the box for its
// number, the same number its row shows on Sell and Memberships (Kd, 2026-12-26). `draft` is `taxDraft`'s; `onChange`
// takes the next one. `ratesTo`: where taxes are added and changed.

export default function TaxNumbersFields({ draft, country, taxes = [], ratesTo = null, guard = false, onChange }) {
  return (
    <>
      <div className="c-field" id={SETTINGS_SECTION.taxNumbers} style={{ scrollMarginTop: 16 }} role="group" aria-label="Tax numbers">
        <span className="c-label">Tax numbers</span>
        <span className="c-hint">{taxNumbersHint(country)}</span>
        {taxRows(draft, country, taxes).map((row) => (
          <div key={row.key} className="c-item" data-testid="tax-number-row">
            {row.title !== null ? <span className="c-s15 c-w6 c-t1">{row.title}</span> : null}
            <label className="c-field">
              <span className="c-label">{row.name}</span>
              <input type="text" value={row.value} onChange={(e) => onChange(typeTaxNumber(draft, row.key, e.target.value))} maxLength={TAX_NUMBER_MAX} autoComplete="off" spellCheck={false} className="c-input" />
            </label>
          </div>
        ))}
        {draft.others.map((row) => {
          const name = row.label.trim() === '' ? 'this number' : row.label.trim();
          return (
            <div key={row.id} className="c-item" data-testid="other-number-row">
              <div className="c-tax-row">
                <label className="c-field">
                  <span className="c-label">Name on the receipt</span>
                  <input type="text" value={row.label} onChange={(e) => onChange(changeOtherNumber(draft, row.id, { label: e.target.value }))} maxLength={TAX_NUMBER_LABEL_MAX} placeholder="Business license" className="c-input" />
                </label>
                <div className="c-tax-num">
                  <label className="c-field">
                    <span className="c-label">Number</span>
                    <input type="text" value={row.value} onChange={(e) => onChange(changeOtherNumber(draft, row.id, { value: e.target.value }))} maxLength={TAX_NUMBER_MAX} autoComplete="off" spellCheck={false} aria-label={row.label.trim() === '' ? 'Number' : row.label.trim()} className="c-input" />
                  </label>
                  <button type="button" className="c-btn c-btn-s" onClick={() => onChange(removeOtherNumber(draft, row.id))} aria-label={`Remove ${name}`}>
                    Remove
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        <span className="flex flex-wrap items-start gap-2">
          <PlaceLink to={ratesTo} guard={guard} className="c-btn c-btn-s">
            {taxes.length === 0 ? 'Add a tax you charge' : 'Add or change a tax'}
          </PlaceLink>
          {canAddOther(draft) ? (
            <button type="button" className="c-btn c-btn-s" onClick={() => onChange(addOtherNumber(draft))}>
              <Plus aria-hidden="true" className="w-4 h-4" />
              Add another number
            </button>
          ) : null}
        </span>
      </div>

      <label className="c-field">
        <span className="c-label">Registered name</span>
        <input type="text" value={draft.registeredName} onChange={(e) => onChange({ ...draft, registeredName: e.target.value })} maxLength={REGISTERED_NAME_MAX} aria-label="Registered name" className="c-input" />
        <span className="c-hint">{REGISTERED_NAME_HINT}</span>
      </label>
    </>
  );
}
