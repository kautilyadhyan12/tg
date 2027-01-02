import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, ListChecks, Loader2 } from 'lucide-react';
import {
  GYM_GROUP_MESSAGE_PROBLEM_WORDS,
  GYM_MESSAGE_BODY_MAX,
  GYM_READY_MADE_TITLE_MAX,
  MEMBER_LIST_SELECTION_CHANGED_WORDS,
  groupMessageBlankWords,
  groupMessageBlanks,
  groupMessageLength,
  groupMessageProblem,
  tidyGroupMessage,
} from '@app/shared';
import { orgService, errorCode, errorText, groupMessagePeopleChanged, selectionChanged } from '../../api/orgsApi';
import { Names } from './MemberListRemove';
import { Refusal } from './MemberListTags';
import { AskSheet } from '../../components/console/ConsoleBoxes';
import MessageReadyMade, { KindChoice, KindTag } from './MessageReadyMade';
import { MESSAGE_KIND_LINES, MESSAGE_KIND_QUESTION, messageBoxWords, messageCount, messageDoneLine, selectedWords } from './memberListPeople';
import { say } from '../../utils/ownWords';

// A MESSAGE TO THE PEOPLE SELECTED (spec Part 3 §16.8; ROADMAP 20f-i). One box, in the
// middle on a computer and from the bottom on a phone: it names who will get the message
// and who won't and why, then takes the words. Only its button sends, to as many people as
// the button says; if they changed meanwhile nothing goes and the box shows them again.
//
// Ready-made messages (§16.10; 28b with 28c): a list to pick from puts its words in the box,
// with their kind, a notice or an offer or greeting; words typed from an empty box ask which
// it is. An offer or greeting leaves out whoever had three this week. A blank ("[day]") left
// in the words is named and nothing goes. Save as ready-made keeps the words for next time.

/** One key for one box: pressed twice, the message is sent once. */
const newKey = () => crypto.randomUUID();

/** How many names of a record two accounts share are shown as buttons. */
const SHARED_SHOWN = 5;

/** The first blank in the words: "[day]", to be selected so that typing replaces it. */
const FIRST_BLANK = /\[[^[\]\n]*\]/u;

