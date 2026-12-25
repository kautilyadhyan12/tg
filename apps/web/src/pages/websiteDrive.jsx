import { useCallback, useEffect, useRef, useState } from 'react';
import { paintNear, paintWords } from './websiteStagePaint';
import { WorldAround, WorldBand, WorldClose, WorldFirst } from './websiteWorld';
import { useWorld } from './websiteWorldDesk';
import { TOWN_SIGNS, townStills } from './websiteWorldStills';

// DRIVE (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it in the demo of 2026-12-25: a little town where people train, each
// kind of business its own way, and a small car that scrolling drives round its track, past a place for each stop. "Drive it yourself" gives the
// visitor the wheel: the arrow keys, the mouse or a thumb. The business's own photos stand on boards along the track, whole.

const DRIVE = { code: () => import('./websiteTown').then(({ townOf }) => townOf), signs: TOWN_SIGNS, stills: { ...townStills, band: null } };

export const DriveAround = (props) => <WorldAround {...props} style={DRIVE} />;

/** Where the car is in its box while it is driven, across and down: the mouse is held on the way it is to go from there. */
const CAR_AT = [0.64, 0.5];
/** The arrow keys, and the letters that drive as they do. */
const DRIVING_KEYS = { arrowup: 'on', w: 'on', arrowdown: 'back', s: 'back', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
const TYPING = 'input, textarea, select';

/** The wheel, while the visitor has it: what they press goes to the town, and scrolling or Escape gives it back (`stop`). */
function useWheel(stage, { driving, stop, near }) {
  const { desk, run } = useWorld();
  useEffect(() => {
    const pin = stage.current;
    if (!driving || run === null || pin === null) return undefined;
    const pressed = (e) => {
      const way = DRIVING_KEYS[e.key.toLowerCase()];
      if (e.key === 'Escape') stop();
      if (way === undefined || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.(TYPING)) return;
      // Else the arrows would scroll the page.
      e.preventDefault();
      desk.press(way);
    };
    const lifted = (e) => desk.lift(DRIVING_KEYS[e.key.toLowerCase()]);
    /** Where the pull is from; null while there is none. */
    let from = null;
    const letGo = () => {
      from = null;
      desk.letGo();
    };
    const pull = (e) => desk.pull([e.clientX - from[0], e.clientY - from[1]]);
    const down = (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('a, button') !== null) return;
      const { left, top, width, height } = desk.boxes.get('first').getBoundingClientRect();
      from = e.pointerType === 'mouse' ? [left + width * CAR_AT[0], top + height * CAR_AT[1]] : [e.clientX, e.clientY];
      pin.setPointerCapture?.(e.pointerId);
      pull(e);
    };
    const moved = (e) => {
      if (from !== null && e.isPrimary) pull(e);
    };
    const up = () => {
      from = null;
      desk.pull(null);
    };
    pin.setAttribute('data-driving', '');
    run.onDrawn(near);
    window.addEventListener('keydown', pressed);
    window.addEventListener('keyup', lifted);
    window.addEventListener('blur', letGo);
    pin.addEventListener('pointerdown', down);
    pin.addEventListener('pointermove', moved);
    pin.addEventListener('pointerup', up);
    pin.addEventListener('pointercancel', up);
    document.addEventListener('scroll', stop, { capture: true, passive: true });
    return () => {
      pin.removeAttribute('data-driving');
      run.onDrawn(null);
      letGo();
      window.removeEventListener('keydown', pressed);
      window.removeEventListener('keyup', lifted);
      window.removeEventListener('blur', letGo);
      pin.removeEventListener('pointerdown', down);
      pin.removeEventListener('pointermove', moved);
      pin.removeEventListener('pointerup', up);
      pin.removeEventListener('pointercancel', up);
      document.removeEventListener('scroll', stop, { capture: true });
    };
  }, [stage, driving, run, desk, stop, near]);
}

export function DriveFirst(props) {
  const { desk, run } = useWorld();
  const stage = useRef(null);
  /** The world the visitor drives in: another one is not theirs. */
  const [driven, setDriven] = useState(null);
  const driving = run !== null && driven === run;
  /** What the words are to say, outside React: they are said as the page scrolls. */
  const said = useRef({ driving: false, near: null, p: 0 });

  const says = useCallback((pin, p) => {
    said.current.p = p;
    if (said.current.driving) paintNear(pin, said.current.near);
    else paintWords(pin, p);
  }, []);
  const near = useCallback(() => {
    const now = run.style().nearStop(desk.stops);
    if (now === said.current.near) return;
    said.current.near = now;
    stage.current.dataset.near = now === null ? 'no' : 'yes';
    paintNear(stage.current, now);
  }, [run, desk]);
  const start = () => {
    run.style().take(desk.at.first, desk.stops);
    Object.assign(said.current, { driving: true, near: undefined });
    setDriven(run);
    near();
    desk.wake();
  };
  const stop = useCallback(() => {
    if (!said.current.driving) return;
    said.current.driving = false;
    run?.style().give();
    setDriven(null);
    paintWords(stage.current, said.current.p);
    desk.wake();
  }, [run, desk]);
  // The page has gone still, or the world is made again: nobody drives in it any more.
  useEffect(() => {
    if (run === null) said.current.driving = false;
  }, [run]);
  useWheel(stage, { driving, stop, near });

  return (
    <WorldFirst
      {...props}
      stage={stage}
      longer={1.5}
      says={says}
      driving={driving}
      aside={
        run === null ? null : (
          <>
            {driving ? (
              <div className="pg-side pg-steer" role="status">
                <div className="pg-stop-card">
                  <p className="pg-stop-h">You are driving</p>
                  <p className="pg-stop-words pg-steer-keys">Use the arrow keys, or hold the mouse button where you want to go. Drive up to a sign to read it.</p>
                  <p className="pg-stop-words pg-steer-thumb">Drag your thumb the way you want to go. Drive up to a sign to read it.</p>
                </div>
              </div>
            ) : null}
            <button type="button" className="pg-btn pg-btn-2 pg-aside" onClick={driving ? stop : start}>
              {driving ? 'Stop driving' : 'Drive it yourself'}
            </button>
          </>
        )
      }
    />
  );
}
export const DriveBand = WorldBand;
export const DriveClose = WorldClose;
