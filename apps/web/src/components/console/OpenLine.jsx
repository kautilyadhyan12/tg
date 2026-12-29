import { ChevronRight } from 'lucide-react';

/** ONE LINE OF A LONG LIST, which opens in place for the rest of what it holds (33d-ii): a class,
 *  a membership. Pressing anywhere on it opens or closes it; its name is the button a keyboard and
 *  a screen reader use. `side` (a price, the buttons used most) keeps its own presses and stays in
 *  sight either way. `panelId` is what it opens, drawn by the caller under it. `beside`: on a wide
 *  screen `sub` sits in a column of its own beside the name, for a line with nothing at the side. */
export default function OpenLine({ open, onToggle, panelId, name, level: Heading = 'h3', tags = null, sub = null, side = null, beside = false }) {
  return (
    <div className="c-oline">
      <ChevronRight aria-hidden="true" className={open ? 'c-oline-mark c-oline-mark-on' : 'c-oline-mark'} />
      <div className={beside ? 'c-oline-words c-oline-beside' : 'c-oline-words'}>
        <div className="c-oline-top">
          <Heading className="c-oline-h">
            <button type="button" aria-expanded={open} aria-controls={panelId} onClick={onToggle} className="c-oline-btn">
              <span className="c-s15 c-w6 c-t1">{name}</span>
            </button>
          </Heading>
          {tags}
        </div>
        {sub !== null ? <div className="c-s14 c-t2">{sub}</div> : null}
      </div>
      {side !== null ? <div className="c-oline-side">{side}</div> : null}
    </div>
  );
}
