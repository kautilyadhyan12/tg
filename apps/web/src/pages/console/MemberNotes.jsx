import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  MEMBER_NOTE_MAX_CHARS,
  MEMBER_NOTE_NO_AUTHOR_WORDS,
  MEMBER_NOTES_STAFF_ONLY_WORDS,
  MEMBER_TAG_MAX_CHARS,
  MEMBER_TAGS_STAFF_ONLY_WORDS,
  tidyMemberTagName,
} from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { bringInSight } from '../../components/console/floating';
import { newRequestKey } from './heldMembershipsView';
import { noteDay } from './memberListPeople';

// A PERSON'S TAGS AND STAFF NOTES, on their page (spec Part 3 §18.13; ROADMAP 5d).
// Staff only: nothing here is shown to the member or sent anywhere.
//
// The page draws it with the person as its `key`, so another person is a fresh box. An
// answer is kept with the record it is about and drawn only for that record.

const SMALL = 'c-btn c-btn-s c-btn-sm';

/** How close to the limit a note is before the box says how many characters are left. */
const NEAR_LIMIT = 200;

/** `onTyping`: told whether the note box holds words not saved yet, so the page can ask before it is left. */
export default function MemberNotes({ gymId, entryId, name, readOnly, timeZone = null, onTyping }) {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  /** What was refused, and in which box: { box: 'tags' | 'notes', text }. */
  const [refusal, setRefusal] = useState(null);
  const [draft, setDraft] = useState('');
  const typing = draft.trim() !== '';
  useEffect(() => {
    onTyping?.(typing);
    return () => onTyping?.(false);
  }, [onTyping, typing]);
  /** The key of the note being typed: the same press sent twice is one note. */
  const [requestKey, setRequestKey] = useState(newRequestKey);
  const [deleting, setDeleting] = useState(null);
  /** The tag whose question is open: taking one off asks first. */
  const [takingOff, setTakingOff] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newTag, setNewTag] = useState('');
  /** The older notes asked for so far, and whether there are older still: { entryId, notes, more }. */
  const [older, setOlder] = useState(null);

  useEffect(() => {
    let live = true;
    orgService.getMemberNotes(gymId, entryId).then(
      (res) => {
        if (live) setState({ entryId, ...res.data });
      },
      (err) => {
        if (live) setLoadError(errorText(err, "We couldn't load this person's notes and tags."));
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, entryId, attempt]);

  const shown = state !== null && state.entryId === entryId ? state : null;

  if (shown === null) {
    if (loadError === null) return null;
    return (
      <section className="c-card px-4 py-3 md:px-5 md:py-4 flex flex-col gap-2" data-testid="member-notes">
        <h3 className="c-h2">Notes and tags</h3>
        <p className="c-s14 c-t2 m-0">{loadError}</p>
        <div>
          <button
            type="button"
            className={SMALL}
            onClick={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  /** A write: its answer is kept for the person it was asked about. True when it was saved. */
  const run = async (box, work) => {
    const asked = entryId;
    setBusy(true);
    setRefusal(null);
    try {
      const res = await work();
      setState({ entryId: asked, ...res.data });
      return true;
    } catch (err) {
      setRefusal({ box, text: errorText(err, "We couldn't save that. Please try again.") });
      const code = errorCode(err);
      // That key can never save: the next press is a new one.
      if (code === 'note_not_saved') setRequestKey(newRequestKey());
      // A colleague has changed the gym's tags or this person's notes: read them again.
      if (code === 'tag_not_found' || code === 'note_not_found') {
        setOlder(null);
        setAttempt((n) => n + 1);
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async () => {
    const body = draft.trim();
    if (body === '') return;
    if (await run('notes', () => orgService.addMemberNote(gymId, entryId, { body, requestKey }))) {
      setDraft('');
      setRequestKey(newRequestKey());
      // The newest page has moved down by one: the older notes are asked for again.
      setOlder(null);
    }
  };
  const deleteNote = async (noteId) => {
    if (await run('notes', () => orgService.deleteMemberNote(gymId, entryId, noteId))) {
      setDeleting(null);
      setOlder((was) => (was === null ? null : { ...was, notes: was.notes.filter((note) => note.id !== noteId) }));
    }
  };
  const showOlder = async (beforeNoteId) => {
    const asked = entryId;
    setBusy(true);
    setRefusal(null);
    try {
      const res = await orgService.getOlderMemberNotes(gymId, asked, beforeNoteId);
      setOlder((was) => ({ entryId: asked, notes: [...(was !== null && was.entryId === asked ? was.notes : []), ...res.data.notes], more: res.data.more }));
    } catch (err) {
      setRefusal({ box: 'notes', text: errorText(err, "We couldn't load the older notes. Please try again.") });
      if (errorCode(err) === 'note_not_found') {
        setOlder(null);
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };
  const takeTagOff = async (tagId) => {
    if (await run('tags', () => orgService.removeMemberTag(gymId, entryId, tagId))) setTakingOff(null);
  };
  const addTag = async (tag) => {
    if (await run('tags', () => orgService.addMemberTag(gymId, entryId, tag))) {
      setNewTag('');
      setAdding(false);
    }
  };

  const held = new Set(shown.tags.map((tag) => tag.id));
  const others = shown.gymTags.filter((tag) => !held.has(tag.id));
  const typed = tidyMemberTagName(newTag);
  const left = MEMBER_NOTE_MAX_CHARS - draft.trim().length;
  const who = name || 'this person';
  // A note that has moved into the newest page since is drawn once.
  const newest = new Set(shown.notes.map((note) => note.id));
  const olderMine = older !== null && older.entryId === entryId ? older : null;
  const notes = [...shown.notes, ...(olderMine === null ? [] : olderMine.notes.filter((note) => !newest.has(note.id)))];
  const showsOlder = olderMine !== null && olderMine.notes.length > 0;
  const moreNotes = olderMine === null ? shown.notesTotal > shown.notes.length : olderMine.more;
  const oldestShown = notes[notes.length - 1];

  return (
    <>
      <section className="c-card px-4 py-3 md:px-5 md:py-4 flex flex-col gap-3" data-testid="member-tags">
        <h3 className="c-h2">Tags</h3>
        {shown.tags.length > 0 ? (
          <ul className="flex flex-wrap gap-2 m-0 p-0 list-none">
            {shown.tags.map((tag) => (
              <li key={tag.id} data-testid="member-tag">
                {readOnly ? (
                  <span className="c-tag c-tag-soft">{tag.name}</span>
                ) : (
                  // The whole tag is the button, so it is tall enough to press on a phone.
                  <button
                    type="button"
                    className="c-chip"
                    aria-label={`Remove the tag ${tag.name} from ${who}`}
                    disabled={busy}
                    onClick={() => {
                      setRefusal(null);
                      setTakingOff(tag);
                    }}
                  >
                    {tag.name}
                    <X aria-hidden="true" className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="c-s14 c-t2 m-0">No tags yet.</p>
        )}
        {takingOff !== null && held.has(takingOff.id) && !readOnly ? (
          <div className="c-inbox flex flex-col gap-2" data-testid="member-tag-off" ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })}>
            <p className="c-s14 c-w6 c-t1 m-0">
              Remove the tag {takingOff.name} from {who}? It stays one of your tags.
            </p>
            <div className="c-inbox-a">
              <button type="button" className="c-btn c-btn-p" disabled={busy} onClick={() => void takeTagOff(takingOff.id)}>
                Remove
              </button>
              <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => setTakingOff(null)}>
                Keep it
              </button>
            </div>
          </div>
        ) : null}
        {readOnly ? null : adding ? (
          <div className="c-inbox flex flex-col gap-3" data-testid="member-tag-add">
            {others.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className="c-label">Pick one of your tags</span>
                <div className="flex flex-wrap gap-2">
                  {others.map((tag) => (
                    <button key={tag.id} type="button" className="c-chip" disabled={busy} onClick={() => void addTag({ id: tag.id })}>
                      <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <form
              className="c-field"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed !== '') void addTag({ name: typed });
              }}
            >
              <label className="c-label" htmlFor="member-tag-new">
                {others.length > 0 ? 'Or make a new tag' : 'Make a new tag'}
              </label>
              <input
                id="member-tag-new"
                className="c-input"
                value={newTag}
                maxLength={MEMBER_TAG_MAX_CHARS}
                onChange={(e) => setNewTag(e.target.value)}
                disabled={busy}
                placeholder="Such as VIP or Beginner"
              />
              <div className="c-inbox-a pt-1">
                <button type="submit" className="c-btn c-btn-p" disabled={busy || typed === ''}>
                  Add tag
                </button>
                <button
                  type="button"
                  className="c-btn c-btn-s"
                  disabled={busy}
                  onClick={() => {
                    setAdding(false);
                    setNewTag('');
                    setRefusal(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <button type="button" className={SMALL} disabled={busy} onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="w-4 h-4" />
              Add tag
            </button>
          </div>
        )}
        {refusal?.box === 'tags' ? (
          <p role="alert" className="c-s14 m-0" style={{ color: 'var(--bad)' }}>
            {refusal.text}
          </p>
        ) : null}
        <p className="c-hint m-0">{MEMBER_TAGS_STAFF_ONLY_WORDS}</p>
      </section>

      <section className="c-card px-4 py-3 md:px-5 md:py-4 flex flex-col gap-3" data-testid="member-notes">
        <h3 className="c-h2">Notes</h3>
        {readOnly ? (
          <p className="c-hint m-0">{MEMBER_NOTES_STAFF_ONLY_WORDS}</p>
        ) : (
          <form
            className="c-field"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNote();
            }}
          >
            <label className="c-label" htmlFor="member-note-new">
              Add a note about {who}
            </label>
            <textarea
              id="member-note-new"
              className="c-area"
              rows={3}
              value={draft}
              maxLength={MEMBER_NOTE_MAX_CHARS}
              onChange={(e) => {
                setDraft(e.target.value);
                // Other words are another note: only the very same words sent again are one press.
                setRequestKey(newRequestKey());
              }}
              disabled={busy}
              aria-describedby="member-note-hint"
            />
            <span id="member-note-hint" className="c-hint">
              {MEMBER_NOTES_STAFF_ONLY_WORDS}
              {left <= NEAR_LIMIT ? ` ${String(Math.max(left, 0))} characters left.` : ''}
            </span>
            <div>
              <button type="submit" className="c-btn c-btn-p" disabled={busy || draft.trim() === ''}>
                Save note
              </button>
            </div>
          </form>
        )}
        {refusal?.box === 'notes' ? (
          <p role="alert" className="c-s14 m-0" style={{ color: 'var(--bad)' }}>
            {refusal.text}
          </p>
        ) : null}
        {notes.length === 0 ? (
          <p className="c-s14 c-t2 m-0">No notes yet.</p>
        ) : (
          <ul className="flex flex-col m-0 p-0 list-none">
            {notes.map((note) => (
              <li key={note.id} className="py-3 flex flex-col gap-1" style={{ borderTop: '1px solid var(--line)' }} data-testid="member-note">
                <p className="c-s14 c-t1 m-0 whitespace-pre-wrap break-words">{note.body}</p>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="c-s14 c-t3">
                    {note.authorName ?? MEMBER_NOTE_NO_AUTHOR_WORDS} · {noteDay(note.createdAt, timeZone)}
                  </span>
                  {readOnly || deleting === note.id ? null : (
                    <button type="button" className="c-btn c-btn-d c-btn-sm" disabled={busy} onClick={() => setDeleting(note.id)}>
                      Delete
                    </button>
                  )}
                </div>
                {deleting === note.id ? (
                  // Brought into view: the question opens under the note, which may be at the foot of the window.
                  <div className="flex flex-col gap-2 mt-1" data-testid="member-note-delete" ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })}>
                    <p className="c-s14 c-w6 c-t1 m-0">Delete this note? It can&apos;t be brought back.</p>
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" className="c-btn c-btn-danger" disabled={busy} onClick={() => void deleteNote(note.id)}>
                        Delete note
                      </button>
                      <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => setDeleting(null)}>
                        Keep it
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {(moreNotes && oldestShown !== undefined) || showsOlder ? (
          <div className="flex items-center gap-3 flex-wrap" data-testid="member-notes-older">
            {moreNotes && oldestShown !== undefined ? (
              <>
                <span className="c-s14 c-t2">
                  Showing the newest {notes.length.toLocaleString('en')} of {Math.max(shown.notesTotal, notes.length + 1).toLocaleString('en')} notes.
                </span>
                <button type="button" className={SMALL} disabled={busy} onClick={() => void showOlder(oldestShown.id)}>
                  Show older notes
                </button>
              </>
            ) : null}
            {showsOlder ? (
              <button
                type="button"
                className={SMALL}
                disabled={busy}
                onClick={(event) => {
                  const list = event.currentTarget.parentElement.previousElementSibling;
                  setOlder(null);
                  setDeleting(null);
                  if (list !== null) requestAnimationFrame(() => bringInSight(list));
                }}
              >
                View fewer notes
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}
