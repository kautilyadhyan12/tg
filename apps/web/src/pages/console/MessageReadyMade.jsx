import { useId, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { GYM_READY_MADE_TITLE_MAX, READY_MADE_GROUPS, READY_MADE_OWN_TITLE, readyMadeMessagesFor } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import { Refusal } from './MemberListTags';
import { MESSAGE_KIND_CHOICES, MESSAGE_KIND_QUESTION, MESSAGE_KIND_WORDS } from './memberListPeople';
import { say } from '../../utils/ownWords';

/** The question for a saved message, which is not yet going to anybody. */
const SAVED_KIND_QUESTION = 'Does everyone you send it to need to know it on the day?';

// READY-MADE MESSAGES in the Send message box (spec Part 3 §16.10; ROADMAP 28b with 28c).
// The list a business picks from: its own first, then the app's, its own country's festivals
// among them. A press puts the words in the box; where the box holds words staff typed, it
// asks first, under the message pressed. A business's own are changed and removed here, each
// answered under the message itself.

/** A message's kind, as a tag beside its title: a notice, an offer or greeting, or a come-back message. */
export function KindTag({ kind }) {
  // A message sent before kinds were kept: nobody said what it was, so no tag.
  if (kind === null) return null;
  return <span className={`c-tag ${kind === 'notice' ? 'c-tag-info' : kind === 'come_back' ? 'c-tag-soft' : 'c-tag-plain'}`}>{MESSAGE_KIND_WORDS[kind]}</span>;
}

/** The two answers to whether everyone needs to know it today, as two boxes, the picked one lit. */
export function KindChoice({ kind, onChange, disabled = false, testId, question = MESSAGE_KIND_QUESTION }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <p id={id} className="c-s15 c-w6 c-t1">
        {question}
      </p>
      <div role="radiogroup" aria-labelledby={id} className="c-choices">
        {MESSAGE_KIND_CHOICES.map((choice) => {
          const on = kind === choice.kind;
          return (
            <button
              key={choice.kind}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(choice.kind)}
              data-testid={`kind-${choice.kind}`}
              className={`c-choice c-pick${on ? ' c-choice-on' : ''}`}
            >
              <span className={`c-s15 c-w6 ${on ? 'c-ui' : 'c-t1'}`}>{choice.label}</span>
              <span className="c-s14 c-t2">{say(choice.hint)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One ready-made message to press. */
function Row({ testId, message, onPress, disabled }) {
  return (
    <button type="button" onClick={onPress} disabled={disabled} data-testid={testId} className="c-choice c-pick w-full">
      <span className="flex flex-wrap items-center gap-2">
        <span className="c-s15 c-w6 c-t1">{message.title}</span>
        <KindTag kind={message.kind} />
      </span>
      <span className="c-s14 c-t2 whitespace-pre-wrap break-words">{message.words}</span>
    </button>
  );
}

/** Under the message pressed, when the box already holds words staff typed. */
function ReplaceAsk({ title, onReplace, onKeep }) {
  return (
    <div className="flex flex-col gap-2 pt-2" role="group" aria-label="Replace your message?" data-testid="ready-replace">
      <p className="c-s14 c-t1">{`Replace the words in your message with “${title}”?`}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onReplace} className="c-btn c-btn-p c-btn-sm" data-testid="ready-replace-yes">
          Replace
        </button>
        <button type="button" onClick={onKeep} className="c-btn c-btn-s c-btn-sm">
          Keep mine
        </button>
      </div>
    </div>
  );
}

/** Change one of the business's own: its title, words and kind. */
function ChangeOwn({ gymId, message, onSaved, onCancel }) {
  const [title, setTitle] = useState(message.title);
  const [words, setWords] = useState(message.words);
  const [kind, setKind] = useState(message.kind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const titleId = useId();
  const wordsId = useId();
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await orgService.changeReadyMade(gymId, message.id, { title, kind, words });
      onSaved(res.data.readyMade, res.data.saved);
    } catch (err) {
      setError(errorText(err, "We couldn't save your changes. Please try again."));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3 pt-3"
      data-testid="ready-change"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="c-field">
        <label className="c-label" htmlFor={titleId}>
          Title
        </label>
        <input id={titleId} className="c-input" value={title} maxLength={GYM_READY_MADE_TITLE_MAX * 2} onChange={(event) => setTitle(event.target.value)} disabled={busy} />
      </div>
      <div className="c-field">
        <label className="c-label" htmlFor={wordsId}>
          Message
        </label>
        <textarea id={wordsId} className="c-area" rows={4} value={words} onChange={(event) => setWords(event.target.value)} disabled={busy} />
      </div>
      <KindChoice kind={kind} onChange={setKind} disabled={busy} testId="ready-change-kind" question={SAVED_KIND_QUESTION} />
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="c-btn c-btn-p c-btn-sm" data-testid="ready-change-save">
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Save changes
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="c-btn c-btn-s c-btn-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Remove one of the business's own: asked first, under it. */
function RemoveOwn({ gymId, message, onRemoved, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await orgService.removeReadyMade(gymId, message.id);
      onRemoved(res.data.readyMade);
    } catch (err) {
      setError(errorText(err, "We couldn't remove it. Please try again."));
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 pt-3" role="group" aria-label={`Remove ${message.title}?`} data-testid="ready-remove-ask">
      <p className="c-s14 c-t1">{`Remove “${message.title}” from your ready-made messages? Messages you already sent with it stay as they are.`}</p>
      {error !== null ? <Refusal>{error}</Refusal> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void remove()} disabled={busy} className="c-btn c-btn-ds c-btn-sm" data-testid="ready-remove-yes">
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Remove
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="c-btn c-btn-s c-btn-sm">
          Keep it
        </button>
      </div>
    </div>
  );
}

/** The list. `list` is the server's ({ own, country, cardsInApp }), null while it loads;
 *  `askFirst`: the box holds words staff typed, so a press asks before replacing them. */
export default function MessageReadyMade({ gymId, list, listError, onRetry, askFirst, onPick, onListChanged }) {
  const jumpId = useId();
  const [asking, setAsking] = useState(null);
  const [changing, setChanging] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [said, setSaid] = useState(null);

  if (list === null) {
    return listError !== null ? (
      <div className="flex flex-col gap-3">
        <Refusal>{listError}</Refusal>
        <button type="button" onClick={onRetry} className="c-btn c-btn-s c-btn-sm self-start">
          Try again
        </button>
      </div>
    ) : (
      <p className="c-s14 c-t2 flex items-center gap-2" data-testid="ready-loading">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading ready-made messages…
      </p>
    );
  }

  const press = (key, message) => {
    setSaid(null);
    if (askFirst) setAsking(key);
    else onPick(message);
  };
  const app = readyMadeMessagesFor({ country: list.country, cardsInApp: list.cardsInApp }).map((message) => ({ ...message, words: say(message.words) }));
  const busy = changing !== null || removing !== null;
  const showOwn = list.own.length > 0 || said !== null;
  const groups = [
    ...(showOwn ? [{ key: 'own', title: READY_MADE_OWN_TITLE }] : []),
    ...READY_MADE_GROUPS.filter((group) => app.some((message) => message.group === group.key)),
  ];
  // A group's buttons at the top, so a message far down is one press away.
  const jump = (key) => document.getElementById(`${jumpId}-${key}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  return (
    <div className="flex flex-col gap-5" data-testid="ready-list">
      <p className="c-s15 c-t2">Pick one and its words go into your message. Change them as you like, and fill in the words in square brackets before you send.</p>
      <nav aria-label="Groups of ready-made messages" className="flex flex-wrap gap-2" data-testid="ready-jump">
        {groups.map((group) => (
          <button key={group.key} type="button" onClick={() => jump(group.key)} className="c-btn c-btn-s c-btn-sm">
            {group.key === 'own' ? 'Yours' : group.title}
          </button>
        ))}
      </nav>
      {showOwn ? (
        <section className="flex flex-col gap-2" data-testid="ready-group-own">
          <h3 id={`${jumpId}-own`} className="c-eyebrow scroll-mt-2">
            {READY_MADE_OWN_TITLE}
          </h3>
          {said !== null ? (
            <p className="c-s14 c-t1 flex items-center gap-2" role="status" data-testid="ready-said">
              <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--good)' }} />
              {said}
            </p>
          ) : null}
          <ul className="c-items">
            {list.own.map((message) => {
              const key = `own-${message.id}`;
              return (
                <li key={message.id} className="flex flex-col gap-1">
                  <Row testId={`ready-${key}`} message={message} onPress={() => press(key, message)} disabled={busy} />
                  {changing === message.id ? (
                    <ChangeOwn
                      gymId={gymId}
                      message={message}
                      onSaved={(fresh, saved) => {
                        setChanging(null);
                        setSaid(`Changes to “${saved.title}” saved.`);
                        onListChanged(fresh);
                      }}
                      onCancel={() => setChanging(null)}
                    />
                  ) : removing === message.id ? (
                    <RemoveOwn
                      gymId={gymId}
                      message={message}
                      onRemoved={(fresh) => {
                        setRemoving(null);
                        setSaid(`“${message.title}” removed from your ready-made messages.`);
                        onListChanged(fresh);
                      }}
                      onCancel={() => setRemoving(null)}
                    />
                  ) : asking === key ? (
                    <ReplaceAsk title={message.title} onReplace={() => onPick(message)} onKeep={() => setAsking(null)} />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSaid(null);
                          setAsking(null);
                          setChanging(message.id);
                        }}
                        disabled={busy}
                        aria-label={`Change ${message.title}`}
                        className="c-btn c-btn-s c-btn-sm"
                        data-testid="ready-change-open"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSaid(null);
                          setAsking(null);
                          setRemoving(message.id);
                        }}
                        disabled={busy}
                        aria-label={`Remove ${message.title}`}
                        className="c-btn c-btn-d c-btn-sm"
                        data-testid="ready-remove-open"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {READY_MADE_GROUPS.map((group) => {
        const messages = app.filter((message) => message.group === group.key);
        if (messages.length === 0) return null;
        return (
          <section key={group.key} className="flex flex-col gap-2" data-testid={`ready-group-${group.key}`}>
            <h3 id={`${jumpId}-${group.key}`} className="c-eyebrow scroll-mt-2">
              {group.title}
            </h3>
            <ul className="c-items">
              {messages.map((message) => {
                const key = `app-${message.key}`;
                return (
                  <li key={message.key} className="flex flex-col gap-1">
                    <Row testId={`ready-${key}`} message={message} onPress={() => press(key, message)} disabled={busy} />
                    {asking === key ? <ReplaceAsk title={message.title} onReplace={() => onPick(message)} onKeep={() => setAsking(null)} /> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
