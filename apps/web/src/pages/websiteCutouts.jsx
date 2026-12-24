import { useEffect, useMemo, useRef } from 'react';
import { useLive } from './websiteDrawn';
import { hearsMouse, useGoingPast, useMoves } from './websiteMotion';
import { StageClose, StageFirst } from './websiteStage';
import { BOARD, LAID, paintBoard, paintTaped } from './websiteStagePaint';

// PAPER CUTOUTS (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: drawings of a
// first visit are taped onto a paper board one after another as the visitor scrolls, and things cut out of paper float round them.

/** The drawings in the order they are laid down: arriving, greeted, a close-up, coached, the floor, leaving. */
const ORDER = [1, 2, 5, 4, 3, 6];

function Drawing({ src, first = false }) {
  return <img src={src} alt="" width={640} height={426} fetchPriority={first ? undefined : 'low'} decoding="async" draggable={false} />;
}

/** Things cut out of paper, in two flocks, the far one first: how near each flock is, and of each thing where it is, in hundredths of
 *  the box, how wide in points on a computer, how far it is turned and how near it is. They come with the page's code. */
function Floats({ cuts, flocks }) {
  const live = useLive();
  if (!live) return null;
  const one = ([x, y, w, turn, depth], i) => (
    <div key={`${String(x)} ${String(y)}`} className="pg-float" data-depth={depth} style={{ left: `${x}%`, top: `${y}%`, '--w': w }}>
      <div className="pg-bob" style={{ '--k': i }}>
        <img src={cuts[i % cuts.length]} alt="" width={240} height={240} style={{ rotate: `${turn}deg` }} fetchPriority="low" decoding="async" draggable={false} />
      </div>
    </div>
  );
  return flocks.map(({ depth, spots }, j) => (
    <div key={depth} className="pg-flock" data-depth={depth}>
      {spots.map((spot, i) => one(spot, j * spots.length + i))}
    </div>
  ));
}
const ROUND_THE_BOARD = [
  {
    depth: 19,
    spots: [
      [-2, 82, 110, 8, 18],
      [0, 24, 96, -6, 22],
      [92, 40, 90, 9, 16],
    ],
  },
  {
    depth: 30,
    spots: [
      [86, 2, 110, -10, 26],
      [88, 76, 120, 12, 34],
      [64, 88, 110, -12, 30],
    ],
  },
];
const ROUND_THE_BAND = [
  {
    depth: 22,
    spots: [
      [91, 2, 96, 10, 24],
      [44, 70, 92, 6, 20],
    ],
  },
  {
    depth: 32,
    spots: [
      [3, 4, 104, -8, 30],
      [74, 66, 110, -10, 34],
    ],
  },
];

/** How long after a scroll the cut-outs begin to bob again, in milliseconds. While the page is scrolled they go by with it, and a
 *  phone has nothing to spare for a bob nobody sees. */
const REST_MS = 180;
/** `paint`, with the bobbing held while it paints. */
function heldWhile(paint) {
  let resting;
  return (box, p) => {
    clearTimeout(resting);
    if (p === null) delete box.dataset.going;
    else {
      if (box.dataset.going === undefined) box.dataset.going = '';
      resting = setTimeout(() => delete box.dataset.going, REST_MS);
    }
    paint(box, p);
  };
}

/** The floating things lean away from the mouse, the nearer the more. */
function useLean(at) {
  const { on } = useMoves();
  useEffect(() => {
    const pin = at.current?.closest('.pg-pin') ?? null;
    if (!on || pin === null) return undefined;
    const heard = hearsMouse(pin);
    let turn = 0;
    let spot = [0, 0];
    const floats = () => pin.querySelectorAll('.pg-float');
    const draw = () => {
      turn = 0;
      for (const el of floats()) el.style.translate = `${(-spot[0] * el.dataset.depth).toFixed(1)}px ${(-spot[1] * el.dataset.depth).toFixed(1)}px`;
    };
    const moved = (e) => {
      if (e.pointerType !== 'mouse') return;
      const box = pin.getBoundingClientRect();
      spot = [((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1];
      if (turn === 0) turn = requestAnimationFrame(draw);
    };
    heard.addEventListener('pointermove', moved);
    return () => {
      heard.removeEventListener('pointermove', moved);
      cancelAnimationFrame(turn);
      for (const el of floats()) el.style.translate = '';
    };
  }, [at, on]);
}

export function CutoutsFirst({ art, ...first }) {
  const at = useRef(null);
  const live = useLive();
  const paint = useMemo(() => heldWhile(paintBoard), []);
  useLean(at);
  return (
    <StageFirst {...first} paint={paint}>
      <div ref={at} className="contents">
        <Floats cuts={art.cuts} flocks={ROUND_THE_BOARD} />
        {ORDER.map((n, j) => {
          const [x, y, w, turn] = BOARD[j];
          if (j >= LAID && !live) return null;
          return (
            <div key={n} className={j < LAID ? 'pg-laid pg-paper' : 'pg-laid pg-laid-late pg-paper'} style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, '--turn': `${turn}deg` }}>
              <Drawing src={art.drawn[n - 1]} first={j < LAID} />
            </div>
          );
        })}
      </div>
    </StageFirst>
  );
}

const TURNS = [-4, 3, -2, 4, -3, 2];

export function CutoutsBand({ art }) {
  const band = useRef(null);
  const live = useLive();
  const paint = useMemo(() => heldWhile(paintTaped), []);
  useGoingPast(band, paint);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="cutouts-band">
      <div className="pg-track">
        {ORDER.map((n, k) => (
          <div key={n} className="pg-taped">
            <div className="pg-paper" style={{ rotate: `${TURNS[k]}deg` }}>
              {live ? <Drawing src={art.drawn[n - 1]} /> : null}
            </div>
          </div>
        ))}
      </div>
      <Floats cuts={art.cuts} flocks={ROUND_THE_BAND} />
    </div>
  );
}

export function CutoutsClose({ art, page, memberships }) {
  const live = useLive();
  return (
    <StageClose page={page} memberships={memberships}>
      <div className="pg-paper pg-close-paper">{live ? <Drawing src={art.drawn[5]} /> : null}</div>
    </StageClose>
  );
}
