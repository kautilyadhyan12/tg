import { useRef } from 'react';
import { useLive } from './websiteDrawn';
import { useGoingPast, useMoves } from './websiteMotion';
import { Pic, StageClose, StageFirst } from './websiteStage';
import { paintSteps } from './websiteStagePaint';

// PULL-BACK (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: the first screen
// starts close up on one thing and pulls back, picture into picture, until the whole room is there. The pictures are KWAZO's for
// the business's kind; the business's own photos are whole, in the parts below.

/** The pictures, the closest on top. Only a page that moves has more than the one it stands on (`rest`), asked for once the page's
 *  code is there. */
function Steps({ steps, rest = 0 }) {
  const live = useLive();
  const { on } = useMoves();
  if (rest !== 0 && !live) return null;
  return (
    <div className="pg-steps">
      {steps.map((art, i) =>
        i === rest || (on && live) ? (
          <div key={art.src} className="pg-step" data-step={i} style={{ zIndex: steps.length - i }}>
            <Pic art={art} className="pg-fill" first={i === 0 && rest === 0} />
          </div>
        ) : null,
      )}
    </div>
  );
}

export function PullFirst({ art, ...first }) {
  return (
    <StageFirst {...first} paint={paintSteps}>
      <Steps steps={art} />
    </StageFirst>
  );
}

/** Between the parts: the same pull, in a strip. Still, it is the whole room. */
export function PullBand({ art }) {
  const band = useRef(null);
  useGoingPast(band, paintSteps);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="pull-band">
      <Steps steps={art} rest={art.length - 1} />
    </div>
  );
}

export function PullClose({ art, page, memberships }) {
  const live = useLive();
  return (
    <StageClose page={page} memberships={memberships}>
      <div className="pg-steps">{live ? <Pic art={art.at(-1)} className="pg-fill" /> : null}</div>
    </StageClose>
  );
}
