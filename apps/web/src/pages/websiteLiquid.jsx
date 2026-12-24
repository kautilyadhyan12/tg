import { useCallback, useRef } from 'react';
import { LiveDots } from './websiteCanvas';
import { startFlow } from './websiteFlow';
import { useGoingPast } from './websiteMotion';
import { StageClose, StageFirst } from './websiteStage';
import { besidePicture } from './websiteStagePaint';

// LIQUID (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: the business's colour flows
// over the first screen in dots and gathers into a figure of its kind, under a sun, and flows on as the visitor scrolls.

const LAYERS = ['flow', 'shape'];
/** The dots as they arrive, and the canvas they flow on once the page moves. */
const Dots = ({ still = '', ...dots }) => <LiveDots {...dots} start={startFlow} data="grid" layers={LAYERS} name="drops" className={`pg-flow ${still}`} />;

/** How far the flow goes on over a whole scroll. */
const FAR = 4;

/** A flow that a scroll moves: `runs` for its dots, and `scrolled`, 0 to 1, null for its start. */
function useScrolledFlow() {
  const flow = useRef(null);
  const runs = useCallback((going) => {
    flow.current = going;
  }, []);
  const scrolled = useCallback((_box, p) => flow.current?.set((p ?? 0) * FAR), []);
  return { runs, scrolled };
}

export function LiquidFirst({ art, ...first }) {
  const { runs, scrolled } = useScrolledFlow();
  return (
    <StageFirst {...first} paint={scrolled}>
      <Dots art={art} phone="phone" wide="wide" isWide={besidePicture} colour={first.page.colour} runs={runs} />
    </StageFirst>
  );
}

export function LiquidBand({ art, page }) {
  const band = useRef(null);
  const { runs, scrolled } = useScrolledFlow();
  useGoingPast(band, scrolled);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="liquid-band">
      <Dots art={art} phone="rowphone" wide="row" colour={page.colour} runs={runs} still="pg-flow-row" />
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
