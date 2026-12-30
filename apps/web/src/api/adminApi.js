import {
  adminBlockResponseSchema,
  adminBusinessesResponseSchema,
  adminBusinessesSummarySchema,
  adminChangesResponseSchema,
  adminClearLookResponseSchema,
  adminCloseResponseSchema,
  adminCodeResponseSchema,
  adminCodesResponseSchema,
  adminDayResponseSchema,
  adminDoorStateSchema,
  adminLooksResponseSchema,
  adminMakeCodesResponseSchema,
  adminOpenResponseSchema,
  adminPageResponseSchema,
  adminPagesResponseSchema,
  adminReportsResponseSchema,
  adminPeopleResponseSchema,
  adminPeopleSummarySchema,
  adminPersonDaysResponseSchema,
  adminSecondTrialResponseSchema,
  adminTakeDownResponseSchema,
  adminTrialDayResponseSchema,
  adminUnblockResponseSchema,
} from '@app/shared';
import authApi, { refreshSession } from './authApi';

// THE ADMIN PAGE (ROADMAP Stage 2 item 14a-i): Kd's own. The server answers "not found" to
// every other account and keeps the page locked until his door is open, so this file decides
// nothing; it reads answers through their contract, so a body this screen cannot read is an
// error, never an empty list.
function contractError(what) {
  const err = new Error(`response for ${what} did not match its contract`);
  err.isContractError = true;
  return err;
}

function read(schema, data, what) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw contractError(what);
  return parsed.data;
}

const DOOR = '/v1/admin/door';
/** The server's answer to anybody but Kd's live sign-in: the address does not exist. Nothing ran behind it. */
const noAddress = (err) => err?.response?.status === 404 && String(err.response.data?.message ?? '').startsWith('Route ');

/** Asks an admin address. When his sign-in's 15 minutes are up, the address says it does not exist, never 401, so `authApi`
 *  does not renew it: it is renewed here, once, and the same thing asked again. A sign-in that is over for good loads the page
 *  again, which asks for a new code. The door is what a stranger's page asks, so there it is only answered. */
async function ask(method, url, ...rest) {
  try {
    return await authApi[method](url, ...rest);
  } catch (err) {
    if (!noAddress(err)) throw err;
    try {
      await refreshSession();
    } catch (renewing) {
      if (renewing?.response?.status !== 401) throw renewing;
      if (url !== DOOR) window.location.reload();
      throw err;
    }
    return await authApi[method](url, ...rest);
  }
}

