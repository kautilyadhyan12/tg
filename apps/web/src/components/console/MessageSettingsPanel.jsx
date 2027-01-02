import { useCallback, useEffect, useId, useState } from 'react';
import { GYM_MESSAGE_MILESTONE_CHOICES, GYM_MESSAGE_OWN_LINE_MAX } from '@app/shared';
import { Loader2 } from 'lucide-react';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { placeFor } from '../../pages/console/consolePlaces';
import { viewerPrivileges } from '../../pages/console/consoleView';
import {
  MESSAGE_KINDS,
  NO_CHECK_IN_ASK,
  OVERDUE_DAYS_ASK,
  OVERDUE_DAYS_NOTE,
  REVIEW_LINK_HELP,
  dayPicker,
  lineCount,
  messageDraft,
  messageDraftChanged,
  messageDraftFine,
  messageMissing,
  messageName,
  messagePreview,
  messageProblem,
  messageSettingsBody,
  messageSettingsNote,
  messageSettingsSummary,
  messageWhen,
  messageWhenShort,
  needsCheckIn,
  noCheckInNote,
  toggleMilestone,
} from '../../pages/console/messageSettingsView';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import OpenLine from './OpenLine';
import PickList from './PickList';
import PlaceLink from './PlaceLink';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsState } from './settingsSectionState';
import { TickChip } from './TickBox';
import { useOpenLines } from './useOpenLines';

// AUTOMATIC MESSAGES (ROADMAP 20b-i, 20b-ii, 20b-iii; spec Part 3 §16.2; the third look, V11-c):
// the messages the app sends a gym's members by itself. Each has a switch, the words a member will
// read, and one line of the gym's own; most have a number the gym picks. They are a list of lines
// (33f-ii): a line shows its name, when it is sent and its switch, and opens for the rest.
// Everything waits for one Save, which stays at the foot of the window while the section is on it.

function Switch({ on, onPress, disabled, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onPress} className={on ? 'c-switch c-switch-on' : 'c-switch'} />;
}

/** Where nobody would get a message yet: why, and the button to where it is set up, or who can. */
function Missing({ note, to, ask, button, guard, testId }) {
  return (
    <div className="c-strip c-strip-warn" data-testid={testId}>
      <span className="c-strip-words">
        <span className="c-s14 c-t1">{note}</span>
        {to === null ? <span className="c-s14 c-t2">{ask}</span> : null}
      </span>
      {to === null ? null : (
        <PlaceLink to={to} guard={guard}>
          {button}
        </PlaceLink>
      )}
    </div>
  );
}

