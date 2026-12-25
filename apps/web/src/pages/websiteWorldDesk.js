import { createContext, useContext } from 'react';

// WHAT THE PAGE AND ITS 3D PLACE TELL EACH OTHER (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d), kept outside React: it changes at every
// scroll and every move of the mouse.

/** How far the page is past the band and the last picture before it has said so: half way, as their still pictures are. */
export const HALF = 0.5;

/** `boxes` by name, how far past each the page is (`at`), how far the visitor looks round (`head`), the keys of the page's stops (`stops`)
 *  and the business's photo in each place one hangs, null where it is one of ours (`photos`). `run`: the place, while there is one. */
export function worldDesk() {
  // The page tells how far past a box it is only while that changes: a box can come into sight without a word, scrolled back up to.
  const sight = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(() => desk.wake());
  const desk = {
    boxes: new Map(),
    at: { first: 0, band: HALF, close: HALF },
    head: [0, 0],
    stops: [],
    photos: [],
    run: null,
    /** The ref of a box. */
    box: (name) => (el) => {
      if (el === null) {
        if (desk.boxes.has(name)) sight?.unobserve(desk.boxes.get(name));
        desk.boxes.delete(name);
      } else {
        desk.boxes.set(name, el);
        sight?.observe(el);
      }
      desk.wake();
    },
    /** How far past a box the page is. */
    tell(name, value) {
      desk.at[name] = value;
      desk.wake();
    },
    /** What the page says and hangs now, for a place that runs on while the page is drawn again. */
    keep(stops, photos) {
      desk.stops = stops;
      desk.photos = photos;
    },
    look(across, up) {
      desk.head = [across, up];
      desk.wake();
    },
    wake: () => desk.run?.wake(),
  };
  return desk;
}

/** The page's desk, the place that is running (`run`) and its `style`, for everything drawn in `WorldAround`. */
export const World = createContext(null);
export const useWorld = () => useContext(World);
