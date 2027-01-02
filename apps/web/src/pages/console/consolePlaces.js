import { orgWords } from '@app/shared';
import { canManageStaff } from './staffView';
import { canSeeAllHours } from './staffHoursView';
import { canManageOrg } from './gymDetailsView';
import { canManageSchedule } from './classesView';
import { canManageMemberships } from './membershipTypesView';
import { canManageBilling } from './billingView';
import { canReadAttendance } from './attendanceView';
import { canOpenSell, canSell } from './sellView';
import { canSeeFailedPayments } from './failedPaymentsAccess';
import { canCheckPeopleIn } from './checkinLogView';
import { canManagePosts } from '../../components/gym/postsView';
import { canReadReports } from './reportsView';

// WHERE EACH PLACE IN THE CONSOLE IS, AND WHO MAY OPEN IT (ROADMAP 23d). A sentence that
// sends somebody to another page carries a button that opens that exact place, with its
// box open. This is the one list of those places: every button to a place has the same
// address, and nobody is sent to a place their role cannot open.

/** The parts of Settings a button opens: the `id` each has on that page. The postal
 *  address, the tax numbers and the country are boxes inside the gym's details. */
export const SETTINGS_SECTION = {
  details: 'gym-details',
  postalAddress: 'postal-address',
  // What its receipts show of its tax registration (30a-i).
  country: 'country',
  hours: 'opening-hours',
  memberContact: 'member-contact',
  messages: 'automatic-messages',
  bookingRules: 'booking-rules',
  // The Overdue payments part of Booking rules (17i): the box opens, with the part in view.
  overdueBookings: 'overdue-bookings',
  frontDesk: 'check-in-devices',
  // Who can check in (16d): the box opens, in view (18l: Overview's Cancelled in the app opens it).
  checkinRules: 'who-can-check-in',
  leadEmails: 'follow-up-emails',
  waiver: 'waiver',
  agreement: 'membership-agreement',
  deletedForms: 'deleted-forms',
  referrals: 'refer-a-friend',
  payments: 'payments',
  // KWAZO's Business Terms (15c): what the business accepted, for its owners.
  businessTerms: 'kwazo-business-terms',
};

/** The sections of Settings that the gym's details box holds. */
export const DETAILS_SECTIONS = [SETTINGS_SECTION.details, SETTINGS_SECTION.postalAddress, SETTINGS_SECTION.country];

/** Where the plan is on Overview. */
export const PLAN_SECTION = 'plan';

const has = (privileges, privilege) => Array.isArray(privileges) && privileges.includes(privilege);
const onStaff = (privileges) => Array.isArray(privileges);

/** Each place: the rest of its address after the gym's own, and who may open it (the
 *  rule its page and the menu use). */
