import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { orgWords } from '@app/shared';
import { NavLink, Link, useLocation, useParams } from 'react-router-dom';
import { Bell, Search, Building2, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, ChevronsUpDown, CircleCheck, Ellipsis, LogOut, Plus, UserRound } from 'lucide-react';
import AskName from './AskName';
import BellNote from './BellNote';
import ConsoleBanner from './ConsoleBanner';
import { BusinessTermsLine } from './BusinessTerms';
import ConsolePageGuard from './ConsolePageGuard';
import PlanModal from './PlanModal';
import SizeDecisionPrompt from './SizeDecisionPrompt';
import { OpenUnder } from './ConsoleBoxes';
import { PAGE_ICONS } from './consoleIcons';
import { railScroller, scrollToShow } from './railScroll';
import { useSlimMenu } from './slimMenu';
import { useBellNote } from './useBellNote';
import { useAuth } from '../../context/AuthContext';
import { useConsoleOrg } from '../../pages/console/useConsoleOrg';
import ClosedBusiness from './ClosedBusiness';
import { useConsoleSignOut } from '../../pages/console/consoleSignOut';
import { needsName } from '../../pages/console/useOwnName';
import { consoleMenu, menuGroups, moreIsCurrent, partClass, readFolded, writeFolded } from '../../pages/console/consoleMenu';
import { newMenu } from '../../pages/console/consoleNew';
import { attentionLines, bellLabel, countText, menuCounts, moreCount, seesAnyPart } from '../../pages/console/attentionView';
import { AttentionContext, useAttentionRead } from '../../pages/console/useAttention';
import MenuCount from './MenuCount';
import RailMore from './RailMore';
import RailTip from './RailTip';
import SetupTag from './SetupTag';
import StaffClock from './StaffClock';
import { SwitchPersonAsk, SwitchPersonButton, SwitchPersonPress } from './SwitchPerson';
import { usePaymentSetup } from '../../pages/console/usePaymentSetup';
import SearchField from './ConsoleSearch';
import { opensSearch, pageNote, searchCatalogue, searchKeysLabel } from '../../pages/console/searchPlaces';
import { searchFindsPeople, searchPlaceholder } from '../../pages/console/searchPeople';
import { initialsOf } from '../../pages/console/memberListPeople';
import { orgTypeLabel, roleLabel, viewerPrivileges } from '../../pages/console/consoleView';
import { consoleIsReadOnly } from '../../pages/console/billingView';
import { PageOverContext, pageLabelFor, usePageOverShell } from './pageOver';
import { speakAs } from '../../utils/ownWords';
import LookChoice from './LookChoice';
import { useConsoleLook } from './useConsoleLook';
import './console.css';
import { avatarClass, withTone } from '../../pages/console/personTone';

// The console's own shell (spec Part 3 §3.1, §17): the menu on the left from 768 px; below
// that the gym's name on top and four tabs plus More at the bottom. It is not `AppLayout`,
// whose sidebar has no phone layout.
//
// The way out is Sign out, never a link into the member app (Kd, 2026-08-19): the login
// page's two doors are the only crossing. `logout()` also clears the door choice, which
// keeps a shared front-desk browser honest.
//
// The role comes from the same kept list of gyms the screen inside reads
// (`pages/console/consoleOrgs.js`), so the shell asks the server nothing of its own.

/** The gym's name at the top of a phone: tapping it opens "Your businesses". With no gym to name
 *  (still loading, or an address that is not one of the person's gyms) it says whose console this is. */
function GymSwitcher({ org, fallback }) {
  const title = org?.name ?? fallback;
  const label = `${title}${org?.city ? `, ${org.city}` : ''}. Switch to another business`;
  return (
    <Link to="/console" aria-label={label} className="c-topbar-gym">
      <span className="c-gymicon">
        <Building2 size={18} />
      </span>
      <span className="c-switcher-text">
        <span className="c-s16 c-w6 c-ell">{title}</span>
      </span>
      <ChevronRight size={16} style={{ color: 'var(--rail-t3)' }} />
    </Link>
  );
}

