// YOUR CARD AND YOUR VISITS (ROADMAP Stage 2 item 29, Q4 with Q5; spec Part 3 §16.11), in Your website's side panel. The card
// is a poster with a QR that opens the website: one of three designs (Kd, 2026-12-18), in a size to print and a square to
// post. What it says is read from the website as it is saved, which is what visitors see, and the business picks among it, never types (Kd,
// 2026-12-18): the big line, the photo, which of Why choose us, the address and the phone. Its QR is read back before it is
// shown, so a card that does not open its own website is never downloaded. The visits box says how many opened the website,
// and asked to join, from the printed card, the card posted, the link, and anywhere else, in the last 30 days.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Download, Loader2, Pencil, Printer, QrCode } from 'lucide-react';
import { WEBSITE_VISIT_SOURCES } from '@app/shared';
import { gymPhotoUrl, orgService } from '../../api/orgsApi';
import { Tick } from './GymPageParts';
import { CARD_DESIGNS, CARD_MOST_HIGHLIGHTS, cardSize, printedAddress } from './websiteCard';

const DESIGN_WORDS = { photo: 'Big photo', clean: 'Clean', calm: 'Calm' };

/** The card's choices, in the side panel. `onChange(part)` opens a part of the website to change what the card reads. */
export function CardPanel({ state, changed, onBack, onChange }) {
  const { design, size, picks, card } = state;
  return (
    <div className="flex flex-col gap-6" data-testid="card-panel">
      <div className="c-wb-partbar">
        <button type="button" onClick={onBack} className="c-btn c-btn-s c-btn-sm">
          <ArrowLeft aria-hidden="true" className="w-4 h-4" /> All of your website
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        <h1 className="c-h1">Your card</h1>
        <p className="c-sub">A poster with a QR code that opens your website. Pick a design and what it says.</p>
      </div>
      {changed ? (
        <div className="c-callout flex-col items-start" role="status">
          <p className="c-s15 m-0">Your card shows your website as it is live. Save your changes to see them on your card.</p>
        </div>
      ) : null}
      {picks !== null && state.read !== null ? (
        <>
          <div className="c-field">
            <span className="c-label" id="card-design">
              Design
            </span>
            <div role="radiogroup" aria-labelledby="card-design" className="c-seg2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', width: 'min(400px, 100%)' }}>
              {CARD_DESIGNS.map((key) => (
                <button key={key} type="button" role="radio" aria-checked={design === key} onClick={() => state.setDesign(key)} style={{ padding: '0 10px' }}>
                  {DESIGN_WORDS[key]}
                </button>
              ))}
            </div>
            <span className="c-label pt-2" id="card-size">
              Size
            </span>
            <div role="radiogroup" aria-labelledby="card-size" className="c-seg2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', width: 'min(400px, 100%)' }}>
              <button type="button" role="radio" aria-checked={size === 'print'} onClick={() => state.setSize('print')}>
                To print
              </button>
              <button type="button" role="radio" aria-checked={size === 'post'} onClick={() => state.setSize('post')}>
                To post
              </button>
            </div>
            <span className="c-hint">
              {size === 'print'
                ? `${paperOf(card?.country ?? null)} paper, for your front desk, a window or a noticeboard.`
                : 'A square picture for Instagram, Facebook and WhatsApp.'}
            </span>
          </div>
          {/* On a phone the card is here, under the choices it follows; on a computer it is beside the panel. */}
          <div className="c-card-narrow">
            <CardPreview state={state} />
          </div>
          <LineChoice state={state} onChange={onChange} />
          <PhotoChoice state={state} onChange={onChange} />
          <ShowChoice state={state} onChange={onChange} />
          <CardActions card={card} drawn={state.drawn} missing={state.missing} onRetry={state.retryPictures} />
        </>
      ) : null}
    </div>
  );
}

const paperOf = (country) => cardSize('print', country).paper;

