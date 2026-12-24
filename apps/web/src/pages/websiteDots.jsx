import { useCallback, useRef } from 'react';
import { LiveDots } from './websiteCanvas';
import { startField } from './websiteField';
import { useGoingPast } from './websiteMotion';
import { StageClose, StageFirst } from './websiteStage';
import { besidePicture } from './websiteStagePaint';

// DOTS (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: a figure of the business's kind made
// of dots, in front of a sun in the business's colour. The dots fly apart while the visitor scrolls and come back together when they
// stop; the mouse, or a tap, pushes them.

const LAYERS = ['sun', 'figure'];
/** The dots as they arrive, and the canvas they fly on once the page moves. `past`: where on the page they are (`startField`). */
function Field({ past, still = '', ...dots }) {
  const { low } = dots.art;
  const start = useCallback((box, canvas, pick) => startField(box, canvas, pick, { low, past }), [low, past]);
  return <LiveDots {...dots} start={start} data="light" layers={LAYERS} name="spots" className={`pg-field ${still}`} taps />;
}

/** Dots that a scroll moves: `runs` for them, and `scrolled`, 0 to 1. `whole`: where they stand when nothing has been scrolled. */
function useScrolled(whole) {
  const field = useRef(null);
  const at = useRef(whole);
  const runs = useCallback((going) => {
    field.current = going;
    going?.set(at.current);
  }, []);
  const scrolled = useCallback(
    (_box, p) => {
      at.current = p ?? whole;
      field.current?.set(at.current);
    },
    [whole],
  );
  return { runs, scrolled };
}
/** The middle of the window, where the dots of the band and of the last picture are together. */
const MIDDLE = 0.5;

export function DotsFirst({ art, ...first }) {
  const { runs, scrolled } = useScrolled(0);
  return (
    <StageFirst {...first} paint={scrolled}>
      <Field art={art} phone="phone" wide="wide" isWide={besidePicture} colour={first.page.colour} runs={runs} past={null} />
    </StageFirst>
  );
}

export function DotsBand({ art, page }) {
  const band = useRef(null);
  const { runs, scrolled } = useScrolled(MIDDLE);
  useGoingPast(band, scrolled);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="dots-band">
      <Field art={art} phone="rowphone" wide="row" colour={page.colour} runs={runs} past="band" still="pg-field-row" />
    </div>
  );
}

export function DotsClose({ art, page, memberships }) {
  const pic = useRef(null);
  const { runs, scrolled } = useScrolled(MIDDLE);
  useGoingPast(pic, scrolled);
  return (
    <StageClose page={page} memberships={memberships}>
      <div ref={pic} className="pg-fill">
        <Field art={art} phone="close" wide="close" colour={page.colour} runs={runs} past="close" still="pg-field-close" />
      </div>
    </StageClose>
  );
}
