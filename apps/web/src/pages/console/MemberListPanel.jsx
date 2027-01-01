import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AGREEMENT_NOT_SIGNED_SHOW, NO_CARD_SHOW, PAST_PAYMENT_DUE_SHOW, PAST_SHOW, PAYMENT_DUE_SHOW } from './weekView';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronRight, ClipboardList, CreditCard, Download, ListChecks, Loader2, Mail, MessageSquare, Minus, Search, SlidersHorizontal, Tag, Trash2, Upload, UserMinus, UserPlus, X } from 'lucide-react';
import { HELD_PAYMENT_WORDS, MEMBER_APP_FILTER_WORDS, MEMBER_LIST_QUERY_MAX_CHARS, MEMBER_LIST_TICKED_MAX } from '@app/shared';
import { orgService, errorText, blobError, selectionChanged } from '../../api/orgsApi';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import ScrollJump from '../../components/console/ScrollJump';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import MemberListInvite from './MemberListInvite';
import MemberListPerson from './MemberListPerson';
import MemberListRemove from './MemberListRemove';
import MemberListDelete from './MemberListDelete';
import { MemberTagsManage, MemberTagsSelected } from './MemberListTags';
import MemberListMessage from './MemberListMessage';
import MemberListCardAsk from './MemberListCardAsk';
import { GivePlanSheet } from './MealPlanGiving';
import { FITNESS_PLAN_WORDS, canManagePlans } from './mealPlansView';
import MemberListUpload from './MemberListUpload';
import { saveFile } from './saveFile';
import { staffTag, viewerPrivileges } from './consoleView';
import { renewalsWaiting, toGiveLines } from './membershipWordsView';
import { canOpenPlace, membershipBoxTo, membershipStepTo, placeFor } from './consolePlaces';
import {
  CHIP_KINDS,
  EMPTY_FILTERS,
  WAIVER_NOT_SIGNED_WORDS,
  AGREEMENT_NOT_SIGNED_WORDS,
  NO_CARD_WORDS,
  activeFilters,
  appView,
  chipText,
  contactWords,
  entriesQueryString,
  filtersAreEmpty,
  filtersWithTags,
  goneForGoodLine,
  initialsOf,
  gymToday,
  inviteQueryString,
  isTicked,
  keptListedLine,
  overSignWords,
  pastSince,
  pageTickState,
  reviewSignWords,
  duplicatesSignWords,
  rowCells,
  rowWords,
  selectedCount,
  selectedWords,
  selectionFilter,
  selectionOf,
  tagChips,
  toggleApp,
  toggleTag,
  toggleWord,
  untickFromAll,
} from './memberListPeople';
import { quickFilters } from './memberQuickFilters';
import { avatarClass } from './personTone';
import { memberStatus } from './memberStatus';
import LoadMore from '../../components/console/LoadMore';
import StatusPill from '../../components/console/StatusPill';
import { say } from '../../utils/ownWords';

// The gym's own list on the Members screen (spec Part 3 §18.2–18.4; ROADMAP 5b-v-a-i),
// drawn from `console.css` as `MembersList`, `MembersPhone` and `MembersFilter` show it:
// "Check these", Search, Filter and the count over one list, a table on a computer and a
// card per person on a phone. Each row carries the server's App word. Every number is
// the server's. Invite opens its own page of who gets an email and who doesn't (§18.6).
//
// Selecting people (§18.5; ROADMAP 5b-v-b-i): a tick box on every row and on the heading,
// "Select all 312 members" once a page is ticked, and a bar over the people selected —
// "3 selected · Invite to app · Remove · Export CSV · Clear" — which acts on them and nobody
// else (CLAUDE.md §4). The toolbar's Invite stays for everyone the Filter's words choose (Kd,
// 2026-09-28). A new filter or search clears the selection. Remove (5b-v-b-ii) opens a box
// naming who moves to past members, who loses the app and who doesn't change.

const count = (n) => n.toLocaleString('en');

/** The most pages a re-read after a change walks to keep staff's place (500 names);
 *  past that, "Load more" brings the rest, so one change is never a hundred requests. */
const RELOAD_PAGES_MAX = 5;

function Chip({ pressed, onClick, children, role }) {
  return (
    <button
      type="button"
      role={role}
      aria-pressed={role === undefined ? pressed : undefined}
      aria-checked={role === undefined ? undefined : pressed}
      onClick={onClick}
      className={pressed ? 'c-chip c-chip-on' : 'c-chip'}
    >
      {children}
    </button>
  );
}

/** The Filter box: from the right (`Boxes`, V3a-i), the whole screen on a phone. Show, then
 *  the App words, then the gym's own three kinds of word, each with the server's counts. A
 *  tap applies at once; "Show N members" closes the box on it. */
function FilterBox({ list, gymTags, filters, words, total, onChange, onClear, onClose, onManageTags }) {
  const past = filters.records === 'former';
  const tags = tagChips(gymTags, filters);
  const former = list?.counts.former ?? 0;
  const group = (title, children, radio = false) => (
    <div className="flex flex-col gap-2.5">
      <span className="c-s14 c-w6 c-t2">{title}</span>
      <div className="flex flex-wrap gap-2" role={radio ? 'radiogroup' : 'group'} aria-label={title}>
        {children}
      </div>
    </div>
  );
  return (
    <SidePanel
      title="Filter"
      onClose={onClose}
      onSave={onClose}
      saveLabel={total === null ? `Show ${words.people}` : `Show ${count(total)} ${past ? 'past ' : ''}${total === 1 ? words.person : words.people}`}
      foot={
        <button type="button" onClick={onClear} className="c-btn c-btn-s c-btn-lg">
          Clear
        </button>
      }
      testId="filter-box"
    >
        <div className="flex flex-col gap-6">
          {list !== null && (former > 0 || past)
            ? group(
                'Show',
                <>
                  <Chip role="radio" pressed={!past} onClick={() => onChange({ ...filters, records: 'current', paymentStatus: past ? [] : filters.paymentStatus })}>
                    {words.peopleCap} <span className="c-n">{count(list.counts.entries)}</span>
                  </Chip>
                  <Chip role="radio" pressed={past} onClick={() => onChange({ ...EMPTY_FILTERS, query: filters.query, records: 'former' })}>
                    Past {words.people} <span className="c-n">{count(former)}</span>
                  </Chip>
                </>,
                true,
              )
            : null}
          {list !== null && !past && list.appWords.length > 0
            ? group(
                'App',
                list.appWords.map((w) => (
                  <Chip key={w.word} pressed={filters.app.includes(w.word)} onClick={() => onChange(toggleApp(filters, w.word))}>
                    {MEMBER_APP_FILTER_WORDS[w.word]} <span className="c-n">{count(w.count)}</span>
                  </Chip>
                )),
              )
            : null}
          {/* The gym's waiver (3e-ii): only while it asks people to sign one. */}
          {list !== null && !past && typeof list.waiverNotSigned === 'number'
            ? group(
                'Waiver',
                <Chip pressed={filters.waiverNotSigned} onClick={() => onChange({ ...filters, waiverNotSigned: !filters.waiverNotSigned })}>
                  {WAIVER_NOT_SIGNED_WORDS} <span className="c-n">{count(list.waiverNotSigned)}</span>
                </Chip>,
              )
            : null}
          {/* The business's membership agreements (18u-ii-a): only while it asks for one. */}
          {list !== null && !past && typeof list.agreementNotSigned === 'number'
            ? group(
                'Agreement',
                <Chip pressed={filters.agreementNotSigned} onClick={() => onChange({ ...filters, agreementNotSigned: !filters.agreementNotSigned })}>
                  {AGREEMENT_NOT_SIGNED_WORDS} <span className="c-n">{count(list.agreementNotSigned)}</span>
                </Chip>,
              )
            : null}
          {/* Cards on file (18d-vii): for staff who record payments, at a gym that takes cards in the app. */}
          {list !== null && !past && typeof list.noCard === 'number'
            ? group(
                'Card',
                <Chip pressed={filters.noCard} onClick={() => onChange({ ...filters, noCard: !filters.noCard })}>
                  {NO_CARD_WORDS} <span className="c-n">{count(list.noCard)}</span>
                </Chip>,
              )
            : null}
          {list !== null && !past
            ? CHIP_KINDS.map(({ kind, from, title, none }) => {
                const chips = list[from];
                if (!chips.some((c) => c.label !== '')) return null;
                return (
                  <div key={kind}>
                    {group(
                      title,
                      chips.map((c) => (
                        <Chip key={`${kind}-${c.label}`} pressed={isTicked(filters, kind, c.label)} onClick={() => onChange(toggleWord(filters, kind, c.label))}>
                          {chipText(c.label, none)} <span className="c-n">{count(c.count)}</span>
                        </Chip>
                      )),
                    )}
                  </div>
                );
              })
            : null}
          {/* Past members have one word of their own to be found by (18a-ii): who still owes. */}
          {list !== null && past && (list.counts.formerOwing ?? 0) > 0
            ? group(
                'Payment',
                <Chip pressed={isTicked(filters, 'paymentStatus', HELD_PAYMENT_WORDS.due)} onClick={() => onChange(toggleWord(filters, 'paymentStatus', HELD_PAYMENT_WORDS.due))}>
                  {HELD_PAYMENT_WORDS.due} <span className="c-n">{count(list.counts.formerOwing)}</span>
                </Chip>,
              )
            : null}
          {gymTags.length > 0 ? (
            <div className="flex flex-col gap-2.5" data-testid="filter-tags">
              <span className="c-s14 c-w6 c-t2">Tag</span>
              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Tag">
                  {tags.map((tag) => (
                    <Chip key={tag.id} pressed={filters.tag?.id === tag.id} onClick={() => onChange(toggleTag(filters, tag))}>
                      {tag.name} <span className="c-n">{count(tag.count)}</span>
                    </Chip>
                  ))}
                </div>
              ) : (
                <p className="c-s14 c-t2">{past ? `No past ${words.person} has a tag.` : `No ${words.person} has a tag yet.`}</p>
              )}
              <button type="button" onClick={onManageTags} data-testid="manage-tags" className="c-btn c-btn-s c-btn-sm self-start">
                Manage tags
              </button>
            </div>
          ) : null}
          {past ? <p className="c-s14 c-t2">Past {words.people} are shown on their own.</p> : null}
        </div>
    </SidePanel>
  );
}