/** Save as ready-made: a title for the words in the box, opened under its button. */
function SaveAsReadyMade({ gymId, words, kind, onSaved, onCancel }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const titleId = useId();
  const save = async () => {
    if (kind === null) {
      setError(`Answer the question above first: ${MESSAGE_KIND_QUESTION.charAt(0).toLowerCase()}${MESSAGE_KIND_QUESTION.slice(1)}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await orgService.saveReadyMade(gymId, { title, kind, words });
      onSaved(res.data.readyMade, res.data.saved);
    } catch (err) {
      setError(errorText(err, "We couldn't save it. Please try again."));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="message-save-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="c-field">
        <label className="c-label" htmlFor={titleId}>
          Title
        </label>
        <input
          id={titleId}
          className="c-input"
          value={title}
          maxLength={GYM_READY_MADE_TITLE_MAX * 2}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
          disabled={busy}
          placeholder="Such as Bank holiday hours"
          aria-describedby={`${titleId}-help`}
          data-testid="message-save-title"
        />
        <p id={`${titleId}-help`} className="c-s14 c-t2">
          Only your staff see the title. The words are saved as they are now, square brackets included.
        </p>
      </div>
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="c-btn c-btn-p c-btn-sm" data-testid="message-save-yes">
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Save
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="c-btn c-btn-s c-btn-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function MemberListMessage({ gymId, selection, picked, onSelectionChanged, onInvite, onOpenPerson, onClose, sentMessagesTo = null }) {
  const [preview, setPreview] = useState(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  // The ready-made message whose words were put in the box, and the answer to the question
  // for words typed from an empty box: together, the message's kind.
  const [from, setFrom] = useState(null);
  const [answered, setAnswered] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [readyMade, setReadyMade] = useState({ list: null, error: null });
  const [readyTick, setReadyTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedLine, setSavedLine] = useState(null);
  const [picks, setPicks] = useState(0);
  const key = useRef(newKey());
  const fieldRef = useRef(null);
  const fieldId = useId();

  // Who would get it, asked once for the box; a "Select all" that moved closes nothing and
  // says so, as the Tags box does.
  useEffect(() => {
    let live = true;
    orgService.previewGroupMessage(gymId, selection).then(
      (res) => {
        if (live) setPreview(res.data.preview);
      },
      (err) => {
        if (!live) return;
        const fresh = selectionChanged(err);
        if (fresh !== null) {
          setError(say(MEMBER_LIST_SELECTION_CHANGED_WORDS));
          onSelectionChanged(fresh);
          return;
        }
        setError(errorText(err, "We couldn't work out who would get it. Please try again."));
      },
    );
    return () => {
      live = false;
    };
    // The box is opened for one selection and closed before another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId]);

  // The business's own ready-made messages, and what decides which of the app's it sees.
  useEffect(() => {
    let live = true;
    orgService.getReadyMade(gymId).then(
      (res) => {
        if (live) setReadyMade({ list: res.data.readyMade, error: null });
      },
      (err) => {
        if (live) setReadyMade({ list: null, error: errorText(err, "We couldn't load your ready-made messages.") });
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, readyTick]);

  // After a pick, the words are back in sight with their first blank selected, so typing
  // replaces it.
  useEffect(() => {
    const field = fieldRef.current;
    if (picks === 0 || choosing || field === null) return;
    field.focus();
    const at = field.value.search(FIRST_BLANK);
    if (at >= 0) field.setSelectionRange(at, field.value.indexOf(']', at) + 1);
  }, [picks, choosing]);

  const tidied = tidyGroupMessage(typed);
  const over = groupMessageLength(tidied) > GYM_MESSAGE_BODY_MAX;
  const blanks = groupMessageBlanks(tidied);
  const kind = from !== null ? from.kind : answered;
  // Words staff typed, and not a ready-made message's as it was put in: a pick asks first.
  const ownWords = tidied !== '' && (from === null || tidied !== tidyGroupMessage(from.words));

  const change = (value) => {
    setTyped(value);
    setError(null);
    setSavedLine(null);
    // An empty box forgets where its words came from: new words are asked about again.
    if (tidyGroupMessage(value) === '') {
      setFrom(null);
      setAnswered(null);
    }
  };

  const pick = (message) => {
    setTyped(message.words);
    // A business's own carries its id, so a change to it in the list reaches the box.
    setFrom({ id: message.id ?? null, title: message.title, kind: message.kind, words: message.words });
    setAnswered(null);
    setChoosing(false);
    setSaving(false);
    setSavedLine(null);
    setError(null);
    setPicks((n) => n + 1);
  };

  const press = async () => {
    if (busy || preview === null || kind === null) return;
    const problem = groupMessageProblem(tidied);
    if (problem !== null) {
      setError(GYM_GROUP_MESSAGE_PROBLEM_WORDS[problem]);
      return;
    }
    if (blanks.length > 0) {
      setError(groupMessageBlankWords(blanks));
      return;
    }
    const plan = messageBoxWords(preview, kind).plan;
    setBusy(true);
    setError(null);
    try {
      const res = await orgService.sendGroupMessage(gymId, { selection, kind, body: tidied, sendCount: plan.sendCount, sendDigest: plan.sendDigest, key: key.current });
      setDone(res.data.done);
    } catch (err) {
      const fresh = selectionChanged(err);
      const box = groupMessagePeopleChanged(err);
      if (fresh !== null) {
        setError(say(MEMBER_LIST_SELECTION_CHANGED_WORDS));
        onSelectionChanged(fresh);
      } else if (box !== null) {
        // Nothing was sent: the people as they now stand, and the words kept as typed.
        setPreview(box);
        setError(errorText(err, 'The people who will get this changed. Nothing was sent.'));
      } else {
        // The box's earlier message went and these are other words: the next press is a new one.
        if (errorCode(err) === 'group_message_earlier_sent') key.current = newKey();
        setError(errorText(err, "We couldn't send that message. Please try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  let body;
  let sub = null;
  let footer = (
    <button type="button" onClick={onClose} className="c-btn c-btn-s c-btn-lg">
      Cancel
    </button>
  );
  if (done !== null) {
    body = (
      <p className="c-s16 c-w6 c-t1 flex items-center gap-2" role="status" data-testid="message-done">
        <Check aria-hidden="true" className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--good)' }} />
        {messageDoneLine(done)}
      </p>
    );
    footer = (
      <>
        <button type="button" onClick={onClose} className="c-btn c-btn-p c-btn-lg md:order-2">
          Done
        </button>
        {sentMessagesTo !== null ? (
          <Link to={sentMessagesTo} data-testid="message-see-sent" className="c-btn c-btn-s c-btn-lg md:order-1">
            See sent messages
          </Link>
        ) : null}
      </>
    );
  } else if (preview === null) {
    body =
      error !== null ? (
        <Refusal>{error}</Refusal>
      ) : (
        <p className="c-s14 c-t2 flex items-center gap-2" data-testid="message-loading">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> {`${selectedWords(picked)}. Checking who can get a message…`}
        </p>
      );
  } else if (choosing) {
    sub = 'Ready-made messages';
    body = (
      <MessageReadyMade
        gymId={gymId}
        list={readyMade.list}
        listError={readyMade.error}
        onRetry={() => {
          setReadyMade({ list: null, error: null });
          setReadyTick((n) => n + 1);
        }}
        askFirst={ownWords}
        onPick={pick}
        onListChanged={(list) => {
          setReadyMade({ list, error: null });
          // The words in the box came from one of the business's own that was just changed or
          // removed: its kind follows the change; removed, the box asks again what it is.
          if (from === null || from.id === null) return;
          const now = list.own.find((one) => one.id === from.id);
          setFrom(now === undefined ? null : { ...from, title: now.title, kind: now.kind });
          setAnswered(null);
        }}
      />
    );
    footer = (
      <button type="button" onClick={() => setChoosing(false)} className="c-btn c-btn-s c-btn-lg" data-testid="ready-back">
        Back to your message
      </button>
    );
  } else {
    const words = messageBoxWords(preview, kind);
    body = (
      <>
        {words.heading !== null ? (
          <section className="flex flex-col gap-2" data-testid="message-send">
            <h3 className="c-s16 c-w6 c-t1">{words.heading}</h3>
            <Names people={words.plan.send} total={words.plan.sendCount} testId="message-names-send" />
          </section>
        ) : (
          <p className="c-s15 c-t1" data-testid="message-nobody">
            {words.nobody}
          </p>
        )}
        {words.keptHeading !== null ? (
          <section className="flex flex-col gap-3" data-testid="message-kept">
            <h3 className="c-s16 c-w6 c-t1">{words.keptHeading}</h3>
            {words.kept.map((group) => (
              <div key={group.key} className="flex flex-col gap-1.5" data-testid={`message-kept-${group.key}`}>
                <p className="c-s14 c-t2">{`${group.count.toLocaleString('en')} · ${group.line}`}</p>
                {group.key === 'shared' ? (
                  // Each name opens that person's page, where both accounts are shown.
                  <ul className="flex flex-col gap-1" data-testid="message-names-shared">
                    {group.people.slice(0, SHARED_SHOWN).map((one) => (
                      <li key={one.entryId}>
                        <button type="button" onClick={() => onOpenPerson(one.entryId)} aria-label={`Open ${one.name || 'No name'}'s page`} className="c-btn-link c-w6 c-s15 min-h-11 text-left">
                          {one.name || 'No name'}
                        </button>
                      </li>
                    ))}
                    {group.count > SHARED_SHOWN ? <li className="c-s14 c-t2">{`and ${(group.count - SHARED_SHOWN).toLocaleString('en')} more`}</li> : null}
                  </ul>
                ) : (
                  <Names people={group.people} total={group.count} testId={`message-names-${group.key}`} />
                )}
                {group.key === 'not_in_app' ? (
                  <button type="button" onClick={onInvite} data-testid="message-invite" className="c-btn c-btn-s c-btn-sm self-start">
                    {words.invite}
                  </button>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}
        {words.canWrite ? (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={fieldId} className="c-s16 c-w6 c-t1">
                  Your message
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setChoosing(true);
                    setSaving(false);
                  }}

                  data-testid="message-ready-open"
                  className="c-btn c-btn-soft c-btn-sm"
                >
                  <ListChecks aria-hidden="true" className="w-4 h-4" />
                  Ready-made messages
                </button>
              </div>
              <textarea
                ref={fieldRef}
                id={fieldId}
                value={typed}
                rows={5}
                onChange={(event) => change(event.target.value)}
                placeholder="For example: We're closed on Monday for the holiday. Back on Tuesday at 6am."
                aria-describedby={`${fieldId}-help`}
                className="c-area"
                data-testid="message-words"
              />
              <p id={`${fieldId}-help`} className="c-s14 c-t2 flex flex-wrap justify-between gap-x-4 gap-y-1">
                <span>They read it in their inbox in the app. They can't reply, and it can't have a web address or an @ in it.</span>
                <span data-testid="message-count" style={over ? { color: 'var(--bad)' } : undefined}>
                  {messageCount(tidied)}
                </span>
              </p>
              {blanks.length > 0 ? (
                <p className="c-s14 c-t1 flex gap-2" data-testid="message-blanks">
                  <AlertTriangle aria-hidden="true" className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--warn)' }} />
                  {groupMessageBlankWords(blanks)}
                </p>
              ) : null}
            </div>
            {from !== null ? (
              <p className="c-s14 c-t2" data-testid="message-kind">
                <KindTag kind={from.kind} /> {say(MESSAGE_KIND_LINES[from.kind])}
              </p>
            ) : tidied !== '' ? (
              <KindChoice
                kind={answered}
                onChange={(answer) => {
                  setAnswered(answer);
                  setError(null);
                }}
                testId="message-kind-ask"
              />
            ) : null}
            {saving ? (
              <SaveAsReadyMade
                gymId={gymId}
                words={tidied}
                kind={kind}
                onSaved={(list, saved) => {
                  setReadyMade({ list, error: null });
                  setSaving(false);
                  setSavedLine(`Saved as “${saved.title}”. You'll find it under Your ready-made messages, at the top of Ready-made messages.`);
                }}
                onCancel={() => setSaving(false)}
              />
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSavedLine(null);
                    setSaving(true);
                  }}
                  disabled={tidied === '' || over}
                  data-testid="message-save-open"
                  className="c-btn c-btn-s c-btn-sm self-start"
                >
                  Save as ready-made
                </button>
                {savedLine !== null ? (
                  <p className="c-s14 c-t1 flex items-center gap-2" role="status" data-testid="message-saved">
                    <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--good)' }} />
                    {savedLine}
                  </p>
                ) : null}
              </div>
            )}
          </>
        ) : null}
        <p className="c-s14 c-t2" data-testid="message-today">
          {words.today}
        </p>
        {error !== null ? <Refusal>{error}</Refusal> : null}
      </>
    );
    if (words.button !== null) {
      footer = (
        <>
          <button
            type="button"
            onClick={() => void press()}
            disabled={busy || tidied === '' || over || kind === null || blanks.length > 0}
            data-testid="message-press"
            className="c-btn c-btn-p c-btn-lg md:order-2"
          >
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {words.button}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-s c-btn-lg md:order-1">
            Cancel
          </button>
        </>
      );
    }
  }

  return (
    <AskSheet title="Send message" sub={sub} testId="message-box" onClose={onClose} busy={busy} footer={footer}>
      {body}
    </AskSheet>
  );
}
