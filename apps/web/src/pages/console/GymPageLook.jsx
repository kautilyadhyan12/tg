import { GYM_PAGE_WHEEL_ALONE, showsWheel } from '@app/shared';
import { Check, Images, Monitor, Smartphone } from 'lucide-react';
import { COLOUR_CHOICES, FLOW_COLOURS, LOOK_CHOICES, PAGE_COLOURS, PAGE_LOOKS, colourName, movingLook, wheelWords } from '../gymPageLooks';
import { dotPictures, fieldPictures, styleThumb } from '../websiteArt';
import { useLessMotion } from '../websiteMotion';

// The look and colour of a business's page, picked on Your page (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11): the
// four still looks and the five styles that move (Q13), nine colours, and the width the page is drawn at.

/** A small drawing of a look, in the colour picked: its background, its name, a line and a button. A style is shown by its
 *  own first drawing for the business's kind. */
function LookSample({ look, colour, orgType }) {
  const l = PAGE_LOOKS[look];
  const c = PAGE_COLOURS[colour][l.shade];
  if (movingLook(look)) {
    // Liquid and Dots are drawn from their own two pictures of dots, the back one in the colour picked.
    const dots = look === 'liquid' ? dotPictures(orgType).wide : look === 'dots' ? fieldPictures(orgType).wide : null;
    const layer = (src, background) => <span style={{ position: 'absolute', inset: 0, background, WebkitMask: `url("${src}") center / contain no-repeat`, mask: `url("${src}") center / contain no-repeat` }} />;
    return (
      <span aria-hidden="true" className="flex flex-none items-center justify-center overflow-hidden rounded-md" style={{ position: 'relative', width: 72, height: 54, background: l.bg, border: '1px solid var(--line)' }}>
        {dots !== null ? (
          <>
            {layer(dots.flow ?? dots.sun, FLOW_COLOURS[colour])}
            {layer(dots.shape ?? dots.figure, l.ink)}
          </>
        ) : (
          <img src={styleThumb(look, orgType)} alt="" width={66} height={44} style={{ display: 'block', border: look === 'comic' ? `2px solid ${l.ink}` : look === 'cutouts' ? `3px solid ${l.surface}` : undefined, borderRadius: 2 }} />
        )}
      </span>
    );
  }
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

/** The looks as boxes to pick, each with its drawing and a line saying what it is. `orgType`: the business's kind, whose
 *  drawings a style is shown with. */
export function LookPicker({ value, colour, orgType, disabled, onChange }) {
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
            <LookSample look={choice.key} colour={colour} orgType={orgType} />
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

/** Under the looks: why a design that moves stands still here. On a device set to less motion (Q14-b), with a button to see it as most
 *  visitors do (`moves`: whether it was pressed); and where it could not be shown moving (`gaveUp`), with one to try again. */
export function StillHere({ look, moves, onMoves, gaveUp = false, onAgain }) {
  const less = useLessMotion();
  if (!movingLook(look) || (!less && !gaveUp)) return null;
  const { name } = LOOK_CHOICES.find((choice) => choice.key === look);
  if (gaveUp) {
    return (
      <div role="status" data-testid="still-here" className="flex flex-col items-start gap-1">
        <span className="c-s14 c-t2">{`${name} could not be shown moving on this device, so it stays still here. Most visitors see it move.`}</span>
        <button type="button" className="c-btn c-btn-link" onClick={onAgain}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div role="status" data-testid="still-here" className="flex flex-col items-start gap-1">
      <span className="c-s14 c-t2">
        {moves ? `${name} moves as you scroll your website here.` : `This device is set to less motion, so ${name} stays still here. Most visitors see it move.`}
      </span>
      <button type="button" className="c-btn c-btn-link" onClick={() => onMoves(!moves)}>
        {moves ? 'Keep it still' : 'Show it moving'}
      </button>
    </div>
  );
}

/** Under the looks, in 3D gallery, Showroom and Drive: whose pictures it shows, and the button to those photos (Kd, 2026-12-24). */
export function WheelLine({ draft, disabled, onOpen }) {
  if (!showsWheel(draft.look)) return null;
  const w = wheelWords(draft.look);
  const n = draft.photos.filter((photo) => photo.place === 'wheel').length;
  return (
    <div data-testid="wheel-line" className="flex flex-col items-start gap-1.5">
      <span className="c-s14 c-t2">
        {n === 0
          ? `${w.at} our pictures. Add your own photos to show your place.`
          : n < GYM_PAGE_WHEEL_ALONE
            ? `${w.at} ${n === 1 ? '1 photo' : `${n} photos`} of yours, and our pictures. Add ${GYM_PAGE_WHEEL_ALONE - n} more to show only yours.`
            : `${w.at} your ${n} photos.`}
      </span>
      <button type="button" disabled={disabled} onClick={onOpen} className="c-btn c-btn-s c-btn-sm">
        <Images aria-hidden="true" className="w-4 h-4" /> {n === 0 ? `Add photos to ${w.name}` : w.change}
      </button>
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
              aria-label={colourName(choice.key, look)}
              title={colourName(choice.key, look)}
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
      <span className="c-s14 c-t2">Colour: {colourName(value, look)}</span>
    </div>
  );
}

/** The looks by name, three to a row, for the panel beside the whole website: the website changes as one is pressed. */
export function LookSwitch({ value, disabled = false, onChange }) {
  return (
    <div role="radiogroup" aria-label="Look" className="c-seg2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', width: 'min(400px, 100%)' }}>
      {LOOK_CHOICES.map((choice) => (
        <button key={choice.key} type="button" role="radio" aria-checked={value === choice.key} disabled={disabled} onClick={() => onChange(choice.key)} style={{ padding: '0 10px' }}>
          {choice.name}
        </button>
      ))}
    </div>
  );
}

/** Phone or Computer: the width Your website draws the website at. */
export function ScreenSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Screen" className="c-seg2" style={{ gridTemplateColumns: 'repeat(2, minmax(116px, 1fr))' }}>
      <button type="button" role="radio" aria-checked={value === 'phone'} onClick={() => onChange('phone')}>
        <Smartphone aria-hidden="true" className="w-4 h-4" /> Phone
      </button>
      <button type="button" role="radio" aria-checked={value === 'computer'} onClick={() => onChange('computer')}>
        <Monitor aria-hidden="true" className="w-4 h-4" /> Computer
      </button>
    </div>
  );
}
