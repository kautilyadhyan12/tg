import { useEffect } from 'react';
import { holdLeaving } from '../../components/console/leaveGuard';

// Leaving a page that holds changes not saved asks first: Settings and Your page (Q3).

/** While `on`, a press on a link to another page of the app is held and handed to `ask` (its
 *  address), and closing or reloading the window asks the browser's own question. A link to this
 *  same page (another section) goes ahead: nothing is lost by it. `opensOver`: this page opens other
 *  things over itself by its own address (Members: somebody else's page, Add member, another tab), so a
 *  link to it with a `?…` of its own is held too. What leaves by itself (a search
 *  result opened with Enter, Sign out) asks through `leaveGuard`. The browser's or phone's Back
 *  is not held here: the website builder holds it too (`useBackAsks`). */
export function useLeaveGuard(on, ask, here, opensOver = false) {
  useEffect(() => {
    if (!on) return undefined;
    const letGo = holdLeaving(ask);
    const onUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link === null || (link.target !== '' && link.target !== '_self')) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      if (to.pathname === here && !(opensOver && to.search !== '' && to.search !== window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      const address = `${to.pathname}${to.search}${to.hash}`;
      ask(address);
    };
    window.addEventListener('beforeunload', onUnload);
    // Before the app's own handlers, so the link does not go before the question is answered.
    document.addEventListener('click', onClick, true);
    return () => {
      letGo();
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [on, ask, here, opensOver]);
}
