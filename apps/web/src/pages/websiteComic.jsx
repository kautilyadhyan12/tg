import { useCallback, useEffect, useRef } from 'react';
import { Clock, MapPin } from 'lucide-react';
import Jump from './websiteJump';
import { PHONE_MEDIA } from './websiteArt';
import { useLive } from './websiteDrawn';
import { WIDE, paintBook } from './websiteComicBook';
import { heldAt, useGoingPast, useHeldScreen, useMoves } from './websiteMotion';
import { SEE_YOU, closingWords, comicWords, withStop } from './websiteStory';

// THE COMIC (ROADMAP Stage 2 item 29, Q13-a; spec Part 3 §16.11), the first moving design of Kd's video, as he approved it in
// the demo of 2026-12-18: a comic book's page whose panels the view reads one by one as the visitor scrolls, each drawn in from
// pencil to ink as it is reached; the story once more in a strip between the parts; the last picture with the way to begin.
// The drawings are KWAZO's for the business's kind, never its own place, so none is read out or opens full size. What is over
// the drawings is the business's own words, said again in full by the page under them (`data-story`).

/** A drawing, its pencil under its ink: `--ink` on its panel, 0 to 1, is how much of it is inked. The first is in the page as
 *  it arrives; the others wait for the page's code, as the business's photos do (Q14-a), and then give way to them, so the
 *  prices and the form are never later for them. None waits to be near: the strip's would come after its empty boxes had. Where
 *  nothing is inked in as it is reached, the first drawing's place and a still page (Q14-b), there is no pencil to draw. */
function Drawing({ art, first = false }) {
  const live = useLive();
  const { on } = useMoves();
  if (!first && !live) return <div className="pg-art" />;
  return (
    <div className="pg-art" style={art.at === undefined ? undefined : { '--pg-at': art.at }}>
      {(on && !first ? ['pg-pencil', 'pg-inked'] : ['pg-inked']).map((layer) => (
        <picture key={layer}>
          <source media={PHONE_MEDIA} srcSet={art.phone} />
          <img className={layer} src={art.src} alt="" width={720} height={480} fetchPriority={first ? undefined : 'low'} decoding="async" draggable={false} />
        </picture>
      ))}
    </div>
  );
}

function Panel({ art, at, words }) {
  const { say, note, offer } = words;
  return (
    <figure className={`pg-panel pg-panel-${at}`} data-panel={at} data-story aria-hidden="true" data-testid="comic-panel">
      {say !== null || note !== null || offer !== null ? (
        <figcaption className={offer !== null ? 'pg-strip pg-strip-offer' : 'pg-strip'}>
          {say !== null ? <p className="pg-say">{say}</p> : null}
          {note !== null ? (
            <p className="pg-note">
              <b>{withStop(note.title)}</b> {note.line !== '' ? <span>{withStop(note.line)}</span> : null}
            </p>
          ) : null}
          {offer !== null ? (
            <p className="pg-note">
              <b>{withStop(offer.title)}</b> {offer.line}
            </p>
          ) : null}
        </figcaption>
      ) : null}
      <Drawing art={art} />
    </figure>
  );
}

/** The first screen: the business's name, headline, town and today's hours, and its buttons, over the first panel; then the
 *  story. `facts` is what visitors may see and nothing else. */
export function ComicFirst({ page, today, open, highlights, facilities, buttons, panels }) {
  const tall = useRef(null);
  const paint = useCallback((p, moving) => {
    const book = tall.current?.querySelector('.pg-book') ?? null;
    if (book !== null) paintBook(book, p, moving);
  }, []);
  useHeldScreen(tall, paint);
  /** The keyboard on one of the first picture's buttons while the view is on another picture: back to the start, where the
   *  button can be seen. A press by a mouse or a finger lands on one in sight, and nothing moves from under it. A visitor back
   *  from another tab or window is where they were: the browser tells the button it left again, which is no keyboard. */
  const leftOn = useRef(null);
  useEffect(() => {
    const leaving = () => {
      leftOn.current = document.activeElement;
    };
    window.addEventListener('blur', leaving);
    return () => window.removeEventListener('blur', leaving);
  }, []);
  const toStart = (e) => {
    const cameBack = e.target === leftOn.current;
    leftOn.current = null;
    if (cameBack || !e.target.matches(':focus-visible') || heldAt(tall.current, tall.current.firstElementChild) === 0) return;
    tall.current.scrollIntoView?.({ behavior: 'instant', block: 'start' });
  };
  const words = comicWords({ orgType: page.orgType, highlights, offer: page.offer ?? null, facilities, today: open ? today : null });
  const headline = page.headline ?? '';
  return (
    <div className="pg-tall" ref={tall}>
      <div className="pg-pin">
        <div className="pg-book">
          <div className="pg-panel pg-panel-a" data-panel="a" data-testid="comic-panel" onFocus={toStart}>
            <div className="pg-strip">
              <div className="pg-title">
                {headline !== '' ? (
                  <>
                    <p className="pg-kicker">{page.name}</p>
                    <h1 className="pg-name pg-headline">{headline}</h1>
                  </>
                ) : (
                  <h1 className="pg-name">{page.name}</h1>
                )}
                {page.city || today !== null ? (
                  <p className="pg-meta">
                    {page.city ? (
                      <span>
                        <MapPin aria-hidden="true" className="pg-ic" /> {page.city}
                      </span>
                    ) : null}
                    {today !== null ? (
                      <span>
                        <Clock aria-hidden="true" className="pg-ic" /> {today}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>
              {buttons}
            </div>
            <Drawing art={panels[0]} first />
          </div>
          {words.map((one, i) => (
            <Panel key={WIDE[i + 1]} at={WIDE[i + 1]} art={panels[i + 1]} words={one} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The story's order in the strip between the parts. */
const STRIP = [1, 2, 5, 4, 3, 6];

/** The strip: the drawings once more, running past and inked in as the page goes by. No words on it. */
export function ComicBand({ panels }) {
  const band = useRef(null);
  useGoingPast(band);
  return (
    <div className="pg-band" ref={band} data-story aria-hidden="true" data-testid="comic-band">
      <div className="pg-track">
        {STRIP.map((n, k) => (
          <div key={n} className="pg-panel pg-cell" style={{ '--k': k }}>
            <Drawing art={panels[n - 1]} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The last picture: leaving after the first visit, and the way to begin one. */
export function ComicClose({ page, memberships, panels }) {
  const { title, line, button, to } = closingWords({ name: page.name, memberships });
  return (
    <div className="pg-close" data-story data-testid="comic-close">
      <div className="pg-panel pg-close-pic" aria-hidden="true">
        <div className="pg-strip">
          <p className="pg-say">{SEE_YOU}</p>
        </div>
        <Drawing art={panels[5]} />
      </div>
      <div className="pg-close-words">
        <h2 className="pg-h2">{title}</h2>
        {line !== null ? <p className="pg-text">{line}</p> : null}
        {button !== null ? (
          <Jump to={to} className="pg-btn">
            {button}
          </Jump>
        ) : null}
      </div>
    </div>
  );
}