const NOBODY = new Set();

/** A tick box (§18.5): on, off, or "some" (the heading, when only some rows are ticked). */
export function Tick({ state, label, onClick }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === 'some' ? 'mixed' : state === 'on'}
      aria-label={label}
      onClick={onClick}
      className="c-tickcell"
    >
      <span className={state === 'off' ? 'c-check' : 'c-check c-check-on'}>
        {state === 'on' ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}
        {state === 'some' ? <Minus aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

/** Whether the screen is phone-sized (under 768 px), following resizes; a computer
 *  where the browser cannot say. */
function usePhone() {
  const query = '(max-width: 767px)';
  const read = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [phone, setPhone] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(query);
    const on = () => setPhone(list.matches);
    list.addEventListener('change', on);
    return () => list.removeEventListener('change', on);
  }, []);
  return phone;
}

/** One person's App word: plain words, a green dot for somebody in the app (§17.11, "A status").
 *  When something needs checking it is a tag, amber (red for a wrong email) with a ⚠, that
 *  says why to a screen reader and on hover; the sentence is on the person's own page. */
function AppWord({ view }) {
  if (view.note === null) {
    return (
      <span className="inline-flex items-center gap-2 c-s14 c-t1 max-w-full" data-tone={view.tag}>
        {view.tag === 'c-tag-good' ? <span className="c-dot c-dot-good" aria-hidden="true" /> : null}
        <span className="c-ell">{view.text}</span>
      </span>
    );
  }
  return (
    <span
      className={`c-tag ${view.noteTone === 'red' ? 'c-tag-bad' : 'c-tag-warn'}`}
      title={view.note}
      aria-label={`${view.text}. Needs attention: ${view.note}`}
      data-testid="needs-check"
    >
      <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />
      {view.text}
    </span>
  );
}

/** Notices drawn over the list before Show all. */
const NOTICES_FOLDED = 1;

/** THE NOTICES OVER THE LIST, IN ONE BOX (33e): however many there are, the first and a button for the rest, so they
 *  never push the list out of the window; opened, they scroll inside the box and the button closes them again.
 *  `notices`: `{ key, keep, node }`, each node one line; one marked `keep` says what the list shows now, so it stays. */
function ListNotices({ notices }) {
  const [all, setAll] = useState(false);
  const first = notices.filter((notice, i) => i < NOTICES_FOLDED || notice.keep);
  if (notices.length === 0) return null;
  const folds = first.length < notices.length;
  const open = all && folds;
  return (
    <section className="c-signs" aria-label="Notices" data-testid="list-notices">
      <ul className={open ? 'c-signs-rows c-signs-all' : 'c-signs-rows'}>
        {(open ? notices : first).map((notice) => (
          <Fragment key={notice.key}>{notice.node}</Fragment>
        ))}
      </ul>
      {folds ? (
        <button type="button" className="c-btn c-btn-link c-s14 c-w6 c-signs-fold" aria-expanded={open} onClick={() => setAll(!open)}>
          {open ? 'View fewer notices' : `View all ${count(notices.length)} notices`}
        </button>
      ) : null}
    </section>
  );
}

/** THE SIGN ATOP MEMBERS WHILE AN IMPORT LEFT ANYBODY TO REVIEW (5b-v-d-iv; RULINGS
 *  2026-09-29): it glows until nobody is left. View list opens the review page (Kd at the
 *  click-through: names in the sign would pile up), and the list tags every one. */
function ReviewSign({ review, words }) {
  const { orgSlug } = useParams();
  return (
    <li className="c-sign" data-testid="review-sign">
      <span className="c-glow-dot" aria-hidden="true" />
      <div className="c-sign-words">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="c-s15 c-w6">{reviewSignWords(review.count, words)}</span>
          <Link to={`/console/${orgSlug}/members/review`} className="c-s14 c-w6 c-lk" data-testid="review-see-who">
            View list
          </Link>
        </div>
        <span className="c-s14 c-t2">An import found something to check on each. They&apos;re tagged Review needed in the list.</span>
      </div>
    </li>
  );
}

/** THE SIGN WHILE A RENEWAL WAITS (21c-i; RULINGS 2026-10-11): somebody whose membership
 *  has ended reads "Ended" in the list though the gym's own list shows a later end date.
 *  The sign says why, and its button opens the box that renews them. `to` is null for
 *  somebody who may not open Memberships, who reads who can; `off` in a gym that can
 *  only read, which is told nothing it cannot do. */
function RenewalsSign({ sign, to, off }) {
  return (
    <li className="c-sign" data-testid="renewals-sign">
      <span className="c-glow-dot" aria-hidden="true" />
      <div className="c-sign-words">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="c-s15 c-w6">{off ? sign.titleOff : sign.title}</span>
          {to !== null && !off ? (
            <Link to={to} className="c-s14 c-w6 c-lk" data-testid="renewals-renew">
              {sign.button}
            </Link>
          ) : null}
        </div>
        <span className="c-s14 c-t2">{to !== null || off ? sign.detail : `${sign.detail} ${sign.ask}`}</span>
      </div>
    </li>
  );
}

/** THE SIGN WHILE A MEMBERSHIP ON THE LIST IS NOT ON SOMEBODY'S PAGE (33d-ii): what the import's
 *  last screen said is still to do, for whoever pressed Done, until it is done. One a membership, with
 *  its button. `to` is null for somebody who may not open Memberships, who reads who can. */
