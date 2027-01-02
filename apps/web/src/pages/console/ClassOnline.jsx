import { Loader2 } from 'lucide-react';
import { useOnlineDraft } from './useOnlineDraft';
import { intoView } from '../../components/console/intoView';
import TickLine from '../../components/console/TickLine';
import {
  ONLINE_HELP,
  ONLINE_LINK_HELP,
  ONLINE_NOT_TOLD,
  onlineAffectedLine,
  onlineIphoneNote,
  onlineProblem,
  onlineScopeNote,
} from './classOnlineView';
import { say } from '../../utils/ownWords';

// The "Online class" tick and its link (spec Part 3 §13.3; ROADMAP 17g), drawn from
// `console.css`. `OnlineFields` sits inside the new-time-slot form; `OnlineBox` is the
// box under a time slot's row; `OnlineBody` is its fields, in a class's panel on the Calendar. `country`: the business's,
// for the line about the iPhone app (41l-ii).

export function OnlineFields({ draft, set, disabled, country = null }) {
  const problem = onlineProblem(draft);
  const iphone = onlineIphoneNote(country);
  return (
    <div className="c-field">
      <TickLine checked={draft.online === true} onChange={(online) => set({ online })} disabled={disabled}>
        Online class
      </TickLine>
      {draft.online === true ? (
        <>
          <p className="c-s14 c-t2 m-0">{say(ONLINE_HELP)}</p>
          {iphone === '' ? null : (
            <p className="c-s14 c-t2 m-0" data-testid="online-iphone">
              {iphone}
            </p>
          )}
          <label className="c-field">
            <span className="c-label">Video link</span>
            <input
              value={draft.link ?? ''}
              onChange={(e) => set({ link: e.target.value })}
              disabled={disabled}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://"
              className="c-input"
            />
          </label>
          <p className="c-s14 c-t2 m-0">{ONLINE_LINK_HELP}</p>
          {problem === null ? null : (
            <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }}>
              {problem}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

/** The tick, the link and what a change reaches, without the buttons. */
export function OnlineBody({ online, holder, kind, busy, country = null }) {
  const reaches = onlineAffectedLine(kind, online.affected);
  return (
    <>
      <OnlineFields draft={online.draft} set={(patch) => online.setDraft({ ...online.draft, ...patch })} disabled={busy} country={country} />
      <p className="c-s14 c-t2 m-0">{onlineScopeNote(kind, holder)}</p>
      {reaches === '' ? null : (
        <p className="c-s14 c-w5 c-t1 m-0" data-testid="online-affected">
          {reaches}
        </p>
      )}
      <p className="c-s14 c-t2 m-0">{ONLINE_NOT_TOLD}</p>
    </>
  );
}

/** Under a time slot on Classes. `onSave(body)` answers true when it was saved. */
export function OnlineBox({ holder, kind, busy, onSave, onClose, readAffected, country = null }) {
  const online = useOnlineDraft(holder, readAffected);
  const { body, changed } = online;
  return (
    <div className="c-cls-ask flex flex-col gap-4 c-narrow" role="group" aria-label="Online class" ref={intoView}>
      <OnlineBody online={online} holder={holder} kind={kind} busy={busy} country={country} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={async () => {
            if (body !== null && (await onSave(body)) === true) onClose();
          }}
          disabled={busy || body === null || !changed}
          className="c-btn c-btn-p"
        >
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Save
        </button>
        <button type="button" onClick={onClose} disabled={busy} className="c-btn c-btn-s">
          Cancel
        </button>
      </div>
    </div>
  );
}
