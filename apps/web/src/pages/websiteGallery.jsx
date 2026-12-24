import { useEffect, useMemo, useRef } from 'react';
import { useLive } from './websiteDrawn';
import { hearsMouse, useGoingPast, useMoves } from './websiteMotion';
import { shapeOf } from './websiteFrames';
import { APART, WALL, cardFor, glide, litAt, onRing } from './websiteRing';
import { Pic, StageClose, StageFirst } from './websiteStage';
import { paintHung, paintRing, paintWall } from './websiteStagePaint';

// 3D GALLERY (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: a ring of cards, seen a little
// from above, that turns as the visitor scrolls and can be dragged round. On the cards are the photos the business adds for the wheel (Kd,
// 2026-12-24), each on a card of its own shape, whole, and KWAZO's rooms where it has too few (`onRing`). A press opens a photo full size.

/** How far a drag of one point turns the ring, in degrees. */
const DRAGGED = 0.22;
/** A press that moves no further than this, in points, is a press, not a drag. */
const A_PRESS = 6;
/** Held still this long before it is let go, in milliseconds, the ring is not thrown. */
const HELD_MS = 80;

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
    const heard = hearsMouse(box);
    let began = 0;
    let from = null;
    let movedAt = 0;
    let turn = 0;
    const roll = () => {
      Object.assign(state, glide(state));
      again();
      const home = state.speed === 0 && state.spin % APART === 0;
      turn = home ? 0 : requestAnimationFrame(roll);
      // Whole turns by hand are none.
      if (home) state.spin %= 360;
    };
    /** `thrown`: it goes on the way it was going. */
    const letGo = (thrown) => {
      if (from === null) return;
      from = null;
      if (!thrown) state.speed = 0;
      delete box.dataset.held;
      if (turn === 0) turn = requestAnimationFrame(roll);
    };
    const down = (e) => {
      // A second finger: two of them zoom the page.
      if (!e.isPrimary) letGo(false);
      if (!e.isPrimary || e.button !== 0) return;
      const { top, bottom } = box.getBoundingClientRect();
      if (heard !== box && (e.clientY < top || e.clientY > bottom)) return;
      cancelAnimationFrame(turn);
      turn = 0;
      from = e.clientX;
      began = from;
      movedAt = e.timeStamp;
      state.speed = 0;
      box.dataset.held = '';
    };
    const moved = (e) => {
      if (from === null || !e.isPrimary) return;
      // Let go outside the window, where the page is not told.
      if (e.buttons === 0) {
        letGo(false);
        return;
      }
      movedAt = e.timeStamp;
      // Dragged, the pointer is the ring's until it is let go, so nothing under it is pressed.
      if (Math.abs(e.clientX - began) > A_PRESS) box.setPointerCapture?.(e.pointerId);
      state.speed = (e.clientX - from) * DRAGGED;
      state.spin += state.speed;
      from = e.clientX;
      again();
    };
    const up = (e) => letGo(e.timeStamp - movedAt < HELD_MS);
    const cancelled = () => letGo(false);
    heard.addEventListener('pointerdown', down);
    heard.addEventListener('pointermove', moved);
    // Wherever on the page it is let go.
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelled);
    return () => {
      heard.removeEventListener('pointerdown', down);
      heard.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelled);
      cancelAnimationFrame(turn);
      delete box.dataset.held;
      Object.assign(state, { spin: 0, speed: 0 });
      again();
    };
  }, [at, on, hand]);
  return hand;
}

/** What leans towards the mouse, and how far, in degrees. One whose Join is open stands still: it is being filled in. */
const LEANS = '.pg-plan:not(.pg-plan-open), .pg-coach, .pg-frame';
const LEAN = 7;
/** What of `LEANS` the mouse is over: in Your website, whose Change button lies over the part, what is under the button. */
function leansAt(e) {
  const over = e.target.closest?.(LEANS) ?? null;
  if (over !== null || !e.target.closest?.('[data-covered]')) return over;
  return document.elementsFromPoint?.(e.clientX, e.clientY).map((el) => el.closest(LEANS)).find((el) => el !== null) ?? null;
}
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
      const over = leansAt(e);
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
    // Scrolled from under the mouse, which has not moved.
    document.addEventListener('scroll', gone, { capture: true, passive: true });
    return () => {
      page.removeEventListener('pointermove', moved);
      page.removeEventListener('pointerleave', gone);
      document.removeEventListener('scroll', gone, { capture: true });
      cancelAnimationFrame(turn);
      gone();
    };
  }, [at, on]);
}