function GiveSign({ line, to, off }) {
  return (
    <li className="c-sign" data-testid="give-sign">
      <span className="c-glow-dot" aria-hidden="true" />
      <div className="c-sign-words">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="c-s15">{to !== null || off ? line.text : `${line.text} ${line.ask}`}</span>
          {to !== null && !off ? (
            <Link to={to} className="c-s14 c-w6 c-lk">
              {line.button}
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** THE SIGN WHILE ANYBODY'S MEMBERSHIP IS OVER (21c-iii; RULINGS 2026-10-11): they are
 *  still on the list, and nothing is done to anybody by itself. Its button shows only
 *  those people in the list below; once it has, the sign says what can be done with each. */
function OverSign({ sign, onReview, onShowOwing }) {
  return (
    <li className="c-sign" data-testid="over-sign">
      <span className="c-glow-dot" aria-hidden="true" />
      <div className="c-sign-words">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="c-s15 c-w6">{sign.title}</span>
          {sign.button !== null ? (
            <button type="button" onClick={onReview} className="c-btn c-btn-link c-s14 c-w6" data-testid="over-review">
              {sign.button}
            </button>
          ) : null}
        </div>
        <span className="c-s14 c-t2">{sign.detail}</span>
        {/* The people held back because they owe (Kd, 2026-10-12): said, so nobody
            wonders where they went, with the button that shows them. */}
        {sign.owingLine !== null || sign.owingButton !== null ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="over-owing">
            {sign.owingLine !== null ? <span className="c-s14 c-t2">{sign.owingLine}</span> : null}
            {sign.owingButton !== null ? (
              <button type="button" onClick={onShowOwing} className="c-btn c-btn-link c-s14 c-w6" data-testid="over-owing-show">
                {sign.owingButton}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** THE SIGN WHILE ANY PAIR MAY BE ONE PERSON TWICE (5b-iv-a; RULINGS 2026-09-25): Review opens
 *  the pairs. The app never merges anyone on its own. */
function DuplicatesSign({ duplicates }) {
  const { orgSlug } = useParams();
  return (
    <li className="c-sign" data-testid="duplicates-sign">
      <span className="c-glow-dot" aria-hidden="true" />
      <div className="c-sign-words">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="c-s15 c-w6">{duplicatesSignWords(duplicates.count)}</span>
          <Link to={`/console/${orgSlug}/members/duplicates`} className="c-s14 c-w6 c-lk" data-testid="duplicates-review">
            Review
          </Link>
        </div>
        <span className="c-s14 c-t2">{say('Each is two profiles that share a name, a phone or a member number. Merge them, or mark them as different people.')}</span>
      </div>
    </li>
  );
}

/** The filter the list opens on when Overview's Last 7 days box sent staff here. */
function startFilters(show) {
  if (show === PAYMENT_DUE_SHOW) return { ...EMPTY_FILTERS, paymentStatus: [HELD_PAYMENT_WORDS.due] };
  if (show === PAST_PAYMENT_DUE_SHOW) return { ...EMPTY_FILTERS, records: 'former', paymentStatus: [HELD_PAYMENT_WORDS.due] };
  if (show === AGREEMENT_NOT_SIGNED_SHOW) return { ...EMPTY_FILTERS, agreementNotSigned: true };
  if (show === NO_CARD_SHOW) return { ...EMPTY_FILTERS, noCard: true };
  if (show === PAST_SHOW) return { ...EMPTY_FILTERS, records: 'former' };
  return EMPTY_FILTERS;
}

// `onRosterChanged` tells the Members screen that the list moved, so "Using the app",
// whose "not on your list" marks read the list, is read again. `action` is the header's
// Import or Add member, pressed; `onActionTaken` clears it.
export default function MemberListPanel({
  gymId,
  gym,
  words,
  readOnly,
  refreshKey,
  action = null,
  onActionTaken = () => undefined,
  emptyExtra = null,
  onRosterChanged = () => undefined,
  canRemove = false,
  sentMessagesTo = null,
  startShow = null,
  onStartTaken = () => undefined,
  startPerson = null,
  /** With `startPerson`: a lead just added as a member from Leads (Q1), whose page opens with Add membership, the line they
   *  asked for picked and what was done said. */
  startAddMembership = null,
  onStartPersonTaken = () => undefined,
  startSearch = null,
  onStartSearchTaken = () => undefined,
}) {
  const [list, setList] = useState(null);
  const [listError, setListError] = useState(null);
  // Overview's "View list" beside Payment due opens the list already showing them, or the
  // past members who still owe (20d-ii).
  const [filters, setFilters] = useState(() => startFilters(startShow));
  // Said once, when the list is first drawn: the filter is the list's own from then on.
  const started = useRef(startShow !== null);
  useEffect(() => {
    if (!started.current) return;
    started.current = false;
    onStartTaken();
  }, [onStartTaken]);
  const [typed, setTyped] = useState('');
  // "View all in Members" from search (`?search=`): the same words in this list's box, once.
  useEffect(() => {
    if (startSearch === null) return;
    setTyped(startSearch);
    // Asked for from search while somebody's page is open: the list is under it.
    setOpenId(undefined);
    onStartSearchTaken();
  }, [startSearch, onStartSearchTaken]);
  const [page, setPage] = useState({ loading: true, error: null, entries: [], total: 0, cursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [tick, setTick] = useState(0);
  // The list's membership names, read for the signs that say a renewal waits, or a membership to
  // give. Only for staff the server gives them to (`members.confirm`); anybody else reads no sign.
  const [listNames, setListNames] = useState([]);
  const [listTypes, setListTypes] = useState([]);
  const readsNames = viewerPrivileges(gym).includes('members.confirm');
  useEffect(() => {
    if (gymId === null || !readsNames) return undefined;
    let cancelled = false;
    Promise.resolve()
      .then(() => orgService.getMembershipWords(gymId))
      .then((res) => {
        if (cancelled) return;
        setListNames(res.data.words);
        setListTypes(res.data.types);
      })
      .catch(() => {
        if (!cancelled) setListNames([]);
      });
    return () => {
      cancelled = true;
    };
  }, [gymId, readsNames, refreshKey, tick]);
  const renewalSigns = readsNames && typeof gym?.slug === 'string' ? renewalsWaiting(listNames, words) : [];
  const giveLines = readsNames && typeof gym?.slug === 'string' ? toGiveLines(listNames, listTypes, words) : null;
  const opensMemberships = canOpenPlace(viewerPrivileges(gym), 'memberships');
  /** undefined: no box open · null: adding somebody · an id: that person's page. */
  const [openId, setOpenId] = useState(undefined);
  /** The person whose page was opened by a row's Renew, with the Add membership form open. */
  const [addFor, setAddFor] = useState(null);
  /** The membership asked for and what was done, for `addFor`'s page when Leads opened it (Q1). */
  const [addAsked, setAddAsked] = useState(null);
  // A person asked for from another page (`?person=` on Members): their page opens, once.
  useEffect(() => {
    if (startPerson === null) return;
    setOpenId(startPerson);
    const asked = startAddMembership !== null && startAddMembership.entryId === startPerson ? startAddMembership : null;
    setAddFor(asked === null ? null : startPerson);
    setAddAsked(asked);
    onStartPersonTaken();
  }, [startPerson, startAddMembership, onStartPersonTaken]);
  const phone = usePhone();
  const [filtering, setFiltering] = useState(false);
  const [importing, setImporting] = useState(false);
  const [inviting, setInviting] = useState(false);
  /** Invite's count for the words ticked now, or null while it is asked. */
  const [invitePreview, setInvitePreview] = useState(null);
  /** The people selected, and the filters they were selected under: a new filter or search
   *  is a new list, so the selection belongs to `for` and is read as empty for any other. */
  const [sel, setSel] = useState({ for: EMPTY_FILTERS, ticked: NOBODY, all: null });
  const [selecting, setSelecting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  /** A line about the selection: its limit, or why a download or Select all failed. */
  const [selNote, setSelNote] = useState(null);
  /** Invite's page opened from the bar, over the people selected. */
  const [invitingSelected, setInvitingSelected] = useState(false);
  /** The people the Remove box was opened for: it keeps them after the list behind clears
   *  its selection, so the box can say what was done. */
  const [removeFor, setRemoveFor] = useState(null);
  // Delete permanently, for the past members selected (5e-ii).
  const [deleteFor, setDeleteFor] = useState(null);
  /** The box was opened from the list of members whose membership is over (21c-iii):
   *  nobody whose membership is not over is moved, whoever was selected. */
  const [removeOver, setRemoveOver] = useState(false);
  /** Keep on list is being sent; and what it did, said above the list. */
  const [keeping, setKeeping] = useState(false);
  const [tidyNote, setTidyNote] = useState(null);
  // The line is above the list, which may be off the screen when a row far down is pressed.
  const tidyNoteRef = useRef(null);
  useEffect(() => {
    if (tidyNote !== null) tidyNoteRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [tidyNote]);
  /** The gym's tags with their counts (5d-ii); none until they are read. */
  const [gymTags, setGymTags] = useState([]);
  const [tagsTick, setTagsTick] = useState(0);
  /** The selection the Tags box is open for, as Remove keeps its own. */
  const [taggingFor, setTaggingFor] = useState(null);
  const [managingTags, setManagingTags] = useState(false);
  /** The selection the Send message box is open for (20f-i). */
  const [messageFor, setMessageFor] = useState(null);
  /** The selection the Ask to add card box is open for (18d-vii). */
  const [cardAskFor, setCardAskFor] = useState(null);
  /** The selection the Meal plan box is open for (24a-ii). */
  const [mealPlanFor, setMealPlanFor] = useState(null); // the selection the Fitness plan box is open for (24c: meal or run)
  /** The newest request for a page: an answer to an older one is dropped. */
  const latest = useRef(0);
  /** How many names were loaded when a change asked for the list again, so the re-read
   *  walks as many pages and staff keep their place. Zero for a new filter. */
  const keepLoaded = useRef(0);

  // The header's Import and Add member open their boxes here.
  useEffect(() => {
    if (action === null) return;
    if (action === 'import') setImporting(true);
    if (action === 'add') setOpenId(null);
    onActionTaken();
  }, [action, onActionTaken]);

  useEffect(() => {
    if (gymId === null) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getMemberList(gymId))
      .then(
        (res) => {
          if (!live) return;
          setList(res.data.list);
          setListError(null);
        },
        (err) => {
          if (live) setListError(errorText(err, "We couldn't load your list."));
        },
      );
    return () => {
      live = false;
    };
  }, [gymId, refreshKey, tick]);

  /** The gym's tags as they now stand: a deleted tag stops being the filter, a renamed one
   *  shows its new name. */
  const tagsChanged = useCallback((tags) => {
    setGymTags(tags);
    setFilters((f) => filtersWithTags(f, tags));
  }, []);
  // The gym's tags, read again after anything that can change who holds one.
  useEffect(() => {
    if (gymId === null) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => orgService.getGymTags(gymId))
      .then((res) => res.data.tags)
      .then(
        (tags) => {
          if (live) tagsChanged(tags);
        },
        // The Filter then shows no tags, and the Tags box still takes a new one.
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [gymId, refreshKey, tick, tagsTick, tagsChanged]);

  // The search goes to the server once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.query === typed ? f : { ...f, query: typed }));
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    if (gymId === null) return undefined;
    latest.current += 1;
    const asked = latest.current;
    const want = keepLoaded.current;
    keepLoaded.current = 0;
    const read = async () => {
      let p = (await orgService.getMemberListEntries(gymId, entriesQueryString(filters))).data.page;
      let entries = p.entries;
      let pages = 1;
      while (entries.length < want && pages < RELOAD_PAGES_MAX && p.cursor !== null && latest.current === asked) {
        pages += 1;
        p = (await orgService.getMemberListEntries(gymId, entriesQueryString(filters, p.cursor))).data.page;
        entries = [...entries, ...p.entries];
      }
      return { entries, total: p.total, cursor: p.cursor };
    };
    Promise.resolve()
      .then(read)
      .then(
        (got) => {
          if (latest.current !== asked) return;
          setPage({ loading: false, error: null, ...got });
        },
        (err) => {
          if (latest.current !== asked) return;
          setPage({ loading: false, error: errorText(err, "We couldn't load your list."), entries: [], total: 0, cursor: null });
        },
      );
    return undefined;
  }, [gymId, filters, refreshKey, tick]);

  // Invite's number follows the gym's own words ticked; the search and the App words
  // do not choose who is invited, so they do not ask again.
  const inviteKey = inviteQueryString(filters);
  const pastShown = filters.records !== 'current';
  useEffect(() => {
    if (gymId === null || pastShown) return undefined;
    let live = true;
    setInvitePreview(null);
    Promise.resolve()
      .then(() => orgService.getInvitePreview(gymId, inviteKey))
      .then((res) => res.data.preview)
      .then(
        (got) => {
          if (live) setInvitePreview(got);
        },
        // The button then reads "Invite", and the box asks again when it opens.
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [gymId, inviteKey, pastShown, refreshKey, tick]);

  const change = (next) => {
    setPage((p) => ({ ...p, loading: true }));
    setTidyNote(null);
    setFilters(next);
  };

  const loadMore = async () => {
    if (page.cursor === null || loadingMore) return;
    const asked = latest.current;
    setLoadingMore(true);
    try {
      const res = await orgService.getMemberListEntries(gymId, entriesQueryString(filters, page.cursor));
      if (latest.current !== asked) return;
      const p = res.data.page;
      setPage((prev) => ({ ...prev, entries: [...prev.entries, ...p.entries], total: p.total, cursor: p.cursor }));
    } catch (err) {
      if (latest.current === asked) setPage((prev) => ({ ...prev, error: errorText(err, "We couldn't load any more.") }));
    } finally {
      setLoadingMore(false);
    }
  };

  const current = filters.records === 'current';
  const former = list?.counts.former ?? 0;
  const empty = filtersAreEmpty(filters);
  // What is ticked, as the "Showing:" line; the search has its own box.
  const shown = activeFilters(filters, words);
  // One press for one kind of person (V3a-i); with one on, its chip says what is shown.
  const quick = quickFilters(list, filters);
  const quickOn = quick.some((q) => q.on && q.key !== 'everyone');
  const clearAll = () => {
    setTyped('');
    change({ ...EMPTY_FILTERS });
  };
  // ── Selecting people (§18.5) ──
  const mine = sel.for === filters ? sel : { for: filters, ticked: NOBODY, all: null };
  const ticked = mine.ticked;
  const all = mine.all;
  const picked = selectedCount(ticked, all);
  const selection = useMemo(() => selectionOf(ticked, all), [ticked, all]);
  const loadedIds = page.entries.map((e) => e.entryId);
  const { pageIds, pageTicked } = pageTickState(loadedIds, ticked, all);
  const headState = pageTicked ? 'on' : picked > 0 ? 'some' : 'off';
  const rowPicked = (id) => all !== null || ticked.has(id);
  const clearSelection = () => {
    setSel({ for: filters, ticked: NOBODY, all: null });
    setSelNote(null);
  };
  const tickPage = () => {
    if (pageTicked) {
      clearSelection();
      return;
    }
    setSel({ for: filters, ticked: new Set(pageIds), all: null });
    setSelNote(null);
  };
  const tooMany = `You can select up to ${count(MEMBER_LIST_TICKED_MAX)} ${words.people} one at a time. To select more, tick the box at the top, then Select all.`;
  const tickRow = (id) => {
    // From "Select all", unticking one leaves the rest of the rows shown ticked, as many
    // as can be ticked one by one.
    if (all !== null) {
      setSel({ for: filters, ticked: untickFromAll(loadedIds, id), all: null });
      setSelNote(loadedIds.length > MEMBER_LIST_TICKED_MAX ? tooMany : null);
      return;
    }
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else if (next.size >= MEMBER_LIST_TICKED_MAX) {
      setSelNote(tooMany);
      return;
    } else next.add(id);
    setSel({ for: filters, ticked: next, all: null });
    setSelNote(null);
  };
  const selectEveryone = async () => {
    const asked = filters;
    const filter = selectionFilter(asked);
    setSelecting(true);
    setSelNote(null);
    try {
      const res = await orgService.selectAllMembers(gymId, filter);
      setSel({ for: asked, ticked: NOBODY, all: { filter, ...res.data.selection } });
    } catch (err) {
      setSelNote(errorText(err, `We couldn't select all the ${words.people}. Please try again.`));
    } finally {
      setSelecting(false);
    }
  };
  // A "Select all" whose people changed: it now holds the server's new count.
  const selectionMoved = useCallback((fresh) => {
    setSel((s) => (s.all === null ? s : { ...s, all: { ...s.all, count: fresh.count, digest: fresh.digest } }));
  }, []);
  /** Export CSV of `chosen`: the people selected, or, from the toolbar with nobody
   *  selected, everyone the list shows now (Kd, 2026-09-28: there by default). */
  const download = async (chosen = selection) => {
    if (downloading) return;
    setDownloading(true);
    setSelNote(null);
    try {
      let asked = chosen;
      if (asked === null) {
        const filter = selectionFilter(filters);
        const res = await orgService.selectAllMembers(gymId, filter);
        asked = { kind: 'all', filter, ...res.data.selection };
      }
      const file = await orgService.downloadMembersCsv(gymId, asked);
      saveFile(file.blob, file.filename);
    } catch (raw) {
      const err = await blobError(raw);
      const fresh = selectionChanged(err);
      if (fresh !== null) {
        selectionMoved(fresh);
        setSelNote(`The ${words.people} you selected have changed, so nothing was downloaded. ${count(fresh.count)} are selected now.`);
      } else {
        setSelNote(errorText(err, "We couldn't download the file. Please try again."));
      }
    } finally {
      setDownloading(false);
    }
  };
  const matchWord = filtersAreEmpty(filters) ? '' : ' that match';
  // The Remove box reads and presses for the people selected now; a "Select all" that moved
  // gives a new selection, and so a new read.
  const loadRemove = useCallback(
    () => (removeOver ? orgService.previewRemoveSelected(gymId, removeFor, true) : orgService.previewRemoveSelected(gymId, removeFor)).then((res) => res.data.preview),
    [gymId, removeFor, removeOver],
  );
  const pressRemove = useCallback(
    (digest, large) =>
      (removeOver ? orgService.removeSelected(gymId, removeFor, digest, large, true) : orgService.removeSelected(gymId, removeFor, digest, large)).then((res) => res.data.removed),
    [gymId, removeFor, removeOver],
  );
  const loadDelete = useCallback(() => orgService.previewDeleteSelected(gymId, deleteFor).then((res) => res.data.preview), [gymId, deleteFor]);
  const pressDelete = useCallback((digest) => orgService.deleteSelected(gymId, deleteFor, digest).then((res) => res.data.done), [gymId, deleteFor]);
  // ── Members whose membership is over (21c-iii) ──
  const overView = filters.records === 'current' && filters.over;
  const overCount = list?.over?.count ?? 0;
  const reviewOver = () => {
    setTyped('');
    change({ ...EMPTY_FILTERS, over: true });
  };
  const owingCount = list?.over?.owing ?? 0;
  const owingView = filters.records === 'current' && filters.overOwing;
  const showOwing = () => {
    setTyped('');
    change({ ...EMPTY_FILTERS, overOwing: true });
  };
  /** Remove for `chosen`: from the list of members whose membership is over, only those
   *  whose membership still is. */
  const openRemove = (chosen) => {
    setTidyNote(null);
    setRemoveOver(overView);
    setRemoveFor(chosen);
  };
  /** Keep on list for `chosen`; `name` when it is one row's own button. */
  const keepOnList = async (chosen, name = null) => {
    if (keeping || chosen === null) return;
    setKeeping(true);
    setTidyNote(null);
    setSelNote(null);
    try {
      const res = await orgService.keepMembersListed(gymId, chosen);
      setTidyNote(keptListedLine(res.data.done, words, name));
      setSel({ for: filters, ticked: NOBODY, all: null });
      keepLoaded.current = page.entries.length;
      setTick((n) => n + 1);
    } catch (err) {
      const fresh = selectionChanged(err);
      if (fresh !== null) {
        selectionMoved(fresh);
        setTidyNote(`The ${words.people} you selected have changed, so nothing was done. ${count(fresh.count)} are selected now.`);
      } else {
        setTidyNote(errorText(err, "We couldn't keep them on your list. Please try again."));
      }
    } finally {
      setKeeping(false);
    }
  };
  const removeMoved = useCallback(
    (fresh) => {
      selectionMoved(fresh);
      setRemoveFor((r) => (r === null || r.kind !== 'all' ? r : { ...r, count: fresh.count, digest: fresh.digest }));
    },
    [selectionMoved],
  );
  const deleteMoved = useCallback(
    (fresh) => {
      selectionMoved(fresh);
      setDeleteFor((r) => (r === null || r.kind !== 'all' ? r : { ...r, count: fresh.count, digest: fresh.digest }));
    },
    [selectionMoved],
  );
  const removedSelected = useCallback(() => {
    setSel({ for: filters, ticked: NOBODY, all: null });
    keepLoaded.current = page.entries.length;
    setTick((n) => n + 1);
    onRosterChanged();
  }, [filters, page.entries.length, onRosterChanged]);

  const noList = list !== null && !list.hasList && list.counts.entries === 0 && former === 0;
  const today = gymToday(gym?.timezone);
  const goneLine = noList ? goneForGoodLine(list, gym?.timezone, words.it) : null;
  const needsCheck = list?.appWords.find((w) => w.word === 'needs_check')?.count ?? 0;
  // The end of an import (18d-vii): the list showing who has no card on file, for the staff who can ask them.
  const showNoCard =
    !readOnly && typeof list?.noCard === 'number'
      ? () => {
          setImporting(false);
          setTyped('');
          change({ ...EMPTY_FILTERS, noCard: true });
        }
      : null;
  const seeWho = (word) => {
    setTyped('');
    change({ ...EMPTY_FILTERS, app: [word] });
  };

  // One box for both pages below, by its key: a first import turns the empty page into the list, and the box must stay on
  // what was imported, not start again.
  const importBox = importing ? (
    <MemberListUpload
      key="import"
      gymId={gymId}
      gym={gym}
      words={words}
      readOnly={readOnly}
      onClose={() => setImporting(false)}
      onImported={() => {
        setTick((n) => n + 1);
        onRosterChanged();
      }}
      onShowNoCard={showNoCard}
    />
  ) : null;

  if (!page.loading && page.error === null && noList) {
    return (
      <div className="flex flex-col gap-5 md:gap-6" data-testid="member-list-panel">
        <section className="c-card px-6 py-12 flex flex-col items-center gap-3 text-center">
          <span className="c-empty-ic" aria-hidden="true">
            <UserPlus size={28} />
          </span>
          <h2 className="c-h2">Your list is empty</h2>
          {goneLine ? <p className="c-s15 c-t1 max-w-[460px]" data-testid="members-gone-for-good">{goneLine}</p> : null}
          <p className="c-s15 c-t2 max-w-[460px]">Import your {words.people} from a spreadsheet, or add them one at a time.</p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2 w-full sm:w-auto">
            <button type="button" onClick={() => setImporting(true)} disabled={readOnly} className="c-btn c-btn-soft c-btn-lg">
              <Upload aria-hidden="true" className="w-4 h-4" />
              Import {words.people}
            </button>
            <button type="button" onClick={() => setOpenId(null)} disabled={readOnly} className="c-btn c-btn-s c-btn-lg">
              <UserPlus aria-hidden="true" className="w-4 h-4" />
              Add {words.person}
            </button>
          </div>
        </section>
        {emptyExtra}
        {importBox}
        {openId !== undefined ? (
          <MemberListPerson
            key={openId ?? 'new'}
            gymId={gymId}
            gym={gym}
            entryId={openId}
            canRemove={canRemove}
            list={list}
            words={words}
            readOnly={readOnly}
            onClose={() => setOpenId(undefined)}
            onChanged={() => {
              setTick((n) => n + 1);
              onRosterChanged();
            }}
          />
        ) : null}
      </div>
    );
  }

  // The list of members whose membership is over, with nobody left on it and nothing else
  // narrowing it.
  const overDone = !page.loading && page.error === null && page.entries.length === 0 && overView && shown.length === 1 && filters.query.trim() === '';

  const totalWords = !current
    ? `${count(page.total)} past ${page.total === 1 ? words.person : words.people}`
    : `${count(page.total)} ${page.total === 1 ? words.person : words.people}${empty ? ' on your list' : ' match'}`;

  /** "12 members", "1 past member". */
  const peopleWords = (k) => `${count(k)} ${current ? '' : 'past '}${k === 1 ? words.person : words.people}`;
  // The bar's buttons (§18.5): Invite and Send message only for current members and a gym
  // that can send (a past member gets no message);
  // Remove for a gym that can change its list (past members: Remove from app); Export CSV
  // always, a read-only gym included (it changes nobody).
  const barButtons = (
    <>
      {current && !readOnly ? (
        <button type="button" onClick={() => setInvitingSelected(true)} data-testid="bar-invite" className="c-btn c-btn-soft c-btn-sm">
          <Mail aria-hidden="true" className="w-4 h-4" />
          Invite to app
        </button>
      ) : null}
      {current && !readOnly ? (
        <button type="button" onClick={() => setMessageFor(selection)} data-testid="bar-message" className="c-btn c-btn-s c-btn-sm">
          <MessageSquare aria-hidden="true" className="w-4 h-4" />
          Send message
        </button>
      ) : null}
      {current && !readOnly && typeof list?.noCard === 'number' ? (
        <button type="button" onClick={() => setCardAskFor(selection)} data-testid="bar-card-ask" className="c-btn c-btn-s c-btn-sm">
          <CreditCard aria-hidden="true" className="w-4 h-4" />
          Ask to add card
        </button>
      ) : null}
      {!readOnly ? (
        <button type="button" onClick={() => openRemove(selection)} data-testid="bar-remove" className="c-btn c-btn-danger c-btn-sm">
          <UserMinus aria-hidden="true" className="w-4 h-4" />
          {current ? 'Remove' : 'Remove from app'}
        </button>
      ) : null}
      {!current && !readOnly ? (
        <button type="button" onClick={() => setDeleteFor(selection)} data-testid="bar-delete" className="c-btn c-btn-danger c-btn-sm">
          <Trash2 aria-hidden="true" className="w-4 h-4" />
          Delete permanently
        </button>
      ) : null}
      {overView && !readOnly ? (
        <button type="button" onClick={() => void keepOnList(selection)} disabled={keeping} data-testid="bar-keep" className="c-btn c-btn-s c-btn-sm">
          {keeping ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <ListChecks aria-hidden="true" className="w-4 h-4" />}
          Keep on list
        </button>
      ) : null}
      {current && !readOnly && canManagePlans(viewerPrivileges(gym)) ? (
        <button type="button" onClick={() => setMealPlanFor(selection)} data-testid="bar-fitness-plan" className="c-btn c-btn-s c-btn-sm">
          <ClipboardList aria-hidden="true" className="w-4 h-4" />
          {FITNESS_PLAN_WORDS.button}
        </button>
      ) : null}
      {!readOnly ? (
        <button type="button" onClick={() => setTaggingFor(selection)} data-testid="bar-tags" className="c-btn c-btn-s c-btn-sm">
          <Tag aria-hidden="true" className="w-4 h-4" />
          Tags
        </button>
      ) : null}
      <button type="button" onClick={() => void download(selection)} disabled={downloading} data-testid="bar-download" className="c-btn c-btn-s c-btn-sm">
        {downloading ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Download aria-hidden="true" className="w-4 h-4" />}
        Export CSV
      </button>
      <button type="button" onClick={clearSelection} className="c-btn c-btn-sm c-btn-link">
        Clear
      </button>
    </>
  );
  // Gmail's line under the bar: the page is selected, and everyone can be.
  let selectLine = null;
  if (all !== null) {
    selectLine = (
      <>
        <span>{`All ${peopleWords(all.count)}${matchWord} ${all.count === 1 ? 'is' : 'are'} selected.`}</span>
        <button type="button" onClick={clearSelection} className="c-btn-link c-w6">
          Clear
        </button>
      </>
    );
  } else if (pageTicked && page.total > ticked.size) {
    selectLine = (
      <>
        <span>
          {ticked.size < loadedIds.length
            ? `The first ${peopleWords(ticked.size)} shown are selected.`
            : `All ${peopleWords(ticked.size)} on this page ${ticked.size === 1 ? 'is' : 'are'} selected.`}
        </span>
        <button type="button" onClick={() => void selectEveryone()} disabled={selecting} data-testid="select-everyone" className="c-btn-link c-w6">
          {`Select all ${peopleWords(page.total)}${matchWord}`}
        </button>
      </>
    );
  }

  // Who needs a look and how many are shown: at the end of the quick filters' line, or of the tools' where there is none.
  const totals = (
    <span className="flex items-center gap-3 ml-auto md:min-h-10">
      {/* Check these (§18.2), as one quiet link beside the count, as Leads keeps its
          own line: it shows the people whose tag carries a ⚠. */}
      {needsCheck > 0 && current ? (
        <button
          type="button"
          onClick={() => seeWho('needs_check')}
          data-testid="check-these"
          className="c-btn-link c-s14 c-w6 flex items-center gap-1.5 whitespace-nowrap"
          style={{ color: 'var(--warn)' }}
        >
          <AlertTriangle aria-hidden="true" className="w-4 h-4" />
          {`${count(needsCheck)} need${needsCheck === 1 ? 's' : ''} attention`}
        </button>
      ) : null}
      {!page.loading && page.error === null ? (
        <span className="c-s14 c-t2 c-num text-right whitespace-nowrap" data-testid="list-total">
          {totalWords}
        </span>
      ) : null}
    </span>
  );

  const notices = [
    (list?.review?.count ?? 0) > 0 ? { key: 'review', node: <ReviewSign review={list.review} words={words} /> } : null,
    (list?.duplicates?.count ?? 0) > 0 ? { key: 'duplicates', node: <DuplicatesSign duplicates={list.duplicates} /> } : null,
    ...renewalSigns.map((sign) => ({
      key: sign.key,
      node: <RenewalsSign sign={sign} to={opensMemberships ? membershipBoxTo(gym.slug, sign.typeId, sign.word) : null} off={readOnly} />,
    })),
    ...(giveLines ?? []).map((line) => ({ key: line.key, node: <GiveSign line={line} to={opensMemberships ? membershipStepTo(gym.slug, line) : null} off={readOnly} /> })),
    overCount > 0 || owingCount > 0
      ? {
          key: 'over',
          keep: overView || owingView,
          node: (
            <OverSign
              sign={overSignWords(overCount, words, { inView: overView, readOnly, owing: owingCount, owingInView: owingView })}
              onReview={reviewOver}
              onShowOwing={showOwing}
            />
          ),
        }
      : null,
  ].filter((notice) => notice !== null);

  return (
    <div className={`flex flex-col gap-4 ${picked > 0 ? 'pb-32 md:pb-0' : ''}`} data-testid="member-list-panel">
      <ListNotices notices={notices} />
      {/* The toolbar stays at the top of the screen on a computer while the list scrolls, and
          with people selected the bar over them sits in it (Kd, 2026-09-28: at the bottom of
          the list he had to scroll back up to act), as Gmail and HubSpot keep theirs. */}
      <div className="flex flex-col gap-3 c-sticky-tools">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-3">
          <label className="c-search w-full md:w-auto md:flex-1 md:min-w-[240px] md:max-w-[460px]">
            <Search aria-hidden="true" className="w-[18px] h-[18px]" />
            <input
              type="search"
              aria-label={say`Search your ${words.people} by name, email, phone or member number`}
              maxLength={MEMBER_LIST_QUERY_MAX_CHARS}
              placeholder={phone ? 'Search' : say('Search by name, email, phone or member number')}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
              }}
              className="c-input"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 md:contents">
            <button type="button" aria-haspopup="dialog" onClick={() => setFiltering(true)} className="c-btn c-btn-s c-btn-lg">
              <SlidersHorizontal aria-hidden="true" className="w-4 h-4" />
              {shown.length > 0 ? `Filter · ${String(shown.length)}` : 'Filter'}
            </button>
            {/* With people selected, the bar's Invite and Export are the ones: two buttons
                with one name acting on two different sets would be a guess for staff, and
                nothing may happen to anyone who was not ticked (CLAUDE.md §4). */}
            {current && picked === 0 ? (
              <button type="button" onClick={() => setInviting(true)} disabled={readOnly} data-testid="invite-button" className="c-btn c-btn-soft c-btn-lg">
                <Mail aria-hidden="true" className="w-4 h-4" />
                Invite to app
              </button>
            ) : null}
            {page.total > 0 && picked === 0 ? (
              <button type="button" onClick={() => void download(null)} disabled={downloading} data-testid="download-shown" className="c-btn c-btn-s c-btn-lg">
                {downloading ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Download aria-hidden="true" className="w-4 h-4" />}
                Export CSV
              </button>
            ) : null}
            {/* What the gym has sent (20f-ii), for staff who may send: `sentMessagesTo` is its
                page, given only to them. It stays with people ticked: it acts on nobody. */}
            {current && sentMessagesTo !== null ? (
              <Link to={sentMessagesTo} data-testid="sent-messages" className="c-btn c-btn-s c-btn-sm">
                <MessageSquare aria-hidden="true" className="w-4 h-4" />
                Sent messages
              </Link>
            ) : null}
            {quick.length > 1 ? null : totals}
          </div>
        </div>

        {quick.length > 1 ? (
          <div className="flex flex-wrap md:flex-nowrap items-center md:items-end gap-x-4 gap-y-2">
            {/* On a phone one line that slides sideways, as the phone's own apps draw them. */}
            <div className="c-quick" role="group" aria-label="Quick filters" data-testid="quick-filters">
              {quick.map((q) => (
                <button
                  key={q.key}
                  type="button"
                  aria-pressed={q.on}
                  onClick={() => {
                    if (q.key !== 'everyone' || !q.on) change(q.next);
                  }}
                  data-testid={`quick-${q.key}`}
                  className={q.on ? 'c-chip c-chip-on' : 'c-chip'}
                >
                  {q.warn ? <span className="c-dot c-dot-warn" aria-hidden="true" /> : null}
                  {q.text}{q.count !== null ? ' ' : null}
                  {q.count !== null ? <span className="c-n">{count(q.count)}</span> : null}
                </button>
              ))}
              <span className="c-s14 c-t2">Quick filters</span>
            </div>
            {totals}
          </div>
        ) : null}

        {shown.length > 0 && !quickOn ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="showing">
            <span className="c-s14 c-t3">Showing:</span>
            {shown.map((f) => (
              <button key={f.key} type="button" aria-label={`Stop showing only ${f.text}`} onClick={() => change(f.without)} className="c-chip c-chip-on">
                {f.text}
                <X aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            ))}
            <button type="button" onClick={clearAll} className="c-btn c-btn-sm c-btn-link">
              Clear
            </button>
          </div>
        ) : null}

        {picked > 0 && !page.loading && page.entries.length > 0 ? (
          <div className="hidden md:block c-card overflow-hidden">
            <div className="c-selbar c-selbar-top" data-testid="sel-bar">
              <span className="c-s14 c-w6 c-t1 flex-grow" data-testid="sel-count">
                {selectedWords(picked)}
              </span>
              {barButtons}
            </div>
          </div>
        ) : null}
      </div>

      {listError !== null ? <p className="c-s14 c-t2">{listError}</p> : null}

      {selNote !== null ? (
        <p className="c-s14 c-t1" role="status" data-testid="selection-note">
          {selNote}
        </p>
      ) : null}

      {invitingSelected && selection !== null ? (
        <MemberListInvite
          gymId={gymId}
          gym={gym}
          list={list}
          filters={filters}
          words={words}
          readOnly={readOnly}
          canRemove={canRemove}
          preview={null}
          selection={selection}
          onSelectionChanged={selectionMoved}
          onSent={() => {
            keepLoaded.current = page.entries.length;
            setTick((n) => n + 1);
          }}
          onListChanged={() => {
            keepLoaded.current = page.entries.length;
            setTick((n) => n + 1);
            onRosterChanged();
          }}
          onClose={() => setInvitingSelected(false)}
        />
      ) : null}

      {removeFor !== null ? (
        <MemberListRemove
          door={current ? 'list' : 'past'}
          gym={gym}
          words={words}
          load={loadRemove}
          press={pressRemove}
          onSelectionChanged={removeMoved}
          onRemoved={removedSelected}
          onClose={() => setRemoveFor(null)}
          onSeePast={() => {
            setRemoveFor(null);
            setTyped('');
            change({ ...EMPTY_FILTERS, records: 'former' });
          }}
        />
      ) : null}

      {deleteFor !== null ? (
        <MemberListDelete
          words={words}
          load={loadDelete}
          press={pressDelete}
          onSelectionChanged={deleteMoved}
          onDeleted={removedSelected}
          onClose={() => setDeleteFor(null)}
          squareTo={placeFor(gym?.slug, viewerPrivileges(gym), 'payments')}
        />
      ) : null}

      {taggingFor !== null ? (
        <MemberTagsSelected
          gymId={gymId}
          selection={taggingFor}
          picked={picked}
          gymTags={gymTags}
          onSelectionChanged={(fresh) => {
            selectionMoved(fresh);
            setTaggingFor((was) => (was !== null && was.kind === 'all' ? { ...was, count: fresh.count, digest: fresh.digest } : was));
          }}
          onDone={(answer) => {
            tagsChanged(answer.tags);
            // A list shown by a tag has other people on it now.
            if (filters.tag !== null) {
              setSel({ for: filters, ticked: NOBODY, all: null });
              keepLoaded.current = page.entries.length;
              setTick((n) => n + 1);
            }
          }}
          onClose={() => setTaggingFor(null)}
        />
      ) : null}

      {messageFor !== null ? (
        <MemberListMessage
          gymId={gymId}
          selection={messageFor}
          picked={picked}
          sentMessagesTo={sentMessagesTo}
          onSelectionChanged={(fresh) => {
            selectionMoved(fresh);
            setMessageFor(null);
          }}
          onInvite={() => {
            setMessageFor(null);
            setInvitingSelected(true);
          }}
          onOpenPerson={(entryId) => {
            setMessageFor(null);
            setOpenId(entryId);
          }}
          onClose={() => setMessageFor(null)}
        />
      ) : null}

      {cardAskFor !== null ? (
        <MemberListCardAsk
          gymId={gymId}
          selection={cardAskFor}
          picked={picked}
          today={today}
          onSelectionChanged={(fresh) => {
            selectionMoved(fresh);
            setCardAskFor(null);
          }}
          onInvite={() => {
            setCardAskFor(null);
            setInvitingSelected(true);
          }}
          onOpenPerson={(entryId) => {
            setCardAskFor(null);
            setOpenId(entryId);
          }}
          onClose={() => setCardAskFor(null)}
        />
      ) : null}

      {mealPlanFor !== null ? (
        <GivePlanSheet
          gymId={gymId}
          gymSlug={gym?.slug ?? ''}
          selection={mealPlanFor}
          words={words}
          onSelectionChanged={(fresh) => {
            selectionMoved(fresh);
            setMealPlanFor(null);
          }}
          onClose={() => setMealPlanFor(null)}
        />
      ) : null}

      {managingTags ? (
        <MemberTagsManage gymId={gymId} gymTags={gymTags} words={words} readOnly={readOnly} onChanged={tagsChanged} onClose={() => setManagingTags(false)} />
      ) : null}

      {inviting ? (
        <MemberListInvite
          gymId={gymId}
          gym={gym}
          list={list}
          filters={filters}
          words={words}
          readOnly={readOnly}
          canRemove={canRemove}
          preview={invitePreview}
          onSent={() => {
            keepLoaded.current = page.entries.length;
            setTick((n) => n + 1);
          }}
          onListChanged={() => {
            keepLoaded.current = page.entries.length;
            setTick((n) => n + 1);
            onRosterChanged();
          }}
          onClose={() => setInviting(false)}
        />
      ) : null}

      {filtering ? (
        <FilterBox
          list={list}
          gymTags={gymTags}
          filters={filters}
          words={words}
          total={page.loading ? null : page.total}
          onChange={change}
          onClear={clearAll}
          onClose={() => setFiltering(false)}
          onManageTags={() => {
            setFiltering(false);
            setManagingTags(true);
          }}
        />
      ) : null}

      {importBox}

      {tidyNote !== null ? (
        <p className="c-s14 c-t1" role="status" data-testid="tidy-note" ref={tidyNoteRef}>
          {tidyNote}
        </p>
      ) : null}

      {page.loading ? <ConsoleLoading label="Loading your list…" newLook /> : null}

      {page.error !== null ? <ConsoleFailed message={page.error} onRetry={() => setTick((n) => n + 1)} newLook /> : null}

      {!page.loading && page.entries.length > 0 ? (
        <section className="c-card overflow-hidden md:overflow-x-auto c-member-table">
          <div className="hidden md:flex items-center pl-1" data-testid="list-head">
            <Tick state={headState} label={pageTicked ? 'Clear the selection' : `Select every ${words.person} on this page`} onClick={tickPage} />
            <div className={`c-member-grid ${current ? '' : 'c-member-grid-past'} c-th grid flex-grow pr-5 py-2.5`}>
              <span style={{ gridArea: 'who' }}>Name</span>
              <span style={{ gridArea: 'type' }}>Membership</span>
              <span style={{ gridArea: 'status' }}>Status</span>
              {current ? null : <span style={{ gridArea: 'ends' }}>Past {words.person} since</span>}
              <span style={{ gridArea: 'app' }}>App</span>
            </div>
          </div>
          {selectLine !== null ? (
            <div className="c-s14 c-t2 flex flex-wrap justify-center gap-x-2 gap-y-1 px-4 py-2.5 border-b text-center" style={{ borderColor: 'var(--line)' }} data-testid="select-line">
              {selectLine}
            </div>
          ) : null}
          <ul>
            {page.entries.map((e, i) => {
              const app = appView(e.app, today, gym?.timezone);
              const past = e.formerAt !== null;
              // What the membership they hold says, or the gym's own words (23a-i).
              const cells = rowCells(e, today);
              // One pill when all is well ("Active · Paid"); a payment due or overdue is a
              // pill of its own, amber or red.
              const { status, pay } = memberStatus(cells, past, (e.held ?? null) !== null);
              // A phone's one line ends with the payment; one that is owed is its pill there too.
              const owed = !past && cells.owes ? pay : null;
              const line = rowWords(e, today, words.person, gym?.timezone);
              return (
                <li
                  key={e.entryId}
                  className={`c-lit flex flex-col ${i > 0 ? 'border-t' : 'md:border-t'} ${rowPicked(e.entryId) ? 'c-picked' : ''}`}
                  style={{ borderColor: 'var(--line)' }}
                >
                  <div className="flex items-start md:items-center pl-1">
                  <span className="pt-1 md:pt-0">
                    <Tick state={rowPicked(e.entryId) ? 'on' : 'off'} label={`Select ${e.fullName || 'this person'}`} onClick={() => tickRow(e.entryId)} />
                  </span>
                  <button
                    type="button"
                    data-testid="list-row"
                    onClick={() => setOpenId(e.entryId)}
                    className={`c-member-grid ${past ? 'c-member-grid-past' : ''} grid flex-grow min-w-0 text-left min-h-11 pr-4 py-2.5 md:pr-5 md:py-1`}
                  >
                    <span className="flex items-center gap-3 min-w-0" style={{ gridArea: 'who' }}>
                    <span className={avatarClass(e.fullName, 'c-avatar-sm c-avatar-md')} aria-hidden="true">
                      {initialsOf(e.fullName || '')}
                    </span>
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className="c-s15 c-w6 c-t1 c-ell">{e.fullName || 'No name'}</span>
                      <span className="c-s14 c-t2 c-ell">{contactWords(e)}</span>
                      {/* Under the name and never beside it, so the tag never cuts a name short. */}
                      {e.needsReview ? (
                        <span className="c-tag c-tag-warn self-start mt-1" data-testid="review-tag">
                          Review needed
                        </span>
                      ) : null}
                      {/* A past member who left a bill unpaid (18a-ii): said here at every width,
                          since a past member's row has no Payment column. */}
                      {past && cells.owes ? (
                        <span className={`c-tag ${cells.overdue ? 'c-tag-bad' : 'c-tag-warn'} self-start mt-1`} data-testid="owes-tag">
                          {cells.payment}
                        </span>
                      ) : null}
                      {/* Somebody who also runs the gym (Kd's 4a-ii click-through). */}
                      {staffTag(e, words) !== null ? (
                        <span className="c-tag c-tag-soft self-start mt-1" data-testid="staff-tag">
                          {staffTag(e, words)}
                        </span>
                      ) : null}
                    </span>
                    </span>
                    <span className="md:hidden min-w-0 c-s14 c-t2" style={{ gridArea: 'words' }}>
                      {(owed === null ? line : line.slice(0, -1)).join(' · ')}{' '}
                      {owed !== null ? <StatusPill tone={owed.tone}>{owed.words}</StatusPill> : null}
                      {/* The App word ends the same line on a phone; from 768 px it has a column. */}
                      {phone ? (
                        <span className="c-member-app">
                          <AppWord view={app} />
                        </span>
                      ) : null}
                    </span>
                    <span className="hidden md:flex flex-col gap-0.5 min-w-0" style={{ gridArea: 'type' }}>
                      <span className="c-s14 c-t1 c-ell">{cells.membership ?? <span className="c-t3">—</span>}</span>
                      {!past && cells.ends !== null ? <span className="c-s14 c-t2 c-ell" data-testid="row-ends">{cells.ends}</span> : null}
                    </span>
                    <span className="hidden md:flex flex-wrap items-center gap-1 min-w-0" style={{ gridArea: 'status' }}>
                      {status !== null ? (
                        <StatusPill tone={status.tone} title={status.words}>
                          {cells.status}
                          {cells.status !== null && status.settled !== null ? ' · ' : null}
                          {status.settled !== null ? <span data-testid="row-pay">{status.settled}</span> : null}
                        </StatusPill>
                      ) : null}
                      {pay !== null ? (
                        <StatusPill tone={pay.tone} title={pay.words} data-testid="row-pay">
                          {pay.words}
                        </StatusPill>
                      ) : null}
                      {status === null && pay === null ? <span className="c-s14 c-t3">—</span> : null}
                    </span>
                    {past ? (
                      <span className="hidden md:block c-s14 c-t2 c-ell" style={{ gridArea: 'ends' }}>
                        {pastSince(e, gym?.timezone)}
                      </span>
                    ) : null}
                    {phone ? null : (
                      <span className="pt-1 md:pt-0 min-w-0" style={{ gridArea: 'app' }}>
                        <AppWord view={app} />
                      </span>
                    )}
                    <ChevronRight aria-hidden="true" className="w-[18px] h-[18px] c-t3 self-center" style={{ gridArea: 'go' }} />
                  </button>
                  </div>
                  {/* One by one (21c-iii): what can be done with this person, under their
                      own row. With people ticked, the bar's buttons act on those instead. */}
                  {overView && !readOnly && picked === 0 ? (
                    <div className="flex flex-wrap gap-1 pl-12 pr-4 pb-3.5 md:pb-3" data-testid="over-actions">
                      <button
                        type="button"
                        onClick={() => {
                          setTidyNote(null);
                          setAddFor(e.entryId);
                          setOpenId(e.entryId);
                        }}
                        aria-label={`Renew ${e.fullName || 'this person'}'s membership`}
                        data-testid="over-add"
                        className="c-btn c-btn-soft c-btn-xs"
                      >
                        Renew
                      </button>
                      <button
                        type="button"
                        onClick={() => openRemove({ kind: 'ticked', entryIds: [e.entryId] })}
                        aria-label={`Remove ${e.fullName || 'this person'}`}
                        data-testid="over-remove"
                        className="c-btn c-btn-danger c-btn-xs"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => void keepOnList({ kind: 'ticked', entryIds: [e.entryId] }, e.fullName || null)}
                        disabled={keeping}
                        aria-label={`Keep ${e.fullName || 'this person'} on your list`}
                        data-testid="over-keep"
                        className="c-btn c-btn-s c-btn-xs"
                      >
                        Keep on list
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <ScrollJump raised={picked > 0 ? 'rows' : false} />

      {/* The bar on a phone, just above the tab bar (§18.5). */}
      {picked > 0 ? (
        <div className="c-selbar c-selbar-phone c-selbar-rows" data-testid="sel-bar-phone">
          <Tick state={headState} label={pageTicked ? 'Clear the selection' : `Select every ${words.person} on this page`} onClick={tickPage} />
          <span className="c-s14 c-w6 c-t1 flex-grow">{selectedWords(picked)}</span>
          {barButtons}
        </div>
      ) : null}

      {!page.loading && page.error === null && page.entries.length === 0 && !overDone ? (
        <p className="c-s14 c-t2">{current ? `No ${words.people} match.` : `No past ${words.people} match.`}</p>
      ) : null}
      {/* The last person dealt with: the list says so, with the way back to everybody. */}
      {overDone ? (
        <div className="flex flex-col items-start gap-2" data-testid="over-done">
          <p className="c-s14 c-t2 m-0">{`Nobody is left to review. ${words.peopleCap} who still owe a payment, and ${words.people} you kept on your list, are not shown here.`}</p>
          <button type="button" onClick={clearAll} className="c-btn c-btn-s c-btn-lg">
            {`Show all ${words.people}`}
          </button>
        </div>
      ) : null}

      {!page.loading && page.cursor !== null ? (
        <LoadMore shown={`Showing ${count(page.entries.length)} of ${count(page.total)}`} busy={loadingMore} onClick={loadMore} />
      ) : null}

      {openId !== undefined ? (
        <MemberListPerson
          key={openId ?? 'new'}
          gymId={gymId}
          gym={gym}
          entryId={openId}
          canRemove={canRemove}
          list={list}
          words={words}
          readOnly={readOnly}
          addMembership={addFor !== null && addFor === openId}
          addType={addAsked !== null && addAsked.entryId === openId ? addAsked.typeId : null}
          startNote={addAsked !== null && addAsked.entryId === openId ? addAsked.note : null}
          onClose={() => {
            setOpenId(undefined);
            setAddFor(null);
            setAddAsked(null);
            // Their page can add a tag or take one off: the counts, and a list shown by a tag.
            setTagsTick((n) => n + 1);
            if (filters.tag !== null) {
              keepLoaded.current = page.entries.length;
              setTick((n) => n + 1);
            }
          }}
          onChanged={() => {
            keepLoaded.current = page.entries.length;
            setTick((n) => n + 1);
            onRosterChanged();
          }}
        />
      ) : null}
    </div>
  );
}
