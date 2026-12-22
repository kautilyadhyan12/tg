import { useCallback, useRef } from 'react';
import { Clock, MapPin } from 'lucide-react';
import Jump from './websiteJump';
import { PHONE_MEDIA } from './websiteArt';
import { useLive } from './websiteDrawn';
import { ease, useGoingPast, useHeldScreen } from './websiteMotion';
import { SEE_YOU, closingWords, comicWords, withStop } from './websiteStory';

// THE COMIC (ROADMAP Stage 2 item 29, Q13-a; spec Part 3 §16.11), the first moving design of Kd's video, as he approved it in
// the demo of 2026-12-18: a comic book's page whose panels the view reads one by one as the visitor scrolls, each drawn in from
// pencil to ink as it is reached; the story once more in a strip between the parts; the last picture with the way to begin.
// The drawings are KWAZO's for the business's kind, never its own place, so none is read out or opens full size. What is over
// the drawings is the business's own words, said again in full by the page under them (`data-story`).

/** A drawing, its pencil under its ink: `--ink` on its panel, 0 to 1, is how much of it is inked. The first is in the page as
 *  it arrives; the others wait for the page's code, as the business's photos do (Q14-a), and then give way to them, so the
 *  prices and the form are never later for them. None waits to be near: the strip's would come after its empty boxes had. */
function Drawing({ art, first = false }) {
  const live = useLive();
  if (!first && !live) return <div className="pg-art" />;
  return (
    <div className="pg-art" style={art.at === undefined ? undefined : { '--pg-at': art.at }}>
      {['pg-pencil', 'pg-inked'].map((layer) => (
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

const between = (a, b, k) => a + (b - a) * k;
/** The panels in the order the view reads them; null is the whole page. A phone shows the whole page first. */
const WIDE = ['a', 'b', 'c', 'd', 'e', null];
const NARROW = [null, 'b', 'c', 'd', 'e', null];

/** The held page at `p`, 0 to 1. At 0 the styles have it where it stands (`.pg-book` in websiteMoving.css), so the page the
 *  server drew does not move when its code comes. */
function paintBook(book, p, moving) {
  const pin = book.parentElement;
  const W = pin.clientWidth;
  const H = pin.clientHeight;
  book.style.willChange = moving ? 'transform' : '';
  const panels = [...book.querySelectorAll('[data-panel]')];
  if (p === 0 || W === 0 || H === 0) {
    book.style.transform = '';
    for (const el of panels) el.style.removeProperty('--ink');
    return;
  }
  const order = W < 760 ? NARROW : WIDE;
  const view = (key) => {
    const el = key === null ? null : book.querySelector(`[data-panel="${key}"]`);
    if (el === null) return { s: 1, x: 0, y: 0 };
    const s = Math.min(W < 760 ? 1.6 : 2.2, (W * 0.94) / el.offsetWidth, (H * 0.92) / el.offsetHeight);
    return {
      s,
      x: W / 2 - book.offsetLeft - (el.offsetLeft + el.offsetWidth / 2) * s,
      y: H / 2 - book.offsetTop - (el.offsetTop + el.offsetHeight / 2) * s,
    };
  };
  const at = p * (order.length - 1);
  const i = Math.min(order.length - 2, Math.floor(at));
  const k = ease((at - i - 0.18) / 0.64);
  const from = view(order[i]);
  const to = view(order[i + 1]);
  book.style.transform = `translate(${between(from.x, to.x, k).toFixed(2)}px, ${between(from.y, to.y, k).toFixed(2)}px) scale(${between(from.s, to.s, k).toFixed(4)})`;
  panels.forEach((el, j) => el.style.setProperty('--ink', j === 0 ? '1' : ease((at - j + 0.55) / 0.5).toFixed(3)));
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
  const words = comicWords({ orgType: page.orgType, highlights, offer: page.offer ?? null, facilities, today: open ? today : null });
  const headline = page.headline ?? '';
  return (
    <div className="pg-tall" ref={tall}>
      <div className="pg-pin">
        <div className="pg-book">
          <div className="pg-panel pg-panel-a" data-panel="a" data-testid="comic-panel">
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