/** The sides of a card for the styles: a photo's own shape, or KWAZO's. */
const sides = (card, shape) => {
  if (card.photo === undefined) return {};
  const { w, h } = cardFor(shape(card.photo));
  return { '--w': w.toFixed(4), '--h': h.toFixed(4) };
};
/** The widest of `cards`, never less than KWAZO's: how far apart they all stand. */
const widest = (cards, shape) => ({ '--wide': Math.max(1, ...cards.map((card) => (card.photo === undefined ? 1 : cardFor(shape(card.photo)).w))).toFixed(4) });

/** What a card shows. A photo comes after the page's code, which it would hold up (Q14-a); on a card it is drawn from its small copy.
 *  Until then its place is there, in the line colour. */
function OnCard({ card, first = false, learn }) {
  const live = useLive();
  if (card.photo === undefined) return <Pic art={card.art} className="pg-fill" first={first} />;
  if (!live) return <span className="pg-fill" />;
  const { photo } = card;
  return <img className="pg-fill" src={photo.src} alt="" decoding="async" fetchPriority={first ? undefined : 'low'} draggable={false} onLoad={shapeOf(photo) === null ? learn(photo) : undefined} />;
}

/** The photo whose card was pressed. */
const pressedOn = (photos, open) => (e) => {
  const key = e.target.closest('[data-photo]')?.dataset.photo;
  const photo = photos.find((one) => one.key === key);
  if (photo !== undefined) open(photo);
};

/** `wheel`: the business's own photos for it, `shape(photo)` how wide each is for its height, `learn(photo)` told so by one that has just
 *  loaded, and `open(photo)` shows one full size. */
export function GalleryFirst({ art, wheel, ...first }) {
  const at = useRef(null);
  const { paint, again } = useTurnedByHand(at);
  useLeaning(at);
  const cards = onRing(wheel.photos, art.cards);
  // A picture that has just come is as bright as its card's place makes it, wherever the ring has been turned to.
  useEffect(again);
  return (
    <StageFirst
      {...first}
      paint={paint}
      more={
        wheel.photos.length === 0 ? null : (
          <button type="button" className="pg-btn pg-btn-2 pg-keys" onClick={() => wheel.open(wheel.photos[0])}>
            See our photos
          </button>
        )
      }
    >
      <div ref={at} className="pg-ring-room" style={widest(cards, wheel.shape)} onClick={pressedOn(wheel.photos, wheel.open)}>
        <div className="pg-ring">
          {cards.map((card, i) => (
            <div key={i} className="pg-card" data-photo={card.photo?.key} style={{ '--n': i, '--lit': litAt(i * APART).toFixed(2), ...sides(card, wheel.shape) }}>
              <OnCard card={card} first={[0, 1, cards.length - 1].includes(i)} learn={wheel.learn} />
            </div>
          ))}
        </div>
      </div>
    </StageFirst>
  );
}

/** Between the parts: the same cards on a curved wall, seen from its middle. */
export function GalleryBand({ art, wheel }) {
  const band = useRef(null);
  const live = useLive();
  useGoingPast(band, paintWall);
  const cards = onRing(wheel.photos, art.cards);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="gallery-band" style={widest(cards, wheel.shape)} onClick={pressedOn(wheel.photos, wheel.open)}>
      <div className="pg-wall-room">
        <div className="pg-wall">
          {Array.from({ length: WALL }, (_, i) => cards[i % cards.length]).map((card, i) => (
            <div key={i} className="pg-card" data-photo={card.photo?.key} style={{ '--n': i, ...sides(card, wheel.shape) }}>
              {live ? <OnCard card={card} learn={wheel.learn} /> : null}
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
