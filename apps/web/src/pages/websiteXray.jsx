import { useEffect, useRef } from 'react';
import { useLive } from './websiteDrawn';
import { hearsMouse, useGoingPast, useMoves } from './websiteMotion';
import { Pic, StageClose, StageFirst } from './websiteStage';
import { paintScan, paintScanBand, paintScanClose } from './websiteStagePaint';

// X-RAY (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: a line of light crosses a
// drawn room as the visitor scrolls, and the room's plan is seen where it has just been. On a computer the mouse is a lens onto the
// plan; on a phone a tap opens it for a moment.

/** The room with its line, and the plan behind the line. The first screen has both as it arrives. */
function Scan({ art, first = false, lens = false }) {
  const live = useLive();
  if (!first && !live) return null;
  return (
    <div className="pg-scan">
      <Pic art={art.room} className="pg-fill" first={first} />
      <div className="pg-scan-window">
        <div className="pg-scan-plan">
          <Pic art={art.plan} className="pg-fill" first={first} />
        </div>
      </div>
      <div className="pg-scan-line" />
      {lens ? (
        <div className="pg-lens">
          <div className="pg-lens-plan">
            <Pic art={art.plan} className="pg-fill" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** How long a tap keeps the lens open, in milliseconds. */
const TAP_MS = 1400;

/** The lens, where the mouse is over the picture, or where a finger tapped it. */
function useLens(at) {
  const { on } = useMoves();
  useEffect(() => {
    const pin = at.current?.closest('.pg-pin') ?? null;
    const lens = pin?.querySelector('.pg-lens') ?? null;
    if (!on || lens === null) return undefined;
    const heard = hearsMouse(pin);
    let turn = 0;
    let shutting;
    let spot = null;
    const draw = () => {
      turn = 0;
      lens.dataset.open = spot === null ? 'no' : 'yes';
      if (spot === null) return;
      const box = lens.parentElement.getBoundingClientRect();
      const [x, y] = [spot[0] - box.left, spot[1] - box.top];
      lens.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      lens.firstElementChild.style.transform = `translate(${(-x).toFixed(1)}px, ${(-y).toFixed(1)}px)`;
    };
    const go = (to) => {
      spot = to;
      if (turn === 0) turn = requestAnimationFrame(draw);
    };
    const moved = (e) => {
      if (e.pointerType === 'mouse') go([e.clientX, e.clientY]);
    };
    const left = (e) => {
      if (e.pointerType === 'mouse') go(null);
    };
    const tapped = (e) => {
      if (e.target.closest('a, button') !== null) return;
      clearTimeout(shutting);
      go([e.clientX, e.clientY]);
      shutting = setTimeout(() => go(null), TAP_MS);
    };
    heard.addEventListener('pointermove', moved);
    heard.addEventListener('pointerleave', left);
    heard.addEventListener('click', tapped);
    return () => {
      heard.removeEventListener('pointermove', moved);
      heard.removeEventListener('pointerleave', left);
      heard.removeEventListener('click', tapped);
      clearTimeout(shutting);
      cancelAnimationFrame(turn);
    };
  }, [at, on]);
}

export function XrayFirst({ art, ...first }) {
  const at = useRef(null);
  const { on } = useMoves();
  useLens(at);
  return (
    <StageFirst {...first} paint={paintScan}>
      <div ref={at} className="contents">
        <Scan art={art} first lens={on} />
      </div>
    </StageFirst>
  );
}

export function XrayBand({ art }) {
  const band = useRef(null);
  useGoingPast(band, paintScanBand);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="xray-band">
      <Scan art={art} />
    </div>
  );
}

export function XrayClose({ art, page, memberships }) {
  const pic = useRef(null);
  useGoingPast(pic, paintScanClose);
  return (
    <StageClose page={page} memberships={memberships}>
      <div ref={pic} className="pg-fill">
        <Scan art={art} />
      </div>
    </StageClose>
  );
}
