import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Monitor, Smartphone, X } from 'lucide-react';
import { orgService } from '../../api/orgsApi';
import { GymPageView } from '../GymPublicPage';
import { COLOUR_CHOICES, LOOK_CHOICES, PAGE_COLOURS, PAGE_LOOKS, pageColours } from '../gymPageLooks';
import { previewPage } from './gymPageView';

// The look and colour of a business's page, in Your page (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11): four looks,
// nine colours, and the preview that draws the page as visitors will see it with what is in the panel, before Save.

/** A small drawing of a look, in the colour picked: its background, its name, a line and a button. */
function LookSample({ look, colour }) {
  const l = PAGE_LOOKS[look];
  const c = PAGE_COLOURS[colour][l.shade];
  const round = look === 'photo' || look === 'calm' ? 99 : 2;
  return (
    <span
      aria-hidden="true"
      className="flex flex-col flex-none overflow-hidden rounded-md"
      style={{ width: 72, height: 54, background: l.bg, border: '1px solid var(--line)', alignItems: look === 'calm' ? 'center' : 'flex-start' }}
    >
      {look === 'photo' ? <span style={{ alignSelf: 'stretch', height: 18, background: l.edge }} /> : null}
      <span className="flex flex-col gap-1 p-1.5" style={{ alignItems: look === 'calm' ? 'center' : 'flex-start' }}>
        <span style={{ width: look === 'bold' ? 46 : 34, height: look === 'bold' ? 8 : 6, borderRadius: 2, background: l.ink }} />
        <span style={{ width: 26, height: 4, borderRadius: 2, background: l.muted }} />
        <span style={{ width: 24, height: 9, borderRadius: round, background: c.fill }} />
      </span>
    </span>
  );
}

