import { Loader2 } from 'lucide-react';

/** The end of a long list: how much of it is on the page, and the button that brings the next
 *  part, in the middle and full-size (33d-ii). `shown` is "Showing 100 of 183". */
export default function LoadMore({ shown, busy, onClick }) {
  return (
    <div className="c-loadmore" data-testid="load-more">
      <span className="c-s14 c-t2 c-num">{shown}</span>
      <button type="button" onClick={onClick} disabled={busy} className="c-btn c-btn-s c-btn-lg">
        {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        {busy ? 'Loading…' : 'Load more'}
      </button>
    </div>
  );
}
