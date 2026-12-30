import { useEffect } from 'react';

// Whether a member is signing on this screen now (`SignPage`): what would leave the page it stands over
// waits (the browser's Back on a person's page), so the screen in their hands never shows the console.

const OPEN = new Set();

export const isSigning = () => OPEN.size > 0;

export function useSigning() {
  useEffect(() => {
    const me = {};
    OPEN.add(me);
    return () => {
      OPEN.delete(me);
    };
  }, []);
}
