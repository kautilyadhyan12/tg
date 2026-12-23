import { useCallback, useEffect, useRef } from 'react';
import { startFlow } from './websiteFlow';
import { useGoingPast, useMoves } from './websiteMotion';
import { StageClose, StageFirst } from './websiteStage';
import { besidePicture } from './websiteStagePaint';

// LIQUID (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: the business's colour flows
// over the first screen in dots and gathers into a figure of its kind, under a sun, and flows on as the visitor scrolls. Waves of the
// same colour run between the parts.

const url = (src) => `url("${src}")`;

const wideBox = (width) => width >= 760;

/** The dots as they arrive, a phone's or a computer's (the styles pick), and the canvas they flow on once the page moves. `phone` and
 *  `wide`: which grid of `art` each is, the wide one where `isWide` says so of
 *  the box's width. `flows` is told what moves them, `{ set }`, and null once they stop. */
function Dots({ art, phone, wide, isWide = wideBox, colour, flows, still = '' }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const { on } = useMoves();
  useEffect(() => {
    if (!on || canvas.current === null || typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return undefined;
    const el = box.current;
    const grid = (name) => [name, art[name === 'close' ? 'wide' : name].grid];
    const going = startFlow(el, canvas.current, (width) => grid(isWide(width) ? wide : phone));
    if (going === null) return undefined;
    flows?.(going);
    const pin = el.closest('.pg-pin') ?? el;
    const moved = (e) => {
      if (e.pointerType !== 'mouse') return;
      const at = el.getBoundingClientRect();
      going.point([e.clientX - at.left, e.clientY - at.top]);
    };
    const left = () => going.point(null);
    pin.addEventListener('pointermove', moved);
    pin.addEventListener('pointerleave', left);
    return () => {
      pin.removeEventListener('pointermove', moved);
      pin.removeEventListener('pointerleave', left);
      flows?.(null);
      going.stop();
    };
    // `colour`: the flow takes the page's colours as it starts, so it starts again in another.
  }, [on, art, phone, wide, isWide, colour, flows]);
  const pictures = { phone: art[phone === 'close' ? 'wide' : phone], wide: art[wide === 'close' ? 'wide' : wide] };
  return (
    <div
      ref={box}
      className={`pg-flow ${still}`}
      style={{
        '--phone-flow': url(pictures.phone.flow),
        '--phone-shape': url(pictures.phone.shape),
        '--wide-flow': url(pictures.wide.flow),
        '--wide-shape': url(pictures.wide.shape),
      }}
    >
      <div className="pg-dots pg-dots-flow" />
      <div className="pg-dots pg-dots-shape" />
      {/* A canvas whose graphics were given back cannot have them again: another start has another canvas. */}
      {on ? <canvas key={colour} ref={canvas} className="pg-fill" /> : null}
    </div>
  );
}

/** How far the flow goes on over a whole scroll. */
const FAR = 4;

/** A flow that a scroll moves: `flows` for its dots, and `scrolled`, 0 to 1, null for its start. */
function useScrolledFlow() {
  const flow = useRef(null);
  const flows = useCallback((going) => {
    flow.current = going;
  }, []);
  const scrolled = useCallback((_box, p) => flow.current?.set((p ?? 0) * FAR), []);
  return { flows, scrolled };
}

export function LiquidFirst({ art, ...first }) {
  const { flows, scrolled } = useScrolledFlow();
  return (
    <StageFirst {...first} paint={scrolled}>
      <Dots art={art} phone="phone" wide="wide" isWide={besidePicture} colour={first.page.colour} flows={flows} />
    </StageFirst>
  );
}

export function LiquidBand({ art, page }) {
  const band = useRef(null);
  const { flows, scrolled } = useScrolledFlow();
  useGoingPast(band, scrolled);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="liquid-band">
      <Dots art={art} phone="rowphone" wide="row" colour={page.colour} flows={flows} still="pg-flow-row" />
    </div>
  );
}

export function LiquidClose({ art, page, memberships }) {
  return (
    <StageClose page={page} memberships={memberships}>
      <Dots art={art} phone="close" wide="close" colour={page.colour} still="pg-flow-close" />
    </StageClose>
  );
}

/** Two waves between one part and the next. */
export function LiquidBetween() {
  return (
    <div className="pg-waves" data-story aria-hidden="true">
      <i />
      <i />
    </div>
  );
}
