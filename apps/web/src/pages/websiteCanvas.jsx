import { useEffect, useRef } from 'react';
import { hearsMouse, useMoves } from './websiteMotion';

// DOTS THAT ARRIVE AS A STILL PICTURE AND THEN MOVE (ROADMAP Stage 2 item 29, Q13-b and Q13-c; spec Part 3 §16.11): the box Liquid and
// Dots share. The page comes with the dots as pictures the styles colour; once the page moves, the same dots are drawn over them on a
// canvas, and wherever it does not, the pictures stay.

const url = (src) => `url("${src}")`;
/** The last picture's dots are the computer's, in the middle of their box. */
const picturesOf = (art, name) => art[name === 'close' ? 'wide' : name];

const wideBox = (width) => width >= 760;

/** How long a finger's tap is felt, in milliseconds. */
const TAP_MS = 700;

/** `phone` and `wide`: which of `art` each is, the wide one where `isWide` says so of the box's width. `start(box, canvas, pick)`
 *  draws them, from each one's `data`; `layers`, its still pictures, are drawn by `.pg-{name}-{layer}`. `runs` is told what moves
 *  them, `{ set }`, and null once they stop. `taps`: a finger's tap is felt as the mouse is. */
export function LiveDots({ art, phone, wide, isWide = wideBox, data, start, className, name, layers, colour, runs, taps = false }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const { on } = useMoves();
  useEffect(() => {
    if (!on || canvas.current === null || typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return undefined;
    const el = box.current;
    const going = start(el, canvas.current, (width) => {
      const which = isWide(width) ? wide : phone;
      return [which, picturesOf(art, which)[data]];
    });
    if (going === null) return undefined;
    runs?.(going);
    const heard = hearsMouse(el.closest('.pg-pin') ?? el);
    let letGo;
    const at = (e) => {
      const { left, top } = el.getBoundingClientRect();
      going.point([e.clientX - left, e.clientY - top]);
    };
    const moved = (e) => {
      if (e.pointerType === 'mouse') at(e);
    };
    const away = () => going.point(null);
    const tapped = (e) => {
      if (!taps || e.target.closest('a, button') !== null) return;
      clearTimeout(letGo);
      at(e);
      letGo = setTimeout(away, TAP_MS);
    };
    heard.addEventListener('pointermove', moved);
    heard.addEventListener('pointerleave', away);
    heard.addEventListener('click', tapped);
    return () => {
      heard.removeEventListener('pointermove', moved);
      heard.removeEventListener('pointerleave', away);
      heard.removeEventListener('click', tapped);
      clearTimeout(letGo);
      runs?.(null);
      going.stop();
    };
    // `colour`: the dots take the page's colours as they start, so they start again in another.
  }, [on, art, phone, wide, isWide, data, start, colour, runs, taps]);
  const still = Object.fromEntries(layers.flatMap((layer) => [[`--phone-${layer}`, url(picturesOf(art, phone)[layer])], [`--wide-${layer}`, url(picturesOf(art, wide)[layer])]]));
  return (
    <div ref={box} className={className} style={still}>
      {layers.map((layer) => (
        <div key={layer} className={`pg-${name} pg-${name}-${layer}`} />
      ))}
      {/* A canvas whose graphics were given back cannot have them again: another start has another canvas. */}
      {on ? <canvas key={colour} ref={canvas} className="pg-fill" /> : null}
    </div>
  );
}