export const adminService = {
  /** The door's state, or null for "not found": this account is not the admin. */
  door: async () => {
    try {
      const res = await ask('get', DOOR);
      return read(adminDoorStateSchema, res.data, 'the admin door');
    } catch (err) {
      if (err?.response?.status === 404) return null;
      throw err;
    }
  },
  makePassword: async (password) => read(adminDoorStateSchema, (await ask('post', '/v1/admin/door/password', { password })).data, 'the admin door'),
  openDoor: async (password) => read(adminDoorStateSchema, (await ask('post', '/v1/admin/door/open', { password })).data, 'the admin door'),
  lock: async () => {
    await ask('post', '/v1/admin/door/lock');
  },

  /** Reports of business websites still to look at (Q6), and one marked done. */
  reports: async () => read(adminReportsResponseSchema, (await ask('get', '/v1/admin/reports')).data, 'the reports'),
  reportDone: async (reportId) => {
    await ask('post', `/v1/admin/reports/${encodeURIComponent(reportId)}/done`);
  },
  /** Business websites by their address or the business's name (Q6). */
  websites: async (q = '') =>
    read(adminPagesResponseSchema, (await ask('get', '/v1/admin/websites', { params: q.trim() === '' ? {} : { q } })).data, 'the business websites'),
  /** Take a business's website down; its owners are emailed. */
  takeDown: async (gymId) =>
    read(adminTakeDownResponseSchema, (await ask('post', `/v1/admin/websites/${encodeURIComponent(gymId)}/take-down`)).data, 'the business website'),
  /** Put it back online. */
  putBack: async (gymId) =>
    read(adminPageResponseSchema, (await ask('post', `/v1/admin/websites/${encodeURIComponent(gymId)}/put-back`)).data, 'the business website'),

  /** One page of the people using the app, all of them, those who have it one way (14c) or those blocked (14e), by `show`;
   *  `after` is the last page's `next`. */
  people: async ({ search = '', show = null, after = null } = {}) => {
    const params = {};
    if (search.trim() !== '') params.search = search.trim();
    if (show !== null) params.show = show;
    if (after !== null) params.after = after;
    const res = await ask('get', '/v1/admin/people', { params });
    return read(adminPeopleResponseSchema, res.data, 'the people list');
  },

  /** Block one person (14e): the reason they are told, and a note only Kd sees. */
  blockPerson: async (personId, { reason, note }) =>
    read(adminBlockResponseSchema, (await ask('post', `/v1/admin/people/${encodeURIComponent(personId)}/block`, { reason, note })).data, 'the person'),
  unblockPerson: async (personId) =>
    read(adminUnblockResponseSchema, (await ask('post', `/v1/admin/people/${encodeURIComponent(personId)}/unblock`)).data, 'the person').person,
  /** The address of a blocked person whose account is deleted, let back in. */
  liftKeptBlock: async (email) => {
    await ask('post', '/v1/admin/blocked-sign-ins/lift', { email });
  },

  /** How many people have the app each way, and what AI has cost this month in the admin's own zone (14c). */
  peopleSummary: async ({ zone }) => read(adminPeopleSummarySchema, (await ask('get', '/v1/admin/people/summary', { params: { zone } })).data, 'the counts'),

  /** One page of the businesses by their owner, all of them or one kind (`plan`), the owner of the newest first; `after` is the last
   *  page's `next` (14d, 14b). `owner`: all of that owner's, whatever else is asked. */
  businesses: async ({ search = '', plan = null, after = null, owner = null } = {}) => {
    const params = {};
    if (owner !== null) params.owner = owner;
    if (search.trim() !== '') params.search = search.trim();
    if (plan !== null) params.plan = plan;
    if (after !== null) params.after = after;
    return read(adminBusinessesResponseSchema, (await ask('get', '/v1/admin/businesses', { params })).data, 'the businesses');
  },
  /** How many businesses there are of each kind (14d). */
  businessesSummary: async () => read(adminBusinessesSummarySchema, (await ask('get', '/v1/admin/businesses/summary')).data, 'the counts'),
  /** A business's free trial, given a new last day, or started again; `seen` is the last day the page showed, or null (14d). */
  setTrialDay: async (gymId, { lastDay, seen }) =>
    read(adminTrialDayResponseSchema, (await ask('post', `/v1/admin/businesses/${encodeURIComponent(gymId)}/trial-day`, { lastDay, seen })).data, 'the business').business,

  /** Close one business (14b): the reason its owners and staff are told, and a note only Kd sees. */
  closeBusiness: async (gymId, { reason, note }) =>
    read(adminCloseResponseSchema, (await ask('post', `/v1/admin/businesses/${encodeURIComponent(gymId)}/close`, { reason, note })).data, 'the business'),
  openBusiness: async (gymId) => read(adminOpenResponseSchema, (await ask('post', `/v1/admin/businesses/${encodeURIComponent(gymId)}/open`)).data, 'the business'),
  /** Free trials that may be an older business opening again (14b), and one cleared, with the clues the page showed. */
  looks: async () => read(adminLooksResponseSchema, (await ask('get', '/v1/admin/looks')).data, 'the warnings'),
  clearLook: async (gymId, clues) => read(adminClearLookResponseSchema, (await ask('post', `/v1/admin/looks/${encodeURIComponent(gymId)}/clear`, { clues })).data, 'the warning'),

  /** The free trial codes, newest first (14d). */
  trialCodes: async ({ after = null } = {}) =>
    read(adminCodesResponseSchema, (await ask('get', '/v1/admin/trial-codes', { params: after === null ? {} : { after } })).data, 'the codes'),
  /** Codes for a longer first free trial. */
  makeTrialCodes: async (body) => read(adminMakeCodesResponseSchema, (await ask('post', '/v1/admin/trial-codes', body)).data, 'the codes'),
  /** A code for one owner's second free trial. */
  makeSecondTrialCode: async (body) => read(adminSecondTrialResponseSchema, (await ask('post', '/v1/admin/trial-codes/second', body)).data, 'the code'),
  cancelTrialCode: async (id) => read(adminCodeResponseSchema, (await ask('post', `/v1/admin/trial-codes/${encodeURIComponent(id)}/cancel`)).data, 'the code').code,

  /** What you did, newest first; `before` is the last page's `next` (14c). */
  changes: async ({ before = null } = {}) =>
    read(adminChangesResponseSchema, (await ask('get', '/v1/admin/changes', { params: before === null ? {} : { before } })).data, 'what you did'),

  /** One person's days, 30 at a time (14a-ii); `before` is the last page's `next`. `zone` is the
   *  admin's own, for a person whose phone has sent none. */
  personDays: async (personId, { zone, before = null, dayZone = null }) => {
    const params = { zone };
    if (before !== null) params.before = before;
    if (dayZone) params.dayZone = dayZone;
    const res = await ask('get', `/v1/admin/people/${encodeURIComponent(personId)}/days`, { params });
    return read(adminPersonDaysResponseSchema, res.data, "a person's days");
  },

  /** Everyone who used the app on one day (14a-ii); `from` is the last page's `next`. */
  day: async (day, { zone, from = 0 }) => {
    const params = { zone };
    if (from > 0) params.from = String(from);
    const res = await ask('get', `/v1/admin/days/${encodeURIComponent(day)}`, { params });
    return read(adminDayResponseSchema, res.data, 'the day');
  },
};

/** A refusal because the door is shut (it timed out, or was locked elsewhere). */
export const isDoorShut = (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked';