function Message({ kind, org, draft, edit, locked, use, attendanceTo, guard, open, setOpen }) {
  const lineId = useId();
  const insideId = useId();
  const linkId = useId();
  const on = draft.on[kind];
  const problem = messageProblem(kind, draft);
  const picker = dayPicker(kind);
  const missing = messageMissing(kind, org.orgType, use);
  const privileges = viewerPrivileges(org);
  const billingTo = placeFor(org.slug, privileges, 'memberships');
  const uncounted = needsCheckIn(kind) && use.checkIn !== true;
  const turn = () => {
    const next = { ...draft, on: { ...draft.on, [kind]: !on } };
    edit((was) => ({ ...was, on: { ...was.on, [kind]: !on } }));
    // What it still needs before it can be saved is inside: the line opens on it.
    if (messageProblem(kind, next) !== null) setOpen(true);
  };
  const inside = (
    <div id={insideId} className="c-oline-in c-setmsg-in">
      <p className="c-s14 c-t2 m-0">{messageWhen(kind, org.orgType, { ...use, classReminderHours: draft.classReminderHours })}</p>

      {kind === 'milestone' ? (
        <div className="c-setmsg-chips" role="group" aria-label="Visits to mark">
          {GYM_MESSAGE_MILESTONE_CHOICES.map((visits) => {
            const ticked = draft.milestones.includes(visits);
            return (
              <TickChip key={visits} checked={ticked} disabled={locked} onChange={() => edit((was) => ({ ...was, milestones: toggleMilestone(was.milestones, visits) }))}>
                {visits.toLocaleString('en')} visits
              </TickChip>
            );
          })}
        </div>
      ) : null}

      {picker !== null ? (
        <div className="c-setmsg-pick c-s14 c-t2">
          {picker.before}
          <div className="c-setmsg-sel">
            <PickList
              label={picker.label}
              value={draft[picker.field]}
              disabled={locked}
              onChange={(n) => edit((was) => ({ ...was, [picker.field]: n }))}
              options={picker.choices.map((n) => ({ value: n, label: picker.option(n) }))}
            />
          </div>
          {picker.after}
        </div>
      ) : null}

      {kind === 'review' ? (
        <div className="c-field">
          <label htmlFor={linkId} className="c-label">
            Your review link
          </label>
          <input
            id={linkId}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={draft.reviewLink}
            disabled={locked}
            maxLength={500}
            onChange={(e) => edit((was) => ({ ...was, reviewLink: e.target.value }))}
            className="c-input"
          />
          <span className="c-hint">{REVIEW_LINK_HELP}</span>
        </div>
      ) : null}

      {kind === 'payment_overdue' && missing?.place !== 'memberships' ? (
        billingTo === null ? (
          <p className="c-s14 c-t2">{OVERDUE_DAYS_ASK}</p>
        ) : (
          <div className="c-setmsg-row">
            <p className="c-s14 c-t2 c-setmsg-row-words">{OVERDUE_DAYS_NOTE}</p>
            <PlaceLink to={billingTo} guard={guard}>
              Open Billing rules
            </PlaceLink>
          </div>
        )
      ) : null}

      {missing !== null ? (
        <Missing note={missing.note} to={placeFor(org.slug, privileges, missing.place)} ask={missing.ask} button={missing.button} guard={guard} testId={`missing-${kind}`} />
      ) : null}

      {uncounted ? <Missing note={noCheckInNote(org.orgType)} to={attendanceTo} ask={NO_CHECK_IN_ASK} button="Open Attendance" guard={guard} /> : null}

      <div className="c-field">
        <span className="c-label">What they&apos;ll read</span>
        <p className="c-set-read c-s14 c-t1" data-testid={`preview-${kind}`}>
          {messagePreview(kind, org.name, draft)}
        </p>
      </div>

      <div className="c-field">
        <label htmlFor={lineId} className="c-label">
          Add a line of your own (optional)
        </label>
        <input
          id={lineId}
          type="text"
          autoComplete="off"
          value={draft.lines[kind]}
          disabled={locked}
          maxLength={GYM_MESSAGE_OWN_LINE_MAX * 2}
          onChange={(e) => edit((was) => ({ ...was, lines: { ...was.lines, [kind]: e.target.value } }))}
          className="c-input"
        />
        <span className="c-hint">{lineCount(draft, kind)} characters. No web addresses and no @.</span>
      </div>
    </div>
  );
  return (
    <li>
      <fieldset className="c-item c-item-line c-setmsg" aria-label={messageName(kind)}>
        <OpenLine
          open={open}
          onToggle={() => setOpen(!open)}
          panelId={insideId}
          name={messageName(kind)}
          tags={!open && on && (missing !== null || uncounted) ? <span className="c-tag c-tag-warn">Nobody gets it yet</span> : null}
          sub={open ? null : messageWhenShort(kind, org.orgType, draft, use)}
          side={
            <>
              <span className={`c-s14 c-w6 c-setmsg-on ${on ? 'c-lk' : 'c-t2'}`}>{on ? 'On' : 'Off'}</span>
              <Switch on={on} disabled={locked} label={`Send the ${messageName(kind)} message`} onPress={turn} />
            </>
          }
        />
        {open ? inside : null}
        {/* Why it can't be saved stays in sight with the line closed. */}
        {problem !== null ? (
          <p className="c-err" role="alert">
            {problem}
          </p>
        ) : null}
      </fieldset>
    </li>
  );
}

