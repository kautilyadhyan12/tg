import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Copy,
  Loader2,
  Mail,
  Search,
  Smartphone,
  Trash2,
  UserMinus,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  MEMBER_INVITE_AGAIN_PER_PERSON,
  MEMBER_INVITE_AGAIN_PERSON_DAYS,
  memberInviteUnderAgeWords,
  MEMBER_LIST_QUERY_MAX_CHARS,
  memberListReviewWords,
} from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import DatePick from '../../components/console/DatePick';
import PickList from '../../components/console/PickList';
import TickLine from '../../components/console/TickLine';
import PtSessionsEnding from '../../components/console/PtSessionsEnding';
import { ptEndingAction, ptSessionsAsked } from './ptSessionsEndView';
import MemberMemberships from './MemberMemberships';
import MemberPurchases from './MemberPurchases';
import MemberPayer from './MemberPayer';
import MemberCard from './MemberCard';
import MemberNotes from './MemberNotes';
import { typeWithTax } from './heldMembershipsView';
import { leadMatchLine } from '@app/shared';
import { canRecordPayments } from './memberBillsView';
import { canManageMemberships } from './membershipTypesView';
import { canRemoveMembers, viewerPrivileges } from './consoleView';
import { PersonPlans } from './MealPlanGiving';
import { canManagePlans } from './mealPlansView';
import { canOpenPlace, placeFor } from './consolePlaces';
import { DELETE_WHAT_HAPPENS, SQUARE_OWNER_ONLY, deleteAppLinesOne, deleteSquareLineOne, deletedOneAppLine, deletedOneSquareLine } from './memberListDeleteView';
import { useCameBack } from './useCameBack';
import PlaceLink from '../../components/console/PlaceLink';
import MoreMenu from '../../components/console/MoreMenu';
import SentencePlace from '../../components/console/SentencePlace';
import PostalAddressBox from '../../components/console/PostalAddressBox';
import { ShareInvite } from './ShareInvite';
import { FIELD_LABELS, dayWords } from './memberListView';
import { signedInApp, waiverLineParts } from './waiverView';
import DeskWaiver from './DeskWaiver';
import { EmailText, PhoneText } from './ContactText';
import {
  DAY_FIELDS,
  HELD_ANSWERS,
  TEXT_FIELDS,
  WHO_FIELDS,
  WORD_FIELDS,
  appAnswers,
  contactWords,
  endsWords,
  entriesQueryString,
  EMPTY_FILTERS,
  formFrom,
  handEditedWords,
  inputFrom,
  gymToday,
  invitationView,
  inviteOutcomeWords,
  listNames,
  matchDetailWords,
  mayBeOnListWords,
  outcomeWords,
  pairWhyWords,
  personInviteAction,
  inviteAgeOf,
  pastWords,
  patchFrom,
  rowCells,
  compareRecords,
  mergePreview,
  underAgeWhen,
  noteDay,
  whenWords,
  inviteBlockedWords,
  initialsOf,
} from './memberListPeople';
import { personNextStep } from './personNextStepView';
import { usePageOver } from '../../components/console/pageOver';
import { isSigning } from '../../components/console/signing';
import { MiddleBox, Question, SidePanel } from '../../components/console/ConsoleBoxes';
import { useLeaveGuard } from './useLeaveGuard';
import { avatarClass } from './personTone';
import { say } from '../../utils/ownWords';

// One person on the gym's own list (ROADMAP 5b-i, 5b-v-c; spec Part 3 §18.7): everything
// kept about them, the one button their state calls for, and under More, Remove (One
// Remove, RULINGS 2026-09-27), Merge duplicate and (for a past member) Delete for good, as
// gym software keeps its rarer actions. "Add member" is the same panel with an empty form.
// A page of its own (spec Part 3 §17.11, V2a): drawn in the console's place for a page, beside
// the menu and under the bar across the top, over the page it was opened from, which stays as
// it was under it; its name above the head goes back, and so does the browser's Back. Under the
// name, one strip for the next step. Three columns where the page is wide enough, two below
// that, one on a phone.
//
// Every answer is shown only for the record it was asked about: the panel draws a
// person's details only when they belong to the record it has open, so a slow answer
// for somebody opened earlier can never stand under somebody else's name.

const TAG_TONES = { green: 'c-tag-good', orange: 'c-tag-warn', red: 'c-tag-bad', plain: 'c-tag-plain' };

/** The buttons, by what they are for (§17.2 rule 3): one orange a panel, pale orange for
 *  a second action, outlined for the rest, red for a step that takes something away. */
const MAIN = 'c-btn c-btn-p';
const SECOND = 'c-btn c-btn-soft';
const PLAIN = 'c-btn c-btn-s';
const DANGER = 'c-btn c-btn-danger';

const pad = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A past member whose Remove would end somebody's app: they still use it. */
const pastInApp = (p) => p.formerAt !== null && p.removeEndsApp === true;

function dayRanges() {
  const now = new Date();
  const today = localDay(now);
  const later = localDay(new Date(now.getFullYear() + 20, 11, 31));
  return {
    today,
    joinedOn: { min: '1950-01-01', max: today },
    endsOn: { min: '1970-01-01', max: later },
    dateOfBirth: { min: '1900-01-01', max: today },
  };
}

export function Tag({ view }) {
  if (view === null) return null;
  return <span className={`c-tag ${TAG_TONES[view.tone]} whitespace-nowrap`}>{view.tag}</span>;
}

/** `under`: the value under its label, with the box's whole width (an email address). */
function Fact({ label, value, edited, under = false }) {
  return (
    <div className={`grid gap-x-4 gap-y-0.5 py-2 grid-cols-1${under ? '' : ' sm:grid-cols-[150px_minmax(0,1fr)]'}`}>
      <dt className="c-s14 c-t2">{label}</dt>
      <dd className="c-s14 c-w5 c-t1 m-0 break-words min-w-0">
        {value}
        {edited ? <span className="block c-s14 c-t3 font-normal">Changed by hand</span> : null}
      </dd>
    </div>
  );
}

/** MAY ALREADY BE ON YOUR LIST (5b-iv-b; RULINGS 2026-09-30): Add member found records alike by
 *  name, phone or member number, and nobody was added or invited. Staff Open one to check (the
 *  details typed wait for them), or add anyway; the exact "already on your list" is untouched. */
