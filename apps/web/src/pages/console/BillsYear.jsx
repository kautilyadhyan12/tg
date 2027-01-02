import { ChevronLeft, ChevronRight } from 'lucide-react';
import { yearOnView } from './billsYearView';

/** "Chargeback" is wider than a month's box on a phone: it may break at "Charge-", never inside "back". */
const breaks = (words) => words.replace(/chargeback/i, (word) => `${word.slice(0, 6)}\u00AD${word.slice(6)}`);

/** "Bills", or "Bills for Weekly" where the person has two memberships or more: `whose` is its name, in the name's own colour. */
export function BillsHeading({ whose }) {
  return (
    <h5 className="c-h3 min-w-0 break-words">
      {whose === null ? 'Bills' : 'Bills for '}
      {whose === null ? null : <span className="c-held-whose">{whose}</span>}
    </h5>
  );
}

/** The heading of a membership's bills, with the year on view and an arrow each way; and that year's twelve months, each a
 *  button saying what its bills say, a month with no bill an outline (ROADMAP 33e-ii; spec Part 3 §17.15). A dot on an arrow:
 *  a bill that way is still to be paid. `month`: the one whose bills are drawn under this; `onMonth` opens another. */
export default function BillsYear({ whose, months, month, onMonth }) {
  const title = whose === null ? 'Bills' : `Bills for ${whose}`;
  const view = yearOnView(months, month);
  const arrow = (side, Icon, none) => {
    const label = side === null ? none : `${title} in ${side.year}${side.owes ? ', payment due' : ''}`;
    // Never `disabled`: at the last year the arrow pressed would drop the keyboard's place on the page.
    return (
      <button type="button" className="c-icon-btn c-bills-step" aria-disabled={side === null ? 'true' : undefined} aria-label={label} title={label} onClick={() => (side === null ? undefined : onMonth(side.month))}>
        <Icon aria-hidden="true" className="w-5 h-5" />
        {side?.owes === true ? <span className="c-bills-dot" data-testid="bills-owed-dot" /> : null}
      </button>
    );
  };
  return (
    <>
      <div className="c-bills-head">
        <BillsHeading whose={whose} />
        <div className="c-bills-steps">
          {arrow(view.before, ChevronLeft, 'No earlier bills')}
          <span className="c-bills-name c-s16 c-w6 c-t1 c-num" aria-live="polite">
            {view.year}
          </span>
          {arrow(view.after, ChevronRight, 'No later bills')}
        </div>
      </div>
      <div className="c-bills-year">
        <div className="c-bills-months" role="group" aria-label={`${title} in ${view.year}`}>
          {view.months.map((m) =>
            m.says === null ? (
              <div key={m.month} className="c-bills-m c-bills-m-none" aria-hidden="true">
                <span className="c-s15 c-w6">{m.short}</span>
              </div>
            ) : (
              <button
                key={m.month}
                type="button"
                className={`c-bills-m c-bills-m-${m.says.tone}`}
                aria-pressed={m.month === month}
                aria-label={`${m.name} ${view.year}, ${m.says.words}`}
                data-month={m.month}
                onClick={() => onMonth(m.month)}
              >
                <span className="c-s15 c-w6 c-t1">{m.short}</span>
                <span className="c-s14 c-w5 c-bills-m-says">{breaks(m.says.words)}</span>
              </button>
            ),
          )}
        </div>
      </div>
    </>
  );
}
