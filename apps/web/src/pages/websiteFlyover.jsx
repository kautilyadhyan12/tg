import { useRef } from 'react';
import { useLive } from './websiteDrawn';
import { useGoingPast } from './websiteMotion';
import { Pic, StageClose, StageFirst } from './websiteStage';
import { paintFlight, paintFlightBand, paintFlightClose } from './websiteStagePaint';

// FLYOVER (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11), as Kd approved it in the demo of 2026-12-18: the business's kind of place
// seen from above, whole at first; then the view comes down and glides over it, from the door to the far end, a part for each stop.

/** The place, on the page's own paper: there is nothing round it, so it has no edge to be seen. */
function Place({ art, first = false }) {
  return (
    <div className="pg-place">
      <Pic art={art} className="pg-fill" first={first} />
    </div>
  );
}

export function FlyoverFirst({ art, ...first }) {
  return (
    <StageFirst {...first} paint={paintFlight} pictures={art.stops}>
      <Place art={art.place} first />
    </StageFirst>
  );
}

/** Between the parts: close over the place, from one end to the other. Still, it is the middle of it. */
export function FlyoverBand({ art }) {
  const band = useRef(null);
  const live = useLive();
  useGoingPast(band, paintFlightBand);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="flyover-band">
      <div className="pg-sky">{live ? <Place art={art.place} /> : null}</div>
    </div>
  );
}

export function FlyoverClose({ art, page, memberships }) {
  const pic = useRef(null);
  const live = useLive();
  useGoingPast(pic, paintFlightClose);
  return (
    <StageClose page={page} memberships={memberships}>
      <div ref={pic} className="pg-fill">
        {live ? <Place art={art.place} /> : null}
      </div>
    </StageClose>
  );
}
