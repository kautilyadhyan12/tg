import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Search, Upload, UserMinus, UserPlus } from 'lucide-react';
import { PtSessionsEndDialog } from '../../components/console/PtSessionsEnding';
import { ptSessionsAsked } from './ptSessionsEndView';
import { ConfirmInline, ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import LoadMore from '../../components/console/LoadMore';
import ScrollJump from '../../components/console/ScrollJump';
import { orgService, errorText } from '../../api/orgsApi';
import { useConsoleOrg } from './useConsoleOrg';
import { useAuth } from '../../context/AuthContext';
import { refreshConsoleOrgsAfterChange } from './consoleOrgs';
import { placeTo } from './consolePlaces';
import MemberListPanel, { Tick } from './MemberListPanel';
import MemberListPerson from './MemberListPerson';
import MemberListRemove from './MemberListRemove';
import MembersStaffTab from './MembersStaffTab';
import StaffActivity from './StaffActivity';
import { membersPageName } from './consoleMenu';
import { MEMBER_REMOVE_TICKED_MAX, orgWords } from '@app/shared';
import {
  canRemoveMembers,
  staffRemoveView,
  staffTag,
  viewerPrivileges,
  keepsMemberList,
  groupLabelText,
  memberCountLabel,
  offListView,
  seatIsFree,
} from './consoleView';
import { canMakeRoomNow, consoleIsReadOnly, planSizeLine, readOnlyNote, seatMeter } from './billingView';
import { initialsOf, shortWhen } from './memberListPeople';
import { addMembershipFrom } from './leadsView';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { AGREEMENT_NOT_SIGNED_SHOW, NO_CARD_SHOW, PAST_PAYMENT_DUE_SHOW, PAST_SHOW, PAYMENT_DUE_SHOW } from './weekView';
import { canManageStaff } from './staffView';
import PlanChoiceDialog from '../../components/console/PlanChoiceDialog';
import ApplicationsQueue from './ApplicationsQueue';
import { avatarClass } from './personTone';
import EmptyPage from '../../components/console/EmptyPage';

// The Members screen (spec Part 3 §4.3, §18.2), drawn from `console.css` (spec §17):
// the title with the plan meter, Import and Add member, Waiting to join (drawn only while
// join codes are on), and two tabs —
// "Your list" (the gym's own list, `MemberListPanel`) and "In the app" (the roster; kept
// as its own tab, Kd 2026-09-28). On "In the app", staff who may remove people tick them and
// press Remove (5b-v-b-ii): a box names who loses the app, whose record moves to past
// members, and who doesn't change.
//
// The roster holds EXACTLY to §2.4's visibility boundary: display name, the day they
// joined, the label of the code that brought them in, whether their seat is
// complimentary, and whether they take one of the gym's paid places — plus, for staff
// who may see the gym's own list, the name that list holds for them (3b-ii-b). No email
// address, no body weight, no meals, no workouts. The meter's numbers are the server's
// exact count off the org row, never the length of a page of the roster.

/** One person in the app, as Leads shows a lead: their name, since when, and one tag.
 *  Everything to do with them is on their panel (`RosterSheet`). `picked` is null where
 *  staff can't tick people (a trainer, a read-only gym). */
function RosterRow({ member, words, timeZone, onOpen, picked = null, onTick }) {
  // An app member the gym's list does not hold (3a-vi-b). Only staff who may see the
  // list are sent it.
  const off = offListView(member.offList, timeZone);
  return (
    <li
      className={`c-lit flex items-center border-t first:border-t-0 ${picked === null ? '' : 'pl-1'} ${picked ? 'c-picked' : ''}`}
      style={{ borderColor: 'var(--line)' }}
      data-testid={off ? 'member-off-list' : undefined}
    >
      {picked !== null ? <Tick state={picked ? 'on' : 'off'} label={`Select ${member.displayName}`} onClick={onTick} /> : null}
      <button
        type="button"
        onClick={onOpen}
        data-testid="roster-row"
        className={`grid flex-grow min-w-0 text-left min-h-11 py-2.5 md:py-1 gap-x-3 items-center ${picked === null ? 'px-4 md:px-5' : 'pr-4 md:pr-5'}`}
        style={{ gridTemplateColumns: 'minmax(0, 1fr) auto 18px' }}
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className={avatarClass(member.displayName, 'c-avatar-sm c-avatar-md flex-shrink-0')} aria-hidden="true">
            {initialsOf(member.displayName)}
          </span>
          <span className="flex flex-col gap-0.5 min-w-0">
            <span className="c-s15 c-w6 c-t1 c-ell">{member.displayName}</span>
            <span className="c-s14 c-t2 c-ell">In the app since {shortWhen(member.joinedAt, null, timeZone)}</span>
          </span>
        </span>
        <span>
          {staffTag(member, words) !== null ? (
            <span className="c-tag c-tag-soft">{staffTag(member, words)}</span>
          ) : seatIsFree(member) ? (
            <span className="c-tag c-tag-soft">Complimentary</span>
          ) : off ? (
            <span className="c-tag c-tag-warn">
              <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />
              Not on your list
            </span>
          ) : null}
        </span>
        <ChevronRight aria-hidden="true" className="w-[18px] h-[18px] c-t3" />
      </button>
    </li>
  );
}

/** One person in the app, opened: who they are to the gym, and what staff can do — put
 *  them on the list, or Remove (One Remove, RULINGS 2026-09-27: someone on the list moves
 *  to past members AND leaves the app in the same step). A side panel on a computer, the
 *  whole screen on a phone, as a lead's panel is. */
function RosterSheet({ member, words, timeZone, seesList, canRemove, managesStaff, viewer, readOnly, busy, onClose, onRemove, onPutOnList, onOpenRecord, onOpenStaff }) {
  const [asking, setAsking] = useState(false);
  const [alsoStaff, setAlsoStaff] = useState(false);
  const off = offListView(member.offList, timeZone);
  const free = seatIsFree(member);
  // Staff and the owner are removed here too since 4a-ii, by the owner alone.
  const staff = staffRemoveView(member, words, viewer);
  const mayRemove = canRemove && (staff === null ? !free : managesStaff && staff.locked !== true);
  // Remove moves a record to past members only when the server named the record that is
  // certainly theirs (`recordId`); a gym with no list, someone on no list, and a family's
  // shared email the list can't place lose their app access and nothing else (round one
  // of 5b-v-a-i, High-6).
  const movesRecord = seesList && (!free || staff !== null) && member.recordId !== undefined;
  const question = movesRecord
    ? `Remove ${member.displayName}? They'll be moved to past ${words.people} and lose access to your ${words.it} in the app. Their own workout history isn't affected, and you can put them back at any time.`
    : `Remove ${member.displayName}'s app access? They'll lose access to your ${words.it} in the app. Their own workout history isn't affected.`;
  // From the right, the whole screen on a phone (`Boxes`): its X and Escape close it, never
  // while a Remove is under way.
  return (
    <SidePanel
      title={member.displayName}
      sub={`In the app since ${shortWhen(member.joinedAt, null, timeZone)}${groupLabelText(member) === '—' ? '' : ` · ${groupLabelText(member)}`}`}
      onClose={onClose}
      busy={busy}
      saveLabel={null}
      testId="roster-panel"
    >
        <div className="flex flex-col gap-4">
          {staffTag(member, words) !== null ? (
            <>
              <p className="c-s14 c-t2">
                <span className="c-tag c-tag-soft mr-2">{staffTag(member, words)}</span>
                {member.staff.role === 'owner' ? `Runs this ${words.it}.` : 'Also works here.'} They count towards
                your plan&apos;s {words.person} limit.
                {managesStaff ? ' Their role and what they can do are on the Staff tab.' : ''}
              </p>
              {/* The Staff tab is the owner's: nobody else is sent to it. */}
              {managesStaff ? (
                <button type="button" onClick={onOpenStaff} className="c-btn c-btn-s c-btn-sm self-start">
                  Open the Staff tab
                </button>
              ) : null}
            </>
          ) : free ? (
            <p className="c-s14 c-t2">
              <span className="c-tag c-tag-soft mr-2">Complimentary</span>
              Their app access is free and doesn&apos;t count towards your plan&apos;s {words.person} limit.
            </p>
          ) : null}
          {/* The name on the gym's own list, beside the name they gave the app. The email on
              the list is the link; names are never compared (RULINGS 2026-09-28). */}
          {member.onList ? <span className="c-s14 c-t2">On your list as {member.onList.name}</span> : null}
          {canRemove && managesStaff && staff?.locked === true ? <p className="c-s14 c-t2">{staff.staffLine}</p> : null}
          {off ? (
            <div className="flex flex-col gap-1">
              <span className="c-s14 c-w6 flex items-center gap-1.5" style={{ color: 'var(--warn)' }}>
                <AlertTriangle aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
                {off.line}
              </span>
              {off.sameEmail ? <span className="c-s14 c-t2">{off.sameEmail}</span> : null}
              {/* That member's own page (spec Part 3 §18.7): a relative who stayed on the
                  address is the usual reason, and their page says who they are. */}
              {off.sameEmailEntryId !== null ? (
                <button type="button" onClick={() => onOpenRecord(off.sameEmailEntryId)} className="c-btn c-btn-link c-btn-sm self-start">
                  Open their details
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {off ? (
              <button type="button" onClick={onPutOnList} disabled={busy || readOnly} className="c-btn c-btn-soft">
                {off.button}
              </button>
            ) : null}
            {/* A trainer is refused the removal, so it is not drawn for them; a lapsed gym
                greys it rather than hiding it (the server's 403 enforces both). Staff and
                the owner only for someone who manages staff. */}
            {mayRemove && !asking ? (
              <button type="button" onClick={() => setAsking(true)} disabled={busy || readOnly} className="c-btn c-btn-d">
                Remove
              </button>
            ) : null}
          </div>
          {asking && staff !== null ? (
            <div className="flex flex-col gap-3">
              <p className="c-s14 c-t1">{question}</p>
              <p className="c-s14 c-t1">{staff.staffLine}</p>
              {staff.tickLabel !== null ? (
                <div className="flex items-start gap-2">
                  <Tick state={alsoStaff ? 'on' : 'off'} label={staff.tickLabel} onClick={() => setAlsoStaff((on) => !on)} />
                  <span className="flex flex-col gap-0.5 cursor-pointer" onClick={() => setAlsoStaff((on) => !on)}>
                    <span className="c-s14 c-w6 c-t1">{staff.tickLabel}</span>
                    <span className="c-s14 c-t2">{alsoStaff ? staff.goLine : staff.keepLine}</span>
                  </span>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAsking(false);
                    onRemove({ alsoStaff: staff.tickLabel !== null && alsoStaff });
                  }}
                  disabled={busy || readOnly}
                  className="c-btn c-btn-sm c-btn-danger"
                >
                  {alsoStaff ? 'Remove from app and staff' : 'Remove from app'}
                </button>
                <button type="button" onClick={() => setAsking(false)} disabled={busy || readOnly} className="c-btn c-btn-sm c-btn-s">
                  Cancel
                </button>
              </div>
            </div>
          ) : asking ? (
            <ConfirmInline
              newLook
              question={question}
              confirmLabel="Remove"
              cancelLabel="Cancel"
              busy={busy || readOnly}
              onConfirm={() => {
                setAsking(false);
                onRemove();
              }}
              onCancel={() => setAsking(false)}
            />
          ) : null}
        </div>
    </SidePanel>
  );
}

const NOBODY_TICKED = new Set();
/** "In the app" has no "Select all": nothing there can move under a selection. */
const NOTHING = () => undefined;

/** "Already in the app · 3" under an empty list (`MembersEmpty`). Each name opens that
 *  person's panel on "In the app", as a row there does (4a-ii click-through). */
function AlreadyInApp({ items, words, timeZone, onOpen }) {
  if (items.length === 0) return null;
  return (
    <section className="c-card overflow-hidden" aria-labelledby="already-title">
      <h2 id="already-title" className="c-h3 px-5 pt-4 pb-3">
        Already in the app · {items.length.toLocaleString('en')}
      </h2>
      <ul>
        {items.map((m) => (
          <li key={m.userId} className="c-lit border-t" style={{ borderColor: 'var(--line)' }}>
            <button
              type="button"
              onClick={() => onOpen(m)}
              className="w-full text-left flex flex-col md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] gap-1 md:gap-4 md:items-center min-h-11 px-5 py-3.5"
            >
              <span className="c-s15 c-w6 c-t1 c-ell">{m.displayName}</span>
              <span className="c-s14 c-t2">In the app since {shortWhen(m.joinedAt, null, timeZone)}</span>
              <span>
                {staffTag(m, words) !== null ? (
                  <span className="c-tag c-tag-soft">{staffTag(m, words)}</span>
                ) : seatIsFree(m) ? (
                  <span className="c-tag c-tag-soft">Complimentary</span>
                ) : null}
              </span>
              <ChevronRight aria-hidden="true" className="hidden md:block w-[18px] h-[18px] c-t3" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Members() {
  const { orgSlug } = useParams();
  const { loading: orgLoading, error: orgError, org, notFound, reload } = useConsoleOrg(orgSlug);
  const { user } = useAuth();

  // Starts in `loading` (the org has to resolve first) and the retry handler
  // re-enters it, so the effect below never sets state synchronously.
  const [state, setState] = useState({ loading: true, error: null, items: [], nextCursor: null });
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [removeError, setRemoveError] = useState(null);
  // The personal training sessions a Remove would cancel, named by the server (17e-iv-a).
  const [ptEnding, setPtEnding] = useState(null);
  /** The person in the app whose panel is open, by id. */
  const [openUserId, setOpenUserId] = useState(null);
  /** The search over the people in the app, as typed and as asked (after a pause). */
  const [rosterTyped, setRosterTyped] = useState('');
  const [rosterQuery, setRosterQuery] = useState('');
  /** Bumped when a change here moves the list (One Remove, Put back), so it reads again. */
  const [listKey, setListKey] = useState(0);
  /** The people ticked on "In the app", by id, and the search they were ticked under: a
   *  new search is a new list, so the ticks belong to `for` and are empty for any other. */
  const [rosterSel, setRosterSel] = useState({ for: '', ids: NOBODY_TICKED });
  const [rosterNote, setRosterNote] = useState(null);
  /** The people the Remove box was opened for, kept while the list behind is read again. */
  const [rosterRemoveFor, setRosterRemoveFor] = useState(null);
  /** The bigger size opened from the "nearly full" line. */
  const [choosing, setChoosing] = useState(false);
  /** Import or Add member, pressed in the header, for the list to open. */
  const [action, setAction] = useState(null);
  /** The gym whose Invite staff form is open on the Staff tab, or null. An address can ask
   *  for it (Overview's Start here list). Kept by gym: a form open under one gym is not
   *  open under the next. */
  const [staffInviteFor, setStaffInviteFor] = useState(null);
  /** The record of a person in the app whose page is open, and the list view it reads. */
  const [openRecord, setOpenRecord] = useState(null);
  const [recordList, setRecordList] = useState(null);
  const clearAction = useCallback(() => setAction(null), []);
  const gymId = org?.id ?? null;
  // §4.3's "Remove hidden" for a trainer, off the org row the screen already has.
  const canRemove = canRemoveMembers(viewerPrivileges(org));
  // The gym's own list is `members.confirm`'s.
  const canSeeList = keepsMemberList(viewerPrivileges(org));
  // Which tab, kept in the address so a reload stays on it.
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  // Removing staff or the owner from the app, and the Staff tab, are the owner's (4a-ii).
  const managesStaff = canManageStaff(viewerPrivileges(org));
  const view = searchParams.get('view');
  const tab = (view === 'staff' || view === 'activity') && managesStaff ? view : canSeeList && view !== 'app' ? 'list' : 'app';
  // Staff activity's who and when (4d), kept in the address with its tab.
  const ACTIVITY_KEYS = ['worker', 'when', 'day'];
  // Only the tab changes: the rest of the address (the development build's `?look=light`) stays.
  const showTab = (next, activity = null) =>
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        if (next === 'app' || next === 'staff' || next === 'activity') params.set('view', next);
        else params.delete('view');
        for (const k of ACTIVITY_KEYS) {
          const value = next === 'activity' ? (activity === null ? params.get(k) : (activity[k] ?? null)) : null;
          if (value === null || value === '' || (k === 'when' && value === 'any')) params.delete(k);
          else params.set(k, value);
        }
        return params;
      },
      { replace: true },
    );
  const activityFilters = { worker: searchParams.get('worker'), when: searchParams.get('when') ?? 'any', day: searchParams.get('day') };
  // Part 3 §4.2's read-only console, off the org row this screen already holds.
  const readOnly = consoleIsReadOnly(org);
  // A gym has members, a studio and a trainer have clients.
  const words = orgWords(org?.orgType);

  // A person's page reads the list's own columns and words: read once, when the first
  // page is opened from "Using the app". Without it the page still shows everything else.
  useEffect(() => {
    if (openRecord === null || recordList !== null || gymId === null) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getMemberList(gymId))
      .then(
        (res) => {
          if (live) setRecordList(res.data.list);
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [openRecord, recordList, gymId]);

  useEffect(() => {
    const timer = setTimeout(() => setRosterQuery(rosterTyped.trim()), 300);
    return () => clearTimeout(timer);
  }, [rosterTyped]);

  useEffect(() => {
    if (gymId === null) return undefined;
    let cancelled = false;
    orgService
      .getMembers(gymId, rosterQuery === '' ? { limit: 50 } : { limit: 50, query: rosterQuery })
      .then((res) => {
        if (cancelled) return;
        setState({
          loading: false,
          error: null,
          items: res.data?.items ?? [],
          nextCursor: res.data?.nextCursor ?? null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        // The server's own sentence; the empty state would say the gym has no members.
        const message = errorText(err, `We couldn't load the ${words.people}.`);
        setState({ loading: false, error: message, items: [], nextCursor: null });
      });
    return () => {
      cancelled = true;
    };
  }, [gymId, attempt, words, rosterQuery]);

  const retry = () => {
    setState({ loading: true, error: null, items: [], nextCursor: null });
    setAttempt((n) => n + 1);
  };

  /** A confirm from the queue above puts somebody INTO this list, so the list is re-read
   *  from page one; every field shown is one the server just stated. */
  const reloadRoster = () => {
    setRemoveError(null);
    retry();
    // The menu's Review needed dot counts the list, so it is read again too (5b-v-d-iv).
    refreshConsoleOrgsAfterChange();
  };

  const putOnList = async (member) => {
    if (gymId === null) return;
    setRemovingId(member.userId);
    setRemoveError(null);
    try {
      await orgService.putMemberOnList(gymId, member.userId);
      setOpenUserId(null);
      setListKey((n) => n + 1);
      reloadRoster();
    } catch (err) {
      setRemoveError(errorText(err, "We couldn't put them on your list. Please try again."));
    } finally {
      setRemovingId(null);
    }
  };

  const removeMember = async (member, { alsoStaff = false } = {}, named = null) => {
    if (gymId === null) return;
    setRemovingId(member.userId);
    setRemoveError(null);
    try {
      await orgService.removeMember(gymId, member.userId, { alsoStaff, ...(named === null ? {} : { confirmPtSessions: named.mark }) });
      setPtEnding(null);
      setOpenUserId(null);
      setListKey((n) => n + 1);
      reloadRoster();
    } catch (err) {
      // Personal training is booked for them (17e-iv-a): nobody was removed, and the box
      // names the sessions and waits for its own button.
      const sessions = ptSessionsAsked(err);
      if (sessions !== null) {
        // Their panel closes, or it would cover the box (the panel is drawn over the page).
        setOpenUserId(null);
        setPtEnding({ member, alsoStaff, sessions, moved: named !== null });
        return;
      }
      // The server's own sentence; the list is left as it was, because nothing changed.
      setPtEnding(null);
      setOpenUserId(null);
      setRemoveError(errorText(err, "We couldn't remove them. Please try again."));
    } finally {
      setRemovingId(null);
    }
  };

  // The Remove box's read and press for the people ticked (§18.6), new when they change.
  const loadRosterRemove = useCallback(
    () => orgService.previewRemoveRoster(gymId, rosterRemoveFor ?? []).then((res) => res.data.preview),
    [gymId, rosterRemoveFor],
  );
  const pressRosterRemove = useCallback(
    (digest, large) => orgService.removeRoster(gymId, rosterRemoveFor ?? [], digest, large).then((res) => res.data.removed),
    [gymId, rosterRemoveFor],
  );

  const loadMore = async () => {
    if (gymId === null || state.nextCursor === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await orgService.getMembers(
        gymId,
        rosterQuery === '' ? { limit: 50, cursor: state.nextCursor } : { limit: 50, cursor: state.nextCursor, query: rosterQuery },
      );
      setState((prev) => ({
        ...prev,
        // Appended, never replaced: the cursor walk is keyset-ordered.
        items: [...prev.items, ...(res.data?.items ?? [])],
        nextCursor: res.data?.nextCursor ?? null,
      }));
    } catch (err) {
      // The rows already on screen are real and stay.
      setState((prev) => ({ ...prev, error: errorText(err, "We couldn't load any more.") }));
    } finally {
      setLoadingMore(false);
    }
  };

  // Overview's Last 7 days box opens the list showing who has a payment due, or the past
  // members who still owe, and Membership agreements who has one to sign (`?show=`), once.
  const knownShow = (show) => (show === PAYMENT_DUE_SHOW || show === PAST_PAYMENT_DUE_SHOW || show === AGREEMENT_NOT_SIGNED_SHOW || show === NO_CARD_SHOW || show === PAST_SHOW ? show : null);
  const [startShow, setStartShow] = useState(() => knownShow(searchParams.get('show')));
  const showing = searchParams.get('show');
  // A `?show=` that arrives while Members is already open (search, the bell) opens the list
  // again showing them: the list takes its filter only when it is first drawn.
  const [showSeen, setShowSeen] = useState(showing);
  const [showRound, setShowRound] = useState(0);
  if (showing !== showSeen) {
    setShowSeen(showing);
    if (knownShow(showing) !== null) {
      setStartShow(knownShow(showing));
      setShowRound((n) => n + 1);
    }
  }
  useEffect(() => {
    if (showing === null) return;
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        params.delete('show');
        return params;
      },
      { replace: true },
    );
  }, [showing, setSearchParams]);

  // A person's name on another person's page (Who pays, 18i) opens their page here
  // (`?person=`), once, on the list.
  const personParam = searchParams.get('person');
  const [startPerson, setStartPerson] = useState(null);
  /** A lead added as a member from Leads (Q1): their page opens with Add membership and the line they asked for picked,
   *  carried with the link, never in its address. */
  const location = useLocation();
  const [startAddMembership, setStartAddMembership] = useState(null);
  useEffect(() => {
    // Who may see the list is not known until the business has loaded: the link waits for it.
    if (personParam === null || !org) return undefined;
    const carried = canSeeList ? addMembershipFrom(location.state, personParam) : null;
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        params.delete('person');
        // A person's page opens on Your list alone: the In the app, Staff and Staff activity
        // tabs draw no list to open it over, so the address goes back to Your list.
        params.delete('view');
        return params;
      },
      { replace: true },
    );
    if (canSeeList && /^[0-9a-f-]{36}$/i.test(personParam)) {
      setStartAddMembership(carried);
      setStartPerson(personParam);
    }
    return undefined;
  }, [personParam, org, canSeeList, setSearchParams, location.state]);

  // Search's "View all in Members" (`?search=`) fills the list's box, and a staff member picked
  // in search (`?staff=`) opens their panel on the Staff tab, once each.
  const searchParam = searchParams.get('search');
  const staffParam = searchParams.get('staff');
  const [startSearch, setStartSearch] = useState(null);
  const [startStaff, setStartStaff] = useState(null);
  useEffect(() => {
    if ((searchParam === null && staffParam === null) || !org) return undefined;
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        params.delete('search');
        params.delete('staff');
        return params;
      },
      { replace: true },
    );
    if (searchParam !== null && canSeeList) setStartSearch(searchParam.slice(0, 120));
    if (staffParam !== null && managesStaff && /^[0-9a-f-]{36}$/i.test(staffParam)) setStartStaff(staffParam);
    return undefined;
  }, [searchParam, staffParam, org, canSeeList, managesStaff, setSearchParams]);

  // Overview's Start here list opens Import, Add or Invite staff here (`?open=`), once.
  const opening = searchParams.get('open');
  useEffect(() => {
    if (opening === null || !org) return undefined;
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        params.delete('open');
        return params;
      },
      { replace: true },
    );
    if ((opening === 'import' || opening === 'add') && canSeeList && !readOnly) setAction(opening);
    if (opening === 'invite' && view === 'staff' && managesStaff && !readOnly) setStaffInviteFor(org.id);
    return undefined;
  }, [opening, view, org, canSeeList, managesStaff, readOnly, setSearchParams]);

  if (orgLoading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your business…" newLook />
      </div>
    );
  }

  if (orgError !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={orgError} onRetry={reload} newLook />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find a business you own or work for at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your businesses
          </Link>
        </section>
      </div>
    );
  }

  const openMember = openUserId === null ? null : (state.items.find((m) => m.userId === openUserId) ?? null);

  // ── Ticking people on "In the app" (§18.5): staff who may remove people tick them; a
  // trainer and a read-only gym have no tick boxes. ──
  const canTick = canRemove && !readOnly;
  const rosterTicked = rosterSel.for === rosterQuery ? rosterSel.ids : NOBODY_TICKED;
  const clearRosterTicks = () => {
    setRosterSel({ for: rosterQuery, ids: NOBODY_TICKED });
    setRosterNote(null);
  };
  const tickRosterRow = (userId) => {
    const next = new Set(rosterTicked);
    if (next.has(userId)) next.delete(userId);
    else if (next.size >= MEMBER_REMOVE_TICKED_MAX) {
      setRosterNote(`You can select up to ${MEMBER_REMOVE_TICKED_MAX.toLocaleString('en')} people at a time.`);
      return;
    } else next.add(userId);
    setRosterSel({ for: rosterQuery, ids: next });
    setRosterNote(null);
  };
  const rosterShownIds = state.items.map((m) => m.userId).slice(0, MEMBER_REMOVE_TICKED_MAX);
  const rosterAllTicked = rosterShownIds.length > 0 && rosterShownIds.every((id) => rosterTicked.has(id));
  const tickRosterPage = () => {
    if (rosterAllTicked) clearRosterTicks();
    else {
      setRosterSel({ for: rosterQuery, ids: new Set(rosterShownIds) });
      setRosterNote(null);
    }
  };
  const rosterHead = rosterAllTicked ? 'on' : rosterTicked.size > 0 ? 'some' : 'off';
  const rosterRemoved = () => {
    setRosterSel({ for: rosterQuery, ids: NOBODY_TICKED });
    setListKey((n) => n + 1);
    reloadRoster();
  };
  const rosterSelected = `${rosterTicked.size.toLocaleString('en')} selected`;
  const rosterBar = (
    <>
      <button type="button" onClick={() => setRosterRemoveFor([...rosterTicked])} data-testid="roster-bar-remove" className="c-btn c-btn-danger c-btn-sm">
        <UserMinus aria-hidden="true" className="w-4 h-4" />
        Remove
      </button>
      <button type="button" onClick={clearRosterTicks} className="c-btn c-btn-sm c-btn-link">
        Clear
      </button>
    </>
  );
  // Somebody with a record of their own opens the same page as on "Your list" (Kd,
  // 2026-09-27: "those personal card should be same in both"); the rest open their panel.
  const openFromRoster = (m) => (canSeeList && m.recordId ? setOpenRecord(m.recordId) : setOpenUserId(m.userId));
  // Staff who cannot open the member list see only who has joined the app: every count and line here says so (33f-ii).
  const counted = memberCountLabel({ items: state.items, nextCursor: state.nextCursor }, org?.orgType);
  const countLabel = canSeeList ? counted : `${counted} in the app`;
  // §4.3's header meter, off the org row: null for a gym on no plan and a capless band, and for staff who cannot
  // manage the plan while there is room.
  const meter = seatMeter(org);
  const meterText = planSizeLine(org);
  const press = (what) => {
    showTab('list');
    setAction(what);
  };

  return (
    <div className="c-page">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1.5 min-w-0">
          <p className="c-eyebrow">People</p>
          <h1 className="c-h1">{membersPageName(viewerPrivileges(org), org?.orgType)}</h1>
          {/* The business's name is at the top of the menu; under the title, the plan's line. */}
          <p className="c-sub">
            {meterText !== null ? (
              <span data-testid="seat-meter" style={meter.pressure ? { color: 'var(--warn)' } : undefined}>
                {meterText}
              </span>
            ) : (
              org.name
            )}
          </p>
          {/* Nearly full: billing staff on a paying plan can make room from here. */}
          {meter?.pressure === true && canMakeRoomNow(org) ? (
            <button type="button" onClick={() => setChoosing(true)} className="c-btn c-btn-soft self-start mt-1">
              Change size
            </button>
          ) : null}
          {/* The note explains greyed controls, so only to somebody who has them. */}
          {readOnly && (canRemove || managesStaff) ? <p className="c-s14 c-t2">{readOnlyNote(org?.orgType)}</p> : null}
        </div>
        {canSeeList ? (
          <div className="grid grid-cols-2 gap-2 md:flex">
            <button type="button" onClick={() => press('import')} disabled={readOnly} className="c-btn c-btn-s c-btn-lg md:h-10 md:text-sm">
              <Upload aria-hidden="true" className="w-4 h-4" />
              Import
            </button>
            <button type="button" onClick={() => press('add')} disabled={readOnly} className="c-btn c-btn-p c-btn-lg md:h-10 md:text-sm">
              <UserPlus aria-hidden="true" className="w-4 h-4" />
              Add {words.person}
            </button>
          </div>
        ) : null}
      </header>
      {choosing ? <PlanChoiceDialog org={org} mode="size" onClose={() => setChoosing(false)} /> : null}

      {/* WAITING TO JOIN, above the tabs: people at the door must not be hidden behind the
          other tab. It reads its own endpoint, owns its own failure, and draws nothing while
          join codes are switched off (ROADMAP 3c). */}
      <ApplicationsQueue gymId={gymId} orgType={org?.orgType} readOnly={readOnly} onRosterChanged={reloadRoster} />

      {canSeeList ? (
        <div className="c-utabs" role="tablist">
          {[
            ['list', 'Your list'],
            ['app', 'In the app'],
            ...(managesStaff ? [['staff', 'Staff']] : []),
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key || (key === 'staff' && tab === 'activity')}
              onClick={() => showTab(key)}
              className={tab === key || (key === 'staff' && tab === 'activity') ? 'c-utab c-utab-on' : 'c-utab'}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === 'list' ? (
        <MemberListPanel
          key={`list-${String(showRound)}`}
          gymId={gymId}
          gym={org}
          words={words}
          readOnly={readOnly}
          refreshKey={listKey}
          sentMessagesTo={viewerPrivileges(org).includes('members.confirm') ? `/console/${orgSlug}/members/sent-messages` : null}
          action={action}
          onActionTaken={clearAction}
          startShow={startShow}
          onStartTaken={() => setStartShow(null)}
          startPerson={startPerson}
          startAddMembership={startAddMembership}
          onStartPersonTaken={() => {
            setStartPerson(null);
            setStartAddMembership(null);
          }}
          startSearch={startSearch}
          onStartSearchTaken={() => setStartSearch(null)}
          emptyExtra={
            <AlreadyInApp
              items={state.items}
              words={words}
              timeZone={org.timezone}
              onOpen={(m) => {
                showTab('app');
                openFromRoster(m);
              }}
            />
          }
          onRosterChanged={reloadRoster}
          canRemove={canRemove}
        />
      ) : null}

      {/* Keyed on the gym: the address is one route for every gym, and a row pressed under
          another gym would be sent to that gym's id. */}
      {tab === 'staff' && gymId !== null ? (
        <MembersStaffTab
          key={`staff-${gymId}`}
          gymId={gymId}
          gym={org}
          orgType={org.orgType}
          words={words}
          readOnly={readOnly}
          inviting={staffInviteFor === gymId}
          onInviting={(open) => setStaffInviteFor(open ? gymId : null)}
          onChanged={reloadRoster}
          onSeeActivity={(userId) => showTab('activity', { worker: userId })}
          onOpenActivity={() => showTab('activity', {})}
          onSeeHours={(userId) => navigate(`${placeTo(orgSlug, 'staffHours')}?person=${encodeURIComponent(userId)}&show=hours`)}
          handingOver={searchParams.get('handOver') === '1'}
          startOpen={startStaff}
          onStartOpenTaken={() => setStartStaff(null)}
        />
      ) : null}

      {/* Which worker did what and when (4d): the owner's, opened from the Staff tab. */}
      {tab === 'activity' && gymId !== null ? (
        <StaffActivity
          key={`activity-${gymId}`}
          gymId={gymId}
          timezone={org.timezone}
          clockFormat={org.clockFormat}
          filters={activityFilters}
          onFilters={(next) => showTab('activity', next)}
          onBack={() => showTab('staff')}
          onInviteStaff={() => {
            setStaffInviteFor(gymId);
            showTab('staff');
          }}
        />
      ) : null}

      {/* Search and, with people ticked, the bar stay at the top on a computer (as on the list). */}
      {tab === 'app' && !canSeeList ? (
        <div className="flex flex-col gap-1 min-w-0" data-testid="in-app-only">
          <h2 className="c-h2 m-0">{`${words.peopleCap} who use the app`}</h2>
          <p className="c-s14 c-t2 m-0">{`${words.peopleCap} who haven't joined the app aren't listed here.`}</p>
        </div>
      ) : null}
      {tab === 'app' ? (
        <div className="flex flex-col gap-3 c-sticky-tools">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <label className="c-search w-full md:max-w-[460px] md:flex-grow">
              <Search aria-hidden="true" className="w-[18px] h-[18px]" />
              <input
                type="search"
                aria-label={`Search the ${words.people} in the app by name`}
                maxLength={120}
                placeholder="Search by name"
                value={rosterTyped}
                onChange={(e) => setRosterTyped(e.target.value)}
                className="c-input"
              />
            </label>
            <span className="flex-grow" />
            {!state.loading && state.error === null ? <span className="c-s14 c-t2 c-num whitespace-nowrap">{countLabel}</span> : null}
          </div>
          {canTick && rosterTicked.size > 0 && state.items.length > 0 ? (
            <div className="hidden md:block c-card overflow-hidden">
              <div className="c-selbar c-selbar-top" data-testid="roster-sel-bar">
                <span className="c-s14 c-w6 c-t1 flex-grow">{rosterSelected}</span>
                {rosterBar}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'app' && state.loading ? <ConsoleLoading label={`Loading ${words.people}…`} newLook /> : null}

      {/* A failure always offers a way out: the fresh read settles whether a removal
          landed before the error did. */}
      {tab === 'app' && removeError !== null ? <ConsoleFailed message={removeError} onRetry={reloadRoster} newLook /> : null}

      {tab === 'app' && !state.loading && state.error !== null ? <ConsoleFailed message={state.error} onRetry={retry} newLook /> : null}

      {tab === 'app' && !state.loading && state.error === null && state.items.length === 0 && rosterQuery !== '' ? (
        <p className="c-s14 c-t2">No {words.people} in the app match your search.</p>
      ) : null}

      {tab === 'app' && !state.loading && state.error === null && state.items.length === 0 && rosterQuery === '' ? (
        <section className="c-card p-5 md:p-6">
          <EmptyPage
            page="members"
            words={canSeeList ? 'Nobody has joined yet.' : `No ${words.people} use the app yet.`}
            note={canSeeList ? `Invite ${words.people} from Your list. They appear here once they join.` : 'They appear here once they join the app.'}
          >
            {canSeeList ? (
              <button type="button" onClick={() => showTab('list')} className="c-btn c-btn-p">
                Open Your list
              </button>
            ) : null}
          </EmptyPage>
        </section>
      ) : null}

      {tab === 'app' && rosterNote !== null ? (
        <p className="c-s14 c-t1" role="status">
          {rosterNote}
        </p>
      ) : null}

      {tab === 'app' && state.items.length > 0 ? (
        <section className="c-card overflow-hidden">
          {canTick ? (
            <div className="hidden md:flex items-center pl-1 border-b" style={{ borderColor: 'var(--line)' }}>
              <Tick state={rosterHead} label={rosterAllTicked ? 'Clear the selection' : 'Select everyone shown'} onClick={tickRosterPage} />
              <span className="c-th py-2.5">Name</span>
            </div>
          ) : null}
          <ul>
            {state.items.map((m) => (
              <RosterRow
                key={m.userId}
                member={m}
                words={words}
                timeZone={org.timezone}
                onOpen={() => openFromRoster(m)}
                picked={canTick ? rosterTicked.has(m.userId) : null}
                onTick={() => tickRosterRow(m.userId)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'app' ? <ScrollJump raised={canTick && rosterTicked.size > 0} /> : null}

      {/* The bar on a phone, just above the tab bar (§18.5). */}
      {tab === 'app' && canTick && rosterTicked.size > 0 ? (
        <div className="c-selbar c-selbar-phone" data-testid="roster-sel-bar-phone">
          <Tick state={rosterHead} label={rosterAllTicked ? 'Clear the selection' : 'Select everyone shown'} onClick={tickRosterPage} />
          <span className="c-s14 c-w6 c-t1 flex-grow">{rosterSelected}</span>
          {rosterBar}
        </div>
      ) : null}

      {rosterRemoveFor !== null ? (
        <MemberListRemove
          door="app"
          gym={org}
          words={words}
          load={loadRosterRemove}
          press={pressRosterRemove}
          onSelectionChanged={NOTHING}
          onRemoved={rosterRemoved}
          onClose={() => setRosterRemoveFor(null)}
        />
      ) : null}

      {tab === 'app' && ptEnding !== null ? (
        <PtSessionsEndDialog
          name={ptEnding.member.displayName}
          ending={ptEnding.sessions}
          clockFormat={org?.clockFormat}
          from={ptEnding.alsoStaff ? 'both' : 'app'}
          moved={ptEnding.moved}
          busy={removingId === ptEnding.member.userId}
          onConfirm={() => void removeMember(ptEnding.member, { alsoStaff: ptEnding.alsoStaff }, ptEnding.sessions)}
          onClose={() => setPtEnding(null)}
        />
      ) : null}

      {tab === 'app' && openMember !== null ? (
        <RosterSheet
          key={openMember.userId}
          member={openMember}
          words={words}
          timeZone={org.timezone}
          seesList={canSeeList}
          canRemove={canRemove}
          managesStaff={managesStaff}
          viewer={{ isOwner: org.staffRole === 'owner' && org.coOwner !== true, userId: user?.id ?? null }}
          readOnly={readOnly}
          busy={removingId === openMember.userId}
          onClose={() => setOpenUserId(null)}
          onRemove={(options) => removeMember(openMember, options)}
          onPutOnList={() => putOnList(openMember)}
          onOpenRecord={(recordId) => {
            setOpenUserId(null);
            setOpenRecord(recordId);
          }}
          onOpenStaff={() => {
            setOpenUserId(null);
            showTab('staff');
          }}
        />
      ) : null}

      {tab === 'app' && openRecord !== null ? (
        <MemberListPerson
          key={openRecord}
          gymId={gymId}
          gym={org}
          entryId={openRecord}
          list={recordList}
          words={words}
          readOnly={readOnly}
          canRemove={canRemove}
          onClose={() => setOpenRecord(null)}
          onChanged={() => {
            reloadRoster();
            setListKey((k) => k + 1);
          }}
        />
      ) : null}

      {/* The server pages these without a total, so the line says how many are drawn and no more. */}
      {tab === 'app' && state.nextCursor !== null ? (
        <LoadMore shown={`Showing the first ${state.items.length.toLocaleString('en')}`} busy={loadingMore} onClick={loadMore} />
      ) : null}
    </div>
  );
}
