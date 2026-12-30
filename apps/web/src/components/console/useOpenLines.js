import { useState } from 'react';

/** Which lines of a list are open (33d-ii), kept by the page, so a line is as it was left while a form
 *  is open over the list. A list of one starts open: there are no others to make room for. */
export function useOpenLines() {
  const [pressed, setPressed] = useState({});
  return {
    isOpen: (id, count) => pressed[id] ?? count === 1,
    setOpen: (id, open) => setPressed((was) => ({ ...was, [id]: open })),
  };
}