function MaybeBox({ maybe, words, busy, readOnly, onOpen, onAnyway, onBack }) {
  return (
    <section className="c-callout flex-col" role="alert" data-testid="maybe-box">
      <div className="flex items-center gap-2">
        <AlertTriangle aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warn)' }} />
        <h3 className="c-s15 c-w6 c-t1 m-0">{mayBeOnListWords(maybe.input.fullName)}</h3>
      </div>
      {maybe.again ? (
        <p className="c-s14 c-w6 c-t1 m-0" data-testid="maybe-again">
          Somebody with these details was added since you looked. Check it before adding.
        </p>
      ) : null}
      <p className="c-s14 c-t2 m-0">Open one to check it isn&apos;t the same person. Nobody is added until you choose.</p>
      <ul className="flex flex-col gap-3 m-0 p-0 list-none">
        {maybe.people.map((m) => (
          <li key={m.entryId} className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="maybe-match">
            <span className="flex flex-col gap-0.5 flex-1 min-w-[200px]">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="c-s14 c-w6 c-t1">{m.fullName || 'No name'}</span>
                {m.past ? <span className="c-tag c-tag-plain">{`Past ${words.person}`}</span> : null}
              </span>
              <span className="c-s14 c-t2" style={{ overflowWrap: 'anywhere' }}>
                {matchDetailWords(m)}
              </span>
              <span className="c-s14 c-w6" style={{ color: 'var(--warn)' }}>
                {pairWhyWords(m)}
              </span>
            </span>
            <button type="button" onClick={() => onOpen(m.entryId)} disabled={busy} className="c-btn c-btn-s c-btn-sm">
              Open
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void onAnyway()} disabled={busy || readOnly} className={SECOND}>
          {maybe.input.invite === true ? <Mail aria-hidden="true" className="w-4 h-4" /> : <UserPlus aria-hidden="true" className="w-4 h-4" />}
          {maybe.input.invite === true ? 'Add and invite anyway' : 'Add anyway'}
        </button>
        <button type="button" onClick={onBack} className={PLAIN}>
          Back to the form
        </button>
      </div>
    </section>
  );
}

/** WHAT AN IMPORT FOUND WRONG ON THIS PERSON (5b-v-d-iv; RULINGS 2026-09-29), one line a
 *  field: what the file had, what to do, and It's correct for a value that is right. Edit
 *  fixes the rest; each line goes once its field is fixed. */
function ReviewBox({ lines, busy, readOnly, onCorrect }) {
  return (
    <section className="c-callout flex-col" data-testid="review-box">
      <div className="flex items-center gap-2">
        <span className="c-glow-dot" aria-hidden="true" />
        <h3 className="c-s15 c-w6 c-t1 m-0">Review needed</h3>
      </div>
      <p className="c-s14 c-t2 m-0">
        {lines.length === 1
          ? "Your import found something to check. Fix it with Edit, or press It's correct if it's right."
          : `Your import found ${String(lines.length)} things to check. Fix them with Edit, or press It's correct on any that's right.`}
      </p>
      <ul className="flex flex-col gap-3 m-0 p-0">
        {lines.map((line) => (
          <li key={`${line.problem}:${line.field}`} className="flex flex-wrap items-start gap-x-3 gap-y-2" data-testid="review-line">
            <span className="flex flex-col gap-0.5 flex-1 min-w-[200px]">
              <span className="c-s14 c-w6">{line.label}</span>
              <span className="c-s14 c-t2">{memberListReviewWords(line.problem, line.field)}</span>
            </span>
            <button type="button" onClick={() => onCorrect(line)} disabled={busy || readOnly} className="c-btn c-btn-s c-btn-sm">
              It&apos;s correct
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ADD_THEIR_MEMBERSHIP = 'Add their membership now.';

/** What last opened a person's page in the console: it has the focus again when the page closes. */
let keptOpener = null;

const STRIP_TONES = { bad: 'c-strip-bad', warn: 'c-strip-warn', good: 'c-strip-good', plain: 'c-strip-plain' };

/** The next step under the name (§17.11): what it is, and the page's own button for it. */
function NextStep({ step, onPress, setUpTo, disabled }) {
  return (
    <div className={`c-strip ${STRIP_TONES[step.tone]}`} data-testid="next-step">
      <div className="c-strip-words">
        <span className="c-s15 c-w6 c-strip-title">{step.title}</span>
        {step.detail !== null ? <span className="c-s14 c-strip-detail">{step.detail}</span> : null}
        {step.note !== null ? <span className="c-s14 c-t2">{step.note}</span> : null}
      </div>
      {step.button !== null ? (
        <button type="button" onClick={() => onPress(step.button.ask)} disabled={disabled} className="c-btn c-btn-p whitespace-nowrap">
          {step.button.label}
        </button>
      ) : step.setUp === true && setUpTo !== null ? (
        <PlaceLink to={setUpTo} className="c-btn c-btn-s whitespace-nowrap">
          Set up memberships
        </PlaceLink>
      ) : null}
    </div>
  );
}

function Section({ title, note, children }) {
  return (
    <section className="c-card px-4 py-3 md:px-5 md:py-4">
      <h3 className="c-h2 mb-1">
        {title}
        {note ? <span className="c-s14 c-t3 font-normal"> ({note})</span> : null}
      </h3>
      <dl className="m-0">{children}</dl>
    </section>
  );
}

/** The questions asked in the middle, over their page (V2b-iii; spec Part 3 §17.11, "Where a box opens"). */
const ASK_MODES = new Set(['invite', 'again', 'inviteAgain', 'share', 'notThem', 'takeOff', 'delete']);

/** The question a step asks before it acts: what happens, to whom, then its buttons. */
function Ask({ testId, question, children }) {
  return (
    <div className="c-inbox flex flex-col gap-3" data-testid={testId}>
      <p className="c-inbox-t c-s16 c-w6 c-t1 m-0">{question}</p>
      {children}
    </div>
  );
}

/** Merge duplicate: the two records as a table, one row a detail, each record a column that
 *  never moves (Kd at 5b-iv-a's click-through: Keep and Remove swapping sides was "really
 *  confusing"). Staff choose by pressing "Keep this one" at the top of a column; until then
 *  nothing is kept or removed. A row whose values differ is shaded, and the line above says
 *  how many differ, so staff can tell one person twice from two different people. Each value
 *  cell names its column and field for the tests. */
function CompareRecords({ first, second, fields, person, keepId, onChoose, disabled }) {
  const rows = compareRecords(first, second, fields, person);
  const differ = rows.filter((row) => row.differs).length;
  const head = (record, side) => {
    const kept = keepId === record.entryId;
    const gone = keepId !== null && !kept;
    return (
      <th key={side} className="text-left px-1.5 sm:px-2 py-2 align-top">
        <button
          type="button"
          role="radio"
          aria-checked={kept}
          data-testid={`keep-${side}`}
          onClick={() => onChoose(record.entryId)}
          disabled={disabled}
          className="flex items-center gap-1.5 c-s14 c-w7 text-left min-h-9"
          style={{ color: kept ? 'var(--good)' : gone ? 'var(--bad)' : 'var(--t1)' }}
        >
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-4 h-4 rounded-full flex-none"
            style={{ border: `2px solid ${kept ? 'var(--good)' : 'var(--t3)'}` }}
          >
            {kept ? <span className="w-2 h-2 rounded-full" style={{ background: 'var(--good)' }} /> : null}
          </span>
          {kept ? 'Keeping' : gone ? 'Removed' : 'Keep this one'}
        </button>
      </th>
    );
  };
  return (
    <div data-testid="merge-compare" className="flex flex-col gap-2">
      <p className="c-s14 c-t2 m-0">{differ === 0 ? 'Every detail is the same.' : `${String(differ)} of ${String(rows.length)} details differ.`}</p>
      <div className="rounded-[16px] overflow-hidden" style={{ background: 'var(--inner)' }} role="radiogroup" aria-label="Which one do you keep?">
        <table className="w-full" style={{ tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '28%' }} />
            <col style={{ width: '36%' }} />
            <col style={{ width: '36%' }} />
          </colgroup>
          <thead>
            <tr style={{ background: 'var(--raise)' }}>
              <th />
              {head(first, 'first')}
              {head(second, 'second')}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                data-differs={row.differs ? 'true' : 'false'}
                style={{ borderTop: '1px solid var(--line)', background: row.differs ? 'var(--warn-bg)' : 'transparent' }}
              >
                <th scope="row" className="text-left font-normal px-1.5 sm:px-2 py-2 align-top c-s14 c-t2">
                  {row.label}
                </th>
                {[
                  ['first', row.first],
                  ['second', row.second],
                ].map(([side, value]) => (
                  <td
                    key={side}
                    data-testid={`join-${side}-${row.key}`}
                    className="px-1.5 sm:px-2 py-2 align-top c-s14"
                    style={{ color: value === '—' ? 'var(--t3)' : 'var(--t1)', overflowWrap: 'break-word' }}
                  >
                    {/* An address may wrap at its @, never in the middle of a word. */}
                    {value.includes('@') ? (
                      <>
                        {value.slice(0, value.indexOf('@'))}
                        <wbr />
                        {value.slice(value.indexOf('@'))}
                      </>
                    ) : (
                      value
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** What the merge leaves, before Merge is pressed: the one record, each detail marked when it
 *  comes from the other profile, and what the removed record holds that is not kept, with why. */
function MergePreview({ keep, remove, fields, person }) {
  const { rows, lost, memberships } = mergePreview(keep, remove, fields, person);
  return (
    <section className="c-card p-3 flex flex-col gap-3" data-testid="merge-preview">
      <h3 className="c-s15 c-w6 c-t1 m-0">After the merge</h3>
      <dl className="grid gap-x-3 gap-y-1.5 m-0" style={{ gridTemplateColumns: 'minmax(0, 28%) minmax(0, 1fr)' }}>
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <dt className="c-s14 c-t2">{row.label}</dt>
            <dd className="c-s14 c-t1 m-0" style={{ overflowWrap: 'anywhere' }} data-testid={`after-${row.key}`}>
              {row.value}
              {row.fromOther ? (
                <span className="c-tag c-tag-plain ml-2" data-testid="from-other">
                  from the other profile
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {memberships ? (
        <p className="c-s14 c-t2 m-0" data-testid="merge-memberships">
          Their memberships stay as they are.
        </p>
      ) : null}
      {lost.length > 0 ? (
        <div className="flex flex-col gap-1.5" data-testid="merge-lost">
          <h4 className="c-s14 c-w6 m-0" style={{ color: 'var(--bad)' }}>
            Not kept from the profile removed
          </h4>
          <ul className="flex flex-col gap-1 m-0 p-0 list-none">
            {lost.map((item) => (
              <li key={item.key} className="c-s14 c-t2" style={{ overflowWrap: 'anywhere' }} data-testid={`lost-${item.key}`}>
                <span className="c-t1">{`${item.label}: ${item.value}`}</span>
                {` — ${item.why}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

// `canRemove` is the viewer's `members.remove`: without it nothing that ends somebody's app is
// offered (the server refuses it too), as the In the app sheet hides its Remove.
// `pair` ({ otherId, why }) opens the panel on a possible duplicate (5b-iv-a): the two records
// side by side at once, with Different people beside Merge.
/** Whether one of the record's people in the app has signed the gym's waiver: the state as
 *  a coloured label, so it is seen at a glance, then the day and the name they typed. */
const WAIVER_TAG = { good: 'c-tag-good', warn: 'c-tag-warn', plain: 'c-tag-plain' };

function WaiverLine({ member, desk, timeZone }) {
  // The day is the gym's own, as a note's is.
  const parts = waiverLineParts(member, (iso) => noteDay(iso, timeZone), desk);
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1.5 c-s14 c-t2" data-testid="waiver-line">
      <span className={`c-tag ${WAIVER_TAG[parts.tone]}`}>{parts.label}</span>
      {parts.rest === '' ? null : <span>{parts.rest}</span>}
    </span>
  );
}

/** While a note is typed and not saved, a link to another page, a search result and Sign out are asked about too. */
function LinksAsk({ onAsk }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useLeaveGuard(true, (to) => onAsk(typeof to === 'function' ? to : () => navigate(to)), pathname, true);
  return null;
}

/** `addType`: with `addMembership`, the line Add membership picks (a lead's ask, Q1), if the business still sells it.
 *  `startNote`: what was done before the page opened, said at its top. */
export default function MemberListPerson({
  gymId,
  gym,
  entryId,
  list,
  words,
  readOnly,
  canRemove = false,
  pair = null,
  addMembership = false,
  addType = null,
  startNote = null,
  payNow = null,
  refundNow = null,
  checkNow = null,
  onClose,
  onChanged,
}) {
  const titleId = useId();
  const formId = useId();
  const dialogRef = useRef(null);
  /** Edit's details as the panel opened with them: Close asks first once one has changed. */
  const [startedEdit, setStartedEdit] = useState(null);
  /** The panel's own close, which asks first while a change is not saved. */
  const panelClose = useRef(null);
  const fields = list?.fields ?? [];

  /** The record the panel has open; null while adding somebody new. */
  const [id, setId] = useState(entryId);
  /** Which record the panel has open at this moment, for answers that arrive late. */
  const wanted = useRef(entryId);
  /** The newest re-read of the page asked for after a membership changed. */
  const reread = useRef(0);
  const [entry, setEntry] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  /** Bumped when a Terminal payment asked to keep the card: Card on file reads again (18d-vi-c). */
  const [cardReads, setCardReads] = useState(0);
  /** Their memberships as the Memberships box last read them, for the strip under the name. */
  const [heldNow, setHeldNow] = useState(null);
  /** Counts what is saved on this page that their memberships' answer reads (a payer, their details): Memberships reads again. */
  const [heldReads, setHeldReads] = useState(0);
  /** A press of the strip's button, for the box it opens: Memberships' or the waiver's. */
  const [stripAsk, setStripAsk] = useState(null);
  /** The place under the strip where its Record payment opens. */
  const [paySlot, setPaySlot] = useState(null);
  const [waiverAsk, setWaiverAsk] = useState(0);
  /** The page to sign the waiver is up: the member may have the screen in their hands. */
  const [waiverOnScreen, setWaiverOnScreen] = useState(false);
  const [mode, setMode] = useState(entryId === null ? 'edit' : pair !== null ? 'join' : 'view');
  /** The person in the app a "Not this person" box is about. */
  const [notThem, setNotThem] = useState(null);
  const [form, setForm] = useState(() => formFrom(null, fields));
  /** Add member: the gym's next member number, filled in (5e-i); null until it is read. Left
   *  as it is, the number is the server's to give when the person is added, so two staff
   *  shown the same one are never given it twice. */
  const [offered, setOffered] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(startNote);
  /** "Member added. Add their membership now.": whom it is about, and its sentences, which go once they hold one. */
  const [addTheirs, setAddTheirs] = useState(null);
  /** A refusal: its sentence, and what can be done about it. */
  const [refusal, setRefusal] = useState(null);
  // The personal training sessions a Remove would cancel, once the server has named them
  // (17e-iv-a): `{ entryId, sessions, moved }`. Nobody is removed until its own button.
  const [ptEnding, setPtEnding] = useState(null);
  /** Add member's warning: the records alike, and exactly the details it was about. */
  const [maybe, setMaybe] = useState(null);
  /** The details typed for somebody new, kept while staff Open a record the warning named. */
  const [draft, setDraft] = useState(null);
  /** Add member's price list (17a-ii, 23a-ii): `undefined` until it is read and null where it
   *  cannot be read; else its types, none where the gym has set up nothing to sell. A gym that
   *  sells gives the membership on the person's page once they are added (Kd, 2026-11-04). */
  const [priceList, setPriceList] = useState(undefined);
  const [priceAsk, setPriceAsk] = useState(0);
  const giveTypes = Array.isArray(priceList) && priceList.length > 0 ? priceList : null;
  /** Add member finds the person in Leads (20e-ii-b-i): the lead with the email or phone typed,
   *  and whether staff ticked that a lead with another name is this person. */
  const [leadRead, setLeadRead] = useState(null);
  const [sameAs, setSameAs] = useState(null);
  /** The person Add member just added at a gym that sells: their page opens with Add membership open. */
  const [addNowFor, setAddNowFor] = useState(null);
  /** Where a refusal or the warning shows: at the top, above a form whose buttons are at its foot. */
  const alertRef = useRef(null);

  // A refusal or the warning is brought into view and given the focus, so staff who pressed a
  // button at the foot of a long form see it, and a screen reader starts there.
  useEffect(() => {
    const el = alertRef.current;
    if (el === null) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    el.scrollIntoView?.({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  }, [refusal, maybe]);
  const [deleted, setDeleted] = useState(null);
  /** Customers in the gym's Square now being deleted with the person just deleted (18d-iii-b-ii-b-ii-b-ii). */
  const [deletedSquare, setDeletedSquare] = useState(0);
  const [deletedApp, setDeletedApp] = useState(false);
  // Join: the search, the record picked, and which of the two is kept.
  const [joinQuery, setJoinQuery] = useState('');
  const [joinResults, setJoinResults] = useState(null);
  const [joinPick, setJoinPick] = useState(null);
  /** The record staff chose to keep; none until they choose. */
  const [keepId, setKeepId] = useState(null);
  /** The record being opened to compare, while its whole page is read. */
  const [picking, setPicking] = useState(pair?.otherId ?? null);

  const ranges = dayRanges();

  // Add member: the next member number, filled in where the box is still empty.
  useEffect(() => {
    if (id !== null) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getNextMemberNumber(gymId))
      .then(
        (res) => {
          const next = res.data.memberNumber;
          if (!live || next === null) return;
          setOffered(next);
          setForm((f) => (f.memberNumber === '' ? { ...f, memberNumber: next } : f));
        },
        () => {
          // The box stays empty, and the person is still given the next number when added.
        },
      );
    return () => {
      live = false;
    };
  }, [gymId, id]);

  // Add member: the lead with the email or phone being typed, asked once typing stops.
  const typedName = id === null ? (form.fullName ?? '').trim() : '';
  const typedEmail = id === null ? (form.email ?? '').trim() : '';
  const typedPhone = id === null ? (form.phone ?? '').trim() : '';
  // Shown only for the email and phone it was found by.
  const contact = id === null && (typedEmail !== '' || typedPhone !== '') ? `${typedEmail}\n${typedPhone}` : null;
  const leadFound = leadRead !== null && leadRead.contact === contact ? leadRead.lead : null;
  useEffect(() => {
    if (contact === null) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      const query = { fullName: typedName, ...(typedEmail === '' ? {} : { email: typedEmail }), ...(typedPhone === '' ? {} : { phone: typedPhone }) };
      Promise.resolve()
        .then(() => orgService.matchLead(gymId, query))
        .then(
          (res) => {
            if (live) setLeadRead({ contact, name: typedName, lead: res.data.lead });
          },
          () => {
            if (live) setLeadRead({ contact, name: typedName, lead: null });
          },
        );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [gymId, contact, typedName, typedEmail, typedPhone]);
  // A tick, or a Remove, is about the lead it was pressed for: another lead is asked afresh.
  const foundId = leadFound?.id ?? null;
  const leadSame = foundId !== null && sameAs === foundId;
  const setLeadSame = (yes) => setSameAs(yes ? foundId : null);
  /** The lead this person is: by the same name (as typed when it was asked: a name changed
   *  since waits for the next answer), or ticked by staff. */
  const leadJoins = leadFound !== null && ((leadFound.sameName && leadRead?.name === typedName) || leadSame);

  // The price list, for somebody being added: nothing is asked about a membership until it
  // is read. Where it cannot be read the person is added with the gym's own words, as a gym
  // with no price list adds them.
  const adding = id === null;
  const sells = giveTypes !== null;
  useEffect(() => {
    if (!adding) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getMembershipTypes(gymId))
      .then(
        (res) => {
          if (live) setPriceList(res.data.types.map((t) => ({ ...typeWithTax(t, res.data), taxIncluded: res.data.taxIncluded })));
        },
        () => {
          if (live) setPriceList((had) => had ?? null);
        },
      );
    return () => {
      live = false;
    };
  }, [gymId, adding, priceAsk]);
  // Somebody who set memberships up in another tab finds them here on coming back: a form
  // with nothing to pick from reads the price list again.
  useCameBack(adding && !sells, () => setPriceAsk((n) => n + 1));
  // In the console it is a page in the page's own place: the page under it is hidden while it is
  // open and comes back where it was left. Outside the console (a test drawing it alone) it
  // covers the window, as a box.
  const over = usePageOver();
  const slot = over?.slot ?? null;
  const inShell = slot !== null;
  const openOver = useRef(null);
  useEffect(() => {
    openOver.current = over?.open ?? null;
  });
  const closeNow = useRef(onClose);
  useEffect(() => {
    closeNow.current = onClose;
  });
  // A note typed and not saved: every way off the page asks first (33f-ii).
  const [noteTyped, setNoteTyped] = useState(false);
  /** What leaving does, while the question is open. */
  const [leaving, setLeaving] = useState(null);
  const leavePage = (go) => (noteTyped ? setLeaving({ go }) : go());
  const leaveNow = useRef({ typed: noteTyped, leave: leavePage });
  useEffect(() => {
    leaveNow.current = { typed: noteTyped, leave: leavePage };
  });
  const routed = useInRouterContext();
  // Add member is a panel from the right over the page it was pressed on; a person's page takes
  // the page's place. Where the page under it was scrolled to, for when it shows again.
  const overNow = inShell && id !== null;
  const scrolledAt = useRef(0);
  useEffect(() => {
    if (inShell) {
      // What opened it (a name on a list, a button) has the focus again once it closes; drawn twice by
      // React's checks, the second drawing finds the page itself focused, and keeps the first one's.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && active.closest('[data-testid="member-person"]') === null) keptOpener = active;
      const opener = keptOpener;
      // The browser's Back closes it, as it leaves a page: one step of the browser's own history,
      // at the same address, stands for it, holding where the page under it was scrolled to. A
      // person's page opened straight after another (or drawn twice by React's checks) takes over
      // the same step; closed any other way, the step is taken back, unless another person's
      // page has it by then or the console has moved on to another page.
      const mark = `person:${String(Math.random()).slice(2)}`;
      const state = window.history.state ?? {};
      const leftAt = typeof state.personPage === 'string' && typeof state.personScroll === 'number' ? state.personScroll : window.scrollY;
      const next = { ...state, personPage: mark, personScroll: leftAt };
      if (typeof state.personPage === 'string') window.history.replaceState(next, '');
      else window.history.pushState(next, '');
      scrolledAt.current = leftAt;
      let backed = false;
      const onBack = () => {
        if (window.history.state?.personPage === mark) return;
        // Something typed in Add member or Edit is not lost to Back: the step is put back and
        // the panel asks, as its X does.
        const panel = panelClose.current;
        const typing = panel !== null && panel.unsaved;
        // A member signing on this screen: the page stays under what they sign.
        if (typing || isSigning() || leaveNow.current.typed) {
          window.history.pushState({ ...(window.history.state ?? {}), personPage: mark, personScroll: leftAt }, '');
          if (typing) panel.close();
          else if (!isSigning()) leaveNow.current.leave(() => closeNow.current());
          return;
        }
        backed = true;
        closeNow.current();
      };
      window.addEventListener('popstate', onBack);
      return () => {
        window.removeEventListener('popstate', onBack);
        window.setTimeout(() => {
          const ours = window.history.state?.personPage === mark;
          if (ours) window.history.back();
          if (ours || backed) {
            window.scrollTo?.(0, leftAt);
            if (opener?.isConnected === true) opener.focus({ preventScroll: true });
          }
        }, 0);
      };
    }
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = before;
    };
  }, [inShell]);
  // After the step above, which reads what had the focus before the page took it.
  useEffect(() => {
    if (!overNow) return undefined;
    const shut = openOver.current?.(() => {
      // A member signing on this screen: the page stays under what they sign.
      if (isSigning()) return;
      // Something typed in Edit is asked about first.
      const panel = panelClose.current;
      const go = () => leaveNow.current.leave(() => closeNow.current());
      if (panel === null) go();
      else panel.leave(go);
    });
    window.scrollTo?.(0, 0);
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      shut?.();
      // Back to adding: the page under it shows again where it was left. Closed, the history
      // step's own clean-up puts it back.
      if (wanted.current === null) window.setTimeout(() => window.scrollTo?.(0, scrolledAt.current), 0);
    };
  }, [overNow]);

  const keepFocusInside = (e) => {
    if (e.key !== 'Tab') return;
    const root = dialogRef.current;
    if (root === null) return;
    const focusable = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])')];
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      e.preventDefault();
      last.focus();
    }
  };

  /** Open another record in this panel: nothing of the one before stays on screen. */
  const openRecord = (next) => {
    wanted.current = next;
    setId(next);
    setEntry(null);
    setLoadError(null);
    setMode('view');
    setNotice(null);
    setRefusal(null);
    setMaybe(null);
    setJoinPick(null);
    setJoinResults(null);
    setJoinQuery('');
    setKeepId(null);
  };

  /** Open a record the warning named; the details typed wait under "Back to adding". */
  const openMatch = (next) => {
    setDraft(form);
    openRecord(next);
  };

  /** Back to the new person, with every detail as it was typed: Add asks again. */
  const backToAdding = () => {
    const typed = draft;
    openRecord(null);
    setForm(typed);
    setMode('edit');
    setDraft(null);
  };

  useEffect(() => {
    if (id === null) return undefined;
    let live = true;
    const asked = id;
    Promise.resolve()
      .then(() => orgService.getMemberListEntry(gymId, asked))
      .then(
        (res) => {
          if (!live || wanted.current !== asked) return;
          const got = res.data.entry;
          if (got.entryId !== asked) {
            setLoadError("We couldn't open this person. Please try again.");
            return;
          }
          setEntry(got);
        },
        (err) => {
          if (!live || wanted.current !== asked) return;
          setLoadError(errorText(err, "We couldn't open this person."));
        },
      );
    return () => {
      live = false;
    };
  }, [gymId, id, attempt]);

  // A possible duplicate opens straight on the two records side by side: the other record is
  // read once, and a later record opened in this panel leaves it alone.
  const pairOtherId = pair?.otherId ?? null;
  useEffect(() => {
    if (pairOtherId === null) return undefined;
    let live = true;
    orgService.getMemberListEntry(gymId, pairOtherId).then(
      (res) => {
        if (!live || wanted.current !== entryId || res.data.entry.entryId !== pairOtherId) return;
        setJoinPick(res.data.entry);
        setPicking(null);
      },
      (err) => {
        if (!live || wanted.current !== entryId) return;
        setPicking(null);
        setRefusal({ message: errorText(err, "We couldn't open the other profile."), openId: null, ack: null });
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, entryId, pairOtherId]);

  // The join's search: every record, current and past, but this one.
  useEffect(() => {
    if (mode !== 'join' || joinPick !== null || id === null) return undefined;
    const q = joinQuery.trim();
    if (q === '') return undefined;
    let live = true;
    const timer = setTimeout(() => {
      orgService
        .getMemberListEntries(gymId, entriesQueryString({ ...EMPTY_FILTERS, records: 'all', query: q }))
        .then(
          (res) => {
            if (live) setJoinResults({ q, items: res.data.page.entries.filter((e) => e.entryId !== id) });
          },
          (err) => {
            if (live) setJoinResults({ q, error: errorText(err, "We couldn't search your list.") });
          },
        );
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [gymId, id, mode, joinQuery, joinPick]);

  /** The record on screen, only if it is the one the panel has open. */
  const shown = entry !== null && entry.entryId === id ? entry : null;

  /** A write's answer, applied only if the panel still has that record open. */
  const written = (asked, res) => {
    if (wanted.current !== asked) return;
    // Staff finished on a record the warning named: the new person's details go with it.
    if (asked !== null) setDraft(null);
    const next = res.data.entry;
    wanted.current = next.entryId;
    setId(next.entryId);
    setEntry(next);
    setMode('view');
    const invited = res.data.invite === undefined ? null : inviteOutcomeWords(res.data.invite.outcome, false);
    const joined = res.data.lead === undefined ? null : `${res.data.lead.fullName} was in Leads and is now marked Joined.`;
    setNotice([outcomeWords(res.data.outcome, words, res.data.app), joined, invited].filter((line) => line !== null).join(' '));
    setRefusal(null);
    setHeldReads((n) => n + 1);
    onChanged();
  };

  /** A membership changed in the box: the list behind reads again, and so does this page,
   *  whose Details and Edit leave out what the person's memberships answer. A read that
   *  fails leaves the page as it was. */
  const membershipsChanged = () => {
    onChanged();
    const asked = id;
    if (asked === null) return;
    // Only the newest read asked is drawn: two quick changes can answer out of order.
    const turn = ++reread.current;
    orgService.getMemberListEntry(gymId, asked).then(
      (res) => {
        if (reread.current === turn && wanted.current === asked && res.data.entry.entryId === asked) setEntry(res.data.entry);
      },
      () => {},
    );
  };

  const refused = (err, fallback, extra = {}) => {
    const code = errorCode(err);
    const other = err?.response?.data?.entryId;
    // A gym with no postal address cannot invite: said as the Invite page says it, with
    // the box to type it in for whoever may, and who can for anybody else (23d).
    const noAddress = code === 'no_postal_address';
    const canSetAddress = noAddress && canOpenPlace(viewerPrivileges(gym), 'postalAddress');
    setRefusal({
      message: noAddress ? inviteBlockedWords(code, words, canSetAddress) : errorText(err, fallback),
      canSetAddress,
      place: code === 'not_them_staff' ? 'staff' : null,
      openId: (code === 'already_on_list' || code === 'former_record' || code === 'member_number_taken') && typeof other === 'string' ? other : null,
      ack: code === 'leaves_list' ? extra.ack ?? null : null,
    });
  };

  const run = async (asked, work, fallback, extra) => {
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    try {
      const res = await work();
      written(asked, res);
    } catch (err) {
      if (wanted.current === asked) refused(err, fallback, extra);
    } finally {
      setBusy(false);
    }
  };

  /** Add member, and its warning: records alike stop the add until staff Open one or add
   *  anyway, which sends exactly the details warned about, never the form as it is by then,
   *  with the records shown; one alike since is shown again. */
  const addPerson = async (input) => {
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    setMaybe(null);
    try {
      const res = await orgService.addMemberListEntry(gymId, input);
      written(null, res);
      // At a gym that sells, the membership is given on their page, its form open already (Kd, 2026-11-04).
      if (res.data.outcome === 'added' && sells) {
        setAddNowFor(res.data.entry.entryId);
        setNotice((said) => `${said} ${ADD_THEIR_MEMBERSHIP}`);
        setAddTheirs({ entryId: res.data.entry.entryId, lines: [outcomeWords(res.data.outcome, words, res.data.app), ADD_THEIR_MEMBERSHIP] });
      }
      // The number shown was given to somebody else a moment before (5e-i): said where the
      // person added is, so a desk that wrote it down knows.
      const givenNumber = res.data.entry.memberNumber;
      // Only while the panel still has that person open: staff may have moved on meanwhile.
      const stillThere = wanted.current === res.data.entry.entryId;
      if (stillThere && res.data.outcome === 'added' && input.memberNumber === undefined && offered !== null && givenNumber !== null && givenNumber !== offered) {
        setNotice((said) => say`${said} Their member number is ${givenNumber}, as ${offered} was given to someone else a moment ago.`);
      }
    } catch (err) {
      if (wanted.current !== null) return;
      const people = err?.response?.data?.people;
      if (errorCode(err) === 'may_be_on_list' && Array.isArray(people) && people.length > 0) {
        const { acknowledgedDuplicates, ...typed } = input;
        setMaybe({ people, input: typed, again: acknowledgedDuplicates !== undefined });
      } else {
        refused(err, "We couldn't add this person.");
      }
    } finally {
      setBusy(false);
    }
  };

  /** Save the form. Adding, `invite` is "Add and invite": both happen, or neither. */
  const save = async (invite = false) => {
    if (shown === null) {
      // With a price list the membership is given on their page, and the list's own words for
      // it are not asked: a box the form does not show sends nothing.
      const answers = inputFrom(form, sells ? HELD_ANSWERS : []);
      // The number filled in, left as it is, is the server's to give (5e-i).
      if (offered !== null && answers.memberNumber === offered) delete answers.memberNumber;
      // The lead staff were shown as this person is marked Joined with them (20e-ii-b-i).
      const typed = leadJoins ? { ...answers, leadId: leadFound.id } : answers;
      await addPerson(invite ? { ...typed, invite: true } : typed);
      return;
    }
    const asked = shown.entryId;
    const patch = patchFrom(form, shown, fields, appAnswers(shown) ? HELD_ANSWERS : []);
    if (Object.keys(patch).length === 0) {
      setMode('view');
      setNotice(outcomeWords('unchanged', words));
      return;
    }
    await sendChange(asked, patch, false);
  };

  /** A change, and its confirm: "Go ahead anyway" sends exactly the change that was refused,
   *  never the form as it is by then; changing a box takes the confirm away. */
  const sendChange = (asked, patch, acknowledge) =>
    run(
      asked,
      () => orgService.changeMemberListEntry(gymId, asked, acknowledge ? { ...patch, acknowledgeLeavesList: true } : patch),
      "We couldn't save the change.",
      { ack: () => sendChange(asked, patch, true) },
    );

  /** Remove. With personal training booked the server removes nobody and names the
   *  sessions (17e-iv-a); the box shows them, and its button sends their `mark` back. */
  const takeOff = async () => {
    const asked = shown.entryId;
    const named = ptEnding !== null && ptEnding.entryId === asked ? ptEnding.sessions : null;
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    try {
      const res = await (named === null ? orgService.takeOffMemberListEntry(gymId, asked) : orgService.takeOffMemberListEntry(gymId, asked, named.mark));
      setPtEnding(null);
      written(asked, res);
    } catch (err) {
      if (wanted.current !== asked) return;
      const sessions = ptSessionsAsked(err);
      if (sessions !== null) setPtEnding({ entryId: asked, sessions, moved: named !== null });
      else refused(err, "We couldn't remove this person.");
    } finally {
      setBusy(false);
    }
  };

  /** "Not this person" (§18.4): somebody uses the app with this record's email who is not
   *  the person on it. Staff know it; the app never guesses it from names (RULINGS
   *  2026-09-28). That account comes out of the app, and the record stays. */
  const notThisPerson = (member) => {
    const asked = shown.entryId;
    return run(asked, () => orgService.notThem(gymId, asked, member.userId), "We couldn't take them out of the app. Please try again.");
  };

  /** Invite this person, or send their invitation again because they asked, each only
   *  from the question naming them (§18.6). The answer's invitation replaces the one on
   *  screen only if the panel still has them open. */
  const sendInvite = async (again) => {
    const asked = shown.entryId;
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    try {
      const res = again ? await orgService.resendMemberListInvite(gymId, asked) : await orgService.inviteMemberListEntry(gymId, asked);
      if (wanted.current !== asked) return;
      const { outcome, invitation } = res.data.invite;
      setEntry((e) => (e !== null && e.entryId === asked ? { ...e, invitation } : e));
      setMode('view');
      setNotice(inviteOutcomeWords(outcome, again));
      onChanged();
      // The App word is the server's (§18.4), so the person is read again for it; if
      // that read fails the invitation above still shows.
      try {
        const fresh = (await orgService.getMemberListEntry(gymId, asked)).data.entry;
        if (wanted.current === asked && fresh.entryId === asked) setEntry(fresh);
      } catch {
        // Kept as it is: the notice says what was done.
      }
    } catch (err) {
      if (wanted.current === asked) refused(err, again ? "We couldn't send the invitation again." : "We couldn't invite this person.");
    } finally {
      setBusy(false);
    }
  };

  /** It's correct: the problem leaves this page and the list's count, the value stays. */
  const markCorrect = async (line) => {
    const asked = shown.entryId;
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    try {
      const res = await orgService.reviewChecked(gymId, asked, { problem: line.problem, field: line.field });
      if (wanted.current !== asked) return;
      setEntry(res.data.entry);
      onChanged();
    } catch (err) {
      if (wanted.current === asked) refused(err, "We couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const putBack = () => {
    const asked = shown.entryId;
    return run(asked, () => orgService.restoreMemberListEntry(gymId, asked), "We couldn't put this person back.");
  };

  const deleteForGood = async () => {
    const asked = shown.entryId;
    const name = shown.fullName;
    setBusy(true);
    setNotice(null);
    setRefusal(null);
    try {
      const res = await orgService.deleteFormerMemberListEntry(gymId, asked);
      if (wanted.current !== asked) return;
      setDeletedSquare(res?.data?.squareDeleting ?? 0);
      setDeletedApp(res?.data?.appEnded === true);
      setDeleted(name || 'This person');
      setEntry(null);
      onChanged();
    } catch (err) {
      if (wanted.current === asked) refused(err, "We couldn't delete this person.");
    } finally {
      setBusy(false);
    }
  };

  /** The other record's whole page is read before the two are compared, so the
   *  comparison has every field, custom fields included. The answer is used only if the
   *  panel still has the same record open and it is the record picked. */
  const pickRecord = async (otherId) => {
    const asked = shown.entryId;
    setPicking(otherId);
    setRefusal(null);
    try {
      const res = await orgService.getMemberListEntry(gymId, otherId);
      if (wanted.current !== asked || res.data.entry.entryId !== otherId) return;
      setKeepId(null);
      setJoinPick(res.data.entry);
    } catch (err) {
      if (wanted.current === asked) refused(err, "We couldn't open that profile.");
    } finally {
      setPicking(null);
    }
  };

  const onPick = (e) => void pickRecord(e.currentTarget.dataset.entryId);

  /** The pair on screen is the one the panel was opened on: only then is Different people offered. */
  const onPair = pair !== null && shown !== null && shown.entryId === entryId && joinPick !== null && joinPick.entryId === pair.otherId;

  /** Different people: this pair is never listed again, and the panel closes on the pairs. */
  const differentPeople = async () => {
    const asked = shown.entryId;
    const ids = [asked, joinPick.entryId];
    setBusy(true);
    setRefusal(null);
    try {
      await orgService.markDifferentPeople(gymId, ids);
      if (wanted.current !== asked) return;
      onChanged();
      onClose();
    } catch (err) {
      if (wanted.current === asked) refused(err, "We couldn't save that they are different people.");
    } finally {
      setBusy(false);
    }
  };

  /** Join: the record staff chose to keep, and the other one removed — worked out once,
   *  here, from what is on screen; null until they choose. */
  const joinRoles = () => {
    if (joinPick === null || shown === null) return null;
    if (keepId === shown.entryId) return { keep: shown, remove: joinPick };
    if (keepId === joinPick.entryId) return { keep: joinPick, remove: shown };
    return null;
  };

  const join = async () => {
    const roles = joinRoles();
    if (roles === null) return;
    await sendMerge(shown.entryId, roles.remove.entryId, roles.keep.entryId, false);
  };

  /** A merge, and its confirm: "Go ahead anyway" sends exactly the merge that was refused,
   *  the same record removed and the same kept; another choice, Back or another pick takes it away. */
  const sendMerge = (asked, removeId, keepId, acknowledge) =>
    run(
      asked,
      () => orgService.mergeMemberListEntries(gymId, removeId, keepId, acknowledge),
      "We couldn't merge the two profiles.",
      { ack: () => sendMerge(asked, removeId, keepId, true) },
    );

  /** Merge duplicate starts with this person's name already searched, so a second record
   *  under the same name shows at once. */
  const startJoin = () => {
    setJoinQuery(shown?.fullName ?? '');
    setJoinPick(null);
    setKeepId(null);
    setNotice(null);
    setRefusal(null);
    setMode('join');
  };

  const startEdit = () => {
    setStartedEdit(JSON.stringify(formFrom(shown, fields)));
    setForm(formFrom(shown, fields));
    setNotice(null);
    setRefusal(null);
    setMode('edit');
  };

  // A box changed after a refusal takes its confirm away: the confirm was for the change
  // as it stood, and Save sends the form as it is now.
  const setField = (key, value) => {
    setRefusal(null);
    setMaybe(null);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setExtra = (key, value) => {
    setRefusal(null);
    setMaybe(null);
    setForm((f) => ({ ...f, extra: { ...f.extra, [key]: value } }));
  };
  /** Leave a step (Back, Swap, Cancel): a refusal about what was on screen goes with it. */
  const backTo = (next) => {
    setRefusal(null);
    setMode(next);
  };
  /** Open a question: a notice about an earlier step goes, so only the question shows. */
  const ask = (next) => {
    setNotice(null);
    setPtEnding(null);
    backTo(next);
  };

  const title = deleted !== null ? 'Deleted' : id === null ? `Add ${words.person}` : shown?.fullName || (shown ? 'No name' : '');

  // ── What the panel draws ──

  const textBox = (f) => {
    // Add member fills in the next member number (5e-i), and says so under the box; emptied,
    // the box says the person is still given one, as the app numbers everybody.
    const numberBox = id === null && f.key === 'memberNumber';
    const hint = !numberBox
      ? null
      : offered !== null && form.memberNumber === offered
        ? say('Your next member number. You can type a different one.')
        : offered !== null && form.memberNumber.trim() === ''
          ? say('Left empty, they are given your next member number.')
          : null;
    const filled = hint !== null;
    const hintId = `${titleId}-${f.key}-hint`;
    // The hint is outside the label, so the box's name stays "Member number"; the box is
    // wrapped the same way with or without it, so typing in it never moves the focus.
    return (
      <div key={f.key} className="c-field">
        <label className="c-field">
          <span className="c-label">{f.label}</span>
          <input
            type={f.type}
            autoComplete={f.autoComplete}
            value={form[f.key]}
            onChange={(e) => setField(f.key, e.target.value)}
            aria-describedby={filled ? hintId : undefined}
            className="c-input"
          />
        </label>
        {filled ? (
          <span id={hintId} className="c-hint">
            {hint}
          </span>
        ) : null}
      </div>
    );
  };

  const wordBox = (f) => {
    const listId = `${titleId}-${f.key}`;
    const known = (list?.[f.from] ?? []).map((w) => w.label).filter((w) => w !== '');
    // The box takes any word; the suggestions are the gym's own, so a word is not
    // spelled two ways. The hint says so, since a browser draws it like a dropdown.
    return (
      <div key={f.key} className="c-field">
        <label className="c-field">
          <span className="c-label">{f.label}</span>
          <input
            type="text"
            list={known.length > 0 ? listId : undefined}
            aria-describedby={known.length > 0 ? `${listId}-hint` : undefined}
            value={form[f.key]}
            onChange={(e) => setField(f.key, e.target.value)}
            className="c-input"
          />
        </label>
        {known.length > 0 ? (
          <>
            <span id={`${listId}-hint`} className="c-hint">
              Pick one of your words, or type a new one.
            </span>
            <datalist id={listId}>
              {known.map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </>
        ) : null}
      </div>
    );
  };

  const dayBox = (f) => (
    <div key={f.key} className="c-field">
      <span className="c-label">{f.label}</span>
      <DatePick
        label={f.label}
        value={form[f.key]}
        min={ranges[f.key].min}
        max={ranges[f.key].max}
        today={ranges.today}
        yearSelect
        onChange={(day) => setField(f.key, day)}
        onClear={() => setField(f.key, '')}
        emptyText="Not set"
      />
      {f.key === 'endsOn' && form.endsOn !== '' ? (
        <PickList
          label="Ends or renews"
          options={[
            { value: 'ends', label: 'Membership ends on this date' },
            { value: 'renews', label: 'Membership renews on this date' },
          ]}
          value={form.endsOnKind}
          onChange={(kind) => setField('endsOnKind', kind)}
        />
      ) : null}
    </div>
  );

  /** The gym's own words for a membership, typed: status, membership, payment and the date. */
  const typedWords = () => (
    <>
      {WORD_FIELDS.map(wordBox)}
      {DAY_FIELDS.filter((f) => f.key === 'endsOn').map(dayBox)}
    </>
  );

  /** Add member (20e-ii-b-i): the person typed is in Leads. With the same name they are marked
   *  Joined when added; with another name, only once staff tick that it is them. */
  const leadPart = () => {
    if (id !== null || leadFound === null) return null;
    return (
      <div className="rounded-[12px] p-3 flex items-start gap-3" style={{ background: 'var(--warn-bg)' }} data-testid="lead-found">
        <UserCheck aria-hidden="true" className="w-5 h-5 shrink-0" style={{ color: 'var(--warn)' }} />
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <p className="c-s14 c-w6 c-t1 m-0">{leadMatchLine(leadFound, say('member'))}</p>
          {!leadFound.sameName ? (
            <TickLine checked={leadSame} onChange={setLeadSame}>{`This is ${leadFound.fullName}: mark them Joined in Leads`}</TickLine>
          ) : null}
        </div>
      </div>
    );
  };

  /** What the form asks about a membership (23a-ii). ONE answer, never two: with a price
   *  list the membership is picked from it; a person the app answers for has theirs under
   *  Memberships; only otherwise are the gym's own words typed. */
  const membershipPart = () => {
    if (id !== null) {
      if (!appAnswers(shown)) return WORD_FIELDS.map(wordBox);
      return (
        <div className="c-card p-3 flex flex-col gap-2 items-start" data-testid="edit-held-note">
          <p className="c-s14 c-t2 m-0">
            {`${shown?.fullName || 'This person'}'s status, payment and dates come from their memberships. Change them under Memberships.`}
          </p>
          {/* It leaves the panel as Cancel does: asking first while a change is not saved. */}
          <button type="button" onClick={() => (panelClose.current === null ? backTo('view') : panelClose.current.close())} className="c-btn c-btn-s c-btn-sm">
            Go to Memberships
          </button>
        </div>
      );
    }
    if (priceList === undefined) {
      return (
        <p className="c-hint m-0" role="status">
          Checking the memberships you sell…
        </p>
      );
    }
    // A gym that sells gives the membership on the person's page once they are added (Kd, 2026-11-04);
    // words typed before the price list arrived are not sent, and the form says so.
    if (giveTypes !== null) {
      return HELD_ANSWERS.some((key) => (form[key] ?? '').trim() !== '') ? (
        <p className="c-hint m-0" data-testid="typed-not-saved">
          You add their membership on their page once they are added. The status and payment you typed won&apos;t be saved.
        </p>
      ) : null;
    }
    const mayManage = canManageMemberships(viewerPrivileges(gym));
    return (
      <>
        {priceList !== null ? (
          <div className="c-card p-3 flex flex-col gap-2 items-start" data-testid="set-up-memberships">
            <p className="c-s14 c-t2 m-0">
              {mayManage
                ? `You haven't set up the memberships you sell yet. Once you have, you add one on each ${words.person}'s page. Until then, type this ${words.person}'s status and payment yourself.`
                : `Your ${words.it ?? 'gym'} hasn't set up the memberships it sells yet. Until the owner does, type this ${words.person}'s status and payment yourself.`}
            </p>
            {/* It leaves this form, so it asks first once something has been typed. */}
            <PlaceLink
              to={placeFor(gym?.slug, viewerPrivileges(gym), 'memberships')}
              guard={JSON.stringify(form) !== JSON.stringify({ ...formFrom(null, fields), memberNumber: offered ?? '' })}
              className="c-btn c-btn-s c-btn-sm"
            >
              Set up memberships
            </PlaceLink>
          </div>
        ) : null}
        {typedWords()}
      </>
    );
  };

  // Add member asks who the person is, then their membership, then the rest (23a-ii). Edit
  // keeps the order it had, less the boxes a person's memberships answer.
  const texts = TEXT_FIELDS.map((f) => ({ ...f, label: say(f.label) }));
  const who = id === null ? texts.filter((f) => WHO_FIELDS.includes(f.key)) : texts;
  const rest = id === null ? texts.filter((f) => !WHO_FIELDS.includes(f.key)) : [];
  const days = id === null || appAnswers(shown) ? DAY_FIELDS.filter((f) => f.key !== 'endsOn') : DAY_FIELDS;

  const renderForm = () => (
    <form
      id={formId}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {who.map(textBox)}
      <p className="c-hint -mt-2 m-0">An email address or a phone number is needed to tell people apart.</p>
      {leadPart()}
      {membershipPart()}
      {rest.map(textBox)}
      {days.map(dayBox)}
      {fields.map((f) => (
        <label key={f.key} className="c-field">
          <span className="c-label">{f.label}</span>
          <input type="text" value={form.extra[f.key] ?? ''} onChange={(e) => setExtra(f.key, e.target.value)} className="c-input" />
        </label>
      ))}
    </form>
  );

  /** Add member and Edit: a panel from the right, its buttons at its foot (§17.11). The page
   *  it was opened from stays behind it. */
  const renderPanel = () => {
    const adding = id === null;
    const unsaved = adding
      ? JSON.stringify(form) !== JSON.stringify({ ...formFrom(null, fields), memberNumber: offered ?? '' })
      : startedEdit !== null && JSON.stringify(form) !== startedEdit;
    const nameNow = shown?.fullName || 'No name';
    return (
      <SidePanel
        title={adding ? `Add ${words.person}` : `Edit ${nameNow}`}
        sub={adding ? `Nobody is added until you press Add ${words.person}.` : 'Nothing changes until you press Save.'}
        onClose={adding ? onClose : () => backTo('view')}
        unsaved={unsaved}
        formId={formId}
        saveLabel={adding ? `Add ${words.person}` : 'Save'}
        saveDisabled={readOnly}
        busy={busy}
        cancelLabel="Cancel"
        testId="person-form-panel"
        closeRef={panelClose}
        foot={
          adding ? (
            <button type="button" onClick={() => void save(true)} disabled={busy || readOnly} className="c-btn c-btn-s c-btn-lg">
              <Mail aria-hidden="true" className="w-4 h-4" />
              Add and invite
            </button>
          ) : null
        }
      >
        {renderAlerts()}
        {renderForm()}
      </SidePanel>
    );
  };

  /** The buttons a person's state calls for (§18.7) beside the name: its main one first, then Edit, then
   *  More. The strip under the name holds the page's one orange button (§17.11), so these are plain; a past
   *  member's Put back on your list is orange while the strip has no button. */
  const renderButtons = (p, action, quiet) => {
    if (p.formerAt !== null) {
      return (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void putBack()} disabled={busy || readOnly} className={quiet ? PLAIN : MAIN}>
            <UserPlus aria-hidden="true" className="w-4 h-4" />
            Put back on your list
          </button>
          <button type="button" onClick={() => ask('delete')} disabled={busy || readOnly} className={DANGER} data-testid="delete-press">
            <Trash2 aria-hidden="true" className="w-4 h-4" />
            Delete permanently
          </button>
          <MoreMenu
            disabled={busy || readOnly}
            items={[
              { label: 'Edit', onPick: startEdit },
              { label: 'Merge duplicate', hint: 'When this person is on your list twice', icon: ArrowLeftRight, onPick: startJoin },
            ]}
          />
        </div>
      );
    }
    const main =
      action === 'invite'
        ? { label: 'Invite to app', onPick: () => ask('invite') }
        : action === 'again'
          ? { label: 'Send again', onPick: () => ask('again') }
          : action === 'invite_again'
            ? { label: 'Invite again', onPick: () => ask('inviteAgain') }
            : null;
    return (
      <div className="flex flex-wrap gap-2">
        {main !== null ? (
          <button type="button" onClick={main.onPick} disabled={busy || readOnly} className="c-btn c-btn-soft whitespace-nowrap">
            <Mail aria-hidden="true" className="w-4 h-4" />
            {main.label}
          </button>
        ) : null}
        <button type="button" onClick={startEdit} disabled={busy || readOnly} className={PLAIN}>
          Edit
        </button>
        <MoreMenu
          disabled={busy || readOnly}
          items={[
            ...(p.invitation?.state === 'pending' && action !== 'under_age'
              ? [{ label: 'Share the invitation', hint: 'Its words and link, to send yourself', icon: Copy, onPick: () => ask('share') }]
              : []),
            ...(canRemove || !p.removeEndsApp
              ? [{ label: 'Remove', hint: `When they have left your ${words.it ?? 'gym'}`, icon: UserMinus, danger: true, onPick: () => ask('takeOff') }]
              : []),
            { label: 'Merge duplicate', hint: 'When this person is on your list twice', icon: ArrowLeftRight, onPick: startJoin },
          ]}
        />
      </div>
    );
  };

  const renderDetails = (p) => {
    // A birthday is the gym's day, as the server decides it.
    const today = gymToday(gym?.timezone);
    const inviteAge = inviteAgeOf(gym);
    const action = personInviteAction(p, today, inviteAge);
    const edited = new Set(p.handEdited);
    const contact = [
      ['email', p.email === null ? null : <EmailText email={p.email} />],
      ['phone', p.phone === null ? null : <PhoneText phone={p.phone} />],
      ['memberNumber', p.memberNumber],
    ].filter(([, v]) => v !== null);
    // Where the app answers for them, the Memberships box says their status, membership,
    // dates and payment, and the gym's own words for those are not said beside it (23a-ii).
    const answered = appAnswers(p) ? HELD_ANSWERS : [];
    const membership = [
      ['status', p.status],
      ['membershipType', p.membershipType],
      ['joinedOn', p.joinedOn === null ? null : dayWords(p.joinedOn)],
      ['endsOn', endsWords(p)],
      ['paymentStatus', p.paymentStatus],
      ['dateOfBirth', p.dateOfBirth === null ? null : dayWords(p.dateOfBirth)],
    ].filter(([k, v]) => v !== null && v !== '' && !answered.includes(k));
    // With nothing in use the box folds what is over away, so it is given the row's own
    // words for the one that finished last: the page says "Cancelled" where the list does.
    const lastOver = appAnswers(p) && (p.held.status === 'cancelled' || p.held.status === 'ended') ? rowCells(p, today) : null;
    const nothingNow = lastOver === null ? null : [lastOver.membership, lastOver.ends ?? lastOver.status].filter((w) => w !== null && w !== '').join(' · ');
    const extra = p.extra.filter((x) => x.value !== '');
    // Nor is a note that one of those words was changed by hand: picking a membership in
    // Add member writes the type's name as the list's Membership word.
    const byHand = handEditedWords({ ...p, handEdited: p.handEdited.filter((k) => !answered.includes(k)) }, fields, { ...FIELD_LABELS, memberNumber: say(FIELD_LABELS.memberNumber) });
    return (
      <div className="flex flex-col gap-4">
        {action === 'under_age' ? (
          <div className="flex flex-col gap-1">
            <p className="c-s14 c-t2 m-0" data-testid="under-age-note">
              {say(memberInviteUnderAgeWords(inviteAge))}
            </p>
            <p className="c-s14 c-t1 m-0" data-testid="under-age-when">
              {underAgeWhen(p.dateOfBirth, inviteAge)}
            </p>
          </div>
        ) : null}
        {pastInApp(p) ? (
          // A past member still in the app (§18.7, `MemberPast`): the amber line and its
          // Remove from app, as from "In the app" (Kd, 2026-09-27: one card in both places).
          <div className="c-callout items-center flex-wrap" data-testid="past-in-app">
            <AlertTriangle aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warn)' }} />
            <span className="c-s14 flex-1 min-w-[180px]">{invitationView(p, gymToday(gym?.timezone), gym?.timezone).detail ?? `${p.fullName || 'They'} is still in the app through your ${words.it ?? 'gym'}.`}</span>
            {canRemove ? (
              <button type="button" onClick={() => ask('takeOff')} disabled={busy || readOnly} className="c-btn c-btn-d c-btn-sm">
                Remove from app
              </button>
            ) : null}
          </div>
        ) : null}
        {(p.review ?? []).length > 0 ? <ReviewBox lines={p.review} busy={busy} readOnly={readOnly} onCorrect={(line) => void markCorrect(line)} /> : null}
        <div className="c-person-cols" data-testid="person-columns">
        {/* Who they are. */}
        <div className="c-person-col c-person-who" data-testid="person-who">
        <Section title="Contact details">
          {contact.length === 0 ? <Fact label="Email or phone" value="None" /> : null}
          {contact.map(([k, v]) => (
            <Fact key={k} label={say(FIELD_LABELS[k])} value={v} edited={edited.has(k)} under />
          ))}
        </Section>
        <MemberNotes key={`notes-${p.entryId}`} gymId={gymId} entryId={p.entryId} name={p.fullName} readOnly={readOnly} timeZone={gym?.timezone ?? null} onTyping={setNoteTyped} />
        {membership.length > 0 ? (
          // What the gym's own list says about them, in its words; the box above is what
          // they hold from the price list (17a-ii).
          <Section title="Details">
            {membership.map(([k, v]) => (
              <Fact key={k} label={say(FIELD_LABELS[k])} value={v} edited={edited.has(k)} />
            ))}
          </Section>
        ) : null}
        {extra.length > 0 ? (
          <Section title="Custom fields" note="extra columns from your file">
            {extra.map((x) => (
              <Fact key={x.key} label={x.label} value={x.value} edited={edited.has(`extra:${x.key}`)} />
            ))}
          </Section>
        ) : null}
        {p.members.length > 0 ? (
          <section className="c-card px-4 py-3 md:px-5 md:py-4">
            <h3 className="c-h2 mb-1">App</h3>
            {/* Who uses the app with this record's email, under the name they gave the app.
                The email is the link; names are never compared (RULINGS 2026-09-28). Someone
                on an email a family shares, whom the list can't place, gets no "Not …?": the
                address is right, and the line above says what to do. */}
            {p.members.map((m) => (
              <div key={m.userId} className="py-2 flex gap-3 items-start" data-testid="in-app-person">
                <Smartphone aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--good)' }} />
                <div className="c-s14 c-t2 flex-1 min-w-0">
                  <span className="c-t1 c-w5">{m.displayName}</span> · In the app since {whenWords(m.joinedAt, gym?.timezone)}
                  <span className="block c-s14 c-t3">
                    {m.visits === 1 ? '1 visit' : `${String(m.visits)} visits`}
                    {m.lastVisitOn !== null ? ` · last ${dayWords(m.lastVisitOn)}` : ''}
                  </span>
                  {/* The gym's waiver (3e-i): whether this person in the app has signed the
                      words the gym asks for today, and the name they typed. */}
                  {p.waiverInUse ? (
                    <WaiverLine member={m} desk={p.waiverDesk ?? null} timeZone={gym?.timezone ?? null} />
                  ) : null}
                </div>
                {canRemove && p.formerAt === null && !m.sharedEmail ? (
                  <button
                    type="button"
                    onClick={() => {
                      setNotThem(m);
                      ask('notThem');
                    }}
                    disabled={busy || readOnly}
                    className="c-btn c-btn-link c-btn-sm whitespace-nowrap self-center"
                  >
                    Not {p.fullName || 'this person'}?
                  </button>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}
        {waiverOnScreen || (p.waiverInUse && p.formerAt === null && !signedInApp(p)) ? (
          // Nobody whose record this is has signed in the app: signed at the desk, or the
          // button to sign there now (3e-ii). Kept while the page to sign is up, whatever is read meanwhile.
          <DeskWaiver
            key={`desk-waiver-${p.entryId}`}
            gymId={gymId}
            entry={p}
            readOnly={readOnly}
            when={(iso) => noteDay(iso, gym?.timezone ?? null)}
            onSigned={(signed) => {
              setEntry((e) => (e !== null && e.entryId === p.entryId ? { ...e, waiverDesk: signed } : e));
              onChanged();
            }}
            ask={waiverAsk}
            onScreen={setWaiverOnScreen}
          />
        ) : null}
        {byHand.length > 0 ? (
          <p className="c-s14 c-t3 m-0">
            Changed by hand: {byHand.join(', ')}. An import asks before it writes over these.
          </p>
        ) : null}
        </div>
        {/* What they have. */}
        <div className="c-person-col c-person-have" data-testid="person-have">
        <MemberMemberships
          key={p.entryId}
          gymId={gymId}
          gym={gym}
          entryId={p.entryId}
          name={p.fullName || 'this person'}
          readOnly={readOnly}
          clockFormat={gym?.clockFormat}
          onChanged={membershipsChanged}
          nothingNow={nothingNow}
          managesTypes={canManageMemberships(viewerPrivileges(gym))}
          membershipsTo={placeFor(gym?.slug, viewerPrivileges(gym), 'memberships')}
          addNow={addMembership || (addNowFor !== null && addNowFor === p.entryId)}
          addType={addMembership ? addType : null}
          payNow={payNow}
          refundNow={refundNow}
          checkNow={checkNow}
          hasEmail={typeof p.email === 'string' && p.email !== ''}
          onCardAsked={() => setCardReads((n) => n + 1)}
          onHeld={setHeldNow}
          stripAsk={stripAsk}
          paySlot={paySlot}
          readAgain={heldReads}
        />
        <MemberPurchases key={`purchases-${p.entryId}`} gymId={gymId} gym={gym} entryId={p.entryId} name={p.fullName} past={p.formerAt !== null} />
        </div>
        {/* Who pays, and their card. */}
        <div className="c-person-col c-person-pays" data-testid="person-pays">
        <MemberPayer
          key={`payer-${p.entryId}`}
          gymId={gymId}
          gym={gym}
          entryId={p.entryId}
          name={p.fullName}
          readOnly={readOnly}
          onChanged={() => {
            setHeldReads((n) => n + 1);
            onChanged();
          }}
        />
        {/* The card on file is for staff holding the payments tick alone (18d-ii). */}
        {canRecordPayments(viewerPrivileges(gym)) ? (
          <MemberCard key={`card-${p.entryId}-${cardReads}`} gymId={gymId} gym={gym} entryId={p.entryId} name={p.fullName} readOnly={readOnly} />
        ) : null}
        {/* The meal plan and run plan they get, for staff who give the gym's plans (24a-ii, 24c). */}
        {canManagePlans(viewerPrivileges(gym)) && p.formerAt === null ? (
          <PersonPlans key={`plans-${p.entryId}`} gymId={gymId} gymSlug={gym?.slug ?? ''} entryId={p.entryId} words={words} readOnly={readOnly} />
        ) : null}
        </div>
        </div>
      </div>
    );
  };

  const cancel = (label = 'Cancel') => (
    <button type="button" onClick={() => backTo('view')} disabled={busy} className={PLAIN} data-autofocus>
      {label}
    </button>
  );

  const renderConfirm = (p) => {
    const name = p.fullName || 'this person';
    if (mode === 'invite') {
      // §18.6: one person's invitation is asked first, naming where it goes.
      return (
        <Ask testId="confirm-invite" question={`Invite ${name} to the app?`}>
          <p className="c-s14 c-t2 m-0">One email goes to {p.email} with a link to the app.</p>
          <div className="c-inbox-a">
            <button type="button" onClick={() => void sendInvite(false)} disabled={busy || readOnly} className={MAIN}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Mail aria-hidden="true" className="w-4 h-4" />}
              Send invitation
            </button>
            {cancel()}
          </div>
        </Ask>
      );
    }
    if (mode === 'again') {
      return (
        <Ask testId="confirm-again" question={`Send ${name}'s invitation again?`}>
          <p className="c-s14 c-t2 m-0">
            Only when they ask for it, for example when they can&apos;t find the email. It goes to {p.email}. An invitation can be sent again{' '}
            {String(MEMBER_INVITE_AGAIN_PER_PERSON)} times in {String(MEMBER_INVITE_AGAIN_PERSON_DAYS)} days.
          </p>
          <div className="c-inbox-a">
            <button type="button" onClick={() => void sendInvite(true)} disabled={busy || readOnly} className={MAIN}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Mail aria-hidden="true" className="w-4 h-4" />}
              Send again
            </button>
            {cancel('Back')}
          </div>
        </Ask>
      );
    }
    if (mode === 'inviteAgain') {
      // RULINGS 2026-09-26: a person whose invitation was stopped is invited again, asked
      // first, with one email; the box says why it had stopped.
      const inv = p.invitation;
      const why = inv?.removedAt
        ? `You removed ${name} from the app on ${whenWords(inv.removedAt, gym?.timezone)}.`
        : inv?.addressRemovedAt
          ? `Someone using ${p.email} was removed from the app on ${whenWords(inv.addressRemovedAt, gym?.timezone)}, and this email goes to that address.`
          : `${name}'s earlier invitation was cancelled.`;
      return (
        <Ask testId="confirm-invite-again" question={`Invite ${name} again?`}>
          <p className="c-s14 c-t2 m-0">
            {why} They&apos;ll get one invitation email at {p.email}.
          </p>
          <div className="c-inbox-a">
            <button type="button" onClick={() => void sendInvite(true)} disabled={busy || readOnly} className={MAIN}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Mail aria-hidden="true" className="w-4 h-4" />}
              Invite again
            </button>
            {cancel('Back')}
          </div>
        </Ask>
      );
    }
    if (mode === 'share') {
      return (
        <Ask testId="share-invite" question="Share the invitation">
          <p className="c-s14 c-t2 m-0">
            Send these words to {name} by WhatsApp, text or your own email. The link only lets them in when they sign in with {p.email}.
          </p>
          <ShareInvite gymName={gym.name} slug={gym.slug} email={p.email} />
          <div className="c-inbox-a">{cancel('Back')}</div>
        </Ask>
      );
    }
    if (mode === 'notThem' && notThem !== null) {
      const appName = notThem.displayName || 'This person';
      return (
        <Ask testId="confirm-not-them" question={`Remove ${appName}'s app access?`}>
          <p className="c-s14 c-t2 m-0">
            {appName} uses the app as {name}. If {appName} isn&apos;t {name}, remove their access to your {words.it ?? 'gym'} in the app. {name} stays on your
            list, and nothing more is sent to the email address {appName} uses: update {name}&apos;s email address with Edit before inviting them again.
          </p>
          <div className="c-inbox-a">
            <button type="button" onClick={() => void notThisPerson(notThem)} disabled={busy || readOnly} className={DANGER}>
              Remove access
            </button>
            {cancel()}
          </div>
        </Ask>
      );
    }
    if (mode === 'takeOff') {
      const pending = p.invitation?.state === 'pending';
      const past = p.formerAt !== null;
      const sessions = ptEnding !== null && ptEnding.entryId === p.entryId ? ptEnding.sessions : null;
      // Named, before anything happens (CLAUDE.md §4): whose app access ends, and who on
      // an email a family shares keeps theirs, and why.
      const endsFor = p.removeEndsAppFor ?? [];
      const ending = p.members.filter((m) => endsFor.includes(m.userId)).map((m) => m.displayName);
      const keeping = p.members.filter((m) => m.sharedEmail).map((m) => m.displayName);
      const ends = ending.length === 0 ? null : `${listNames(ending)} will lose access to your ${words.it ?? 'gym'} in the app.`;
      const keeps =
        keeping.length === 0
          ? null
          : `${listNames(keeping)} ${keeping.length === 1 ? 'keeps' : 'keep'} app access: we can't tell whether ${keeping.length === 1 ? 'they are' : 'any of them is'} ${name}.`;
      return (
        <Ask testId="confirm-take-off" question={past ? `Remove ${name}'s app access?` : `Remove ${name}?`}>
          {past ? (
            <p className="c-s14 c-t2 m-0">
              {name} is already a past {words.person}. {ends ?? `This removes their access to your ${words.it ?? 'gym'} in the app.`} Their own workout history
              isn&apos;t affected, and Put back gives their access back.
            </p>
          ) : (
            <p className="c-s14 c-t2 m-0">
              {[
                `They'll be moved to past ${words.people}.`,
                ends,
                keeps,
                pending ? 'Their pending invitation will be cancelled.' : null,
                'Their details are kept, and you can put them back at any time.',
              ]
                .filter((line) => line !== null)
                .join(' ')}
            </p>
          )}
          {sessions !== null ? <PtSessionsEnding ending={sessions} clockFormat={gym?.clockFormat} moved={ptEnding.moved} onePerson /> : null}
          <div className="c-inbox-a">
            <button type="button" onClick={() => void takeOff()} disabled={busy || readOnly} className={DANGER} data-testid="take-off-press">
              {past ? 'Remove access' : sessions !== null ? `Remove and ${ptEndingAction(sessions)}` : 'Remove'}
            </button>
            {cancel(sessions !== null ? "Don't remove" : 'Cancel')}
          </div>
        </Ask>
      );
    }
    // What Delete permanently does about their customer in the gym's Square (18d-iii-b-ii-b-ii-b-ii).
    const squareLine = deleteSquareLineOne(p.squareOnDelete, name);
    const squareTo = placeFor(gym?.slug, viewerPrivileges(gym), 'payments');
    // Still in the app, they lose it with the record; staff keep theirs (5e-iii). Named, by the rule Remove from app uses.
    const endsFor = p.removeEndsAppFor ?? [];
    const mayEndApp = canRemoveMembers(viewerPrivileges(gym));
    const app = deleteAppLinesOne({
      ending: p.members.filter((m) => endsFor.includes(m.userId)).map((m) => m.displayName),
      keeping: p.members.filter((m) => (p.keepsAppFor ?? []).includes(m.userId)).map((m) => m.displayName),
      mayEndApp,
      it: words.it ?? 'gym',
      listNames,
    });
    const blocked = endsFor.length > 0 && !mayEndApp;
    return (
      <Ask testId="confirm-delete" question={`Delete ${name} permanently?`}>
        <p className="c-s14 c-t2 m-0">{say(DELETE_WHAT_HAPPENS)}</p>
        {app.ends !== null ? (
          <p className="c-s14 c-t2 m-0" data-testid="delete-app">
            {app.ends}
          </p>
        ) : null}
        {app.keeps !== null ? (
          <p className="c-s14 c-t2 m-0" data-testid="delete-app-keeps">
            {app.keeps}
          </p>
        ) : null}
        {squareLine !== null ? (
          <p className="c-s14 c-t2 m-0" data-testid="delete-square">
            {squareLine}
          </p>
        ) : null}
        {p.squareOnDelete === 'not_reached' ? (
          squareTo !== null ? (
            <PlaceLink to={squareTo} data-testid="delete-square-connect">
              Open Square settings
            </PlaceLink>
          ) : (
            <p className="c-s14 c-t2 m-0" data-testid="delete-square-owner">
              {SQUARE_OWNER_ONLY}
            </p>
          )
        ) : null}
        <div className="c-inbox-a">
          {blocked ? null : (
            <button type="button" onClick={() => void deleteForGood()} disabled={busy || readOnly} className={DANGER}>
              Delete permanently
            </button>
          )}
          {cancel(blocked ? 'Back' : "Don't delete")}
        </div>
      </Ask>
    );
  };

  const renderJoin = (p) => {
    if (joinPick !== null) {
      const roles = joinRoles();
      return (
        <div className="c-inbox flex flex-col gap-3" data-testid="merge-box">
          <p className="c-inbox-t c-s16 c-w6 c-t1 m-0">Merge duplicate</p>
          {onPair ? (
            <p className="c-s15 c-w6 c-t1 m-0" data-testid="pair-why">
              {`These two may be the same ${words.person}: ${pair.why.toLowerCase()}.`}
            </p>
          ) : null}
          <p className="c-s14 c-t2 m-0">
            The two profiles become one. Choose the one to keep at the top of its column. It keeps everything it has, and takes the other&apos;s
            details only where its own are empty. The other is removed.
          </p>
          <CompareRecords
            first={shown}
            second={joinPick}
            fields={fields}
            person={words.person}
            keepId={keepId}
            disabled={busy}
            onChoose={(chosen) => {
              setRefusal(null);
              setKeepId(chosen);
            }}
          />
          {roles !== null ? <MergePreview keep={roles.keep} remove={roles.remove} fields={fields} person={words.person} /> : null}
          <div className="c-inbox-a">
            {/* Orange when it can be pressed, plainly grey until a record is chosen (as Import's). */}
            <button
              type="button"
              onClick={() => void join()}
              disabled={busy || readOnly || roles === null}
              className={roles === null ? 'c-btn' : MAIN}
              style={roles === null ? { background: 'var(--raise)', color: 'var(--t3)', opacity: 1 } : undefined}
            >
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Merge
            </button>
            {onPair ? (
              <button type="button" onClick={() => void differentPeople()} disabled={busy || readOnly} className={PLAIN} data-testid="different-people">
                Different people
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setRefusal(null);
                setJoinPick(null);
              }}
              disabled={busy}
              className={PLAIN}
            >
              Back
            </button>
          </div>
          {roles === null ? <p className="c-s14 c-t3 m-0">Choose the one to keep to see what the merge leaves.</p> : null}
        </div>
      );
    }
    if (pair !== null && picking === pair.otherId) {
      return (
        <div className="c-inbox flex flex-col gap-3" data-testid="merge-box">
          <p className="c-inbox-t c-s16 c-w6 c-t1 m-0">Merge duplicate</p>
          <p className="c-s14 c-t2 m-0">Opening the other profile…</p>
        </div>
      );
    }
    // Only the answer for what the box says now: an older search's answer is not shown.
    const found = joinResults !== null && joinResults.q === joinQuery.trim() ? joinResults : null;
    return (
      <div className="c-inbox flex flex-col gap-3" data-testid="merge-box">
        <p className="c-inbox-t c-s16 c-w6 c-t1 m-0">Merge duplicate</p>
        <p className="c-s14 c-t2 m-0">Find the other profile of {p.fullName || 'this person'}. You choose which one to keep next.</p>
        <label className="relative block">
          <Search aria-hidden="true" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 c-t3" />
          <input
            type="search"
            aria-label="Find the other profile"
            maxLength={MEMBER_LIST_QUERY_MAX_CHARS}
            placeholder="Name, email or phone"
            value={joinQuery}
            onChange={(e) => setJoinQuery(e.target.value)}
            className="c-input c-input-icon"
          />
        </label>
        {found?.error ? (
          <p className="c-s14 m-0" style={{ color: 'var(--bad)' }}>
            {found.error}
          </p>
        ) : null}
        {found?.items && found.items.length === 0 ? <p className="c-s14 c-t3 m-0">No other profile matches.</p> : null}
        {found?.items ? (
          <ul className="flex flex-col gap-2 m-0 p-0 list-none">
            {found.items.map((r) => (
              <li key={r.entryId}>
                <button
                  type="button"
                  data-entry-id={r.entryId}
                  onClick={onPick}
                  disabled={picking !== null}
                  className="c-card w-full text-left px-3 py-2.5 min-h-[44px]"
                >
                  <span className="block c-s15 c-w5 c-t1">{r.fullName || 'No name'}</span>
                  <span className="block c-s14 c-t3 truncate">
                    {contactWords(r)}
                    {r.formerAt !== null ? say(' · past member') : ''}
                    {picking === r.entryId ? ' · opening…' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="c-inbox-a">
          <button type="button" onClick={() => backTo('view')} className={PLAIN} data-autofocus>
            Back
          </button>
        </div>
      </div>
    );
  };

  /** A refusal, or Add member's warning: at the top of the panel or the page. */
  const renderAlerts = () =>
      refusal !== null || (maybe !== null && id === null) ? (
        <div ref={alertRef} tabIndex={-1} className="flex flex-col gap-4 outline-none scroll-mt-4" data-testid="panel-alert">
          {refusal !== null ? (
            <div className="rounded-[14px] p-3 flex flex-col gap-2" style={{ background: 'var(--bad-bg)' }} role="alert">
              <p className="c-s14 c-t1 m-0">{refusal.message}</p>
              <div className="flex flex-wrap gap-2">
                {refusal.openId !== null ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = refusal.openId;
                      // A typed change or note is asked about first, as at every other way out.
                      const go = () => leavePage(() => openRecord(next));
                      if (panelClose.current === null) go();
                      else panelClose.current.leave(go);
                    }}
                    className={PLAIN}
                  >
                    Open that profile
                  </button>
                ) : null}
                {refusal.ack !== null ? (
                  <button type="button" onClick={() => void refusal.ack()} disabled={busy} className={PLAIN}>
                    Go ahead anyway
                  </button>
                ) : null}
              </div>
              <SentencePlace kind={refusal.place} gym={gym} />
              {/* Typed here, so the person stays open to invite straight afterwards. */}
              {refusal.canSetAddress ? (
                <PostalAddressBox
                  gymId={gymId}
                  onSaved={() => {
                    setRefusal(null);
                    setNotice('Postal address saved. You can invite them now.');
                  }}
                />
              ) : null}
            </div>
          ) : null}
          {maybe !== null && id === null ? (
            <MaybeBox
              maybe={maybe}
              words={words}
              busy={busy}
              readOnly={readOnly}
              onOpen={openMatch}
              onAnyway={() => {
                // The details warned about, less any box the form no longer shows: a
                // price list set up since the warning means the membership is picked.
                const warned = sells ? Object.fromEntries(Object.entries(maybe.input).filter(([k]) => !HELD_ANSWERS.includes(k) && k !== 'endsOnKind')) : maybe.input;
                return addPerson({ ...warned, acknowledgedDuplicates: maybe.people.map((m) => m.entryId) });
              }}
              onBack={() => setMaybe(null)}
            />
          ) : null}
        </div>
      ) : null;

  /** A question or Merge duplicate is open, in the middle over their page. */
  const asking = deleted === null && id !== null && shown !== null && loadError === null && (ASK_MODES.has(mode) || mode === 'join');
  /** Add member, or Edit: the panel from the right is open. */
  const formOpen = deleted === null && (id === null || (mode === 'edit' && shown !== null));

  let body;
  if (deleted !== null) {
    body = (
      <p className="c-s14 c-t2 m-0" data-testid="deleted-note">
        {deleted} was deleted permanently.{deletedOneAppLine(deletedApp, words.it ?? 'gym')}
        {deletedOneSquareLine(deletedSquare)}
      </p>
    );
  } else if (id === null) {
    body = null;
  } else if (loadError !== null) {
    body = (
      <div className="flex flex-col gap-3">
        <p className="c-s14 c-t2 m-0">{loadError}</p>
        <div>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
            className={PLAIN}
          >
            Try again
          </button>
        </div>
      </div>
    );
  } else if (shown === null) {
    body = (
      <p className="c-s14 c-t3 m-0 flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading…
      </p>
    );
  } else {
    body = renderDetails(shown);
  }

  // Under the name: past member, the App word and its line (§18.4), whatever step is open.
  const inv = shown !== null && deleted === null ? invitationView(shown, gymToday(gym?.timezone), gym?.timezone) : null;
  // What was just done: on the page, or in the box still open (the postal address saved, the person still to invite).
  const theyHoldOne = addTheirs !== null && heldNow !== null && heldNow.entryId === addTheirs.entryId && heldNow.memberships.length > 0;
  const said = notice === null || !theyHoldOne ? notice : addTheirs.lines.reduce((text, line) => text.replace(line, ''), notice).trim();
  const noticeLine =
    said !== null && said !== '' ? (
      <p className="c-s14 c-w5 m-0 flex items-center gap-2" style={{ color: 'var(--good)' }} role="status">
        <Check aria-hidden="true" className="w-4 h-4" />
        {said}
      </p>
    ) : null;
  // A question (Invite, Remove, Delete permanently) or Merge duplicate opens in the middle, over their page (V2b-iii).
  const askBox = asking ? (
    <MiddleBox onClose={() => backTo('view')} busy={busy} wide={mode === 'join'} testId="person-ask" label={mode === 'join' ? 'Merge duplicate' : undefined}>
      {noticeLine}
      {renderAlerts()}
      {mode === 'join' ? renderJoin(shown) : renderConfirm(shown)}
    </MiddleBox>
  ) : null;
  // Their details on screen: the head holds the page's buttons, and the strip its next step.
  // Edit's panel opens over their page, which stays as it is behind it.
  const viewing = (mode === 'view' || mode === 'edit' || asking) && shown !== null && deleted === null && loadError === null && id !== null;
  const inviteNow = viewing ? personInviteAction(shown, gymToday(gym?.timezone), inviteAgeOf(gym)) : null;
  const step = viewing
    ? personNextStep({
        held: heldNow,
        person: shown,
        inviteAction: inviteNow,
        canBill: heldNow?.canBill === true,
        readOnly,
        managesTypes: canManageMemberships(viewerPrivileges(gym)),
      })
    : null;
  /** The strip's button: the same box the page's own button opens. */
  const pressStep = (what) => {
    if (what.what === 'waiver') setWaiverAsk((n) => n + 1);
    else if (what.what === 'app') ask(inviteNow === 'again' ? 'again' : inviteNow === 'invite_again' ? 'inviteAgain' : 'invite');
    else setStripAsk((was) => ({ ...what, n: (was?.n ?? 0) + 1 }));
  };
  // A form or a question is read best at a form's width; their details take the whole page.
  const wide = viewing || (mode === 'view' && shown === null);

  const page = (
    <div
      ref={dialogRef}
      role={inShell ? 'region' : 'dialog'}
      aria-modal={inShell ? undefined : 'true'}
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={inShell ? undefined : keepFocusInside}
      className={inShell ? 'c-person outline-none' : 'c-person c-page-over fixed inset-0 z-50 overflow-y-auto outline-none'}
      data-testid="member-person"
    >
      {routed && noteTyped ? <LinksAsk onAsk={(go) => setLeaving({ go })} /> : null}
      {leaving !== null ? (
        <Question
          title={`Leave ${title}'s page?`}
          confirmLabel="Leave without saving"
          cancelLabel="Stay here"
          onConfirm={() => {
            setLeaving(null);
            leaving.go();
          }}
          onCancel={() => setLeaving(null)}
        >
          <p className="m-0">The note you typed isn&apos;t saved. If you leave now, it will be lost.</p>
        </Question>
      ) : null}
      <div className="c-person-in">
        {inShell ? (
          <button type="button" onClick={() => leavePage(onClose)} className="c-person-back" data-testid="person-back">
            <ArrowLeft aria-hidden="true" className="w-4 h-4" />
            {over?.label ?? 'Back'}
          </button>
        ) : null}
        <header className="c-card c-person-head">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
            {viewing ? (
              <span className={avatarClass(shown.fullName, 'c-avatar-lg')} aria-hidden="true">
                {initialsOf(shown.fullName || '')}
              </span>
            ) : null}
            <div className="flex flex-col gap-2 flex-1 min-w-[min(100%,220px)]">
            <h1 id={titleId} className="c-h1 break-words m-0">
              {title}
            </h1>
            {inv !== null ? (
              <div className="flex flex-wrap items-center gap-2">
                {shown.formerAt !== null ? <span className="c-tag c-tag-plain">{pastWords(shown, words.person, gym?.timezone)}</span> : null}
                <Tag view={inv} />
                {inv.line !== null ? <span className="c-s14 c-t2">{inv.line}</span> : null}
              </div>
            ) : null}
            {inv?.detail && !(mode === 'view' && pastInApp(shown)) ? (
              <p className="c-s14 m-0 flex gap-2" style={{ color: 'var(--warn)' }}>
                <AlertTriangle aria-hidden="true" className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {inv.detail}
              </p>
            ) : null}
            {/* It leaves this page, so it asks first while a form is open on it. */}
            {inv?.detail && !(mode === 'view' && pastInApp(shown)) ? <SentencePlace kind={inv.place} gym={gym} guard={mode !== 'view'} /> : null}
            </div>
            {viewing ? renderButtons(shown, inviteNow, step?.button != null) : null}
            {inShell ? null : (
              <button type="button" aria-label="Close" onClick={() => leavePage(onClose)} className="c-icon-btn flex-shrink-0">
                <X aria-hidden="true" className="w-5 h-5" />
              </button>
            )}
          </div>
          {step !== null ? <NextStep step={step} onPress={pressStep} disabled={busy || readOnly} setUpTo={placeFor(gym?.slug, viewerPrivileges(gym), 'memberships')} /> : null}
          {viewing ? <div ref={setPaySlot} className="c-strip-box" data-testid="strip-box" /> : null}
        </header>
        <div className={wide ? 'flex flex-col gap-4' : 'flex flex-col gap-4 c-person-narrow'}>
          {draft !== null && id !== null ? (
            <button type="button" onClick={backToAdding} className="c-s14 c-w6 c-lk self-start flex items-center gap-1.5" data-testid="back-to-adding">
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              {`Back to adding ${draft.fullName.trim() || `the new ${words.person}`}`}
            </button>
          ) : null}
          {asking ? null : noticeLine}
          {formOpen || asking ? null : renderAlerts()}
          {body}
        </div>
      </div>
    </div>
  );
  // Add member draws only its panel, over the page Add member was pressed on.
  if (id === null && deleted === null) return renderPanel();
  const panel = formOpen ? renderPanel() : null;
  return (
    <>
      {inShell ? createPortal(page, slot) : page}
      {panel}
      {askBox}
    </>
  );
}