const PLACES = {
  gymDetails: { path: `/settings#${SETTINGS_SECTION.details}`, may: canManageOrg },
  postalAddress: { path: `/settings#${SETTINGS_SECTION.postalAddress}`, may: canManageOrg },
  country: { path: `/settings#${SETTINGS_SECTION.country}`, may: canManageOrg },
  openingHours: { path: `/settings#${SETTINGS_SECTION.hours}`, may: canManageOrg },
  memberContact: { path: `/settings#${SETTINGS_SECTION.memberContact}`, may: canManageOrg },
  messages: { path: `/settings#${SETTINGS_SECTION.messages}`, may: canManageOrg },
  bookingRules: { path: `/settings#${SETTINGS_SECTION.bookingRules}`, may: canManageSchedule },
  overdueBookings: { path: `/settings#${SETTINGS_SECTION.overdueBookings}`, may: canManageSchedule },
  frontDesk: { path: `/settings#${SETTINGS_SECTION.frontDesk}`, may: canManageOrg },
  checkinRules: { path: `/settings#${SETTINGS_SECTION.checkinRules}`, may: canManageOrg },
  leadEmails: { path: `/settings#${SETTINGS_SECTION.leadEmails}`, may: canManageOrg },
  waiver: { path: `/settings#${SETTINGS_SECTION.waiver}`, may: canManageOrg },
  agreement: { path: `/settings#${SETTINGS_SECTION.agreement}`, may: canManageOrg },
  referrals: { path: `/settings#${SETTINGS_SECTION.referrals}`, may: canManageOrg },
  payments: { path: `/settings#${SETTINGS_SECTION.payments}`, may: canManageOrg },
  memberships: { path: '/memberships', may: canManageMemberships },
  // Your website (Q3), where its memberships are ticked, the website published and its parts shown or hidden.
  website: { path: '/page', may: canManageOrg },
  // The Discounts box on Memberships, where a promo code for a membership is made.
  membershipDiscounts: { path: '/memberships#discounts', may: canManageMemberships },
  // Billing rules on Memberships, where the grace period before a bill reads Overdue is set.
  membershipBills: { path: '/memberships#bills', may: canManageMemberships },
  // The Tax box on Memberships (18b-v), and Settings' signed forms of deleted members (18u-iii).
  membershipTax: { path: '/memberships#tax', may: canManageMemberships },
  deletedForms: { path: `/settings#${SETTINGS_SECTION.deletedForms}`, may: canManageOrg },
  // Search's money lines (V1-e-i): Sell's Products box, and Members showing who has a payment
  // due or no card on file (the list's own filters, for staff who keep its bills).
  products: { path: '/sell#products', may: canOpenSell },
  paymentDue: { path: '/members?show=payment-due', may: (privileges) => has(privileges, 'billing.members') },
  noCardOnFile: { path: '/members?show=no-card', may: (privileges) => has(privileges, 'billing.members') },
  sell: { path: '/sell', may: canOpenSell },
  sellDiscounts: { path: '/sell#discounts', may: canOpenSell },
  // Sell's Tax tab, from the Tax box on Memberships (V4a-iii).
  sellTax: { path: '/sell#tax', may: canOpenSell },
  // The business's own tax number and its licence numbers, at the top of that same box (30a-i).
  taxNumbers: { path: '/sell#tax', may: (privileges) => canManageOrg(privileges) && canOpenSell(privileges) },
  failedPayments: { path: '/failed-payments', may: canSeeFailedPayments },
  members: { path: '/members', may: onStaff },
  // Possible duplicates (5b-iv-a): two records of one person, joined there.
  duplicates: { path: '/members/duplicates', may: onStaff },
  importMembers: { path: '/members?open=import', may: onStaff },
  addMember: { path: '/members?open=add', may: onStaff },
  staff: { path: '/members?view=staff', may: canManageStaff },
  // Staff activity: what each member of staff did (an owner alert's page opens it for a download).
  staffActivity: { path: '/members?view=activity', may: canManageStaff },
  // Everybody's hours, classes and sessions (32a-i, 32b-i); `?person=` opens one person's.
  staffHours: { path: '/hours', may: canSeeAllHours },
  inviteStaff: { path: '/members?view=staff&open=invite', may: canManageStaff },
  classes: { path: '/classes', may: canManageSchedule },
  calendar: { path: '/classes?view=week', may: canManageSchedule },
  personalTraining: { path: '/personal-training', may: onStaff },
  attendance: { path: '/attendance', may: canReadAttendance },
  leads: { path: '/leads', may: (privileges) => has(privileges, 'members.confirm') },
  addLead: { path: '/leads?open=add', may: (privileges) => has(privileges, 'members.confirm') },
  plan: { path: `#${PLAN_SECTION}`, may: canManageBilling },
  // What New, in the bar across the top, opens (spec Part 3 §17.11). Each is the page's own
  // box, for whoever the page shows it to.
  newSale: { path: '/sell', may: canSell },
  addClass: { path: '/classes?open=add', may: canManageSchedule },
  checkIn: { path: '/attendance#check-in', may: canCheckPeopleIn },
  newPost: { path: '/updates#write', may: canManagePosts },
  // Payments overview (V1-f; spec Part 3 §17.11): Money's first page, and each place it has a
  // line to that no line above holds. Overview's boxes are found by their ids (`OVERVIEW_BOX`).
  paymentsOverview: { path: '/payments', may: canOpenPaymentsOverview },
  refundsToReview: { path: '#refunds-to-review', may: (privileges) => has(privileges, 'billing.members') },
  chargebacks: { path: '#chargebacks', may: (privileges) => has(privileges, 'billing.members') },
  appPaymentChecks: { path: '#app-payment-checks', may: (privileges) => has(privileges, 'billing.members') && has(privileges, 'members.confirm') },
  // Request cards on file (18d-vii): Members showing who has no card, as its own button opens it.
  askCards: { path: '/members?show=no-card', may: (privileges) => has(privileges, 'billing.members') && has(privileges, 'members.confirm') },
  takings: { path: '/sell#takings', may: canSell },
  // Reports' money figures, for whoever Reports shows them to (`canReadMoney`).
  revenueReport: { path: '/reports#money', may: (privileges) => canReadReports(privileges) && has(privileges, 'billing.members') },
  exportPayments: { path: '/reports#export-payments', may: (privileges) => canReadReports(privileges) && has(privileges, 'billing.members') },
};

/** The places Payments overview has a line to (V1-f). Its page, and its line in the menu, are
 *  for whoever may open at least one of them. */
