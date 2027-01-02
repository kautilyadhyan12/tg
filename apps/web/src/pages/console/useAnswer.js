import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '../../api/orgsApi';

/** Whether the server said this is not there, or not this person's to see: what was on the screen is no longer true. */
const isGone = (err) => err?.response?.status === 403 || err?.response?.status === 404;

/** One answer from the server for a `key`; another key is still loading, and null asks for nothing. `again` reads the same
 *  one once more and keeps what is on screen until it answers, and when it cannot be reached. */
export function useAnswer(key, ask, failed = "We couldn't load the hours.") {
  const [state, setState] = useState({ key: null, data: null, error: null });
  const latest = useRef(ask);
  const said = useRef(failed);
  const asked = useRef(0);
  useEffect(() => {
    latest.current = ask;
    said.current = failed;
  });
  const again = useCallback(() => {
    if (key === null) return;
    asked.current += 1;
    const mine = asked.current;
    latest.current().then(
      (data) => mine === asked.current && setState({ key, data, error: null }),
      (err) => mine === asked.current && setState((was) => (was.key === key && was.data !== null && !isGone(err) ? was : { key, data: null, error: errorText(err, said.current) })),
    );
  }, [key]);
  useEffect(() => {
    again();
    return () => {
      asked.current += 1;
    };
  }, [again]);
  const here = state.key === key ? state : { data: null, error: null };
  return { data: here.data, error: here.error, loading: key !== null && here.data === null && here.error === null, again };
}

/** `run`, called once `ms` after the last of several calls: thirty people marked one after another are one read. */
export function useSettled(run, ms) {
  const latest = useRef(run);
  const timer = useRef(null);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latest.current(), ms);
  }, [ms]);
}