/** The gym's name at the top of the menu: pressing it makes the menu slim, and wide again (Kd, 33d-i's
 *  click-through). Your businesses is under your name at the menu's foot. */
function MenuTop({ org, fallback, slim, onPress }) {
  const place = org ? [org.city, orgTypeLabel(org.orgType)].filter(Boolean).join(' · ') : '';
  const title = org?.name ?? fallback;
  const does = slim ? 'Expand menu' : 'Collapse menu';
  // Collapsed, this is the one place in the menu that names the business; open, a long name is cut.
  const tip = `${title} · ${does}`;
  const Arrows = slim ? ChevronsRight : ChevronsLeft;
  return (
    <button type="button" className="c-switcher" title={slim ? undefined : tip} data-tip={tip} aria-label={`${title}. ${does}`} aria-expanded={!slim} onClick={onPress} data-testid="menu-top">
      <span className="c-gymicon">
        <Building2 size={20} />
      </span>
      <span className="c-switcher-text">
        <span className="c-s15 c-w6 c-ell">{title}</span>
        {place ? (
          <span className="c-s14 c-ell" style={{ color: 'var(--rail-t3)' }}>
            {place}
          </span>
        ) : null}
      </span>
      <Arrows size={18} aria-hidden="true" className="c-switcher-arrows" />
    </button>
  );
}

/** The top of the menu before a business is chosen. */
function RailTitle({ name, slim }) {
  if (!slim) return <div className="c-rail-title">{name}</div>;
  return (
    <div className="c-rail-title" data-tip={name}>
      <span className="c-gymicon">
        <Building2 size={20} aria-hidden="true" />
      </span>
      <span className="sr-only">{name}</span>
    </div>
  );
}

/** One line of the menu on a computer. What the page is for is said when it is pointed at, and to a screen reader after
 *  its name. */
function RailLink({ page, dot, orgType, slim, onPress }) {
  const Icon = PAGE_ICONS[page.key];
  const note = pageNote(page.key, orgType);
  const tip = [page.label, note, dot?.type === SetupTag ? 'Set up' : null].filter(Boolean).join(' · ');
  return (
    <NavLink to={page.to} end={page.end} onClick={(e) => onPress(e, page)} data-tip={tip} title={slim ? undefined : (note ?? undefined)} aria-description={slim ? (note ?? undefined) : undefined} className={({ isActive }) => `c-nav ${partClass(page.group)}${isActive ? ' c-nav-on' : ''}`}>
      <Icon size={18} />
      <span className="c-ell">{page.label}</span>
      {dot}
    </NavLink>
  );
}

/** The glowing dot beside Members, and what it means to a screen reader. */
function ReviewDot({ count, words }) {
  return (
    <>
      <span className="c-glow-dot" aria-hidden="true" data-testid="review-dot" />
      <span className="sr-only">{`, ${String(count)} ${count === 1 ? `${words.person} needs` : `${words.people} need`} review`}</span>
    </>
  );
}

/** The browser's own store for this device, or null where it refuses (a private window). */
function deviceStore() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** One of the menu's five groups. Pressing its heading folds it; a folded group keeps its
 *  heading, so it is one press from open again, and a dot of a page inside it (Review needed
 *  on Members) moves to the heading, so nothing waiting is folded out of sight. */
function RailGroup({ group, folded, onToggle, dot, orgType, slim, onPress }) {
  const listId = `rail-list-${group.key}`;
  const waiting = folded ? (group.pages.map((page) => dot(page)).find((d) => d !== null) ?? null) : null;
  return (
    <div role="group" aria-labelledby={`rail-grp-${group.key}`} data-part={group.label} className={`c-rail-group ${partClass(group.key)}`}>
      <p className="c-rail-grp">
        <button
          type="button"
          id={`rail-grp-${group.key}`}
          className="c-rail-grp-btn"
          aria-expanded={!folded}
          aria-controls={listId}
          onClick={onToggle}
        >
          <span className="c-rail-grp-name">
            {group.label}
            {waiting}
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </p>
      <div id={listId} className="c-rail-list" hidden={folded}>
        {group.pages.map((page) => (
          <RailLink key={page.key} page={page} dot={dot(page)} orgType={orgType} slim={slim} onPress={onPress} />
        ))}
      </div>
    </div>
  );
}

