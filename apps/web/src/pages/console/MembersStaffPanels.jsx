import { useEffect, useRef, useState } from 'react';
import { STAFF_ROLE_NAME_MAX } from '@app/shared';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { ConfirmInline, ConsoleFailed } from '../../components/console/ConsoleStates';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { readOnlyNote } from './billingView';
import { formatJoinedAt, orgWords, staffRoleText } from './consoleView';
import {
  carriedNote,
  carriedPrivileges,
  coOwnerView,
  effectivePrivileges,
  groupedChoices,
  heldPrivileges,
  inviteTicks,
  ownerView,
  planStopsLine,
  squareStopsLine,
  privilegeChoices,
  privilegesDiffer,
  roleTargets,
  roleTicks,
  staffRoleChoices,
} from './staffView';
import { Tick } from './MemberListPanel';

// The two panels of Members → Staff (ROADMAP 23c-ii): Invite staff, and one person who
// runs the gym. Both open from the right (`SidePanel`; the whole screen on a phone), their
// buttons at the foot, which is always on screen.

const TICK = { accentColor: 'var(--accent)' };
const LINE = { borderColor: 'var(--line)' };

/** Bring a question into view when it opens: it is drawn under the button that asked. */
function useInView(open) {
  const ref = useRef(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  return ref;
}

/** A refusal, said under the button that was pressed and brought into view there. */
function Refusal({ error, onRetry }) {
  const ref = useInView(error !== null);
  if (error === null) return null;
  return (
    <div ref={ref}>
      <ConsoleFailed message={error.message} onRetry={error.retryable ? onRetry : undefined} newLook />
    </div>
  );
}

/** The tick boxes under their headings (People, Front desk, …): each permission in words,
 *  with what it lets the person do. */
function TickList({ choices, orgType, ticked, disabled, onToggle, testId }) {
  return (
    <div className="flex flex-col gap-4" data-testid={testId}>
      {groupedChoices(choices, orgType).map((group) => (
        <div key={group.key} className="flex flex-col" role="group" aria-label={group.title}>
          <span className="c-eyebrow pb-1">{group.title}</span>
          {group.choices.map((choice) => {
            const on = ticked.includes(choice.value);
            return (
              <label key={choice.value} className="flex items-start gap-3 min-h-11 py-1.5 c-s15 c-t1">
                <input
                  type="checkbox"
                  className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                  style={TICK}
                  checked={on}
                  disabled={disabled}
                  onChange={() => onToggle(choice.value)}
                />
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span>{choice.label}</span>
                  <span className="c-s14 c-t2">{choice.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** INVITE STAFF (spec Part 3 §10.3): the email; the role, as one row of choices (Manager,
 *  Trainer, the gym's own roles and New role); and what that role can do, ticked underneath
 *  for the owner to change before sending. The server emails an invitation, or makes
 *  somebody already in this gym staff at once; its reply is the same whether or not the
 *  address has an account.
 *
 *  Trainer is the starting role because it is the smaller grant. `readOnly` (a gym with no
 *  plan) reaches every field and Send; Cancel stays pressable. A refusal is said here,
 *  beside the button, with the typing kept. */
export function StaffInvitePanel({ orgType, words, roles, canInviteCoOwner = false, readOnly, busy, error, onSend, onMakeRole, onDeleteRole, onClose }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('trainer');
  const [ticks, setTicks] = useState(() => roleTicks('trainer'));
  const [fieldError, setFieldError] = useState(null);
  // Making a role: its name; the boxes below are its ticks.
  const [newRole, setNewRole] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // A role just saved is chosen in the row of roles, which may be scrolled out of the
  // panel by then: counted, so the row is brought back into view each time.
  const [rolesSaved, setRolesSaved] = useState(0);
  const rolesRow = useRef(null);
  useEffect(() => {
    if (rolesSaved > 0) rolesRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [rolesSaved]);

  // Co-owner is the owner's alone to offer (4b-i): they can do everything but add, change or
  // remove co-owners, so there is nothing to tick.
  const builtIn = canInviteCoOwner
    ? [...staffRoleChoices(orgType), { value: 'owner', label: 'Co-owner', hint: 'Can do everything you can, except add, change or remove co-owners.' }]
    : staffRoleChoices(orgType);
  const coOwner = role === 'owner';
  const own = roles.find((r) => r.id === role) ?? null;
  // A role of the gym's own is a trainer's underneath: every box but Manage staff.
  const base = own === null ? role : 'trainer';
  const off = busy || readOnly;
  const hint = newRole !== null ? null : own !== null ? 'One of your own roles.' : (builtIn.find((c) => c.value === role)?.hint ?? null);

  const chooseRole = (key) => {
    setNewRole(null);
    setDeleting(null);
    setRole(key);
    const picked = roles.find((r) => r.id === key);
    setTicks(picked ? [...picked.privileges] : roleTicks(key));
  };
  const toggle = (value) => setTicks((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));

  const saveRole = async () => {
    const name = (newRole?.name ?? '').replace(/\s+/g, ' ').trim();
    if (name === '') {
      setNewRole({ name: newRole?.name ?? '', error: 'Give the role a name.' });
      return;
    }
    const answer = await onMakeRole(name, inviteTicks('trainer', ticks, orgType));
    if (answer.role) {
      setNewRole(null);
      setRole(answer.role.id);
      setTicks([...answer.role.privileges]);
      setRolesSaved((n) => n + 1);
    } else {
      setNewRole({ name, error: answer.error });
    }
  };

  const send = () => {
    const value = email.trim();
    if (value === '') {
      setFieldError('Type the email address they use for the app.');
      return;
    }
    // The server's refusals of a bad address are raw (`email: invalid_string`), so the
    // form says it first in words, on sign-in's own rule (an email shape, at most 254).
    if (value.length < 3) {
      setFieldError('That looks too short for an email address.');
      return;
    }
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setFieldError("That doesn't look like an email address.");
      return;
    }
    setFieldError(null);
    if (coOwner) {
      onSend({ email: value, role: 'owner' });
      return;
    }
    onSend({
      email: value,
      role: base,
      privileges: inviteTicks(base, ticks, orgType),
      ...(own === null ? {} : { roleId: own.id }),
    });
  };

  const deletingRole = deleting === null ? null : (roles.find((r) => r.id === deleting) ?? null);
  const refusal = error !== null ? <ConsoleFailed message={error.message} newLook /> : null;
  // Typing not sent yet: closing asks first (the panel's own rule).
  const unsaved = email.trim() !== '' || (newRole !== null && newRole.name.trim() !== '');
  const closeRef = useRef(null);

  const foot =
    newRole !== null ? (
      <div className="flex flex-col gap-3 w-full">
        {refusal}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void saveRole()} disabled={off} className="c-btn c-btn-p">
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Save role
          </button>
          <button type="button" onClick={() => setNewRole(null)} disabled={busy} className="c-btn c-btn-s">
            Cancel
          </button>
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-3 w-full">
        {fieldError !== null ? (
          <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
            {fieldError}
          </p>
        ) : null}
        {refusal}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={send} disabled={off} className="c-btn c-btn-p">
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Send invitation
          </button>
          <button type="button" onClick={() => closeRef.current?.close()} disabled={busy} className="c-btn c-btn-s">
            Cancel
          </button>
        </div>
      </div>
    );

  return (
    <SidePanel title="Invite staff" onClose={onClose} unsaved={unsaved} busy={busy} saveLabel={null} foot={foot} closeRef={closeRef} testId="staff-invite-panel">
      {/* The panel covers the page, so it says itself why its controls are grey. */}
      {readOnly ? <p className="c-s14 c-t2 m-0">{readOnlyNote(orgType)}</p> : null}
      <div className="c-field">
        <label className="c-label" htmlFor="staff-email">
          Their email address
        </label>
        <input
          id="staff-email"
          type="email"
          className="c-input"
          value={email}
          disabled={off}
          placeholder="name@example.com"
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div ref={rolesRow} className="c-field">
        <span id="staff-role-label" className="c-label">
          Role
        </span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="staff-role-label">
          {builtIn.map((choice) => {
            const selected = newRole === null && role === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={off}
                onClick={() => chooseRole(choice.value)}
                className={`${selected ? 'c-chip c-chip-on' : 'c-chip'} disabled:opacity-50`}
              >
                {choice.label}
              </button>
            );
          })}
          {roles.map((r) => {
            const selected = newRole === null && role === r.id;
            return (
              <span key={r.id} className={selected ? 'c-chip c-chip-on' : 'c-chip'} style={{ paddingRight: 0 }}>
                <button type="button" role="radio" aria-checked={selected} disabled={off} onClick={() => chooseRole(r.id)} className="self-stretch -my-px flex items-center disabled:opacity-50">
                  {r.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete the role ${r.name}`}
                  disabled={off}
                  onClick={() => setDeleting(r.id)}
                  className="self-stretch -my-px flex items-center justify-center w-11 md:w-8 disabled:opacity-50"
                >
                  <X aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            disabled={off}
            aria-pressed={newRole !== null}
            onClick={() => {
              setDeleting(null);
              setNewRole({ name: '', error: null });
            }}
            className={`${newRole !== null ? 'c-chip c-chip-on' : 'c-chip'} disabled:opacity-50`}
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            New role
          </button>
        </div>

        {deletingRole !== null ? (
          <div className="rounded-[14px] p-3" style={{ background: 'var(--raise)' }} role="alert">
            <ConfirmInline
              newLook
              question={`Delete the role ${deletingRole.name}? Staff who have it keep it and what they can do.`}
              confirmLabel="Delete role"
              busy={busy}
              onConfirm={async () => {
                const id = deletingRole.id;
                setDeleting(null);
                if ((await onDeleteRole(id)) && role === id) chooseRole('trainer');
              }}
              onCancel={() => setDeleting(null)}
            />
          </div>
        ) : null}

        {hint !== null ? <span className="c-hint">{hint}</span> : null}
      </div>

      {newRole !== null ? (
        <div className="c-field">
          <label className="c-label" htmlFor="staff-new-role">
            Role name
          </label>
          <input
            id="staff-new-role"
            className="c-input"
            value={newRole.name}
            maxLength={STAFF_ROLE_NAME_MAX}
            placeholder="Front desk"
            onChange={(e) => setNewRole({ name: e.target.value, error: null })}
          />
          <span className="c-hint">Tick what this role can do below, then save it. You can use it again next time.</span>
          {newRole.error ? (
            <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
              {newRole.error}
            </p>
          ) : null}
        </div>
      ) : null}

      {coOwner ? null : (
        <fieldset className="flex flex-col gap-1 m-0 p-0 border-0 min-w-0">
          <legend className="c-label p-0">What they can do</legend>
          <TickList choices={privilegeChoices(base, orgType)} orgType={orgType} ticked={ticks} disabled={off} onToggle={toggle} testId="invite-ticks" />
        </fieldset>
      )}

      {coOwner ? (
        <p className="c-s14 c-t2 m-0">
          We&apos;ll email them an invitation. They become a co-owner only when they sign in with this address and press
          Accept. If they&apos;re already on your staff, they&apos;re asked on their Overview instead. You stay the owner, and
          only you can add or remove co-owners.
        </p>
      ) : newRole === null ? (
        <p className="c-s14 c-t2 m-0">
          We&apos;ll email them an invitation. They sign in with this address and press Accept, and they can open your{' '}
          {words.it}&apos;s console. If they&apos;re already a {words.person} of your {words.it}, they get these permissions
          straight away. You can change what they can do at any time. Managing staff stays with you.
        </p>
      ) : null}
    </SidePanel>
  );
}

/** A person's role, and a button for each other role they can be given: manager, trainer
 *  and the gym's own roles (`roleTargets`). A change asks first, because it replaces their
 *  ticks with the new role's: the question is the target's own. */
/** Records hours (32a-i): on, they clock in and out at the top of the console and their hours are on Hours and pay.
 *  Switched by its button at once, never with Save permissions. */
function HoursSection({ person, off, error, onSwitch, onSeeHours }) {
  const on = person.recordsHours;
  const you = person.isYou === true;
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid="staff-hours">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="c-h3">Records hours</h3>
        <span className={`c-tag ${on ? 'c-tag-good' : 'c-tag-plain'}`}>{on ? 'On' : 'Off'}</span>
      </div>
      <p className="c-s14 c-t2 m-0" role="status">
        {on
          ? `${you ? 'You' : 'They'} clock in and out at the top of the console, and ${you ? 'your' : 'their'} hours are in Hours and pay.`
          : `Switch it on so ${you ? 'you' : 'they'} can clock in and out at the top of the console.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onSwitch(!on)} disabled={off} className="c-btn c-btn-s c-btn-sm">
          {on ? 'Switch off Records hours' : 'Switch on Records hours'}
        </button>
        {on && onSeeHours !== null ? (
          <button type="button" onClick={onSeeHours} className="c-btn c-btn-s c-btn-sm">
            See hours
          </button>
        ) : null}
      </div>
      <Refusal error={error} />
    </section>
  );
}

function RoleSection({ person, roles, orgType, words, viewerIsOwner, off, error, onRetry, onChange }) {
  const [asking, setAsking] = useState(null);
  const targets = roleTargets(person, roles, orgType, viewerIsOwner);
  // A role that went from the list while its question was open has no question any more.
  const target = asking === null ? null : (targets.find((t) => t.key === asking) ?? null);
  const question = useInView(target !== null);
  if (person.role === 'owner' && targets.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid="staff-role">
      <h3 className="c-h3">Role</h3>
      {target === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="c-s15 c-t1">{staffRoleText(person.role, person.roleName ?? null, words, person.coOwner)}</span>
          <div className="flex flex-wrap gap-2">
            {targets.map((t) => (
              <button key={t.key} type="button" onClick={() => setAsking(t.key)} disabled={off} className="c-btn c-btn-s c-btn-sm">
                {t.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={question} className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">{target.question}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAsking(null);
                onChange(target);
              }}
              disabled={off}
              className="c-btn c-btn-sm c-btn-p"
            >
              {target.label}
            </button>
            <button type="button" onClick={() => setAsking(null)} className="c-btn c-btn-sm c-btn-s">
              Cancel
            </button>
          </div>
        </div>
      )}
      <Refusal error={error} onRetry={onRetry} />
    </section>
  );
}

/** WHAT THIS PERSON CAN DO: a box for each permission this row may be given, ticked from
 *  what the server holds.
 *
 *  What is sent is the WHOLE set, every time: the boxes as they stand, plus the ticks held
 *  that have no box on this row (`carriedPrivileges`), which travel through untouched.
 *  "Manage staff" is the owner's alone, so a row that is not the owner's has no box for it
 *  and is saved without it.
 *
 *  An edit not yet saved belongs to the set it was made over: when the server's set for
 *  this person changes (a save, a role change), the edit is dropped and the boxes are the
 *  server's again. The owner's row is drawn and cannot be changed. */
function usePermissions(person, orgType, onSave) {
  const current = effectivePrivileges(person);
  // Who they are to the gym and what they hold, as one word: an edit, and what was said of
  // the last save, each belong to one of these.
  const heldAs = (privileges) => `${person.role}|${person.roleName ?? ''}|${Array.isArray(privileges) ? [...privileges].sort().join(',') : 'role'}`;
  const held = heldAs(person.privileges);
  const [draft, setDraft] = useState(null);
  const [over, setOver] = useState(held);
  // What the last save came to, with the set it was said of: drawn only while that is the
  // set they hold, so a role change takes "Permissions saved." down with the set.
  const [lastSave, setLastSave] = useState(null);
  const outcome = lastSave !== null && lastSave.held === held ? lastSave.kind : null;
  if (over !== held) {
    setOver(held);
    setDraft(null);
    // Said of another set: gone for good, so it cannot come back when a later change
    // happens to land on that set again. A save's own read-back is the set it names.
    if (lastSave !== null && lastSave.held !== held) setLastSave(null);
  }

  const ownerRow = person.role === 'owner';
  const choices = privilegeChoices(person.role, orgType);
  const offered = choices.map((choice) => choice.value);
  const ticked = (draft ?? current).filter((value) => offered.includes(value));
  const whole = [...ticked, ...carriedPrivileges(person, orgType)];
  // Whether the set that would be sent differs from the one held.
  const dirty = !ownerRow && privilegesDiffer(heldPrivileges(person), whole);

  const toggle = (value) => {
    if (ownerRow) return;
    setLastSave(null);
    setDraft((prev) => {
      const from = prev ?? current;
      return from.includes(value) ? from.filter((v) => v !== value) : [...from, value];
    });
  };

  const save = async () => {
    const answer = await onSave(whole);
    if (answer.kind === 'refused') return;
    setDraft(null);
    setLastSave(answer.kind === 'unread' ? null : { kind: answer.kind, held: heldAs(answer.privileges) });
  };

  return { ownerRow, choices, ticked, dirty, edited: dirty && draft !== null, outcome, toggle, save, cancel: () => setDraft(null) };
}

/** WHAT THIS PERSON CAN DO, drawn: the boxes under their headings. Save permissions and
 *  what a save came to are at the panel's foot (`PermissionsFoot`). */
function PermissionsSection({ person, orgType, viewerIsOwner = false, perms, busy, readOnly }) {
  const isSelf = person.isYou === true;
  const extraNote = carriedNote(person, orgType);
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid={`privileges-${person.userId}`}>
      <h3 className="c-h3">{isSelf ? 'What you can do' : 'What they can do'}</h3>
      <TickList choices={perms.choices} orgType={orgType} ticked={perms.ticked} disabled={busy || perms.ownerRow || readOnly} onToggle={perms.toggle} />
      {extraNote !== null ? <p className="c-s14 c-t2 m-0">{extraNote}</p> : null}
      {perms.ownerRow ? (
        <p className="c-s14 c-t2 m-0">
          {person.coOwner === true
            ? `A co-owner can do everything here, except add, change or remove co-owners.${isSelf || viewerIsOwner ? '' : ' Only the owner can change this.'}`
            : `${isSelf ? 'This is what you can do.' : 'This is what the owner can do.'} It can't be changed here: a ${orgWords(orgType).it} has to keep somebody who can manage its staff.`}
        </p>
      ) : null}
    </section>
  );
}

/** The panel's foot for a row whose ticks can change: Save permissions, Cancel while a box is
 *  changed, and what the save came to, said beside the button that was pressed. */
function PermissionsFoot({ perms, busy, readOnly, error }) {
  if (perms.ownerRow) return null;
  return (
    <div className="flex flex-col gap-3 w-full" data-testid="privileges-foot">
      {perms.outcome === 'saved' ? (
        <p className="c-s14 c-w5 m-0 flex items-center gap-2" style={{ color: 'var(--good)' }} role="status">
          <Check aria-hidden="true" className="w-4 h-4" />
          Permissions saved.
        </p>
      ) : null}
      {/* The server answered yes and holds another set: the boxes are its, and it is said. */}
      {perms.outcome === 'differs' ? (
        <p className="c-s14 m-0" style={{ color: 'var(--warn)' }} role="alert">
          Not everything was kept. The boxes show what they can do now.
        </p>
      ) : null}
      <Refusal error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || readOnly || !perms.dirty} onClick={() => void perms.save()} className="c-btn c-btn-p c-btn-lg">
          {busy ? 'Saving…' : 'Save permissions'}
        </button>
        {perms.edited ? (
          <button type="button" onClick={perms.cancel} disabled={busy} className="c-btn c-btn-s c-btn-lg">
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Remove from staff, and, ticked, from the app in the same step. The owner cannot be
 *  removed: a gym is never left with nobody in charge. */
function RemoveSection({ person, words, viewerIsOwner, off, error, onRemove }) {
  const [asking, setAsking] = useState(false);
  const [alsoApp, setAlsoApp] = useState(false);
  const question = useInView(asking);
  const name = person.displayName;
  // A co-owner taking themselves off the staff (round one, L6).
  const leaving = person.role === 'owner' && person.coOwner === true && person.isYou === true && !viewerIsOwner;
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid="staff-remove">
      {person.role === 'owner' && person.coOwner !== true ? (
        <p className="c-s14 c-t2 m-0">The owner runs the {words.it} and can&apos;t be removed from staff.</p>
      ) : person.role === 'owner' && !viewerIsOwner && person.isYou !== true ? (
        <p className="c-s14 c-t2 m-0">Only the owner can change or remove a co-owner.</p>
      ) : !asking ? (
        <button type="button" onClick={() => setAsking(true)} disabled={off} className="c-btn c-btn-s self-start">
          {leaving ? 'Leave the staff' : 'Remove from staff'}
        </button>
      ) : (
        <div ref={question} className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">
            {leaving ? "Leave the staff? You stop being a co-owner and can't open the console any more." : `Remove ${name} from staff? They can't open the console any more.`}
          </p>
          {person.isMember ? (
            <div className="flex items-start gap-2">
              <Tick state={alsoApp ? 'on' : 'off'} label={`Also remove ${name} from the app`} onClick={() => setAlsoApp((on) => !on)} />
              <span className="flex flex-col gap-0.5 cursor-pointer" onClick={() => setAlsoApp((on) => !on)}>
                <span className="c-s14 c-w6 c-t1">Also remove {name} from the app</span>
                <span className="c-s14 c-t2">
                  {!alsoApp
                    ? `They keep using the app as a ${words.person}.`
                    : person.movesRecord
                      ? `They'll be moved to past ${words.people} and lose access to your ${words.it} in the app too. Their own workout history isn't affected, and you can put them back at any time.`
                      : `They lose access to your ${words.it} in the app too. Their own workout history isn't affected.`}
                </span>
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                onRemove({ alsoApp: person.isMember === true && alsoApp });
              }}
              disabled={off}
              className="c-btn c-btn-sm c-btn-danger"
            >
              {alsoApp ? 'Remove from staff and app' : 'Remove from staff'}
            </button>
            <button type="button" onClick={() => setAsking(false)} className="c-btn c-btn-sm c-btn-s">
              Cancel
            </button>
          </div>
        </div>
      )}
      <Refusal error={error} />
    </section>
  );
}

/** One person who runs the gym, opened: who they are, their role, what they can do, and
 *  Remove from staff. A change that is refused is said in its own part of the panel,
 *  under the button that was pressed (`error.at`). */
/** Make co-owner (ROADMAP 4b-i): the owner asks this person, who answers on their own
 *  Overview. Asks first, naming who changes and what stays; once sent, says it is waiting
 *  and when it ends, with Cancel request. What happened is said here, in one sentence. */
function CoOwnerSection({ person, gymName, view, off, note, error, onAsk, onCancel }) {
  const [asking, setAsking] = useState(false);
  const question = useInView(asking);
  const name = person.displayName;
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid="staff-co-owner">
      <h3 className="c-h3">Co-owner</h3>
      {view.kind === 'waiting' ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">
            You asked {name} to be a co-owner. Waiting for them to accept. The request ends on {formatJoinedAt(view.until)}.
          </p>
          <button type="button" onClick={onCancel} disabled={off} className="c-btn c-btn-s c-btn-sm self-start">
            Cancel request
          </button>
        </div>
      ) : !asking ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t2 m-0">A co-owner can do everything you can, except add, change or remove co-owners.</p>
          <button type="button" onClick={() => setAsking(true)} disabled={off} className="c-btn c-btn-soft c-btn-sm self-start">
            Make co-owner
          </button>
        </div>
      ) : (
        <div ref={question} className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">
            Ask {name} to be a co-owner of {gymName}? We&apos;ll email them, and they become a co-owner when they press Accept.
            They&apos;ll be able to manage staff, billing and settings. You stay the owner, and only you can add or remove co-owners.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                onAsk();
              }}
              disabled={off}
              className="c-btn c-btn-sm c-btn-p"
            >
              Send request
            </button>
            <button type="button" onClick={() => setAsking(false)} className="c-btn c-btn-sm c-btn-s">
              Cancel
            </button>
          </div>
        </div>
      )}
      {note !== null ? (
        <p className="c-s14 c-w5 m-0 flex items-start gap-2" style={{ color: 'var(--good)' }} role="status">
          <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0 mt-0.5" />
          {note}
        </p>
      ) : null}
      <Refusal error={error} />
    </section>
  );
}

/** Make owner (ROADMAP 4b-ii): the owner asks a co-owner to take the gym over, and they
 *  answer on their own Overview. Asks first, naming who changes and how; once sent, says it
 *  is waiting and when it ends, with Cancel request. A plan paid through Paddle (4b-iii-a): the
 *  box says it stops renewing (`planStops`), and that the new owner then chooses one. */
function OwnerSection({ person, gymName, words, view, paidPlanNote = null, planStops = null, squareConnected = false, off, note, error, onAsk, onCancel, onOpen }) {
  const [asking, setAsking] = useState(false);
  const question = useInView(asking);
  const name = person.displayName;
  return (
    <section className="flex flex-col gap-3 pt-5 border-t" style={LINE} data-testid="staff-owner">
      <h3 className="c-h3">Owner</h3>
      {view.kind === 'waiting' ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">
            You asked {name} to be the owner. Waiting for them to accept. The request ends on {formatJoinedAt(view.until)}.
          </p>
          <button type="button" onClick={onCancel} disabled={off} className="c-btn c-btn-s c-btn-sm self-start">
            Cancel request
          </button>
        </div>
      ) : view.kind === 'paid' ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t2 m-0">{paidPlanNote ?? `This ${words.it} is on a paid plan, so it can't be handed over.`}</p>
          <button type="button" disabled className="c-btn c-btn-soft c-btn-sm self-start">
            Make owner
          </button>
        </div>
      ) : view.kind === 'other' ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t2 m-0">
            You&apos;ve asked {view.person.displayName} to be the owner. Cancel that request to ask {name} instead.
          </p>
          <button type="button" onClick={onOpen} className="c-btn c-btn-s c-btn-sm self-start">
            Open {view.person.displayName}
          </button>
        </div>
      ) : !asking ? (
        <div className="flex flex-col gap-3">
          <p className="c-s14 c-t2 m-0">Hand {gymName} over to {name}. You stay on as a co-owner.</p>
          <button type="button" onClick={() => setAsking(true)} disabled={off} className="c-btn c-btn-soft c-btn-sm self-start">
            Make owner
          </button>
        </div>
      ) : (
        <div ref={question} className="flex flex-col gap-3">
          <p className="c-s14 c-t1 m-0">
            Make {name} the owner of {gymName}? We&apos;ll email them, and they become the owner when they press Accept.
          </p>
          <ul className="c-s14 c-t2 m-0 pl-5 flex flex-col gap-1">
            <li>{name} becomes the owner and can add or remove co-owners, including you.</li>
            {planStopsLine(planStops, name) !== null ? <li>{planStopsLine(planStops, name)}</li> : null}
            {squareStopsLine(squareConnected, gymName, name) !== null ? <li>{squareStopsLine(squareConnected, gymName, name)}</li> : null}
            <li>You stay on as a co-owner and can still do everything else.</li>
            <li>Handing over doesn&apos;t give you a new free trial.</li>
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                onAsk();
              }}
              disabled={off}
              className="c-btn c-btn-sm c-btn-p"
            >
              Send request
            </button>
            <button type="button" onClick={() => setAsking(false)} className="c-btn c-btn-sm c-btn-s">
              Cancel
            </button>
          </div>
        </div>
      )}
      {note !== null ? (
        <p className="c-s14 c-w5 m-0 flex items-start gap-2" style={{ color: 'var(--good)' }} role="status">
          <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0 mt-0.5" />
          {note}
        </p>
      ) : null}
      <Refusal error={error} />
    </section>
  );
}

export function StaffPersonPanel({ person, roles, orgType, words, gymName = '', viewerIsOwner = false, staff = [], paidPlan = false, paidPlanNote = null, planStops = null, squareConnected = false, readOnly, busy, error, coOwnerNote = null, ownerNote = null, onRetry, onClose, onChangeRole, onSavePrivileges, onRemove, onAskCoOwner = () => undefined, onCancelCoOwner = () => undefined, onAskOwner = () => undefined, onCancelOwner = () => undefined, onOpenPerson = () => undefined, onSeeActivity = null, onRecordsHours = () => undefined, onSeeHours = null }) {
  const coOwner = coOwnerView(person, viewerIsOwner);
  const owner = ownerView(person, viewerIsOwner, staff, paidPlan);
  const off = busy || readOnly;
  const perms = usePermissions(person, orgType, onSavePrivileges);
  // A way out of the panel other than its X (See activity, Open another person) asks first too.
  const closeRef = useRef(null);
  const leave = (then) => (closeRef.current === null ? then() : closeRef.current.leave(then));
  return (
    <SidePanel
      title={person.displayName}
      sub={person.email || null}
      onClose={onClose}
      unsaved={perms.edited}
      busy={busy}
      saveLabel={null}
      foot={<PermissionsFoot perms={perms} busy={busy} readOnly={readOnly} error={error?.at === 'ticks' ? error : null} />}
      closeRef={closeRef}
      testId="staff-person-panel"
    >
      <div className="flex flex-col gap-3">
        <span className="flex flex-wrap gap-1.5">
          <span className="c-tag c-tag-soft">{staffRoleText(person.role, person.roleName ?? null, words, person.coOwner)}</span>
          {person.isMember ? <span className="c-tag c-tag-good">Uses the app</span> : null}
        </span>
        <p className="c-s14 c-t2 m-0" data-testid="staff-place-line">
          {person.isMember
            ? `Uses the member app here, which takes one of your places, like any ${words.person}.`
            : 'Uses the console only, which is free. Not in the member app here.'}
        </p>
        <p className="c-s14 c-t2 m-0">On the staff since {formatJoinedAt(person.since)}</p>
        {/* What they did, on Staff activity, already showing them alone (4d). */}
        {onSeeActivity !== null ? (
          <button type="button" onClick={() => leave(onSeeActivity)} className="c-btn c-btn-s c-btn-sm self-start">
            See activity
          </button>
        ) : null}
        {/* The gym was handed over a moment before the owner's Cancel: said here, where the
            Owner part was, since it is no longer theirs to show. */}
        {owner === null && ownerNote !== null ? (
          <p className="c-s14 c-w5 m-0 flex items-start gap-2" style={{ color: 'var(--good)' }} role="status" data-testid="staff-owner-handed">
            <Check aria-hidden="true" className="w-4 h-4 flex-shrink-0 mt-0.5" />
            {ownerNote}
          </p>
        ) : null}
        {/* The panel covers the page, so it says itself why its controls are grey. */}
        {readOnly ? <p className="c-s14 c-t2 m-0">{readOnlyNote(orgType)}</p> : null}
      </div>
      {coOwner !== null && coOwner.kind !== 'locked' ? (
        <CoOwnerSection
          person={person}
          gymName={gymName}
          view={coOwner}
          off={off}
          note={coOwnerNote}
          error={error?.at === 'co-owner' ? error : null}
          onAsk={onAskCoOwner}
          onCancel={onCancelCoOwner}
        />
      ) : null}
      {owner !== null ? (
        <OwnerSection
          person={person}
          gymName={gymName}
          words={words}
          view={owner}
          paidPlanNote={paidPlanNote}
          planStops={planStops}
          squareConnected={squareConnected}
          // A gym with no plan can still be handed over: only a change on its way greys it.
          off={busy}
          note={ownerNote}
          error={error?.at === 'owner' ? error : null}
          onAsk={onAskOwner}
          onCancel={onCancelOwner}
          onOpen={() => (owner.kind === 'other' ? leave(() => onOpenPerson(owner.person.userId)) : undefined)}
        />
      ) : null}
      {typeof person.recordsHours === 'boolean' ? (
        <HoursSection
          person={person}
          off={off}
          error={error?.at === 'hours' ? error : null}
          onSwitch={onRecordsHours}
          onSeeHours={onSeeHours === null ? null : () => leave(onSeeHours)}
        />
      ) : null}
      <RoleSection person={person} roles={roles} orgType={orgType} words={words} viewerIsOwner={viewerIsOwner} off={off} error={error?.at === 'role' ? error : null} onRetry={onRetry} onChange={onChangeRole} />
      <PermissionsSection person={person} orgType={orgType} viewerIsOwner={viewerIsOwner} perms={perms} busy={busy} readOnly={readOnly} />
      <RemoveSection person={person} words={words} viewerIsOwner={viewerIsOwner} off={off} error={error?.at === 'remove' ? error : null} onRemove={onRemove} />
    </SidePanel>
  );
}
