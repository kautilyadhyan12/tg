import { orgWords } from '@app/shared';
import { DETAILS_SECTIONS, SETTINGS_SECTION } from './consolePlaces';
import { agreementOfSection } from './agreementView';
import { memberContactTitle } from './memberContactView';
import { zoneWords } from '../../components/console/timeZoneWords';
import { say } from '../../utils/ownWords';

// SETTINGS' SIDE LIST (V11-a; boards `Settings`, `PhoneSettings`): the sections in four groups,
// each with a short line of its state, and one section shown at a time.

/** The sections this person may open, in their groups. `may` is what the page already worked
 *  out: `gym` for org.manage, `schedule` for schedule.manage, `owner` for the gym's own owner. */
export function settingsGroups(orgType, may) {
  const words = orgWords(orgType);
  const gym = may.gym === true;
  const groups = [
    {
      key: 'gym',
      label: `Your ${words.it}`,
      sections: [
        gym ? { id: SETTINGS_SECTION.details, title: `${words.itCap} details` } : null,
        gym || may.owner === true ? { id: SETTINGS_SECTION.payments, title: 'Payments' } : null,
        may.anyOwner === true ? { id: SETTINGS_SECTION.businessTerms, title: "KWAZO's Business Terms" } : null,
        gym ? { id: SETTINGS_SECTION.hours, title: "Opening hours" } : null,
        gym ? { id: SETTINGS_SECTION.memberContact, title: memberContactTitle(orgType) } : null,
      ],
    },
    {
      key: 'members',
      label: words.peopleCap,
      sections: [
        gym ? { id: SETTINGS_SECTION.messages, title: 'Automatic messages' } : null,
        gym ? { id: SETTINGS_SECTION.referrals, title: 'Refer a friend' } : null,
        may.schedule === true ? { id: SETTINGS_SECTION.bookingRules, title: 'Booking rules' } : null,
        gym ? { id: SETTINGS_SECTION.agreement, title: 'Membership agreements' } : null,
        gym ? { id: SETTINGS_SECTION.deletedForms, title: say('Signed forms of deleted members') } : null,
      ],
    },
    {
      key: 'desk',
      label: 'Front desk',
      sections: [
        gym ? { id: SETTINGS_SECTION.frontDesk, title: 'Check-in devices' } : null,
        gym ? { id: SETTINGS_SECTION.checkinRules, title: 'Who can check in' } : null,
        gym ? { id: SETTINGS_SECTION.waiver, title: 'Waiver' } : null,
      ],
    },
    {
      key: 'leads',
      label: 'Leads',
      sections: [gym ? { id: SETTINGS_SECTION.leadEmails, title: 'Follow-up emails to leads' } : null],
    },
  ];
  return groups
    .map((group) => ({ ...group, sections: group.sections.filter((section) => section !== null) }))
    .filter((group) => group.sections.length > 0);
}

/** The section an address names, read as the section that holds it: "#postal-address" is in
 *  Gym details, "#overdue-bookings" in Booking rules, "#agreement-…" in Membership agreements.
 *  Null when it names none of the sections this person has. */
export function sectionNamed(named, ids) {
  if (typeof named !== 'string' || named === '') return null;
  let id = named;
  if (DETAILS_SECTIONS.includes(named)) id = SETTINGS_SECTION.details;
  else if (named === SETTINGS_SECTION.overdueBookings) id = SETTINGS_SECTION.bookingRules;
  else if (agreementOfSection(named) !== null) id = SETTINGS_SECTION.agreement;
  return ids.includes(id) ? id : null;
}

/** The section on screen: the one the address names, else the first. On a phone or a tablet
 *  nothing named means the list itself is the screen; `chosen` says which. */
export function shownSection(named, ids) {
  const id = sectionNamed(named, ids);
  return { id: id ?? ids[0] ?? null, chosen: id !== null };
}

/** Gym details' line in the side list: where the gym is and the zone its day ends on, as a place. */
export function detailsLine(org, now) {
  const city = typeof org?.city === 'string' ? org.city.trim() : '';
  const zone = typeof org?.timezone === 'string' ? org.timezone.trim() : '';
  return [city, zone === '' ? '' : zoneWords(zone, now)].filter((part) => part !== '').join(' · ');
}

/** Opening hours's line in the side list, short: the section's own sentence says the rest. */
export function hoursLine(hours, loading) {
  if (loading) return 'Loading…';
  if (hours?.mode === 'open_24h') return 'Open 24 hours';
  if (hours?.mode === 'scheduled') {
    const open = (hours.week ?? []).filter((d) => (d.sessions ?? []).length > 0).length;
    if (open === 0) return 'Closed every day';
    if (open === 7) return 'Set for every day';
    return `Set for ${String(open)} ${open === 1 ? 'day' : 'days'} a week`;
  }
  return 'Not set yet';
}

/** Closed on a date: how many dates show before View all. */
export const CLOSURES_SHOWN = 5;

/** The dates shown and the line under them. Every date is sent (a year ahead at most, one a
 *  day), so the line names the rest on this page, never elsewhere. */
export function closuresShown(closures, all) {
  const list = Array.isArray(closures) ? closures : [];
  if (all || list.length <= CLOSURES_SHOWN) return { rows: list, line: null };
  return {
    rows: list.slice(0, CLOSURES_SHOWN),
    line: `Showing the next ${String(CLOSURES_SHOWN)} of ${String(list.length)} dates.`,
  };
}

/** Leave this page?'s sentence: which sections hold the changes, by name, as they may be out of
 *  sight. */
export function leaveQuestion(titles) {
  if (titles.length === 0) return "You'll leave Settings, and what you typed won't be saved.";
  const names = titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
  return `You'll leave Settings, and your changes to ${names} won't be saved.`;
}
