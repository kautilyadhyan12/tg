import { useEffect, useRef, useState } from 'react';
import { orgWords } from '@app/shared';
import { Loader2, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { OpenUnder } from './ConsoleBoxes';
import DatePick from './DatePick';
import { codeState, formatJoinedAt } from '../../pages/console/consoleView';
import {
  atCodeLimit,
  canManageCodes,
  canRemoveCode,
  codeSummary,
  endOfDayIso,
  parseLimit,
  sortedCodes,
  stepLimit,
  todayInputValue,
  whyNotUsable,
} from '../../pages/console/codesView';
import { readOnlyNote } from '../../pages/console/billingView';
import { orgService, errorText } from '../../api/orgsApi';

// MANAGING JOIN CODES — Part 3 §2.2's "Create / rotate / expire codes" row and §3.3's write half,
// on Overview, under the code to hand out. Drawn in the third look (V11-f) from `console.css`.
//
// NO NAME BOX, BY KD'S RULING (2026-08-21): *"this kind of names not needed men"*. The server
// applies the gym's default label and the request schema is strict.
//
// WHO SEES IT: only a role the server will obey (code management is owner and manager). Hiding is
// not the enforcement; the 403 is.
//
// A BUSY LIST NEVER STRETCHES THE PAGE: up to 100 codes (`CODES_MAX`, the server's limit) scroll in
// their own box, never taller than the window; on a tablet or a phone the first few show until View
// all. The server sends every code, so no line says the list is only part.
//
// Replace and Remove ask under the button pressed (from the bottom on a phone); a refusal is said
// inside the question, or under the code's own buttons, never at the top of a long list.

/** Codes listed on a tablet or a phone before View all. */
const FEW = 3;

/** The two optional restrictions, shared by "new code" and "edit this one". Both start EMPTY: an
 *  ordinary code has no end date and no limit. NO TYPING ON EITHER (Kd, 2026-08-21: *"whether it is
 *  setting date or maximum use hand typing should not be there"*): the date is picked from the
 *  console's own calendar, the limit set with − and +. */
function RestrictionFields({ endDate, setEndDate, limit, setLimit, disabled, idPrefix }) {
  const today = todayInputValue();
  return (
    <div className="c-jcodes-fields">
      <div className="c-field">
        <span className="c-label">Stop working after (optional)</span>
        <DatePick
          newLook
          label="Stop working after (optional)"
          value={endDate}
          min={today}
          today={today}
          disabled={disabled}
          emptyText="No end date"
          onChange={(day) => setEndDate(day)}
        />
        {endDate !== '' ? (
          <button type="button" onClick={() => setEndDate('')} disabled={disabled} className="c-btn c-btn-link c-btn-sm self-start">
            Clear the end date
          </button>
        ) : null}
      </div>
      <div className="c-field">
        <span id={`${idPrefix}-limit-label`} className="c-label">
          Maximum people (optional)
        </span>
        <div className="c-jcodes-step">
          <button type="button" aria-label="One fewer" onClick={() => setLimit(stepLimit(limit, -1))} disabled={disabled || limit === ''} className="c-btn c-btn-s c-jcodes-pm">
            <Minus aria-hidden="true" className="w-4 h-4" />
          </button>
          {/* READ-ONLY AND STILL AN INPUT: the value is what gets sent, and a screen reader announces
              it as the field it is. `readOnly`, not `disabled`, which would say "you cannot set a limit". */}
          <input
            id={`${idPrefix}-limit`}
            aria-labelledby={`${idPrefix}-limit-label`}
            type="text"
            inputMode="none"
            readOnly
            placeholder="No limit"
            value={limit}
            disabled={disabled}
            className="c-input c-num c-jcodes-n"
          />
          <button type="button" aria-label="One more" onClick={() => setLimit(stepLimit(limit, 1))} disabled={disabled} className="c-btn c-btn-s c-jcodes-pm">
            <Plus aria-hidden="true" className="w-4 h-4" />
          </button>
          <span className="c-s14 c-t2">{limit === '' ? 'No limit' : 'people'}</span>
        </div>
      </div>
    </div>
  );
}

/** One code's row: what it is, whether it works, and what can be done to it.
 *
 *  `readOnly` is on every control that CHANGES something, the openers and the commit inside each
 *  step they open; `busy` means only that a request is in flight. Cancel and Keep it carry no
 *  `readOnly`: backing out of a step is not a change, and somebody who opened one on a business that
 *  has just lapsed still has to be able to put it down. */
function CodeRow({ code, later, busy, readOnly, words, error, onOpen, onPause, onWake, onRotate, onSaveLimits, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(null);
  const [endDate, setEndDate] = useState('');
  const [limit, setLimit] = useState('');
  const [fieldError, setFieldError] = useState(null);
  // What `openEditor` seeded, so `save` can tell an UNTOUCHED date from a deliberate one.
  const [seededEndDate, setSeededEndDate] = useState('');
  const replaceButton = useRef(null);
  const removeButton = useRef(null);
  const editor = useRef(null);

  const state = codeState(code);
  const why = whyNotUsable(code);
  const removable = canRemoveCode(code);

  // The limits opened inside the list's own box come whole into it, Save and Cancel with them.
  useEffect(() => {
    if (editing && editor.current !== null && typeof editor.current.scrollIntoView === 'function') {
      editor.current.scrollIntoView({ block: 'nearest' });
    }
  }, [editing]);

  const openEditor = () => {
    // Seeded from the row's CURRENT values, so the owner edits what is there rather than a blank
    // form that would read as "no limits" and, on save, become that. The day in the LOCAL zone:
    // `toISOString().slice(0,10)` is UTC's day, the wrong one late in the evening.
    let seeded = '';
    if (typeof code.expiresAt === 'string' && code.expiresAt !== '') {
      const at = new Date(code.expiresAt);
      if (!Number.isNaN(at.getTime())) {
        const pad = (n) => String(n).padStart(2, '0');
        seeded = `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
      }
    }
    setEndDate(seeded);
    setSeededEndDate(seeded);
    setLimit(typeof code.maxUses === 'number' ? String(code.maxUses) : '');
    setFieldError(null);
    onOpen();
    setEditing(true);
  };
  // A question opens with nothing said in it yet: an earlier refusal on this code is not its answer.
  const ask = (kind) => {
    onOpen();
    setAsking(kind);
  };

  const save = () => {
    const parsed = parseLimit(limit);
    if (!parsed.ok) {
      setFieldError('The maximum has to be a whole number, 1 or more. Leave it empty for no limit.');
      return;
    }
    setFieldError(null);
    // BOTH fields are sent, because this editor DISPLAYED both: clearing the date means "never
    // expires" and must clear it. ONE EXCEPTION (T3 L-10): an end date the owner did NOT TOUCH that
    // has ALREADY PASSED is left out, or the server's refusal of a past date would land on a field
    // they never went near, over a limit change they did make.
    const patch = { maxUses: parsed.value };
    const endIso = endOfDayIso(endDate);
    const untouchedAndPast = endDate === seededEndDate && endIso !== null && Date.parse(endIso) <= Date.now();
    if (!untouchedAndPast) patch.expiresAt = endIso;
    // The editor closes only when the change LANDED (T3 L-7): a refusal keeps what was set.
    void (async () => {
      const ok = await onSaveLimits(patch);
      if (ok) setEditing(false);
    })();
  };

  const confirm = async () => {
    const ok = asking === 'replace' ? await onRotate() : await onRemove();
    // A refusal keeps the question open and says why inside it.
    if (ok) setAsking(null);
  };

  const question =
    asking === 'replace'
      ? `Replace ${code.code}? You get a new code to hand out, and this one stops working — anyone holding it can no longer join. People who already joined stay ${words.people}.`
      : `Take ${code.code} off this list? It is already switched off, so nobody can join with it. Everyone who joined with it stays a ${words.person}, and their history is kept.`;

  return (
    <li className={later ? 'c-jcodes-row c-jcodes-later' : 'c-jcodes-row'}>
      <div className="c-jcodes-head">
        <span className={state.live ? 'c-jcodes-code' : 'c-jcodes-code c-jcode-off'}>{code.code}</span>
        <span className={state.live ? 'c-tag c-tag-good' : 'c-tag c-tag-plain'}>{state.live ? 'Working' : state.label}</span>
      </div>
      <p className="c-s14 c-t2 m-0">{codeSummary(code, formatJoinedAt)}</p>
      {why !== null ? <p className="c-s14 c-t1 m-0">{why}</p> : null}

      {editing ? (
        <div ref={editor} className="c-jcodes-edit">
          <RestrictionFields
            endDate={endDate}
            setEndDate={setEndDate}
            limit={limit}
            setLimit={setLimit}
            disabled={busy || readOnly}
            idPrefix={`edit-${code.code}`}
          />
          {fieldError !== null || error !== null ? (
            <p role="alert" className="c-err m-0">
              {fieldError ?? error}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={save} disabled={busy || readOnly} className="c-btn c-btn-p">
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="c-btn c-btn-s">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="c-flow-s">
            {code.paused ? (
              <button type="button" onClick={() => void onWake()} disabled={busy || readOnly} className="c-btn c-btn-soft c-btn-sm">
                Switch on
              </button>
            ) : (
              <button type="button" onClick={() => void onPause()} disabled={busy || readOnly} className="c-btn c-btn-s c-btn-sm">
                Switch off
              </button>
            )}
            <button type="button" onClick={openEditor} disabled={busy || readOnly} className="c-btn c-btn-s c-btn-sm">
              Limits
            </button>
            <button
              ref={replaceButton}
              type="button"
              onClick={() => ask('replace')}
              disabled={busy || readOnly}
              aria-expanded={asking === 'replace'}
              className="c-btn c-btn-s c-btn-sm"
            >
              <RefreshCw aria-hidden="true" className="w-4 h-4" />
              Replace
            </button>
            {/* ONLY ON A CODE THAT CANNOT LET ANYBODY IN (`canRemoveCode`, the server's rule). A lapsed
                business greys it rather than taking it away. */}
            {removable ? (
              <button
                ref={removeButton}
                type="button"
                onClick={() => ask('remove')}
                disabled={busy || readOnly}
                aria-expanded={asking === 'remove'}
                className="c-btn c-btn-d c-btn-sm"
              >
                <Trash2 aria-hidden="true" className="w-4 h-4" />
                Remove
              </button>
            ) : null}
          </div>
          {asking === null && error !== null ? (
            <p role="alert" className="c-err m-0">
              {error}
            </p>
          ) : null}
        </>
      )}

      {asking !== null ? (
        // A QUESTION BEFORE REPLACING OR REMOVING: replacing switches this code off for anybody
        // holding the old poster, and a removed row cannot be brought back. Pause is undone with a
        // press and the limits are editable for ever, so they ask nothing.
        <OpenUnder
          anchorRef={asking === 'replace' ? replaceButton : removeButton}
          label={asking === 'replace' ? `Replace ${code.code}?` : `Take ${code.code} off this list?`}
          onClose={() => setAsking(null)}
        >
          <p className="c-s15 c-t1 m-0">{question}</p>
          {error !== null ? (
            <p role="alert" className="c-err m-0">
              {error}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={() => void confirm()} disabled={busy || readOnly} className="c-btn c-btn-lg c-btn-ds">
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {asking === 'replace' ? 'Replace it' : 'Remove it'}
            </button>
            <button type="button" onClick={() => setAsking(null)} className="c-btn c-btn-lg c-btn-s" data-autofocus>
              Keep it
            </button>
          </div>
        </OpenUnder>
      ) : null}
    </li>
  );
}

export default function JoinCodesPanel({ gymId, codes, orgType, privileges, readOnly = false, onChanged }) {
  const words = orgWords(orgType);
  const [busy, setBusy] = useState(false);
  /** The server's refusal, and where it is said: a code's own row, or 'new' under New code. */
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [endDate, setEndDate] = useState('');
  const [limit, setLimit] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const newForm = useRef(null);

  useEffect(() => {
    if (adding && newForm.current !== null && typeof newForm.current.scrollIntoView === 'function') {
      newForm.current.scrollIntoView({ block: 'nearest' });
    }
  }, [adding]);

  if (!canManageCodes(privileges)) return null;

  const list = sortedCodes(codes);
  const full = atCodeLimit(codes);

  /** Every change goes through here: the panel is locked while one is in flight (a second press on
   *  Replace would make a second code), a refusal shows the SERVER'S OWN sentence beside what was
   *  pressed, and success re-reads from the server rather than patching a row into local state. It
   *  answers whether the change LANDED, so a form or question closes only then. */
  const run = async (at, action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
      return true;
    } catch (err) {
      setError({ at, text: errorText(err, "That didn't work. Please try again.") });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const errorAt = (at) => (error !== null && error.at === at ? error.text : null);

  const create = () => {
    const parsed = parseLimit(limit);
    if (!parsed.ok) {
      setFieldError('The maximum has to be a whole number, 1 or more. Leave it empty for no limit.');
      return;
    }
    setFieldError(null);
    void run('new', async () => {
      await orgService.createCode(gymId, { expiresAt: endOfDayIso(endDate), maxUses: parsed.value });
      setAdding(false);
      setEndDate('');
      setLimit('');
    });
  };

  const newError = fieldError ?? errorAt('new');

  return (
    <section className="c-card c-jcodes" aria-label="Join codes">
      <div className="c-jcodes-top">
        <h2 className="c-h2 m-0">Join codes</h2>
        {busy ? <Loader2 aria-label="Please wait" className="w-4 h-4 animate-spin c-t2" /> : null}
      </div>

      {/* The sentence sits with the controls: one line for the list, not one per code. */}
      {readOnly ? <p className="c-s14 c-t2 m-0">{readOnlyNote(orgType)}</p> : null}

      <ul className="c-jcodes-list" aria-label="Your join codes">
        {list.map((code, i) => (
          <CodeRow
            key={code.code}
            code={code}
            later={!all && i >= FEW}
            busy={busy}
            readOnly={readOnly}
            words={words}
            error={errorAt(code.code)}
            onOpen={() => setError((was) => (was !== null && was.at === code.code ? null : was))}
            onPause={() => run(code.code, () => orgService.updateCode(gymId, code.code, { paused: true }))}
            onWake={() => run(code.code, () => orgService.updateCode(gymId, code.code, { paused: false }))}
            onRotate={() => run(code.code, () => orgService.rotateCode(gymId, code.code))}
            onSaveLimits={(patch) => run(code.code, () => orgService.updateCode(gymId, code.code, patch))}
            onRemove={() => run(code.code, () => orgService.removeCode(gymId, code.code))}
          />
        ))}
      </ul>
      {/* On a laptop every code is in the box above, which scrolls (console.css); on a tablet or a
          phone the first few show, and this button shows the rest. */}
      {list.length > FEW ? (
        <button type="button" aria-expanded={all} onClick={() => setAll((was) => !was)} className="c-btn c-btn-s c-btn-sm self-start c-jcodes-more">
          {all ? 'View fewer' : `View all ${list.length.toLocaleString('en-US')} codes`}
        </button>
      ) : null}

      {adding ? (
        <div ref={newForm} className="c-jcodes-edit c-jcodes-new">
          <p className="c-s15 c-w6 c-t1 m-0">New code</p>
          <RestrictionFields
            endDate={endDate}
            setEndDate={setEndDate}
            limit={limit}
            setLimit={setLimit}
            disabled={busy || readOnly}
            idPrefix="new-code"
          />
          {newError !== null ? (
            <p role="alert" className="c-err m-0">
              {newError}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={create} disabled={busy || readOnly} className="c-btn c-btn-p">
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Make the code
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setFieldError(null);
              }}
              className="c-btn c-btn-s"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setAdding(true)}
            // `full` is null when the list could not be read, and null is NOT "full": the server
            // refuses at 409 either way.
            disabled={busy || readOnly || full === true}
            className="c-btn c-btn-soft self-start"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            New code
          </button>
          {errorAt('new') !== null ? (
            <p role="alert" className="c-err m-0">
              {errorAt('new')}
            </p>
          ) : null}
        </>
      )}

      {full === true ? (
        <p className="c-s14 c-t2 m-0">
          This {words.it} is holding the most codes it can. Switch one off and remove it to make room.
        </p>
      ) : null}
    </section>
  );
}
