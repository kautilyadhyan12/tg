import { useState } from 'react';
import PlaceLink from './PlaceLink';

// A BOX OF NAMES IN SETTINGS (V11-d; boards `SettingsBookingOverdue`, `SettingsWho`): who a
// rule stops today. The first few names, then "and N more" with View all, which lists every
// name the server sent in a box that scrolls, never taller than the window. Where the server
// sent only the first of a long list, a line says so and where the rest are.

/** `names(all)` gives `{ shown, more, canSeeAll, notSent }` (`overdueNames`, `previewNames`);
 *  `person` draws one name; `partLine(sent)` is the line for a list sent in part, with
 *  `restTo` and `restButton` the place that holds the rest, or none. */
export default function SettingsNames({ label, title, names, person, partLine, restTo = null, restButton = null, guard = false, children }) {
  const [all, setAll] = useState(false);
  const list = names(all);
  const sent = list.shown.length;
  return (
    <div role="group" aria-label={label} className="c-setnames">
      <p className="c-s15 c-w6 c-t1">{title}</p>
      {sent > 0 ? (
        <ul className={all ? 'c-setnames-list c-setnames-all' : 'c-setnames-list'} data-testid="names-list">
          {list.shown.map((one) => (
            <li key={one.entryId} className="c-s14 c-t1">
              {person(one)}
            </li>
          ))}
        </ul>
      ) : null}
      {!all && list.more > 0 ? (
        <p className="c-setnames-more">
          <span className="c-s14 c-t2">and {list.more.toLocaleString('en')} more</span>
          {list.canSeeAll ? (
            <button type="button" onClick={() => setAll(true)} className="c-btn c-btn-s c-btn-sm">
              View all
            </button>
          ) : null}
        </p>
      ) : null}
      {(all || !list.canSeeAll) && list.notSent > 0 ? (
        <div className="c-setnames-more">
          <span className="c-s14 c-t2 c-setnames-part">{partLine(sent, sent + list.notSent)}</span>
          {restTo !== null && restButton !== null ? (
            <PlaceLink to={restTo} guard={guard}>
              {restButton}
            </PlaceLink>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}
