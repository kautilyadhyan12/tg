import { useEffect, useState } from 'react';
import { orgService } from '../../api/orgsApi';
import { bookingRulesLine, bookingRulesOwnLine } from '../../pages/console/bookingsEndView';
import { canOpenPlace, placeTo } from '../../pages/console/consolePlaces';
import PlaceLink from './PlaceLink';

// THE GYM'S BOOKING RULES, SAID WHERE THEY APPLY (ROADMAP 17e-ii, Kd's click-through: "Class
// bookings rules are hidden in settings how will a business see them ?"). The Classes and
// Personal training pages say when members can book and cancel, with a button that opens
// the box in Settings for whoever may change them. Anybody else reads who can. Each page
// says its own: personal training has had its own two numbers since 17e-vi.

/** `of`: whose rules the page shows, `classes` or `pt`. `freeCancelMinutes`: the one rule
 *  a page already holds for staff who may not read the rest (Personal training); null
 *  where it holds none. */
export default function BookingRulesLine({ org, orgSlug, privileges, of = 'classes', freeCancelMinutes = null }) {
  const may = canOpenPlace(privileges, 'bookingRules');
  const [settings, setSettings] = useState(null);
  const [fees, setFees] = useState(null);

  useEffect(() => {
    if (!may) return undefined;
    let live = true;
    // A read that fails leaves the button, which opens the rules themselves.
    Promise.resolve()
      .then(() => orgService.getBookingSettings(org.id))
      .then((res) => {
        if (!live) return;
        setSettings((of === 'pt' ? res?.data?.pt : res?.data?.settings) ?? null);
        // Each page says its own fees: the classes' (18h-i), or personal training's (18h-ii) in the same money.
        const classFees = res?.data?.fees ?? null;
        const ptFees = res?.data?.ptFees ?? null;
        setFees(of !== 'pt' ? classFees : classFees === null || ptFees === null ? null : { ...ptFees, currency: classFees.currency, onBills: classFees.onBills });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [may, org.id, of]);

  if (!may) {
    const own = bookingRulesOwnLine(freeCancelMinutes);
    return own === null ? null : <p className="c-s14 c-t2 m-0">{own}</p>;
  }
  return (
    <p className="c-s14 c-t2 m-0 flex flex-wrap md:flex-nowrap items-center gap-x-3 gap-y-2" data-testid="booking-rules-line">
      {settings !== null ? <span className="min-w-0">{bookingRulesLine(settings, org.orgType, fees)}</span> : null}
      <PlaceLink to={placeTo(orgSlug, 'bookingRules')} className="c-btn c-btn-s c-btn-sm flex-none">
        Change booking rules
      </PlaceLink>
    </p>
  );
}
