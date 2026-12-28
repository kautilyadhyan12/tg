import { useId, useRef } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { LOOKS } from '../../pages/console/consoleLook';
import { radioKeys } from './radioKeys';
import { useLookChoice } from './useConsoleLook';

const ICONS = { light: Sun, dark: Moon, auto: Monitor };

/** Light · Dark · Auto, under your name in the menu and on a phone's More. The page changes as one is pressed, and this
 *  device keeps it. */
export default function LookChoice() {
  const [choice, choose] = useLookChoice();
  const title = useId();
  const row = useRef(null);
  return (
    <div className="c-look" data-testid="look-choice">
      <span id={title} className="c-s14 c-w6 c-t2">
        Appearance
      </span>
      <div ref={row} role="radiogroup" aria-labelledby={title} className="c-seg2" onKeyDown={(event) => radioKeys(event, row.current)}>
        {LOOKS.map(({ key, label }) => {
          const Icon = ICONS[key];
          return (
            <button key={key} type="button" role="radio" aria-checked={choice === key} tabIndex={choice === key ? 0 : -1} onClick={() => choose(key)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      {choice === 'auto' ? <span className="c-hint">Light or dark, as this device is set.</span> : null}
    </div>
  );
}