/** The four looks as boxes to pick, each with its drawing and a line saying what it is. */
export function LookPicker({ value, colour, disabled, onChange }) {
  return (
    <div role="radiogroup" aria-label="Look" className="c-choices">
      {LOOK_CHOICES.map((choice) => {
        const on = value === choice.key;
        return (
          <button
            key={choice.key}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(choice.key)}
            className={`c-choice${on ? ' c-choice-on' : ''}`}
            style={{ alignItems: 'center', textAlign: 'left', font: 'inherit' }}
          >
            <LookSample look={choice.key} colour={colour} />
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className={`c-s15 c-w6 ${on ? 'c-ui' : 'c-t1'}`}>{choice.name}</span>
              <span className="c-s14 c-t2">{choice.line}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The nine colours as round buttons, in the shade the look draws them; the one picked is ticked and named under them. */
export function ColourPicker({ value, look, disabled, onChange }) {
  const shade = PAGE_LOOKS[look].shade;
  return (
    <div className="flex flex-col gap-1.5">
      <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
        {COLOUR_CHOICES.map((choice) => {
          const on = value === choice.key;
          const c = PAGE_COLOURS[choice.key][shade];
          return (
            <button
              key={choice.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={choice.name}
              title={choice.name}
              disabled={disabled}
              onClick={() => onChange(choice.key)}
              className="flex items-center justify-center rounded-full flex-none"
              style={{
                width: 44,
                height: 44,
                background: c.fill,
                color: c.on,
                border: '1px solid var(--ctl-line)',
                outline: on ? '3px solid var(--t1)' : 'none',
                outlineOffset: 2,
              }}
            >
              {on ? <Check aria-hidden="true" className="w-5 h-5" strokeWidth={3} /> : null}
            </button>
          );
        })}
      </div>
      <span className="c-s14 c-t2">Colour: {COLOUR_CHOICES.find((c) => c.key === value)?.name}</span>
    </div>
  );
}

/** The four looks in one row, for the preview's bar. */
function LookSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Look" className="c-seg2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', width: 'min(400px, 100%)' }}>
      {LOOK_CHOICES.map((choice) => (
        <button key={choice.key} type="button" role="radio" aria-checked={value === choice.key} onClick={() => onChange(choice.key)} style={{ padding: '0 10px' }}>
          {choice.name}
        </button>
      ))}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** The page as it will look with what is in the panel, over the whole screen, before Save: on a phone or a computer,
 *  with the look and colour to try. Nothing is sent from it. `photos` are the panel's, `{ key, src }`; `onChange` takes
 *  `{ look }` or `{ colour }`. Escape and Close preview go back to the panel, the changes kept. */
export default function GymPagePreview({ gymId, gym, draft, page, photos, logoSrc, changed, mayChange, onChange, onClose }) {
  const here = useRef(null);
  const [host, setHost] = useState(null);
  useLayoutEffect(() => {
    setHost(here.current?.closest('.c-console') ?? document.body);
  }, []);
  const boxRef = useRef(null);
  const closeRef = useRef(null);
  /** On a screen too narrow to draw a computer's page, the preview is a phone's, with no switch. */
  const [wide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 900);
  const [size, setSize] = useState(wide ? 'computer' : 'phone');
  /** The business's opening hours, read for the preview: Your page does not hold them. */
  const [hours, setHours] = useState({ value: null, failed: false });

  useEffect(() => {
    let gone = false;
    orgService.getHours(gymId).then(
      (res) => {
        if (!gone) setHours({ value: res.data.hours, failed: false });
      },
      () => {
        if (!gone) setHours({ value: null, failed: true });
      },
    );
    return () => {
      gone = true;
    };
  }, [gymId]);

  // The keys go back to Preview my page when it closes.
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (host !== null) closeRef.current?.focus();
  }, [host]);

  // Read before the panel's: Escape closes the preview alone, and Tab stays in it. A photo open full size over it takes
  // its own keys.
  useEffect(() => {
    if (host === null) return undefined;
    const onKey = (event) => {
      const box = boxRef.current;
      if (box === null) return;
      const other = document.activeElement?.closest?.('[role="dialog"]');
      if (other && other !== box) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      event.stopPropagation();
      const all = [...box.querySelectorAll(FOCUSABLE)];
      const first = all[0];
      const last = all[all.length - 1];
      if (first === undefined) return;
      if (event.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [host]);

  const shown = previewPage(draft, page, gym, hours.value);
  const pictures = photos.map((photo, i) => ({ key: photo.key, src: photo.src, alt: `${shown.name}, photo ${i + 1} of ${photos.length}` }));
  const box = (
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="true"
      aria-label="Preview of your page"
      className="fixed inset-0 flex flex-col"
      style={{ zIndex: 64, background: 'var(--page)' }}
      data-testid="page-preview"
    >
      <div className="flex flex-col gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--line)', background: 'var(--sheet)' }}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col gap-0.5 min-w-0 mr-auto">
            <h2 className="c-s16 c-w7 c-t1">Preview of your page</h2>
            <p className="c-s14 c-t2">
              {changed ? 'Not saved yet. Close the preview and press Save to put this on your page.' : 'Your page as visitors see it.'}
            </p>
          </div>
          {wide ? (
            <div role="radiogroup" aria-label="Screen" className="c-seg2" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', width: 'min(260px, 100%)' }}>
              <button type="button" role="radio" aria-checked={size === 'phone'} onClick={() => setSize('phone')}>
                <Smartphone aria-hidden="true" className="w-4 h-4" /> Phone
              </button>
              <button type="button" role="radio" aria-checked={size === 'computer'} onClick={() => setSize('computer')}>
                <Monitor aria-hidden="true" className="w-4 h-4" /> Computer
              </button>
            </div>
          ) : null}
          <button ref={closeRef} type="button" onClick={onClose} className="c-btn c-btn-s">
            <X aria-hidden="true" className="w-4 h-4" /> Close preview
          </button>
        </div>
        {mayChange ? (
          <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
            <LookSwitch value={draft.look} onChange={(look) => onChange({ look })} />
            <ColourPicker value={draft.colour} look={draft.look} disabled={false} onChange={(colour) => onChange({ colour })} />
          </div>
        ) : null}
        {hours.failed ? <p className="c-s14 c-t2">Your opening hours could not be loaded, so this preview leaves them out.</p> : null}
      </div>
      <div className="flex-grow min-h-0 flex justify-center" style={{ padding: size === 'phone' && wide ? 16 : 0 }}>
        <div
          className="h-full overflow-y-auto"
          data-testid="preview-frame"
          data-size={size}
          style={{
            width: size === 'phone' ? 390 : '100%',
            maxWidth: '100%',
            background: pageColours(draft.look, draft.colour)['--pg-bg'],
            ...(size === 'phone' && wide ? { borderRadius: 28, border: '1px solid var(--ctl-line)' } : {}),
          }}
        >
          <GymPageView page={shown} photos={pictures} logoSrc={logoSrc} send={null} preview />
        </div>
      </div>
    </div>
  );
  return (
    <>
      <span ref={here} hidden />
      {host !== null ? createPortal(box, host) : null}
    </>
  );
}
