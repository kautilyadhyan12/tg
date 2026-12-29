import { useEffect, useRef, useState } from 'react';
import { isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';

/** Calls `onBack` when Kd comes back to the window (CLAUDE.md §4, "Pages stay current by themselves"). Coming back can say
 *  so twice, the window's focus and the tab shown: `lastRead` (a ref to when the page last read) makes one read of it. */
export function useBackToWindow(lastRead, onBack) {
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  });
  useEffect(() => {
    const came = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRead.current > 2000) back.current();
    };
    window.addEventListener('focus', came);
    document.addEventListener('visibilitychange', came);
    return () => {
      window.removeEventListener('focus', came);
      document.removeEventListener('visibilitychange', came);
    };
  }, [lastRead]);
}

/** Reads `load`, and again when the window is back in front. While it reads again, the last
 *  answer for the same `load` stays on the screen. A door that shut sends the page back to it. */
export function useRead(load, onShut, failed) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ load: null, attempt: -1, error: null, data: null });
  const lastRead = useRef(0);
  useEffect(() => {
    let cancelled = false;
    lastRead.current = Date.now();
    load()
      .then((data) => {
        if (!cancelled) setState({ load, attempt, error: null, data });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isDoorShut(err)) onShut();
        else setState({ load, attempt, error: errorText(err, failed), data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [load, onShut, attempt, failed]);
  useBackToWindow(lastRead, () => setAttempt((n) => n + 1));
  const same = state.load === load;
  const loading = !same || state.attempt !== attempt;
  return { loading, error: same && !loading ? state.error : null, data: same ? state.data : null, reload: () => setAttempt((n) => n + 1) };
}
