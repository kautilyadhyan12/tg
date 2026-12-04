import { useCallback, useState } from 'react';

/** KWAZO's documents read to their end on this page (15c), so the box, opened again after Later, Cancel or a Create
 *  that failed, does not ask for them to be read again. The versions cannot change while the page is open: they come
 *  with it. Spread into `TermsReader`. */
export function useReadDocs() {
  const [readBefore, setRead] = useState([]);
  const onReadDoc = useCallback((key) => setRead((was) => (was.includes(key) ? was : [...was, key])), []);
  return { readBefore, onReadDoc };
}
