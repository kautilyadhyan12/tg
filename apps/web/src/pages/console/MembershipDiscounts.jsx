import { useEffect, useState } from 'react';
import { useInRouterContext } from 'react-router-dom';
import { registerService } from '../../api/registerApi';
import { errorText } from '../../api/orgsApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { readOnlyNote } from './billingView';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import SellDiscounts from './SellDiscounts';
import { useSectionLink } from './useSectionLink';
import TaxRates from './TaxRates';

// TAX AND DISCOUNTS FOR MEMBERSHIPS, on the Memberships page (Kd, 2026-10-14; ROADMAP 18b-ii-b
// and 18b-iii): the gym's one Tax box and its one Discounts list, the ones for memberships,
// made and changed beside the price list they apply to, each in a tab of its own (V4b-i):
// `tab` is the one open and `tabsId` names the tabs' buttons. `typesKey` changes whenever the
// price list does, so a type just added can be ticked at once; `onTaxChanged` reads the
// price list again when a tax rate changes, so its Tax choices are the gym's own.

export default function MembershipDiscounts({ org, readOnly, typesKey, onTaxChanged = () => undefined, tab = 'discounts', tabsId = 'memberships' }) {
  const gymId = org.id;
  const [state, setState] = useState({ gymId: null, page: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    registerService.get(gymId).then(
      (page) => live && setState({ gymId, page, error: null }),
      (err) => live && setState((was) => ({ gymId, page: was.gymId === gymId ? was.page : null, error: errorText(err, "We couldn't load your discounts.") })),
    );
    return () => {
      live = false;
    };
  }, [gymId, typesKey, attempt]);

  const mine = state.gymId === gymId ? state : { page: null, error: null };
  // Drawn outside the app's router (older tests draw the price list alone) it has no
  // address to read.
  const routed = useInRouterContext();
  const waiting =
    mine.page !== null ? null : mine.error !== null ? (
      <ConsoleFailed message={mine.error} onRetry={() => setAttempt((n) => n + 1)} newLook />
    ) : (
      <ConsoleLoading label="Loading your discounts…" newLook />
    );
  const panel = (key, children) => (
    <div role="tabpanel" id={`${tabsId}-${key}-panel`} aria-labelledby={`${tabsId}-${key}`} hidden={tab !== key} className="c-tabpanel">
      {children}
    </div>
  );
  if (waiting !== null) {
    return (
      <>
        {panel('discounts', waiting)}
        {panel('tax', waiting)}
      </>
    );
  }
  return (
    <>
      {routed ? <ToDiscounts /> : null}
      {panel(
        'discounts',
        <SellDiscounts
          gymId={gymId}
          page={mine.page}
          locked={readOnly}
          lockedNote={readOnlyNote(org.orgType)}
          use="memberships"
          otherTo={placeFor(org.slug, viewerPrivileges(org), 'sellDiscounts')}
          referralTo={placeFor(org.slug, viewerPrivileges(org), 'referrals')}
          onPage={(page) => setState({ gymId, page, error: null })}
        />,
      )}
      {panel(
        'tax',
        <TaxRates
        gymId={gymId}
        org={org}
        country={org.country ?? null}
        page={mine.page}
        locked={readOnly}
        lockedNote={readOnlyNote(org.orgType)}
        use="memberships"
        otherTo={placeFor(org.slug, viewerPrivileges(org), 'sellTax')}
        onPage={(page) => {
          setState({ gymId, page, error: null });
          onTaxChanged();
        }}
        />,
      )}
    </>
  );
}

/** "/memberships#discounts" (Refer a friend's Open Memberships) brings Discounts into view
 *  once they have loaded: this is drawn only then. */
function ToDiscounts() {
  useSectionLink(true);
  return null;
}
