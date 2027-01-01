import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Loader2, Mail, UserCheck } from 'lucide-react';
import { LEAD_JOIN_CHOOSE_ERROR, LEAD_JOIN_STALE_ERROR, LEAD_MAX_NOTES_CHARS, friendGiftLine, memberGiftLine } from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import PlaceLink from '../../components/console/PlaceLink';
import { viewerPrivileges } from './consoleView';
import { placeFor } from './consolePlaces';
import { initialsOf } from './memberListPeople';
import {
  SOURCE_CHOICES,
  STATUS_CHOICES,
  addedWords,
  candidateLine,
  createLeadRequest,
  detailsRequest,
  draftStarted,
  emptyLeadDraft,
  addMembershipState,
  enquiryLines,
  wantsLine,
  followUpEmail,
  followUpState,
  joinedWords,
  MAY_EMAIL_HINT,
  MAY_EMAIL_LABEL,
  leadDraft,
  leadProblem,
  leadSourceLine,
} from './leadsView';
import { say } from '../../utils/ownWords';

// One lead (ROADMAP 20c-i; its follow-up emails 20c-ii): add a new one, or open one to
// change its status in a tap,
// change its details, keep notes, delete, and mark them joined. `leadId` null is "Add
// lead". Every answer is checked against the lead on screen, so a late answer for
// somebody opened earlier is never shown here. The console's panel from the right (the board
// `LeadPanel`; spec Part 3 §17.11), scrolled as one page with Save pinned at its foot; on a
// phone the whole screen.

const UNSAVED = 'Save or cancel your changes first.';

function Choice({ pressed, onClick, children, disabled = false }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} disabled={disabled} className={pressed ? 'c-chip c-chip-on' : 'c-chip'}>
      {children}
    </button>
  );
}

function DetailsForm({ draft, setDraft, disabled }) {
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  return (
    <div className="flex flex-col gap-4">
      <label className="c-field">
        <span className="c-label">Name</span>
        <input aria-label="Name" value={draft.fullName} onChange={set('fullName')} maxLength={120} disabled={disabled} className="c-input" />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="c-field">
          <span className="c-label">Email</span>
          <input aria-label="Email" type="email" value={draft.email} onChange={set('email')} maxLength={254} disabled={disabled} className="c-input" />
        </label>
        <label className="c-field">
          <span className="c-label">Phone</span>
          <input aria-label="Phone" type="tel" value={draft.phone} onChange={set('phone')} maxLength={40} disabled={disabled} className="c-input" />
        </label>
      </div>
      <div className="c-field">
        <span className="c-label">Source</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Source">
          {SOURCE_CHOICES.map((s) => (
            <Choice key={s.key} pressed={draft.source === s.key} disabled={disabled} onClick={() => setDraft((d) => ({ ...d, source: s.key }))}>
              {s.label}
            </Choice>
          ))}
        </div>
      </div>
    </div>
  );
}

/** "Happy to hear from us by email": a yes to one address, so it needs one. */
function MayEmailTick({ checked, hasEmail, disabled, onChange }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={MAY_EMAIL_LABEL}
      disabled={disabled || !hasEmail}
      onClick={() => onChange(!checked)}
      className="c-mayoff self-start flex items-start gap-3 min-h-11 text-left"
    >
      <span className={checked ? 'c-check c-check-on mt-px' : 'c-check mt-px'}>
        {checked ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="c-s15 c-w5 c-t1">{MAY_EMAIL_LABEL}</span>
        <span className="c-hint">{hasEmail ? MAY_EMAIL_HINT : 'Add their email address to ask.'}</span>
      </span>
    </button>
  );
}

/** What the person sent through the gym's own page (20c-iv-a), newest first. Read when
 *  the panel opens a lead who has sent one. */
