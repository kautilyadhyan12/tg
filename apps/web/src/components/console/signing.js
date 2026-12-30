import { useEffect } from 'react';

// Whether a member is signing on this screen now (`SignPage`): what would leave the page it stands over
// waits (the browser's Back on a person's page), so the screen in their hands never shows the console.
//
// A page can hold only the first Back: a browser skips the steps a page adds with nothing pressed since, so
// a second one leaves the app, and a reload does too. There the browser asks its own question first.

const OPEN = new Set();
let ending = false;

export const isSigning = () => OPEN.size > 0;

/** The sign-in has ended: the app goes to the sign-in page by itself, and nothing asks. */
export const leaveAtOnce = () => {
  ending = true;
};

const askFirst = (event) => {
  if (ending) return;
  event.preventDefault();
  event.returnValue = '';
};

export function useSigning() {
  useEffect(() => {
    const me = {};
    ending = false;
    OPEN.add(me);
    window.addEventListener('beforeunload', askFirst);
    return () => {
      OPEN.delete(me);
      if (OPEN.size === 0) window.removeEventListener('beforeunload', askFirst);
    };
  }, []);
}
