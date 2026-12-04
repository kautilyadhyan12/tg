import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { orgWords } from '@app/shared';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { SettingsSectionContext } from '../../components/console/settingsSectionState';
import { Question } from '../../components/console/ConsoleBoxes';
import { holdLeaving } from '../../components/console/leaveGuard';
import GymDetailsPanel from '../../components/console/GymDetailsPanel';
import OpeningHoursPanel from '../../components/console/OpeningHoursPanel';
import MemberContactPanel from '../../components/console/MemberContactPanel';
import MessageSettingsPanel from '../../components/console/MessageSettingsPanel';
import LeadEmailsPanel from '../../components/console/LeadEmailsPanel';
import ReferralPanel from '../../components/console/ReferralPanel';
import CheckinDevicesPanel from '../../components/console/CheckinDevicesPanel';
import CheckinRulesPanel from '../../components/console/CheckinRulesPanel';
import WaiverPanel from '../../components/console/WaiverPanel';
import AgreementPanel from '../../components/console/AgreementPanel';
import DeletedFormsPanel from '../../components/console/DeletedFormsPanel';
import BookingSettingsPanel from '../../components/console/BookingSettingsPanel';
import PaymentsPanel from '../../components/console/PaymentsPanel';
import { BusinessTermsPanel } from '../../components/console/BusinessTerms';
import { useConsoleOrg } from './useConsoleOrg';
import { useSectionLink } from './useSectionLink';
import { SETTINGS_SECTION, placeTo } from './consolePlaces';
import { canManageSchedule } from './classesView';
import { canManageOrg } from './gymDetailsView';
import { consoleIsReadOnly } from './billingView';
import { viewerPrivileges } from './consoleView';
import { membersPageName } from './consoleMenu';
import { agreementOfSection } from './agreementView';
import { leaveQuestion, settingsGroups, shownSection } from './settingsView';
import { isAnOwner } from './businessTermsView';

// SETTINGS — the gym's own details, payments, when it is open, how its members reach it, its
// automatic messages, bookings, agreements, the front desk and the follow-up emails to leads.
// What the gym sells is the Memberships page (23c-i) and its staff are on Members → Staff
// (23c-ii).
//
// THE SIDE LIST AND ONE SECTION AT A TIME (V11-a; boards `Settings`, `PhoneSettings`). From
// 1,200 px the sections are a list down the side, in four groups, each with a short line of its
// state, and the section pressed is shown beside it. Under that the list is the first screen and a
// section is a page of its own, with Back to Settings. The address names the section
// ("#opening-hours"), so a link from another page opens it, and a phone's back returns to the list.
// EVERY SECTION STAYS ON THE PAGE, out of sight while another is shown: what is typed in one is
// still there when staff come back to it, and the list marks it Not saved.
//
// EACH SECTION IS GATED ON THE PRIVILEGE THE SERVER GATES IT WITH, so a person holding one and
// not another sees exactly the sections they can use. Hiding is not the enforcement (R3.3): the
// server refuses every request either way.
//
// EVERY PANEL IS KEYED BY ITS GYM, WITH ITS OWN PREFIX (T3 rounds 3 and 4).
// `/console/:orgSlug/settings` is one route, so moving between two gyms changes the parameter
// without remounting anything: without the key gym A's typing would sit under gym B's heading and
// Save would write it to gym B. A bare `org.id` on two siblings makes React drop one of them
// without deleting it, so each key carries the panel's own prefix.

export default function Settings() {
  const { orgSlug } = useParams();
  const { loading, error, org, notFound, reload } = useConsoleOrg(orgSlug);
  // A link that names a section ("#opening-hours") opens the page there.
  const section = useSectionLink(!loading && error === null && !notFound);

  if (loading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your organisation…" newLook />
      </div>
    );
  }

  if (error !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={error} onRetry={reload} newLook />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find an organisation you run at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your organisations
          </Link>
        </section>
      </div>
    );
  }

  // Keyed by the gym: the side list's lines are the gym's own.
  return <SettingsPage key={org.id} org={org} orgSlug={orgSlug} section={section} />;
}