/** Who is signed in, at the top of every page on a wide computer screen: their name and role. */
function SignedInAs({ name, role }) {
  if (!name) return null;
  return (
    <span className="c-who" data-testid="signed-in-as">
      <span className="sr-only">Signed in as </span>
      <span className={avatarClass(name, 'c-who-av')} aria-hidden="true">
        {initialsOf(name)}
      </span>
      <span className="c-who-text">
        <span className="c-s15 c-w6 c-t1 c-ell">{name}</span>
        {role ? <span className="c-s14 c-t2 c-ell">{role}</span> : null}
      </span>
    </span>
  );
}

/** You, at the foot of the menu: your name and role. Pressing it opens Your account and Your
 *  organisations (on a business's pages), Switch person and Sign out. */
function YouMenu({ name, role, accountTo, onAccount, withOrganisations, signOut, switchPerson, signingOut }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const anchor = useRef(null);
  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`c-rail-me${onAccount ? ' c-rail-me-on' : ''}`}
        aria-current={onAccount ? 'page' : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip={[name || 'Your account', role].filter(Boolean).join(' · ')}
        onClick={() => setOpen((was) => !was)}
      >
        <span className={withTone(name, 'c-rail-av')} aria-hidden="true">
          {name ? initialsOf(name) : <UserRound size={16} />}
        </span>
        <span className="c-rail-you">
          <span className="c-s14 c-w6 c-ell" style={{ color: 'var(--rail-t1)' }}>
            {name || 'Your account'}
          </span>
          {role ? (
            <span className="c-s14 c-ell" style={{ color: 'var(--rail-t3)' }}>
              {role}
            </span>
          ) : null}
        </span>
        <ChevronsUpDown size={16} aria-hidden="true" />
      </button>
      {open ? (
        <OpenUnder anchorRef={anchor} label={name || 'Your account'} onClose={close}>
          <div className="c-menu-list">
            {accountTo ? (
              <Link to={accountTo} className="c-menu-row" onClick={close}>
                <UserRound size={18} aria-hidden="true" />
                Your account
              </Link>
            ) : null}
            {withOrganisations ? (
              <Link to="/console" className="c-menu-row" onClick={close}>
                <Building2 size={18} aria-hidden="true" />
                Your businesses
              </Link>
            ) : null}
            <SwitchPersonPress
              className="c-menu-row"
              onClick={() => {
                close();
                setAsking(true);
              }}
              disabled={signingOut}
            />
            <button type="button" className="c-menu-row" onClick={signOut} disabled={signingOut}>
              <LogOut size={18} aria-hidden="true" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          <LookChoice />
        </OpenUnder>
      ) : null}
      {asking ? <SwitchPersonAsk anchorRef={anchor} onClose={() => setAsking(false)} onSwitch={switchPerson} busy={signingOut} /> : null}
    </>
  );
}

/** The bell, in the bar across the top and the phone's top bar (spec Part 3 §17.11): its count
 *  is the number of kinds of thing waiting, and it opens "Needs attention" under itself, the
 *  same lines from any page, each opening the place it is dealt with. Opening it reads again.
 *  `bell`: the note that slides out of it when something new waits. */