function PageMessages({ gymId, gym, lead }) {
  const [state, setState] = useState({ loading: true, enquiries: [], error: null });
  const leadId = lead.id;
  const sentAt = lead.enquiredAt;
  useEffect(() => {
    let gone = false;
    orgService.getLeadEnquiries(gymId, leadId).then(
      (res) => {
        if (!gone) setState({ loading: false, enquiries: res.data.enquiries, error: null });
      },
      (err) => {
        if (!gone) setState({ loading: false, enquiries: [], error: errorText(err, "We couldn't load their messages.") });
      },
    );
    return () => {
      gone = true;
    };
  }, [gymId, leadId, sentAt]);

  return (
    <section className="flex flex-col gap-3" aria-label="Messages from your website" data-testid="page-messages">
      <span className="c-label">Messages from your website</span>
      {state.loading ? (
        <p className="c-s14 c-t2 flex items-center gap-2">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
        </p>
      ) : null}
      {state.error !== null ? <p className="c-s14 c-t2">{state.error}</p> : null}
      {state.enquiries.map((enquiry) => {
        const lines = enquiryLines(enquiry, gym?.timezone);
        return (
          <div key={enquiry.id} className="c-callout c-callout-plain flex-col gap-1.5">
            <span className="c-s14 c-t2">{lines.when}</span>
            <span className="c-s14 c-w6 c-t1">{lines.who}</span>
            {lines.message !== '' ? <p className="c-s15 c-t1 whitespace-pre-line">{lines.message}</p> : null}
            {lines.said.map((line) => (
              <span key={line} className="c-s14 c-t2">
                {line}
              </span>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function NotesBox({ value, onChange, disabled }) {
  return (
    <label className="c-field">
      <span className="c-label">Notes</span>
      <textarea
        aria-label="Notes"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={LEAD_MAX_NOTES_CHARS}
        rows={3}
        disabled={disabled}
        placeholder="What they asked about, when to call back"
        className="c-area"
      />
    </label>
  );
}

/** The follow-up emails (20c-ii): which is due and when, "Email Priya", which opens the
 *  gym's own email program with the words written, and "Mark as sent". With "Send them
 *  for me" on (20c-v) it says when the app sends it instead, and has no buttons; when
 *  the app could not send one, it says why and the buttons come back. */
function FollowUpBox({ lead, gym, readOnly, busy, working, unsaved, onMark }) {
  const state = followUpState(lead, gym?.timezone);
  if (state === null) return null;
  const email = state.next === null ? null : followUpEmail(state.next, lead, gym);
  const first = lead.fullName.trim().split(/\s+/)[0] ?? lead.fullName;
  return (
    <section className="c-callout c-callout-plain flex-col" aria-label="Follow-up emails" data-testid="follow-up">
      <div className="flex flex-col gap-0.5">
        <p className="c-s15 c-w6 c-t1">{state.headline}</p>
        {state.sentLine !== null ? <p className="c-s14 c-t2">{state.sentLine}</p> : null}
        {state.note ? <p className="c-s14 c-t2">{state.note}</p> : null}
      </div>
      {/* It leaves this lead, so it asks first while something typed on it is not saved. */}
      {state.notePlace ? (
        <PlaceLink to={placeFor(gym?.slug, viewerPrivileges(gym), state.notePlace)} guard={unsaved}>
          Change reply address
        </PlaceLink>
      ) : null}
      {email !== null ? (
        <>
          <div className="flex flex-wrap gap-2">
            {readOnly ? (
              <button type="button" disabled className="c-btn c-btn-sm c-btn-p">
                <Mail aria-hidden="true" className="w-4 h-4" />
                {`Email ${first}`}
              </button>
            ) : (
              <a href={email.href} className="c-btn c-btn-sm c-btn-p">
                <Mail aria-hidden="true" className="w-4 h-4" />
                {`Email ${first}`}
              </a>
            )}
            <button type="button" onClick={() => onMark(state.next, lead.email)} disabled={readOnly || busy} className="c-btn c-btn-sm c-btn-s">
              {working === 'followUp' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {`Mark email ${state.next} as sent`}
            </button>
          </div>
          <p className="c-hint">Opens your own email with the message written. Send it from there, then mark it as sent.</p>
        </>
      ) : null}
    </section>
  );
}

/** The records that share the lead's email or phone, to say which is this person. */
function ChooseRecord({ name, choice, busy, onPick, onNew, onCancel, words }) {
  return (
    <div className="c-inbox flex flex-col gap-3" data-testid="join-choose">
      <p className="c-s14 c-t1">{choice.message}</p>
      <ul className="flex flex-col">
        {choice.candidates.map((c, i) => (
          <li key={c.entryId} className={`flex flex-wrap items-center gap-3 py-3 ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: 'var(--line)' }}>
            <div className="flex-1 min-w-[160px]">
              <div className="c-s15 c-w6 c-t1 c-ell">{c.fullName || 'No name'}</div>
              <div className="c-s14 c-t2 c-ell">
                {candidateLine(c)}
                {c.former ? ` · Past ${words.person}` : ''}
              </div>
            </div>
            <button type="button" disabled={busy} onClick={() => onPick(c.entryId)} className="c-btn c-btn-sm c-btn-s">
              {c.former ? 'This is them · put back' : 'This is them'}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={onNew} className="c-btn c-btn-sm c-btn-soft">
          {`Add ${name} as someone new`}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} aria-label="Cancel choosing a person" className="c-btn c-btn-sm c-btn-s">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function LeadSheet({ gymId, gym, leadId, orgSlug, words, readOnly, onClose, onChanged, onAdded = () => undefined }) {
  const adding = leadId === null;
  const [lead, setLead] = useState(null);
  /** Refer a friend's gift, for a joined lead a member invited (20e-ii-b-i): read again when
   *  the lead joins, so the line says where it will be filled in. */
  const [giftRead, setGiftRead] = useState(null);
  const giftAsk = lead !== null && lead.id === leadId && lead.status === 'joined' && lead.invitedBy !== null ? `${lead.id}:${lead.entryId ?? ''}` : null;
  const gift = giftRead !== null && giftRead.ask === giftAsk ? giftRead.gift : null;
  /** What became of the inviting member's own gift for this friend (20e-ii-b-ii-a). */
  const memberGift = giftRead !== null && giftRead.ask === giftAsk ? giftRead.memberGift : null;
  useEffect(() => {
    if (giftAsk === null) return undefined;
    let live = true;
    orgService.getLead(gymId, leadId).then(
      (res) => {
        if (live) setGiftRead({ ask: giftAsk, gift: res.data.lead.friendGift, memberGift: res.data.lead.memberGift ?? null });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [gymId, leadId, giftAsk]);
  const [loadError, setLoadError] = useState(null);
  const [draft, setDraft] = useState(emptyLeadDraft);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [choice, setChoice] = useState(null);
  const [deleting, setDeleting] = useState(false);
  /** The Joined status asks before it puts the person on the list ('ask'), or says
   *  unsaved changes come first ('unsaved'), under the status buttons. */
  const [askJoin, setAskJoin] = useState(false);
  /** What the busy request is, so only its own button spins. */
  const [working, setWorking] = useState(null);
  const navigate = useNavigate();
  /** The lead this panel is for; an answer about any other is dropped. */
  const shown = useRef(leadId);

  useEffect(() => {
    shown.current = leadId;
    if (adding) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getLead(gymId, leadId))
      .then(
        (res) => {
          if (!live || res.data.lead.id !== leadId) return;
          setLead(res.data.lead);
          setDraft(leadDraft(res.data.lead));
          setNotes(res.data.lead.notes);
        },
        (err) => {
          if (live) setLoadError(errorText(err, "We couldn't load this lead."));
        },
      );
    return () => {
      live = false;
    };
  }, [gymId, leadId, adding]);

  /** A lead from the server, shown only if it is the one on screen. The form and the
   *  notes save apart, so only the part just saved is reset. */
  const take = (next, saved) => {
    if (next.id !== shown.current) return false;
    setLead(next);
    if (saved === 'details') setDraft(leadDraft(next));
    if (saved === 'notes') setNotes(next.notes);
    if (saved === 'joined') setDraft((d) => ({ ...d, status: next.status }));
    return true;
  };

  const run = async (work, fallback, what = null) => {
    setBusy(true);
    setWorking(what);
    setAskJoin(false);
    setError(null);
    setDone(null);
    try {
      await work();
    } catch (err) {
      setError(errorText(err, fallback));
    } finally {
      setBusy(false);
      setWorking(null);
    }
  };

  const add = () => {
    const problem = leadProblem(draft);
    if (problem !== null) {
      setError(problem);
      return;
    }
    return run(async () => {
      const res = await orgService.createLead(gymId, createLeadRequest(draft));
      // Back to the list, which says who was added (as Wodify does).
      onAdded(res.data.lead);
    }, "We couldn't add this lead. Please try again.");
  };

  const save = (body, said, saved) =>
    run(async () => {
      if (Object.keys(body).length === 0) return;
      // The status this panel shows goes with every save: if somebody has moved the lead on
      // since (marked it Joined, say), the server refuses the save and says to look again.
      const res = await orgService.updateLead(gymId, lead.id, { ...body, fromStatus: lead.status });
      if (!take(res.data.lead, saved)) return;
      onChanged();
      if (said !== null) setDone(said);
    }, "We couldn't save that. Please try again.", saved);

  /** The tick is a yes to one address: a different address unticks it until staff ask
   *  again, as the server clears it, and the stored address brings its tick back. */
  const setLeadDraft = (change) =>
    setDraft((d) => {
      const next = change(d);
      if (next.email === d.email || lead === null) return next;
      const stored = next.email.trim().toLowerCase() === (lead.email ?? '').toLowerCase();
      return { ...next, mayEmail: stored ? lead.mayEmail : false };
    });

  const saveDetails = () => {
    const problem = leadProblem(draft);
    if (problem !== null) {
      setError(problem);
      return;
    }
    return save(detailsRequest(lead, draft), 'Saved.', 'details');
  };

  /** Joined, from the button at the foot or from Add as member (`from` 'wants', Q1). Both are the one request, so a record
   *  sharing the lead's email or phone under another name is chosen by staff first, never doubled. Add as member then
   *  opens the person's page with Add membership and the line they asked for picked. */
  const join = (body, from = null) => {
    // Joined puts the saved details on the list, so they must be the ones on screen; Add as member leaves the page, so
    // its notes too.
    if (from === 'wants' ? unsaved : changed) {
      if (from === 'wants') setWantsProblem(UNSAVED);
      else setError(UNSAVED);
      return;
    }
    setWantsProblem(null);
    const asked = lead.id;
    const askedLead = lead;
    return run(async () => {
      try {
        const res = await orgService.joinLead(gymId, asked, body);
        if (!take(res.data.lead, 'joined')) return;
        setChoice(null);
        onChanged();
        const said = joinedWords(res.data.outcome, res.data.lead.fullName, words);
        const entryId = res.data.lead.entryId;
        if (from === 'wants' && entryId !== null) {
          navigate(`/console/${orgSlug}/members?person=${entryId}`, { state: addMembershipState(askedLead, entryId, said) });
          return;
        }
        setDone(said);
      } catch (err) {
        const code = errorCode(err);
        if (code === LEAD_JOIN_CHOOSE_ERROR || code === LEAD_JOIN_STALE_ERROR) {
          const data = err.response.data;
          if (shown.current !== asked) return;
          if (Array.isArray(data.candidates) && data.candidates.length > 0) {
            setChoice({ message: data.message, candidates: data.candidates, from });
            return;
          }
          // Nothing shares the contact any more: ask the server again from the start.
          setChoice(null);
          setError(data.message);
          return;
        }
        throw err;
      }
    }, "We couldn't mark them as joined. Please try again.");
  };

  const markSent = (step, email) =>
    run(async () => {
      const res = await orgService.markFollowUpSent(gymId, lead.id, step, email);
      if (!take(res.data.lead, 'followUp')) return;
      onChanged();
      setDone(`Email ${step} marked as sent.`);
    }, "We couldn't mark that as sent. Please try again.", 'followUp');

  const remove = () =>
    run(async () => {
      await orgService.deleteLead(gymId, lead.id);
      onChanged();
      onClose();
    }, "We couldn't delete this lead. Please try again.");

  const joined = lead?.status === 'joined';
  const mayJoin = lead !== null && (!joined || !lead.onList);
  const changed = lead !== null && Object.keys(detailsRequest(lead, draft)).length > 0;
  const unsaved = adding ? lead === null && draftStarted(draft) : changed || (lead !== null && notes.trim() !== lead.notes);

  /** Leaving for Members asks first while something is not saved, with the panel's own question. */
  const panelRef = useRef(null);
  const toMembers = () => navigate(`/console/${orgSlug}/members`);
  // A lead whose Join on the page (Q1) still waits: Add as member, at the top of their page.
  const asksToJoin = lead !== null && lead.wants?.waiting === true && !joined;
  /** Add as member pressed with something not saved: said in its own box, only while it is so. */
  const [wantsProblem, setWantsProblem] = useState(null);
  const wantsSays = wantsProblem !== null && unsaved ? wantsProblem : null;
  // Closing or reloading the tab with changes not saved asks first, as the browser does.
  useEffect(() => {
    if (!unsaved) return undefined;
    const ask = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved]);
  const title = adding && lead === null ? 'Add lead' : (lead?.fullName ?? 'Lead');
  const off = busy || readOnly;
  const first = lead === null ? '' : (lead.fullName.trim().split(/\s+/)[0] ?? lead.fullName);

  const messages = (
    <>
      {error !== null ? (
        <p className="c-s14 c-w5 w-full order-first" role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      ) : null}
      {done !== null ? (
        <p className="c-s14 c-w5 w-full order-first" role="status" style={{ color: 'var(--good)' }}>
          {done}
        </p>
      ) : null}
    </>
  );

  // SAVE STAYS IN VIEW at the foot of the panel, with what is not saved and what happened,
  // however far down the lead runs; on Add lead, Add lead is there.
  const foot = (
    <>
      {messages}
      {adding && lead === null ? (
        <>
          <button type="button" onClick={add} disabled={off} className="c-btn c-btn-p c-btn-lg">
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Add lead
          </button>
          <button type="button" onClick={() => panelRef.current?.close()} disabled={busy} className="c-btn c-btn-s c-btn-lg">
            Cancel
          </button>
        </>
      ) : null}
      {lead !== null ? (
        <>
          <button type="button" onClick={saveDetails} disabled={off || !changed} className="c-btn c-btn-p c-btn-lg">
            {working === 'details' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Save
          </button>
          {changed ? (
            <button
              type="button"
              onClick={() => {
                setDraft(leadDraft(lead));
                setError(null);
                setAskJoin(false);
              }}
              disabled={busy}
              className="c-btn c-btn-s c-btn-lg"
            >
              Cancel
            </button>
          ) : null}
        </>
      ) : null}
    </>
  );

  return (
    <SidePanel
      title={title}
      sub={lead !== null ? `${addedWords(lead.createdAt, gym?.timezone)} · ${leadSourceLine(lead)}` : null}
      avatar={lead !== null ? initialsOf(lead.fullName) : null}
      avatarName={lead?.fullName ?? null}
      ask={{
        question: adding && lead === null ? 'This lead is not added yet.' : `Your changes to ${lead?.fullName ?? ''} are not saved.`,
        confirm: 'Discard changes',
        cancel: 'Keep editing',
      }}
      unsaved={unsaved}
      unsavedNote={lead !== null && changed}
      saveLabel={null}
      busy={busy}
      foot={foot}
      onClose={onClose}
      closeRef={panelRef}
      testId="lead-panel"
    >
      {loadError !== null ? <p className="c-s15 c-t2">{loadError}</p> : null}

      {!adding && lead === null && loadError === null ? (
        <p className="c-s14 c-t2 flex items-center gap-2">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
        </p>
      ) : null}

      {lead !== null && (gift !== null || memberGift !== null) ? (
        <section className="c-callout c-callout-plain flex-col gap-1.5" aria-label="Refer a friend">
          {gift !== null ? (
            <span className="c-s14 c-t1" data-testid="friend-gift-line">
              {friendGiftLine(gift, first)}
            </span>
          ) : null}
          {memberGift !== null ? (
            <span className="c-s14 c-t1" data-testid="member-gift-line">
              {memberGiftLine(memberGift.gift, memberGift.memberName ?? say('The inviting member'), first, memberGift.on ?? 'membership', say('member'))}
            </span>
          ) : null}
          {memberGift !== null && memberGift.gift.state === 'waiting_no_record' ? (
            <Link to={`/console/${orgSlug}/members?view=app`} className="c-lk c-w6 c-s14 self-start" data-testid="member-gift-find">
              {`Find ${memberGift.memberName ?? 'them'} in the app`}
            </Link>
          ) : null}
        </section>
      ) : null}

      {/* Asked to join on the page (Q1): the first thing on their page, with the button that adds them. Records that share
          their email or phone are chosen here, under the button pressed. */}
      {asksToJoin ? (
        <div className="c-inbox flex flex-col gap-3" data-testid="wants-box">
          <p className="c-s15 c-w6 c-t1" data-testid="wants-line">
            {wantsLine(lead)}
          </p>
          {choice !== null && choice.from === 'wants' ? (
            <ChooseRecord
              name={lead.fullName}
              choice={choice}
              busy={busy}
              words={words}
              onPick={(entryId) => join({ entryId }, 'wants')}
              onNew={() => join({ asNew: true }, 'wants')}
              onCancel={() => setChoice(null)}
            />
          ) : (
            <>
              {wantsSays !== null ? (
                <p className="c-s14 c-w5" role="alert" style={{ color: 'var(--bad)' }} data-testid="wants-problem">
                  {wantsSays}
                </p>
              ) : null}
              <button type="button" onClick={() => join({}, 'wants')} disabled={off} className="c-btn c-btn-p self-start">
                <UserCheck aria-hidden="true" className="w-4 h-4" />
                {`Add as ${words.person}`}
              </button>
            </>
          )}
        </div>
      ) : null}

      {lead !== null ? (
        <div className="c-field">
          <span className="c-label">Status</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
            {STATUS_CHOICES.map((s) => (
              <Choice
                key={s.key}
                pressed={draft.status === s.key}
                disabled={off}
                onClick={() => {
                  setAskJoin(false);
                  setDraft((d) => ({ ...d, status: s.key }));
                }}
              >
                {s.label}
              </Choice>
            ))}
            <Choice
              pressed={draft.status === 'joined'}
              disabled={off}
              onClick={() => {
                if (joined) setDraft((d) => ({ ...d, status: 'joined' }));
                else if (changed) setAskJoin('unsaved');
                else if (choice === null) setAskJoin('ask');
              }}
            >
              Joined
            </Choice>
          </div>

          {askJoin === 'unsaved' && !joined ? (
            <p className="c-strip c-strip-warn c-s14" role="alert">
              {UNSAVED}
            </p>
          ) : null}

          {askJoin === 'ask' && !joined ? (
            <div className="c-inbox flex flex-col gap-3" data-testid="ask-join">
              <p className="c-s14 c-w6 c-t1">{`Add ${lead.fullName} to your ${words.people}?`}</p>
              <div className="c-inbox-a">
                <button
                  type="button"
                  disabled={off}
                  onClick={() => {
                    setAskJoin(false);
                    void join({});
                  }}
                  className="c-btn c-btn-sm c-btn-p"
                >
                  {`Add to ${words.people}`}
                </button>
                <button type="button" disabled={busy} onClick={() => setAskJoin(false)} className="c-btn c-btn-sm c-btn-s">
                  Keep as a lead
                </button>
              </div>
            </div>
          ) : null}

          {joined ? (
            <p className="c-callout c-callout-plain c-s14 c-t1 flex-wrap">
              <span>
                {lead.onList
                  ? `On your list of ${words.people}.`
                  : lead.entryId !== null
                    ? `They were moved off your list of ${words.people}.`
                    : `They have since been deleted from your list.`}
              </span>
              <Link
                to={`/console/${orgSlug}/members`}
                onClick={(e) => {
                  if (!unsaved) return;
                  e.preventDefault();
                  panelRef.current?.leave(toMembers);
                }}
                className="c-w6 c-lk"
              >
                Go to {words.peopleCap}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {adding && lead === null ? (
        <>
          <DetailsForm draft={draft} setDraft={setDraft} disabled={off} />
          <MayEmailTick
            checked={draft.mayEmail && draft.email.trim() !== ''}
            hasEmail={draft.email.trim() !== ''}
            disabled={off}
            onChange={(v) => setDraft((d) => ({ ...d, mayEmail: v }))}
          />
          <NotesBox value={draft.notes} onChange={(v) => setDraft((d) => ({ ...d, notes: v }))} disabled={off} />
        </>
      ) : null}

      {lead !== null ? (
        <>
          {lead.enquiredAt ? <PageMessages gymId={gymId} gym={gym} lead={lead} /> : null}
          <FollowUpBox lead={lead} gym={gym} readOnly={readOnly} busy={busy} working={working} unsaved={unsaved} onMark={markSent} />
          <DetailsForm draft={draft} setDraft={setLeadDraft} disabled={off} />
          <MayEmailTick
            checked={draft.mayEmail && draft.email.trim() !== ''}
            hasEmail={draft.email.trim() !== ''}
            disabled={off}
            onChange={(v) => setDraft((d) => ({ ...d, mayEmail: v }))}
          />
          <div className="flex flex-col gap-2">
            <NotesBox value={notes} onChange={setNotes} disabled={off} />
            {notes.trim() !== lead.notes ? (
              <button type="button" onClick={() => save({ notes: notes.trim() }, 'Notes saved.', 'notes')} disabled={off} className="c-btn c-btn-s c-btn-sm self-start">
                Save notes
              </button>
            ) : null}
          </div>

          {choice !== null && choice.from !== 'wants' ? (
            <ChooseRecord
              name={lead.fullName}
              choice={choice}
              busy={busy}
              words={words}
              onPick={(entryId) => join({ entryId })}
              onNew={() => join({ asNew: true })}
              onCancel={() => setChoice(null)}
            />
          ) : null}

          {/* Delete lead asks under its own button (the board `Boxes`, way 1). */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {!asksToJoin && mayJoin && choice === null ? (
                <button type="button" onClick={() => join({})} disabled={off} className="c-btn c-btn-soft">
                  <UserCheck aria-hidden="true" className="w-4 h-4" />
                  {joined && lead.entryId !== null ? `Put back on your list of ${words.people}` : `Joined · add to your ${words.people}`}
                </button>
              ) : null}
              <span className="flex-grow" />
              {!deleting ? (
                <button type="button" onClick={() => setDeleting(true)} disabled={readOnly} className="c-btn c-btn-danger c-btn-sm">
                  Delete lead
                </button>
              ) : null}
            </div>
            {deleting ? (
              <div className="c-strip c-strip-warn" data-testid="ask-delete">
                <span className="c-strip-words c-s14 c-t1">{`Delete ${lead.fullName} from your leads? Their name, contact and notes are removed. Your list of ${words.people} is not changed.`}</span>
                <span className="flex flex-wrap gap-2">
                  <button type="button" onClick={remove} disabled={busy} className="c-btn c-btn-sm c-btn-ds">
                    Delete lead
                  </button>
                  <button type="button" onClick={() => setDeleting(false)} disabled={busy} className="c-btn c-btn-sm c-btn-s">
                    Cancel
                  </button>
                </span>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </SidePanel>
  );
}
