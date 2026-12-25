import { Eye, EyeOff } from 'lucide-react';

/** A photo the check refused (ROADMAP Stage 5 item 44e), covered until somebody on the staff chooses to look: it is not
 *  even fetched before. `size`: a square of that many pixels; without one, as wide as its place. */
export default function CoveredPhoto({ count = 1, size = null, onShow }) {
  return (
    <div
      className="rounded-[10px] flex flex-col items-center justify-center gap-3 p-3 flex-shrink-0"
      style={size === null ? { minHeight: 160, background: 'var(--raise)' } : { minHeight: size, width: size, background: 'var(--raise)' }}
      data-testid="covered-photo"
    >
      <EyeOff aria-hidden="true" className="w-6 h-6 c-t2" />
      <button type="button" onClick={onShow} className="c-btn c-btn-s c-btn-sm">
        <Eye aria-hidden="true" className="w-4 h-4" />
        {count === 1 ? 'Show photo' : `Show ${count.toLocaleString('en')} photos`}
      </button>
    </div>
  );
}