function BellButton({ lines, onOpen, bell }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const close = () => setOpen(false);
  const openList = () => {
    bell.drop();
    onOpen();
    setOpen(true);
  };
  return (
    <span className="c-bell-spot">
      <button
        ref={anchor}
        type="button"
        className="c-bell"
        aria-label={bellLabel(lines)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="console-bell"
        onClick={() => {
          if (open) close();
          else openList();
        }}
      >
        <Bell size={20} aria-hidden="true" />
        {lines.length > 0 ? (
          <span className="c-bell-pip" aria-hidden="true">
            {countText(lines.length)}
          </span>
        ) : null}
      </button>
      {open ? (
        <OpenUnder anchorRef={anchor} label="Needs attention" onClose={close}>
          <div className="c-attn" data-testid="needs-attention">
            <div className="c-attn-head">
              <h2 className="c-s17 c-w6 c-t1">Needs attention</h2>
              {lines.length > 0 ? <span className="c-s14 c-t3">{lines.length === 1 ? '1 item' : `${String(lines.length)} items`}</span> : null}
            </div>
            {lines.length === 0 ? (
              <p className="c-attn-none c-s14 c-w6">
                <CircleCheck size={18} aria-hidden="true" />
                Nothing needs attention
              </p>
            ) : (
              lines.map((line) => (
                <div key={line.key} className="c-attn-row" data-testid="attention-line">
                  <span className={`c-attn-dot${line.tone === 'plain' ? '' : ` c-attn-dot-${line.tone}`}`} aria-hidden="true" />
                  <span className="c-attn-text">
                    <span className="c-s15 c-w6 c-t1">{line.title}</span>
                    {line.note !== null ? <span className="c-s14 c-t3">{line.note}</span> : null}
                  </span>
                  <span className="c-attn-end">
                    {line.money !== null ? <span className="c-s15 c-w6 c-t1">{line.money}</span> : null}
                    {line.to !== null ? (
                      <Link to={line.to} className="c-btn c-btn-s c-btn-sm" onClick={close} aria-label={`${line.button}: ${line.title}`}>
                        {line.button}
                      </Link>
                    ) : null}
                  </span>
                </div>
              ))
            )}
          </div>
        </OpenUnder>
      ) : (
        <BellNote bell={bell} onOpen={openList} />
      )}
    </span>
  );
}

/** New, in the bar across the top (spec Part 3 §17.11): what this person may add, each line
 *  opening that page's own box. While the business can change nothing it says why instead. */
function NewButton({ offer }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="c-btn c-btn-soft"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        <Plus size={18} aria-hidden="true" />
        New
      </button>
      {open ? (
        <OpenUnder anchorRef={anchor} label="New" onClose={close}>
          {offer.note !== null ? (
            <p className="c-s14 c-t2">{offer.note}</p>
          ) : (
            <div className="c-menu-list">
              {offer.items.map((item) => {
                const Icon = PAGE_ICONS[item.icon];
                return (
                  <Link key={item.key} to={item.to} className="c-menu-row" onClick={close}>
                    <Icon size={18} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </OpenUnder>
      ) : null}
    </>
  );
}

/** Nobody has typed this account's name yet: it is asked before a business opens, once (30a-i). The front page and Create
 *  your organisation open without it: an invitation and that form ask it themselves. */
export default function ConsoleLayout({ children }) {
  const { user } = useAuth();
  const { orgSlug } = useParams();
  const look = useConsoleLook();
  if (orgSlug !== undefined && needsName(user)) return <AskName look={look} />;
  return <ConsoleShell look={look}>{children}</ConsoleShell>;
}

function ConsoleShell({ look, children }) {
  const { orgSlug: asked } = useParams();
  const { pathname, key: visit } = useLocation();
  const { user } = useAuth();
  // Nothing is asked on `/console` and `/console/new`, which have no gym. A failed read is
  // the screen's to show; here it only means no role yet.
  const { org: found } = useConsoleOrg(asked);
  // A business KWAZO has closed (14b) has no menu, no bell and no plan box: one page says so, on every address of its console.
  const closed = found?.status === 'archived' ? found : null;
  const org = closed === null ? found : null;
  const orgSlug = closed === null ? asked : undefined;
  const { signingOut, signOut, switchPerson } = useConsoleSignOut();

  const words = orgWords(org?.orgType);
  // Every sentence of the pages inside, in this business's own word; a gym's once the console is left.
  const kind = found?.orgType;
  speakAs(kind);
  useLayoutEffect(() => {
    speakAs(kind);
    return () => speakAs(undefined);
  }, [kind]);
  // Before a business is chosen, or while it is being read, its kind is not known.
  const consoleName = org?.orgType == null ? 'Business console' : `${words.itCap} console`;
  const menu = orgSlug ? consoleMenu(orgSlug, viewerPrivileges(org), org?.orgType, org?.ownHours, org?.ownWork) : null;
  // Members glows while an import left anybody to review (5b-v-d-iv; Kd: "if gym dont see
  // them they will forget"). The server counts it only for staff who may see the list.
  const toReview = org?.membersNeedReview ?? 0;
  const reviewDot = (page) => (page.key === 'members' && toReview > 0 ? <ReviewDot count={toReview} words={words} /> : null);
  const moreOn = menu ? moreIsCurrent(menu, pathname) : false;
  const name = user?.displayName || user?.email || '';
  const role = org ? roleLabel(org.staffRole, org.orgType, org.coOwner) : '';
  const signOutWords = signingOut ? 'Signing out…' : 'Sign out';
  const offer = orgSlug ? newMenu(orgSlug, viewerPrivileges(org), org) : { items: [], note: null };
  const showNew = offer.items.length > 0 || offer.note !== null;
  // What waits (V1-d): one read for the menu's counts, the bell and More.
  const { attention, reload: reloadAttention } = useAttentionRead(org?.id ?? null, menu !== null && org != null);
  const lines = attentionLines(attention, orgSlug, viewerPrivileges(org), org?.orgType);
  const counts = menuCounts(lines);
  const showBell = menu !== null && seesAnyPart(attention);
  const bell = useBellNote(lines, org?.id ?? null, user?.id ?? null, showBell);
  // Payments overview says "Set up" until a payment provider is connected (V1-f).
  const paymentSetup = usePaymentSetup(org?.id ?? null, menu !== null && menu.pages.some((p) => p.key === 'payments'));
  // A page drawn over this one (a member's page, V2a): where it draws, the name of the page it
  // was opened from, and how many are open; while one is, the page under it is hidden as it is.
  const { setSlot: setOverSlot, hidden: overHides, closeOver, pageOver } = usePageOverShell(menu ? pageLabelFor(menu.pages, pathname) : null);
  /** A press on the menu's line for the page already open: with a person's page over it, it goes back to the page, as the
   *  link at that page's top does. A press that opens another tab or window is the browser's own. */
  const pressLine = (e, page) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (page.to.split(/[?#]/)[0] === pathname && closeOver()) e.preventDefault();
  };
  /** A page's mark in the menu: its count where something waits, else Payments overview's Set up,
   *  else Members' Review needed dot. */
  const mark = (page) => {
    if (counts[page.key] !== undefined) return <MenuCount count={counts[page.key]} />;
    if (page.key === 'payments' && paymentSetup) return <SetupTag />;
    return reviewDot(page);
  };
  const underMore = menu ? moreCount(menu.more, counts) : null;

  // Search (V1-e-i): the box in the bar, typed in where it is; on a phone the top bar's search
  // button turns the top bar into that box; Ctrl K / ⌘K puts the cursor in whichever is on screen.
  // What waits (the bell's lines) is found too.
  const catalogue = orgSlug ? searchCatalogue(orgSlug, viewerPrivileges(org), org, lines) : [];
  const [phoneSearch, setPhoneSearch] = useState(false);
  const barInput = useRef(null);
  const canSearch = menu !== null;
  useEffect(() => {
    if (!canSearch) return undefined;
    const onKey = (event) => {
      if (!opensSearch(event)) return;
      // A box open over the page (Add member, Record payment) or under a button keeps the keys:
      // nothing reaches past it. A confirmation written into the page itself does not.
      if (document.querySelector('[role="dialog"][aria-modal="true"], .c-pop') !== null) return;
      event.preventDefault();
      if (barInput.current !== null && barInput.current.offsetParent !== null) barInput.current.focus();
      else setPhoneSearch(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSearch]);
  // Another place (Back, a link, only a #section changing) closes the phone's search.
  const [searchVisit, setSearchVisit] = useState(visit);
  if (visit !== searchVisit) {
    setSearchVisit(visit);
    setPhoneSearch(false);
  }
  const findsPeople = searchFindsPeople(viewerPrivileges(org));
  const placeholder = searchPlaceholder(org?.orgType, findsPeople);
  const people = findsPeople && org?.id ? { gymId: org.id, orgType: org.orgType, timezone: org.timezone ?? null, privileges: viewerPrivileges(org), membersName: menu?.pages.find((p) => p.key === 'members')?.label ?? orgWords(org.orgType).peopleCap } : null;

  // The groups this person folded on this device, kept as they left them. The page they are on
  // is never folded away: arriving on it shows its group open for this visit only, and the
  // device keeps their choice.
  const [folded, setFolded] = useState(() => readFolded(deviceStore()));
  const { slim, named, turn: turnMenu } = useSlimMenu(deviceStore());
  const current = menu?.pages.find((p) => pathname === p.to || (!p.end && pathname.startsWith(`${p.to}/`))) ?? null;
  const currentGroup = current?.group ?? null;
  // Settings is a line of its own at the menu's foot (33d-i): being on it opens no group.
  const settings = menu?.pages.find((p) => p.key === 'settings') ?? null;
  const listed = menu ? menu.pages.filter((p) => p !== settings) : [];
  const litGroup = current === settings ? null : currentGroup;
  const [openNow, setOpenNow] = useState(null);
  const [groupSeen, setGroupSeen] = useState(null);
  if (litGroup !== groupSeen) {
    setGroupSeen(litGroup);
    setOpenNow(litGroup);
  }
  const isFolded = (key) => folded.includes(key) && openNow !== key;
  const toggleGroup = (key) => {
    if (isFolded(key)) setFolded((was) => was.filter((k) => k !== key));
    else if (folded.includes(key)) setOpenNow(null);
    else {
      setFolded((was) => [...was, key]);
      if (openNow === key) setOpenNow(null);
    }
  };
  useEffect(() => {
    writeFolded(deviceStore(), folded);
  }, [folded]);

  // A page opened from somewhere else than the menu (a button, a link, a reload) has its lit
  // line on screen in the menu too. In a short window the whole menu scrolls and its foot
  // (Settings and you) stays over it, so the line is kept clear of the foot.
  const railRef = useRef(null);
  const navRef = useRef(null);
  const footRef = useRef(null);
  const pageCount = menu ? menu.pages.length : 0;
  const showLitLine = useCallback(() => {
    const rail = railRef.current;
    const box = railScroller(rail, navRef.current);
    const on = navRef.current?.querySelector('.c-nav-on') ?? null;
    const cover = box === rail ? (footRef.current?.offsetHeight ?? 0) : 0;
    scrollToShow(box, on, 8, cover);
  }, []);
  useEffect(() => {
    showLitLine();
  }, [showLitLine, pathname, pageCount, slim]);

  // You, at the menu's foot: your name opens Your account (Delete account is in it, 19b-ii),
  // Your businesses, Switch person and Sign out.
  const you = (
    <YouMenu
      name={name}
      role={role}
      accountTo={menu ? `/console/${orgSlug}/account` : null}
      onAccount={menu !== null && pathname === `/console/${orgSlug}/account`}
      withOrganisations={menu !== null || closed !== null}
      signOut={signOut}
      switchPerson={switchPerson}
      signingOut={signingOut}
    />
  );

  return (
    <div className={`c-console t-${look}${slim ? ' c-slim' : ''}${slim && named ? ' c-slim-named' : ''}`}>
      {/* ── The menu, on a computer ─────────────────────────────────────────── */}
      <aside ref={railRef} className="c-rail" data-testid="console-rail">
        {menu ? <MenuTop org={org} fallback={consoleName} slim={slim} onPress={turnMenu} /> : <RailTitle name={consoleName} slim={slim} />}

        {menu ? (
          <nav aria-label="Console" className="c-rail-box">
            {/* Overview on top, then the five groups (spec Part 3 §17.10 rule 7). */}
            <div ref={navRef} className="c-rail-nav">
              <RailLink page={menu.pages[0]} dot={mark(menu.pages[0])} orgType={org?.orgType} slim={slim} onPress={pressLine} />
              {menuGroups(listed).map((group) => (
                <RailGroup
                  key={group.key}
                  group={group}
                  folded={!slim && isFolded(group.key)}
                  onToggle={() => toggleGroup(group.key)}
                  dot={mark}
                  orgType={org?.orgType}
                  slim={slim}
                  onPress={pressLine}
                />
              ))}
            </div>
            {/* Always on screen, however short the window: the list above scrolls on its own. */}
            <div ref={footRef} className="c-rail-foot">
              <RailMore railRef={railRef} listRef={navRef} footRef={footRef} pages={listed.map((p) => p.key).join(' ')} onShown={showLitLine} />
              {settings ? <RailLink page={settings} dot={mark(settings)} orgType={org?.orgType} slim={slim} onPress={pressLine} /> : null}
              {you}
            </div>
          </nav>
        ) : (
          <>
            <div className="c-rail-fill" />
            <div className="c-rail-foot">{you}</div>
          </>
        )}
      </aside>
      {slim && !named ? <RailTip railRef={railRef} /> : null}

      <main className={`c-main ${partClass(currentGroup)}`}>

        {/* ── The top bar, on a phone. With a gym it holds the gym's name, and Sign out is
               under More; without one (your organisations, create) Sign out is here. ── */}
        <header className="c-topbar" data-testid="console-topbar">
          {menu && phoneSearch ? (
            <SearchField key={`phone:${visit}`} phone orgSlug={orgSlug} people={people} catalogue={catalogue} placeholder={placeholder} onLeave={() => setPhoneSearch(false)} />
          ) : menu ? (
            <>
              <GymSwitcher org={org} fallback={consoleName} />
              <span className="c-topbar-end">
                <button type="button" className="c-bell" aria-label="Search" onClick={() => setPhoneSearch(true)} data-testid="console-search-phone">
                  <Search size={20} aria-hidden="true" />
                </button>
                {showBell ? <BellButton lines={lines} onOpen={reloadAttention} bell={bell} /> : null}
                {name ? (
                  <Link to={menu.moreTo} className="c-topbar-me" aria-label={`${name}: your account and Sign out, under More`}>
                    <span className={withTone(name, 'c-rail-av')} aria-hidden="true">
                      {initialsOf(name)}
                    </span>
                  </Link>
                ) : null}
              </span>
            </>
          ) : (
            <>
              <span className="c-s15 c-w6 c-ell c-topbar-name" style={{ color: 'var(--rail-t2)' }}>
                {consoleName}
              </span>
              <span className="c-topbar-end">
                <SwitchPersonButton className="c-btn c-topbar-btn" onSwitch={switchPerson} busy={signingOut} />
                <button type="button" onClick={signOut} disabled={signingOut} className="c-btn c-topbar-btn">
                  <LogOut size={18} />
                  {signOutWords}
                </button>
              </span>
            </>
          )}
        </header>

        {/* Part 3 §4.2's banner, at the very top of every screen, above the bar with New (Kd,
            V1-c's click-through). Keyed on the gym because this shell is not remounted between
            gyms, and a dismissal must not outlive the gym it was for. */}
        <ConsoleBanner key={org?.id ?? 'no-gym'} org={org} />
        {/* KWAZO's Business Terms (Stage 4 items 15c and 15d): for an owner, while a version waits to be accepted, a
            line here with Review and accept, which opens Settings' section. */}
        <BusinessTermsLine key={`terms-${org?.id ?? 'no-gym'}`} org={org} />

        {/* The bar across the top, on a computer: Search for everybody, New for whoever may add
            something, the bell, and who is signed in with Switch person. Before a business is chosen
            (your organisations, create), only who is signed in and Switch person. */}
        <div className="c-pagebar" data-testid="console-bar">
          {menu ? (
            <>
              <SearchField key={`bar:${visit}`} inputRef={barInput} orgSlug={orgSlug} people={people} catalogue={catalogue} placeholder={placeholder} keys={searchKeysLabel(typeof navigator === 'undefined' ? '' : navigator.platform)} />
              {showNew ? <NewButton offer={offer} /> : null}
              {showBell ? <BellButton lines={lines} onOpen={reloadAttention} bell={bell} /> : null}
            </>
          ) : null}
          <SignedInAs name={name} role={role} />
          <SwitchPersonButton className="c-btn c-btn-s c-switch-person" onSwitch={switchPerson} busy={signingOut} />
        </div>

        {/* Clock in and Clock out (32a-i), for whoever records hours here. */}
        {menu ? <StaffClock key={`clock-${org?.id ?? 'no-gym'}`} org={org} readOnly={consoleIsReadOnly(org)} /> : null}

        {/* Keyed on the slug so every screen starts fresh on another gym, and never shows
            the last gym's answers under the new gym's name (Kd, 2026-08-28). `screen:` keeps
            the key apart from the banner's `no-gym`. `gymSwitch.render.test.jsx` checks
            every console route is drawn inside this shell. */}
        <PageOverContext.Provider value={pageOver}>
          <AttentionContext.Provider value={{ attention, counts, reload: reloadAttention, paymentSetup }}>
            <div ref={setOverSlot} data-testid="console-page-over" />
            <div style={{ display: overHides ? 'none' : 'contents' }} data-testid="console-page">
              <Fragment key={`screen:${asked ?? 'no-gym'}`}>
                <ConsolePageGuard resetKey={pathname}>{closed === null ? children : <ClosedBusiness org={closed} />}</ConsolePageGuard>
              </Fragment>
            </div>
          </AttentionContext.Provider>
        </PageOverContext.Provider>
      </main>

      {/* The prompt an owner cannot skip (Kd, :22215, :22697), drawn from the shell so no
          console address walks around it; it decides nothing itself (`planPromptFor`).
          Keyed on the gym: it holds a price list and a refused trial. */}
      <PlanModal
        key={`plan-modal:${org?.id ?? 'no-gym'}`}
        org={org}
        onSignOut={signOut}
        signingOut={signingOut}
      />
      {/* A smaller size due soon that the gym's members do not fit: its billing staff choose. */}
      <SizeDecisionPrompt key={`size-decision:${org?.id ?? 'no-gym'}`} org={org} />

      {/* ── The tabs, on a phone ─────────────────────────────────────────────── */}
      {menu ? (
        <nav aria-label="Console" className="c-tabbar" data-testid="console-tabbar">
          {menu.tabs.map((page) => {
            const Icon = PAGE_ICONS[page.key];
            return (
              <NavLink
                key={page.key}
                to={page.to}
                end={page.end}
                onClick={(e) => pressLine(e, page)}
                className={({ isActive }) => `c-tab ${partClass(page.group)}${isActive ? ' c-tab-on' : ''}`}
              >
                <span className="c-tab-icon">
                  <Icon size={22} />
                  {mark(page)}
                </span>
                <span>{page.tabLabel ?? page.label}</span>
              </NavLink>
            );
          })}
          <Link
            to={menu.moreTo}
            className={`c-tab ${partClass(currentGroup)}${moreOn ? ' c-tab-on' : ''}`}
            aria-current={moreOn ? 'page' : undefined}
          >
            <span className="c-tab-icon">
              <Ellipsis size={22} />
              {underMore !== null ? <MenuCount count={underMore} /> : null}
            </span>
            <span>More</span>
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
