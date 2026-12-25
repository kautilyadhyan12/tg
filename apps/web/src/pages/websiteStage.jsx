import { useCallback, useRef } from 'react';
import Jump from './websiteJump';
import { useBackToStart, useHeldScreen, useMoves } from './websiteMotion';
import { UPRIGHT, paintWords } from './websiteStagePaint';
import { CloseWords, TopTitle } from './websiteTop';

// THE FIRST SCREEN THAT EVERY MOVING DESIGN BUT THE COMIC HAS (ROADMAP Stage 2 item 29, Q13-b and Q13-c; spec Part 3 §16.11), as
// Kd approved it in the demo of 2026-12-18: a picture that moves, KWAZO's own for the business's kind, and beside it (under it on
// a phone) the business's name with its buttons, then a stop for each thing a visitor comes to find. The stops are there only
// while the page moves: still, the prices and the form are right under this screen.

/** A picture at a phone's size and a computer's. The first of the page is asked for at once and
 *  drawn with the page: a browser may leave a resting picture that is decoded later undrawn until something moves. The others come after
 *  the photos. */
export function Pic({ art, className, first = false }) {
  return (
    <picture>
      <source media={UPRIGHT} srcSet={art.phone} />
      <img className={className} src={art.src} alt="" fetchPriority={first ? undefined : 'low'} decoding={first ? 'sync' : 'async'} draggable={false} />
    </picture>
  );
}

/** One stop: which it is, its title, what the business says there, and the way to that part of the page. Words visitors read on
 *  the page as well are marked (`data-own`). `picture`: a drawing over them, on a computer, where the design has one; a phone never fetches it. */
function Stop({ stop, n, of, picture }) {
  const { title, words, plans, long, chips, more, address, today, button } = stop;
  return (
    <div className="pg-side pg-stop" data-story>
      <div className="pg-stop-card">
        {picture !== undefined ? <img className="pg-stop-pic" src={picture} alt="" loading="lazy" decoding="async" draggable={false} /> : null}
        {of > 1 ? (
          <p className="pg-stop-n">
            {n} of {of}
          </p>
        ) : null}
        <p className="pg-stop-h">{title}</p>
        {words !== undefined ? (
          <p className="pg-stop-words" data-own>
            {words}
          </p>
        ) : null}
        {plans !== undefined ? (
          <ul className="pg-stop-plans" data-long={long ? 'long' : undefined}>
            {plans.map((m) => (
              <li key={m.typeId}>
                <span data-own>{m.name}</span>
                <b data-own>{m.per === '' ? m.amount : `${m.amount} ${m.per}`}</b>
              </li>
            ))}
          </ul>
        ) : null}
        {chips !== undefined ? (
          <ul className="pg-stop-chips">
            {chips.map((chip) => (
              <li key={chip} data-own>
                {chip}
              </li>
            ))}
            {more > 0 ? <li>and {more} more</li> : null}
          </ul>
        ) : null}
        {address !== undefined && address !== null ? (
          <p className="pg-stop-words" data-own>
            {address}
          </p>
        ) : null}
        {today !== undefined && today !== null ? (
          <p className="pg-stop-today" data-own>
            {today}
          </p>
        ) : null}
        {button !== undefined ? (
          <Jump to={button.to} className={button.quiet ? 'pg-btn pg-btn-2' : 'pg-btn'} aside>
            {button.words}
          </Jump>
        ) : null}
      </div>
    </div>
  );
}

/** The first screen. `more` stands after the buttons. `children` is the design's picture and `paint(picture, p, n)` moves it past its `n` stops, 0 to 1, null for the still one.
 *  `today`: today's hours, as the top of every look says them; `stops`: `stageStops`; `pictures`: a drawing for each, by its key. `longer`: how
 *  many screens more than its stops it takes to scroll through; `says(pin, p)` shows its words; `aside` stands over the picture; `pin`: a ref for the screen
 *  that is held. */
export function StageFirst({ page, today, stops, buttons, paint, pictures = {}, more = null, longer = 0, says = paintWords, aside = null, pin = null, children }) {
  const tall = useRef(null);
  const { on } = useMoves();
  const move = useCallback(
    (p, moving) => {
      const held = tall.current?.firstElementChild ?? null;
      if (held === null) return;
      // The picture first: it may ask how wide it is, which costs nothing while nobody has written yet.
      // At rest at the very top it is the still picture; at rest anywhere else it stays as it is.
      paint(held.firstElementChild, p === 0 && !moving ? null : p, stops.length);
      says(held, p);
    },
    [paint, says, stops.length],
  );
  useHeldScreen(tall, move);
  const toStart = useBackToStart(tall);
  const size = (page.headline ?? '') !== '' ? page.headline.length : page.name.length;
  return (
    <div className="pg-tall" ref={tall} style={{ '--pg-screens': stops.length + 2 + longer }}>
      <div className="pg-pin pg-stage" ref={pin} data-testid="stage">
        <div className="pg-stage-art" aria-hidden="true">
          {children}
        </div>
        <div className="pg-side pg-opening" data-long={size > 60 ? 'longer' : size > 28 ? 'long' : undefined} onFocus={toStart}>
          <TopTitle page={page} today={today} />
          {buttons}
          {more}
          {on ? (
            <p className="pg-scroll-hint" data-story aria-hidden="true">
              Scroll down
            </p>
          ) : null}
        </div>
        {on ? (
          <div className="pg-stops" aria-hidden="true">
            {stops.map((stop, i) => (
              <Stop key={stop.key} stop={stop} n={i + 1} of={stops.length} picture={pictures[stop.key]} />
            ))}
          </div>
        ) : null}
        {aside}
      </div>
    </div>
  );
}

/** The last picture (`children`), and the way to begin. */
export function StageClose({ page, memberships, children }) {
  return (
    <div className="pg-close" data-story data-testid="stage-close">
      <div className="pg-close-pic" aria-hidden="true">
        {children}
      </div>
      <CloseWords page={page} memberships={memberships} />
    </div>
  );
}