// Settings shows one section at a time, always open, so `startOpen` is not read here.
export default function MessageSettingsPanel({ org, readOnly }) {
  const gymId = org.id;
  const [kept, setKept] = useState(null);
  const [draft, setDraft] = useState(null);
  // What the server said of the gym's use of check-in, its price list and its payments.
  const [use, setUse] = useState({ checkIn: true });
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // The settings as they were read, sent back on Save.
  const [version, setVersion] = useState('');
  const lines = useOpenLines();

  const take = useCallback((data) => {
    const now = messageDraft(data);
    setKept(now);
    setDraft(now);
    setVersion(data.version);
    setUse({
      checkIn: data.checkIn === true,
      trialOnList: data.trialOnList !== false,
      priceList: data.priceList !== false,
      payments: data.payments !== false,
      billsOverdueDays: data.billsOverdueDays ?? 0,
      bookings: data.bookings !== false,
      clockFormat: org.clockFormat,
    });
  }, [org.clockFormat]);

  const load = useCallback(
    (isLive = () => true) =>
      orgService
        .getMessageSettings(gymId)
        .then((res) => {
          if (!isLive()) return;
          take(res.data);
          setLoadError(null);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your automatic messages."));
        }),
    [gymId, take],
  );

  useEffect(() => {
    let live = true;
    void load(() => live);
    return () => {
      live = false;
    };
  }, [load]);

  const edit = (change) => {
    setDraft(change);
    setSaved(false);
    setSaveError(null);
  };

  const changed = kept !== null && draft !== null && messageDraftChanged(draft, kept);
  const canSave = changed && messageDraftFine(draft) && !saving && !readOnly;
  // What stops a save, said where Save is: the row it is in and its reason.
  const blockedKind = changed ? MESSAGE_KINDS.find((kind) => messageProblem(kind, draft) !== null) : undefined;
  const summary = messageSettingsSummary(kept);
  useSettingsState({ line: summary === '' ? undefined : summary, attention: loadError !== null, unsaved: changed });
  // Inside Settings a link off the page asks Leave this page? in the middle, when anything is not
  // saved; drawn anywhere else, the button asks in place.
  const guard = !useInSettings();

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.updateMessageSettings(gymId, messageSettingsBody(draft, version));
      take(res.data);
      setSaved(true);
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save that. Please try again."));
      // Saved since this box was read (another tab, or another manager): the box shows the
      // settings as they now are, under the sentence that says so.
      if (errorCode(err) === 'message_settings_changed') void load();
    } finally {
      setSaving(false);
    }
  };

  const attendanceTo = placeFor(org.slug, viewerPrivileges(org), 'attendance');

  return (
    <SettingsCard title="Automatic messages" sub={summary === '' ? null : summary}>
      {loadError !== null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleFailed message={loadError} onRetry={() => void load()} newLook />
        </div>
      ) : draft === null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleLoading label="Loading your automatic messages…" newLook />
        </div>
      ) : (
        <form onSubmit={save} className="c-stack" style={{ gap: 0 }}>
          {readOnly ? <p className="c-s14 c-t2 c-setmsg-intro">{readOnlyNote(org.orgType)}</p> : null}
          <p className="c-s14 c-t2 c-setmsg-intro">{messageSettingsNote(org.orgType)}</p>

          <ul className="c-items c-setmsgs">
            {MESSAGE_KINDS.map((kind) => (
              <Message
                key={kind}
                kind={kind}
                org={org}
                draft={draft}
                edit={edit}
                locked={readOnly || saving}
                use={use}
                attendanceTo={attendanceTo}
                guard={guard}
                open={lines.isOpen(kind, MESSAGE_KINDS.length)}
                setOpen={(open) => lines.setOpen(kind, open)}
              />
            ))}
          </ul>

          {/* Save stays at the foot of the window while the section is on it (Kd, 2026-11-29). */}
          <div className="c-box-foot c-set-foot" data-testid="message-settings-save">
            {saveError !== null ? (
              <div className="c-set-foot-line">
                <ConsoleFailed message={saveError} newLook />
              </div>
            ) : null}
            {blockedKind !== undefined ? (
              <p className="c-err c-set-foot-line" role="alert">
                {messageName(blockedKind)}: {messageProblem(blockedKind, draft)}
              </p>
            ) : null}
            <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
              {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {saved ? (
              <span className="c-s14 c-t2" role="status">
                Saved. It applies from the next message sent.
              </span>
            ) : changed ? (
              <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
            ) : null}
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
