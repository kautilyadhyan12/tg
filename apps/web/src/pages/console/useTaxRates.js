import { useCallback, useEffect, useRef, useState } from 'react';
import { registerService } from '../../api/registerApi';
import { useCameBack } from './useCameBack';

// The taxes a business charges, set on Sell and Memberships, for Settings to offer each one's number (30a-i). Read only
// for whoever may open Sell, and again when they come back to the window. [] while it loads, or where it cannot be read.

export function useTaxRates(gymId, may) {
  const [held, setHeld] = useState({ gymId: null, rates: [] });
  const live = useRef(null);
  const read = useCallback(() => {
    if (!may || !gymId) return;
    live.current = gymId;
    registerService.get(gymId).then(
      (page) => {
        if (live.current === gymId) setHeld({ gymId, rates: page.tax.rates });
      },
      () => undefined,
    );
  }, [gymId, may]);
  useEffect(() => {
    read();
    return () => {
      live.current = null;
    };
  }, [read]);
  useCameBack(may, read);
  return may && held.gymId === gymId ? held.rates : [];
}