function LineChoice({ state, onChange }) {
  const { choices } = state.read;
  const hasOffer = choices.lines.some((line) => line.key === 'offer');
  return (
    <div className="c-field">
      <span className="c-label">Big line at the top</span>
      <ul className="flex flex-col gap-2">
        {choices.lines.map((line) => {
          const on = state.picks.line === line.key;
          return (
            <li key={line.key}>
              <button type="button" aria-pressed={on} onClick={() => state.setPicks({ ...state.picks, line: line.key })} className={`c-wb-idea${on ? ' c-wb-idea-on' : ''}`}>
                <span className="flex flex-col gap-0.5 text-left min-w-0">
                  <span className="c-s15 c-w6 c-t1">{line.title ?? 'No big line, just your name'}</span>
                  {line.sub !== null ? <span className="c-s14 c-t2">{line.sub}</span> : null}
                </span>
                {on ? <Check aria-hidden="true" className="w-4 h-4 flex-none" strokeWidth={3} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {onChange !== null ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <ChangeButton label={hasOffer ? 'Change the offer' : 'Add an offer'} onClick={() => onChange('offer')} />
          <ChangeButton label="Change the headline" onClick={() => onChange('top')} />
        </div>
      ) : null}
    </div>
  );
}

function PhotoChoice({ state, onChange }) {
  const { choices } = state.read;
  const pick = (photoId) => state.setPicks({ ...state.picks, photoId });
  return (
    <div className="c-field">
      <span className="c-label">Photo</span>
      {choices.photos.length === 0 ? <span className="c-hint">Your website has no photos yet, so your card uses your colour.</span> : null}
      <ul className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))' }}>
        {choices.photos.map((photo, i) => {
          const on = state.picks.photoId === photo.id;
          return (
            <li key={photo.id}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={`Photo ${i + 1} of ${choices.photos.length}`}
                onClick={() => pick(photo.id)}
                className={`c-card-thumb${on ? ' c-card-thumb-on' : ''}`}
              >
                <img src={gymPhotoUrl({ gymId: state.gymId, photoId: photo.id })} alt="" loading="lazy" />
                {on ? (
                  <span className="c-card-thumb-tick">
                    <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        {choices.photos.length > 0 ? (
          <li>
            <button type="button" aria-pressed={state.picks.photoId === null} onClick={() => pick(null)} className={`c-card-thumb c-card-thumb-none${state.picks.photoId === null ? ' c-card-thumb-on' : ''}`}>
              <span className="c-s14 c-w5 c-t1">No photo</span>
            </button>
          </li>
        ) : null}
      </ul>
      {onChange !== null ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <ChangeButton label={choices.photos.length === 0 ? 'Add a photo' : 'Change the big photo'} onClick={() => onChange('top')} />
        </div>
      ) : null}
    </div>
  );
}

function ShowChoice({ state, onChange }) {
  const { choices } = state.read;
  const { picks } = state;
  const full = picks.highlights.length >= CARD_MOST_HIGHLIGHTS;
  // What the drawing had room for: the points ticked that the card leaves off are named, never dropped without a word.
  const shown = state.card === null ? [] : state.card.words.highlights;
  const fitted = state.drawn === null || state.drawn.error ? shown.length : Math.min(state.drawn.highlights, shown.length);
  const left = shown.slice(fitted);
  const flip = (title) =>
    state.setPicks({ ...picks, highlights: picks.highlights.includes(title) ? picks.highlights.filter((one) => one !== title) : [...picks.highlights, title] });
  return (
    <div className="c-field">
      <span className="c-label">Show on the card</span>
      {choices.highlights.length > 0 ? (
        <>
          <span className="c-hint">Why choose us: up to {CARD_MOST_HIGHLIGHTS} fit on the card.</span>
          <div className="flex flex-col">
            {choices.highlights.map((title) => {
              const on = picks.highlights.includes(title);
              return <Tick key={title} checked={on} label={title} disabled={!on && full} onChange={() => flip(title)} />;
            })}
          </div>
          {left.length > 0 ? (
            <p className="c-callout c-s14 m-0" role="status" data-testid="card-left-off">
              {fitted === 0
                ? 'This design has no room for Why choose us at this size. Try another design or size to show them.'
                : `${listWords(left)} ${left.length === 1 ? 'is' : 'are'} left off: ${fitted === 1 ? 'only 1 fits' : `only ${String(fitted)} fit`} on this card with your name. Untick one to choose, or try another design.`}
            </p>
          ) : null}
        </>
      ) : (
        <span className="c-hint">Your website has no Why choose us points yet.</span>
      )}
      {choices.place !== null || choices.phone !== null ? (
        <div className="flex flex-col pt-1">
          {choices.place !== null ? (
            <Tick checked={picks.place} label="Address" hint={choices.place} onChange={(on) => state.setPicks({ ...picks, place: on })} />
          ) : null}
          {choices.phone !== null ? (
            <Tick checked={picks.phone} label="Phone" hint={choices.phone} onChange={(on) => state.setPicks({ ...picks, phone: on })} />
          ) : null}
        </div>
      ) : (
        <span className="c-hint">Your website does not show your address or phone.</span>
      )}
      {onChange !== null ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <ChangeButton label={choices.highlights.length === 0 ? 'Add Why choose us' : 'Change Why choose us'} onClick={() => onChange('highlights')} />
          <ChangeButton label={choices.place === null && choices.phone === null ? 'Add your address or phone' : 'Change your address or phone'} onClick={() => onChange('contact')} />
        </div>
      ) : null}
    </div>
  );
}

/** "A", "A and B", "A, B and C". */
function listWords(items) {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function ChangeButton({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="c-btn c-btn-s c-btn-sm">
      <Pencil aria-hidden="true" className="w-4 h-4" /> {label}
    </button>
  );
}

/** Download, and Print for the size to print, once the card is drawn and its QR read back. */
function CardActions({ card, drawn, missing, onRetry }) {
  const [printing, setPrinting] = useState(null);
  const [problem, setProblem] = useState(null);
  const ready = card !== null && drawn !== null && drawn.canvas !== null;
  const blobOf = () => new Promise((resolve) => drawn.canvas.toBlob(resolve, 'image/png'));
  const download = async () => {
    const blob = await blobOf();
    if (blob === null) return setProblem('Your card could not be saved. Please try again.');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${card.slug}-${card.size === 'print' ? 'poster' : 'post'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const print = async () => {
    const blob = await blobOf();
    if (blob === null) return setProblem('Your card could not be printed. Please try again.');
    setPrinting(URL.createObjectURL(blob));
  };
  useEffect(() => {
    if (printing === null) return undefined;
    const done = () => {
      document.body.classList.remove('c-printing-card');
      URL.revokeObjectURL(printing);
      setPrinting(null);
    };
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, [printing]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={download} disabled={!ready} className="c-btn c-btn-p">
          <Download aria-hidden="true" className="w-4 h-4" /> Download
        </button>
        {card?.size === 'print' ? (
          <button type="button" onClick={print} disabled={!ready} className="c-btn c-btn-s">
            <Printer aria-hidden="true" className="w-4 h-4" /> Print
          </button>
        ) : null}
      </div>
      <p className="c-s14 c-t2 m-0" role="status">
        {drawn?.error
          ? 'Your card could not be made. Please try again.'
          : ready
            ? `Checked: its QR code opens ${printedAddress(card.address)}.`
            : 'Making your card…'}
      </p>
      {missing !== null ? (
        <div className="flex flex-wrap items-center gap-3" data-testid="card-picture-missing">
          <p className="c-s14 c-t1 m-0">{missing === 'photo' ? 'Your photo could not be loaded, so your card shows your colour.' : 'Your logo could not be loaded, so your card shows your name alone.'}</p>
          <button type="button" onClick={onRetry} className="c-btn c-btn-s c-btn-sm">
            Try again
          </button>
        </div>
      ) : null}
      {problem !== null ? <p className="c-err m-0">{problem}</p> : null}
      {printing !== null
        ? createPortal(
            <div className="c-card-print">
              <img
                src={printing}
                alt=""
                onLoad={() => {
                  document.body.classList.add('c-printing-card');
                  window.print();
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/** The card as it will print or post, in the view beside the panel. */
export function CardPreview({ state }) {
  const { card, drawn } = state;
  const shownRef = useRef(null);
  // Copied at most 1,600 pixels on its long side: sharp on any screen, without a second full-size picture.
  useEffect(() => {
    const shown = shownRef.current;
    if (shown === null || drawn === null || drawn.canvas === null) return;
    const k = Math.min(1, 1600 / Math.max(drawn.canvas.width, drawn.canvas.height));
    shown.width = Math.round(drawn.canvas.width * k);
    shown.height = Math.round(drawn.canvas.height * k);
    shown.getContext('2d')?.drawImage(drawn.canvas, 0, 0, shown.width, shown.height);
  }, [drawn]);
  if (card === null) {
    return (
      <p className="c-s15 c-t2 flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>
    );
  }
  const { width, height } = cardSize(card.size, card.country);
  const words = card.size === 'print' ? `Your card to print · ${paperOf(card.country)}` : `Your card to post · Square, ${width} × ${height}`;
  return (
    <figure className="c-card-view" data-testid="card-preview">
      <canvas ref={shownRef} className="c-card-canvas" style={{ aspectRatio: `${width} / ${height}` }} role="img" aria-label={`${words}, ${DESIGN_WORDS[card.design]} design`} />
      <figcaption className="c-s14 c-t2">{words}</figcaption>
    </figure>
  );
}

/** Your card, at the top of Your website's side panel, in a box of its own with a small picture of the business's own card,
 *  so it is seen first (Kd, 2026-12-19): Get your card while the website is live; a line to publish it first while it is not. */
export function CardBox({ live, onOpen, sketch }) {
  const shownRef = useRef(null);
  useEffect(() => {
    const shown = shownRef.current;
    if (shown === null || sketch === null) return;
    shown.width = sketch.width;
    shown.height = sketch.height;
    shown.getContext('2d')?.drawImage(sketch, 0, 0);
  }, [sketch]);
  return (
    <section className="c-share" aria-labelledby="your-card-title" data-testid="your-card">
      <div className="c-share-pic">
        {sketch === null ? (
          <QrCode aria-hidden="true" className="w-12 h-12" />
        ) : (
          <canvas ref={shownRef} role="img" aria-label="Your card, as it looks now" data-testid="your-card-picture" />
        )}
      </div>
      <div className="flex flex-col gap-2 min-w-0">
        <h2 className="c-h2" id="your-card-title">
          Your card
        </h2>
        <p className="c-s15 c-t2 m-0">
          {live
            ? 'A poster with a QR code that opens your website. Print it, or post it on Instagram and WhatsApp.'
            : 'Publish your website to get its card: a poster with a QR code that opens your website.'}
        </p>
        {live ? (
          <button type="button" onClick={onOpen} className="c-btn c-btn-p self-start">
            <QrCode aria-hidden="true" className="w-4 h-4" /> Get your card
          </button>
        ) : null}
      </div>
    </section>
  );
}

const SOURCE_WORDS = { print: 'Printed card', post: 'Card posted online', link: 'Your link', other: 'Other' };

/** How many opened the website, and asked to join, from each source in the last 30 days. Read again when staff come back to
 *  the window, at most once a minute. */
export function VisitsBox({ gymId }) {
  const [state, setState] = useState({ visits: null, failed: false });
  useEffect(() => {
    let gone = false;
    let readAt = 0;
    const readNow = () => {
      readAt = Date.now();
      orgService.getWebsiteVisits(gymId).then(
        (res) => !gone && setState({ visits: res.data.visits, failed: false }),
        () => !gone && setState((was) => ({ visits: was.visits, failed: was.visits === null })),
      );
    };
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - readAt >= 60_000) readNow();
    };
    // Back from the website in the same tab, the page restored as it was: read again, so the visit just made is in it.
    const restored = (event) => {
      if (event.persisted) readNow();
    };
    readNow();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', restored);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', restored);
    };
  }, [gymId]);
  const { visits } = state;
  const rows = visits === null ? [] : WEBSITE_VISIT_SOURCES.map((source) => visits.rows.find((row) => row.source === source) ?? { source, opened: 0, asked: 0 });
  const total = rows.reduce((sum, row) => ({ opened: sum.opened + row.opened, asked: sum.asked + row.asked }), { opened: 0, asked: 0 });
  const most = Math.max(1, ...rows.map((row) => row.opened));
  return (
    <section className="c-stat-box" aria-labelledby="website-visits-title" data-testid="website-visits">
      <h2 className="c-h2" id="website-visits-title">
        Visits in the last 30 days
      </h2>
      {state.failed ? (
        <p className="c-s14 c-t2 m-0">Your visits could not be loaded. They are read again when you come back to this window.</p>
      ) : visits === null ? (
        <p className="c-s14 c-t2 m-0">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <p className="flex flex-col m-0" data-testid="visits-total">
              <span className="c-big c-t1">{total.opened}</span>
              <span className="c-s14 c-t2">{total.opened === 1 ? 'Visit' : 'Visits'}</span>
            </p>
            <p className="flex flex-col m-0" data-testid="asked-total">
              <span className="c-big c-t1">{total.asked}</span>
              <span className="c-s14 c-t2">Asked to join</span>
            </p>
          </div>
          <table className="w-full c-s14 c-num" style={{ borderCollapse: 'collapse' }}>
            <caption className="sr-only">Visits to your website in the last 30 days, by where they came from</caption>
            <thead>
              <tr>
                <th scope="col" className="c-th py-2 text-left">
                  From
                </th>
                <th scope="col" className="c-th py-2 text-right">
                  Visits
                </th>
                <th scope="col" className="c-th py-2 pl-3 text-right">
                  Asked to join
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.source} style={{ borderTop: '1px solid var(--line)' }}>
                  <th scope="row" className="c-t1 c-w5 py-2 text-left">
                    {SOURCE_WORDS[row.source]}
                    <span className="c-visit-bar" aria-hidden="true">
                      <span style={{ width: `${String(Math.round((row.opened / most) * 100))}%` }} />
                    </span>
                  </th>
                  <td className="c-t1 py-2 text-right">{row.opened}</td>
                  <td className="c-t1 py-2 pl-3 text-right">{row.asked}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="c-s14 c-t2 m-0">
            {total.opened === 0 && total.asked === 0
              ? 'No visits yet. Share your card or your link, and you will see here where your visitors come from.'
              : 'Asked to join counts each person who sent Join or Book a trial from your website, once a day, and payments started on it. Other is anyone who found your website another way, such as on Google.'}
          </p>
        </>
      )}
    </section>
  );
}