export const PAYMENTS_OVERVIEW_PLACES = [
  'sell',
  'failedPayments',
  'paymentDue',
  'refundsToReview',
  'chargebacks',
  'appPaymentChecks',
  'memberships',
  'products',
  'membershipDiscounts',
  'membershipTax',
  'membershipBills',
  'payments',
  'askCards',
  'revenueReport',
  'exportPayments',
  'plan',
];

export function canOpenPaymentsOverview(privileges) {
  return PAYMENTS_OVERVIEW_PLACES.some((place) => canOpenPlace(privileges, place));
}

/** Whether somebody holding these permissions can open the place. An unknown place, or
 *  no permissions at all, is a no. */
export function canOpenPlace(privileges, place) {
  const found = Object.hasOwn(PLACES, place) ? PLACES[place] : null;
  return found !== null && found.may(privileges) === true;
}

/** The address of a place in this gym's console, or null without a gym or for a place
 *  that is not on the list. */
export function placeTo(orgSlug, place) {
  const found = Object.hasOwn(PLACES, place) ? PLACES[place] : null;
  if (found === null || typeof orgSlug !== 'string' || orgSlug === '') return null;
  return `/console/${orgSlug}${found.path}`;
}

/** A real calendar day as 'YYYY-MM-DD', or null for anything else. */
export function dayOrNull(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const at = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === text ? text : null;
}

/** The Calendar on the week that holds `day` ('YYYY-MM-DD'); this week for anything else. */
export function calendarTo(orgSlug, day) {
  const to = placeTo(orgSlug, 'calendar');
  if (to === null) return null;
  return dayOrNull(day) === null ? to : `${to}&week=${day}`;
}

/** Personal training showing one trainer's week. */
export function trainerWeekTo(orgSlug, trainerId) {
  const to = placeTo(orgSlug, 'personalTraining');
  if (to === null) return null;
  return typeof trainerId === 'string' && trainerId !== '' ? `${to}?trainer=${encodeURIComponent(trainerId)}` : to;
}

/** Memberships with the box already open for one of the member list's names and the
 *  membership type it counts as. */
export function membershipBoxTo(orgSlug, typeId, word) {
  const to = placeTo(orgSlug, 'memberships');
  if (to === null || typeof typeId !== 'string' || typeId === '' || typeof word !== 'string' || word === '') return null;
  return `${to}?give=${encodeURIComponent(typeId)}&name=${encodeURIComponent(word)}`;
}

/** Memberships at the member list's names that are not set up yet, with one name's own Set up
 *  open where there is one. */
export function membershipSetUpTo(orgSlug, word) {
  const to = placeTo(orgSlug, 'memberships');
  if (to === null) return null;
  return typeof word === 'string' && word !== '' ? `${to}?setup=1&name=${encodeURIComponent(word)}` : `${to}?setup=1`;
}

/** Where a step about the list's memberships leads (`afterImportSteps`, `toGiveLines`). */
export function membershipStepTo(orgSlug, step) {
  if (step.typeId !== null) return membershipBoxTo(orgSlug, step.typeId, step.word);
  return step.all === true ? placeTo(orgSlug, 'memberships') : membershipSetUpTo(orgSlug, step.word);
}

/** The address a button uses, or null when this person cannot open the place: the
 *  sentence then says who can, and has no button. */
export function placeFor(orgSlug, privileges, place) {
  return canOpenPlace(privileges, place) ? placeTo(orgSlug, place) : null;
}

/** The sentences the server writes that need something done in another place (ROADMAP
 *  23d-ii): the place, its button, and who can for somebody who cannot open it. */
const SENTENCE_PLACES = {
  gymName: { place: 'gymDetails', button: (details) => `Open ${details}`, ask: (details) => `The owner can change the name in ${details}.` },
  postalAddress: { place: 'postalAddress', button: () => 'Add your postal address', ask: (details) => `The owner can add it in ${details}.` },
  country: { place: 'country', button: () => 'Set your country', ask: (details) => `The owner can set the country in ${details}.` },
  staff: { place: 'staff', button: () => 'Open the Staff tab', ask: () => 'The owner can change their access.' },
};

/** What goes under such a sentence: `to` and the button's words for whoever can open the
 *  place, or `to: null` and `ask`, the line that says who can. Null for a sentence that
 *  names no place. */
export function sentencePlace(kind, orgSlug, privileges, orgType) {
  const found = typeof kind === 'string' && Object.hasOwn(SENTENCE_PLACES, kind) ? SENTENCE_PLACES[kind] : null;
  if (found === null) return null;
  const details = `${orgWords(orgType).itCap} details`;
  if (!canOpenPlace(privileges, found.place)) return { to: null, button: null, ask: found.ask(details) };
  const to = placeTo(orgSlug, found.place);
  return to === null ? null : { to, button: found.button(details), ask: null };
}
