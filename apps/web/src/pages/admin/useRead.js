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

const NOTHING_YET = { loading: true, error: null, rows: [], next: null, more: false, extra: null };

/** A list read a page at a time, with Show more. What it holds belongs to one asking (`key`: a search and a filter): under
 *  another it starts empty, and a page asked for under the last one is dropped when it comes. `read(after)` answers
 *  `{ rows, next }`, with `extra` for what else the first page says; `failed` and `failedMore` are the words when it cannot. A door that shut sends the page back to it. */
export function usePages({ key, read, onShut, failed, failedMore }) {
  const [state, setState] = useState({ ...NOTHING_YET, key });
  const [attempt, setAttempt] = useState(0);
  const lastRead = useRef(0);
  useEffect(() => {
    let cancelled = false;
    lastRead.current = Date.now();
    // Read again under the same key, what is there stays while it reads.
    setState((s) => (s.key === key ? { ...s, loading: true, error: null } : { ...NOTHING_YET, key }));
    read(null)
      .then((page) => {
        if (!cancelled) setState({ key, loading: false, error: null, rows: page.rows, next: page.next, more: false, extra: page.extra ?? null });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isDoorShut(err)) onShut();
        else setState({ key, loading: false, error: errorText(err, failed), rows: [], next: null, more: false, extra: null });
      });
    return () => {
      cancelled = true;
    };
  }, [read, key, attempt, onShut, failed]);
  const here = state.key === key ? state : NOTHING_YET;
  const showMore = async () => {
    const { next } = here;
    if (next === null) return;
    // Only onto the list it was asked from: the same key, ending where it did.
    const onto = (change) => setState((s) => (s.key === key && s.next === next ? { ...s, ...change(s) } : s));
    onto(() => ({ more: true, error: null }));
    try {
      const page = await read(next);
      onto((s) => ({ rows: [...s.rows, ...page.rows], next: page.next, more: false }));
    } catch (err) {
      if (isDoorShut(err)) onShut();
      else onto(() => ({ more: false, error: errorText(err, failedMore) }));
    }
  };
  /** One row changed by a press on it: shown as the server now has it, where it is. */
  const change = (row) => setState((s) => ({ ...s, rows: s.rows.map((r) => (r.id === row.id ? row : r)) }));
  /** Every row passed through `fn`: a press that changes something inside a row. `hereOnly`: dropped where the list has since
   *  become another search's or filter's, for an answer that belongs to this one. */
  const edit = (fn, { hereOnly = false } = {}) => setState((s) => (hereOnly && s.key !== key ? s : { ...s, rows: s.rows.map(fn) }));
  return { ...here, lastRead, reload: () => setAttempt((n) => n + 1), showMore, change, edit };
}

/** Sends what is asked for with an id of its own (`pressId`), for what must be made once: the same thing asked again after a
 *  lost answer keeps the id. An answer of any kind ends it, and so does asking for anything else: an answer to the first
 *  press must never be read as an answer to a different one. */
export function usePress() {
  const last = useRef(null);
  return async (asked, send) => {
    const what = JSON.stringify(asked);
    if (last.current?.what !== what) last.current = { what, pressId: crypto.randomUUID() };
    try {
      const answer = await send({ ...asked, pressId: last.current.pressId });
      last.current = null;
      return answer;
    } catch (err) {
      if (err?.response) last.current = null;
      throw err;
    }
  };
}