/** While `on`, a press on a link to another page of the app is held and handed to `ask` (its
 *  address), and closing or reloading the window asks the browser's own question. A link to this
 *  same page (another section) goes ahead: nothing is lost by it. What leaves by itself (a search
 *  result opened with Enter, Sign out) asks through `leaveGuard`. The browser's or phone's Back
 *  is not held: the app's router gives no way to stop it. */
function useLeaveGuard(on, ask, here) {
  useEffect(() => {
    if (!on) return undefined;
    const letGo = holdLeaving(ask);
    const onUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link === null || (link.target !== '' && link.target !== '_self')) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname === here) return;
      event.preventDefault();
      event.stopPropagation();
      const address = `${to.pathname}${to.search}${to.hash}`;
      ask(address);
    };
    window.addEventListener('beforeunload', onUnload);
    // Before the app's own handlers, so the link does not go before the question is answered.
    document.addEventListener('click', onClick, true);
    return () => {
      letGo();
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [on, ask, here]);
}

const sameState = (a, b) => a !== undefined && a.line === b.line && a.attention === b.attention && a.unsaved === b.unsaved;
/** A section's state as the side list reads it: its own line and mark, Not saved while any of its forms holds a change. */
const stateOf = (parts) => (parts === undefined ? undefined : { ...parts.main, unsaved: Object.values(parts).some((p) => p.unsaved === true) });

/** The page's history entry holds Square's answer, brought by the return page. */
const broughtSquare = (state) => state !== null && typeof state === 'object' && 'squareOutcome' in state;

