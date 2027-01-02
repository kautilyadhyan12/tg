import { X } from 'lucide-react';
import { Link } from 'react-router-dom';

/** The small note that slides out of the bell (`useBellNote`). `onOpen` opens the bell's own list, for more than one thing
 *  or one that has no page. It takes no keys and covers nothing that was being typed in: everything it says stays in the bell. */
export default function BellNote({ bell, onOpen }) {
  const { note, folding, hold, fold, drop } = bell;
  if (note === null) return null;
  return (
    <div
      className={`c-bell-note c-bell-note-${note.tone}${folding ? ' c-bell-note-folding' : ''}`}
      role="status"
      data-testid="bell-note"
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
    >
      <span className={`c-attn-dot${note.tone === 'plain' ? '' : ` c-attn-dot-${note.tone}`}`} aria-hidden="true" />
      <span className="c-bell-note-words">
        <span className="c-s15 c-w6 c-t1">{note.title}</span>
        {note.note !== null ? <span className="c-s14 c-t2">{note.note}</span> : null}
        {note.to !== null ? (
          <Link to={note.to} className="c-btn c-btn-s c-btn-sm c-bell-note-go" onClick={drop}>
            {note.button}
          </Link>
        ) : (
          <button type="button" className="c-btn c-btn-s c-btn-sm c-bell-note-go" onClick={onOpen}>
            View
          </button>
        )}
      </span>
      <button type="button" className="c-icon-btn c-bell-note-x" aria-label="Close this note" onClick={fold}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
