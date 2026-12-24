import { useEffect, useMemo, useRef } from 'react';
import { useLive } from './websiteDrawn';
import { useGoingPast, useMoves } from './websiteMotion';
import { APART, WALL, glide, litAt } from './websiteRing';
import { Pic, StageClose, StageFirst } from './websiteStage';
import { paintHung, paintRing, paintWall } from './websiteStagePaint';

// 3D GALLERY (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: a ring of cards, seen a little
// from above, that turns as the visitor scrolls and can be dragged round. The cards are KWAZO's drawings and rooms alone: a card's shape
// would cut a photo, and the business's own are whole, in the parts below.

/** How far a drag of one point turns the ring, in degrees. */
const DRAGGED = 0.22;

/** The ring turned by hand: `paint`, which has it as far round as the scroll and the hand have turned it together. */
function useTurnedByHand(at) {
  const { on } = useMoves();
  const hand = useMemo(() => {
    const state = { spin: 0, speed: 0, was: null };
    return {
      state,
      paint(box, p, n) {
        state.was = [box, p, n];
        paintRing(box, p, n, state.spin);
      },
      again() {
        if (state.was !== null) paintRing(...state.was, state.spin);
      },
    };
  }, []);
  useEffect(() => {
    const box = at.current?.closest('.pg-stage-art') ?? null;
    if (!on || box === null) return undefined;
    const { state, again } = hand;
    let from = null;
    let turn = 0;
    const roll = () => {
      Object.assign(state, glide(state));
      again();
      const home = state.speed === 0 && state.spin % APART === 0;
      turn = home ? 0 : requestAnimationFrame(roll);
      // Whole turns by hand are none.
      if (home) state.spin %= 360;
    };
    const down = (e) => {
      if (e.button !== 0) return;
      cancelAnimationFrame(turn);
      turn = 0;
      from = e.clientX;
      state.speed = 0;
      box.setPointerCapture?.(e.pointerId);
      box.dataset.held = '';
    };
    const moved = (e) => {
      if (from === null) return;
      state.speed = (e.clientX - from) * DRAGGED;
      state.spin += state.speed;
      from = e.clientX;
      again();
    };
    const letGo = () => {
      if (from === null) return;
      from = null;
      delete box.dataset.held;
      if (turn === 0) turn = requestAnimationFrame(roll);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', moved);
    box.addEventListener('pointerup', letGo);
    box.addEventListener('pointercancel', letGo);
    return () => {
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', moved);
      box.removeEventListener('pointerup', letGo);
      box.removeEventListener('pointercancel', letGo);
      cancelAnimationFrame(turn);
      delete box.dataset.held;
      Object.assign(state, { spin: 0, speed: 0 });
      again();
    };
  }, [at, on, hand]);
  return hand.paint;
}

/** What leans towards the mouse, and how far, in degrees. One whose Join is open stands still: it is being filled in. */
const LEANS = '.pg-plan:not(.pg-plan-open), .pg-coach, .pg-frame';
const LEAN = 7;
/** On a computer the page's cards lean towards the mouse. */
function useLeaning(at) {
  const { on } = useMoves();
  useEffect(() => {
    const page = at.current?.closest('.pg-in') ?? null;
    if (!on || page === null) return undefined;
    let leaning = null;
    let spot = null;
    let turn = 0;
    const draw = () => {
      turn = 0;
      if (leaning === null) return;
      const box = leaning.getBoundingClientRect();
      const [x, y] = [(spot[0] - box.left) / Math.max(1, box.width) - 0.5, (spot[1] - box.top) / Math.max(1, box.height) - 0.5].map((v) => Math.min(0.5, Math.max(-0.5, v)));
      leaning.dataset.leans = '';
      leaning.style.transform = `perspective(1000px) rotateY(${(x * 2 * LEAN).toFixed(2)}deg) rotateX(${(y * -2 * LEAN).toFixed(2)}deg)`;
    };
    const moved = (e) => {
      if (e.pointerType !== 'mouse') return;
      const over = e.target.closest?.(LEANS) ?? null;
      if (over !== leaning && leaning !== null) leaning.style.transform = '';
      // One still on its way in is moved by the styles.
      leaning = over === null || over.dataset.rise === 'wait' ? null : over;
      spot = [e.clientX, e.clientY];
      if (leaning !== null && turn === 0) turn = requestAnimationFrame(draw);
    };
    const gone = () => {
      if (leaning !== null) leaning.style.transform = '';
      leaning = null;
    };
    page.addEventListener('pointermove', moved);
    page.addEventListener('pointerleave', gone);
    return () => {
      page.removeEventListener('pointermove', moved);
      page.removeEventListener('pointerleave', gone);
      cancelAnimationFrame(turn);
      gone();
    };
  }, [at, on]);
}

export function GalleryFirst({ art, ...first }) {
  const at = useRef(null);
  const paint = useTurnedByHand(at);
  useLeaning(at);
  return (
    <StageFirst {...first} paint={paint}>
      <div ref={at} className="pg-ring-room">
        <div className="pg-ring">
          {art.cards.map((card, i) => (
            <div key={card.src} className="pg-card" style={{ '--n': i, '--lit': litAt(i * APART).toFixed(2) }}>
              <Pic art={card} className="pg-fill" first={[0, 1, art.cards.length - 1].includes(i)} />
            </div>
          ))}
        </div>
      </div>
    </StageFirst>
  );
}

/** Between the parts: the same cards on a curved wall, seen from its middle. */
export function GalleryBand({ art }) {
  const band = useRef(null);
  const live = useLive();
  useGoingPast(band, paintWall);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="gallery-band">
      <div className="pg-wall-room">
        <div className="pg-wall">
          {Array.from({ length: WALL }, (_, i) => (
            <div key={i} className="pg-card" style={{ '--n': i }}>
              {live ? <Pic art={art.cards[i % art.cards.length]} className="pg-fill" /> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function GalleryClose({ art, page, memberships }) {
  const pic = useRef(null);
  const live = useLive();
  useGoingPast(pic, paintHung);
  return (
    <StageClose page={page} memberships={memberships}>
      <div ref={pic} className="pg-fill">
        <div className="pg-hung">{live ? <Pic art={art.close} className="pg-fill" /> : null}</div>
      </div>
    </StageClose>
  );
}