function SettingsPage({ org, orgSlug, section }) {
  const navigate = useNavigate();
  // Each press of a link to one of the other agreements opens it again: the section is told which press.
  const { key: press, state: arrived, pathname, search, hash } = useLocation();

  // What each section has told the side list, form by form ('main' is the section's own): its
  // line, whether it needs a look, whether it holds changes not saved.
  const [parts, setParts] = useState({});
  const report = useCallback((id, part, next) => {
    setParts((was) => (sameState(was[id]?.[part], next) ? was : { ...was, [id]: { ...was[id], [part]: next } }));
  }, []);
  const states = Object.fromEntries(Object.entries(parts).map(([id, p]) => [id, stateOf(p)]));

  // LEAVE THIS PAGE? (board `Settings`). A section holding changes not saved is kept while staff
  // look at another, and the side list marks it; leaving Settings would lose them, so a link off
  // the page asks first, in the middle, and closing the window asks the browser's own question.
  const unsaved = Object.values(states).some((s) => s.unsaved);
  // What leaving does once the person says so: an address to open, or what Search or Sign out does.
  const [leaving, setLeaving] = useState(null);
  const ask = useCallback((to) => setLeaving({ go: typeof to === 'function' ? to : null, to: typeof to === 'string' ? to : null }), []);
  useLeaveGuard(unsaved, ask, pathname);
  // Back to Settings goes back when the list was the screen before (a phone's own Back then
  // returns to where staff came from), and otherwise replaces the section with the list.
  const fromList = useRef(false);

  const privileges = viewerPrivileges(org);
  const canEditGym = canManageOrg(privileges);
  const canEditSchedule = canManageSchedule(privileges);
  // Part 3 §4.2's read-only console gates no section: a lapsed gym's staff still SEE everything,
  // and it is the sections' controls that go quiet.
  const readOnly = consoleIsReadOnly(org);
  const words = orgWords(org.orgType);
  // Payments is the gym's own owner's to connect (18d-i), whatever their ticks.
  const isGymOwner = org.staffRole === 'owner' && org.coOwner !== true;
  // What Square said, brought here by the return page (`/connect/square`): kept here, and taken out of the page's history at
  // once, so a reload or Back never says it again (M7).
  const [squareOutcome] = useState(() => (broughtSquare(arrived) ? arrived.squareOutcome : null));
  useEffect(() => {
    if (!broughtSquare(arrived)) return;
    const rest = Object.fromEntries(Object.entries(arrived).filter(([name]) => name !== 'squareOutcome'));
    navigate({ pathname, search, hash }, { replace: true, state: Object.keys(rest).length > 0 ? rest : null });
  }, [arrived, navigate, pathname, search, hash]);

  // KWAZO's Business Terms (15c) are every owner's, a co-owner included.
  const groups = settingsGroups(org.orgType, { gym: canEditGym, schedule: canEditSchedule, owner: isGymOwner, anyOwner: isAnOwner(org) });
  const ids = groups.flatMap((group) => group.sections.map((s) => s.id));
  const shown = shownSection(section, ids);

  if (ids.length === 0) {
    /* REACHABLE BY TYPING THE ADDRESS, and that is the only way here: the menu does not draw
       Settings for somebody holding neither power, because every section would refuse them.
       Somebody who arrives anyway is told, rather than shown an empty screen. */
    return (
      <div className="c-page">
        <header className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Settings</h1>
          <p className="c-sub">{org.name}</p>
        </header>
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">Only the {words.it}&apos;s owner can change these settings.</p>
        </section>
      </div>
    );
  }

  const panels = {
    [SETTINGS_SECTION.details]: () => (
      <GymDetailsPanel key={`gym-${org.id}`} org={org} privileges={privileges} readOnly={readOnly} />
    ),
    // PAYMENTS (18d-i): the gym's own Square account. Everybody who may change the gym's details
    // reads it; only the gym's own owner connects.
    [SETTINGS_SECTION.payments]: () => (
      <PaymentsPanel
        key={`payments-${org.id}`}
        org={org}
        readOnly={readOnly}
        outcome={squareOutcome}
        countryTo={placeTo(orgSlug, 'country')}
      />
    ),
    // KWAZO'S BUSINESS TERMS (15c): what the business accepted, by whom and when; Accept while a version waits.
    [SETTINGS_SECTION.businessTerms]: () => <BusinessTermsPanel key={`business-terms-${org.id}`} org={org} />,
    [SETTINGS_SECTION.hours]: () => (
      <OpeningHoursPanel key={`hours-${org.id}`} org={org} privileges={privileges} readOnly={readOnly} />
    ),
    // HOW MEMBERS REACH YOU (20a-iii): the phone and email the gym's members see in the app.
    [SETTINGS_SECTION.memberContact]: () => (
      <MemberContactPanel key={`member-contact-${org.id}`} org={org} readOnly={readOnly} />
    ),
    // AUTOMATIC MESSAGES (20b-i): the messages the app sends members by itself.
    [SETTINGS_SECTION.messages]: () => (
      <MessageSettingsPanel key={`messages-${org.id}`} org={org} readOnly={readOnly} />
    ),
    // REFER A FRIEND (20e-ii-a): the offer and its promo codes.
    [SETTINGS_SECTION.referrals]: () => (
      <ReferralPanel key={`referrals-${org.id}`} org={org} readOnly={readOnly} />
    ),
    // BOOKING RULES (17c-ii-a), on `schedule.manage` as the server gates them. The Classes and
    // Personal training pages open Settings here (17e-ii).
    [SETTINGS_SECTION.bookingRules]: () => (
      <BookingSettingsPanel
        key={`bookings-${org.id}`}
        org={org}
        orgSlug={orgSlug}
        privileges={privileges}
        readOnly={readOnly}
      />
    ),
    // MEMBERSHIP AGREEMENT (18u-i): the business's own terms, signed for each membership it gives.
    [SETTINGS_SECTION.agreement]: () => (
      <AgreementPanel
        key={`agreement-${org.id}`}
        org={org}
        readOnly={readOnly}
        openAgreementId={agreementOfSection(section)}
        openPress={agreementOfSection(section) === null ? null : press}
        membersTo={placeTo(orgSlug, 'members') ?? '../members'}
        membersName={membersPageName(privileges, org.orgType)}
      />
    ),
    // SIGNED FORMS OF DELETED MEMBERS (18u-iii): the gym's own owner's alone, as the server gates
    // it; anybody else who manages Settings reads who can see them.
    [SETTINGS_SECTION.deletedForms]: () => (
      <DeletedFormsPanel key={`deleted-forms-${org.id}`} org={org} isOwner={isGymOwner} />
    ),
    // CHECK-IN DEVICES (16b-i): the front desk's tablets.
    [SETTINGS_SECTION.frontDesk]: () => (
      <CheckinDevicesPanel key={`checkin-devices-${org.id}`} org={org} readOnly={readOnly} />
    ),
    // WHO CAN CHECK IN (16d): whom the front desk checks in.
    [SETTINGS_SECTION.checkinRules]: () => (
      <CheckinRulesPanel
        key={`checkin-rules-${org.id}`}
        org={org}
        readOnly={readOnly}
        attendanceTo={placeTo(orgSlug, 'attendance') ?? '../attendance'}
        waiverTo={placeTo(orgSlug, 'waiver')}
      />
    ),
    // WAIVER (3e-i): the gym's own waiver, signed in the app.
    [SETTINGS_SECTION.waiver]: () => (
      <WaiverPanel
        key={`waiver-${org.id}`}
        org={org}
        readOnly={readOnly}
        membersTo={placeTo(orgSlug, 'members') ?? '../members'}
        membersName={membersPageName(privileges, org.orgType)}
      />
    ),
    // FOLLOW-UP EMAILS TO LEADS (20c-v): the owner's "Send them for me".
    [SETTINGS_SECTION.leadEmails]: () => (
      <LeadEmailsPanel key={`lead-emails-${org.id}`} org={org} readOnly={readOnly} />
    ),
  };

  // The section's own address: pressed again it opens again, and a phone's back returns here.
  const pick = (id) => {
    fromList.current = !shown.chosen;
    navigate({ hash: `#${id}` });
  };
  const back = () => {
    if (fromList.current) {
      fromList.current = false;
      navigate(-1);
    } else navigate({ hash: '' }, { replace: true });
  };
  // The sections holding changes not saved, by name, for Leave this page?.
  const unsavedTitles = groups.flatMap((g) => g.sections).filter((s) => states[s.id]?.unsaved === true).map((s) => s.title);

  return (
    <div className="c-page">
      <header className="flex flex-col gap-1.5 min-w-0">
        <h1 className="c-h1">Settings</h1>
        <p className="c-sub">{org.name}</p>
      </header>

      <div className={`c-set${shown.chosen ? ' c-set-open' : ''}`}>
        <nav className="c-set-nav" aria-label="Settings sections">
          {groups.map((group) => (
            <div key={group.key} className="c-set-grp">
              <span className="c-set-grp-t" id={`set-grp-${group.key}`}>
                {group.label}
              </span>
              <ul aria-labelledby={`set-grp-${group.key}`}>
                {group.sections.map((s) => {
                  const state = states[s.id];
                  const lit = s.id === shown.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        className="c-set-item"
                        aria-current={lit ? 'true' : undefined}
                        aria-controls={`set-${s.id}`}
                        onClick={() => pick(s.id)}
                      >
                        <span className="c-set-item-words">
                          <span className="c-set-item-t">{s.title}</span>
                          {state?.line && !state.attention ? <span className="c-set-item-line">{state.line}</span> : null}
                          {state?.attention || state?.unsaved ? (
                            <span className="c-set-item-tags">
                              {state.attention ? <span className="c-tag c-tag-bad">Couldn&apos;t load</span> : null}
                              {state.unsaved ? <span className="c-tag c-tag-warn">Not saved</span> : null}
                            </span>
                          ) : null}
                        </span>
                        <ChevronRight aria-hidden="true" className="c-set-item-go" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="c-set-body">
          <button type="button" className="c-set-back c-btn c-btn-s c-btn-sm" onClick={back}>
            <ChevronLeft aria-hidden="true" className="w-4 h-4" />
            Back to Settings
          </button>
          {ids.map((id) => (
            // `id`: a button on another page opens Settings at this section (23d).
            <div key={id} id={id} className="c-set-sec" hidden={id !== shown.id}>
              <SettingsSectionContext.Provider value={{ id, report, shown: id === shown.id }}>
                <div id={`set-${id}`}>{panels[id]()}</div>
              </SettingsSectionContext.Provider>
            </div>
          ))}
        </div>
      </div>

      {leaving !== null ? (
        <Question
          title="Leave this page?"
          confirmLabel="Leave this page"
          cancelLabel="Stay here"
          onConfirm={() => {
            setLeaving(null);
            if (leaving.go !== null) leaving.go();
            else navigate(leaving.to);
          }}
          onCancel={() => setLeaving(null)}
        >
          <p className="c-s15 c-t2">{leaveQuestion(unsavedTitles)}</p>
        </Question>
      ) : null}
    </div>
  );
}
