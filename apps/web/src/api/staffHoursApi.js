import {
  approveHoursResponseSchema,
  correctHoursResponseSchema,
  hoursWeekStartResponseSchema,
  recordsHoursResponseSchema,
  staffClockSchema,
  staffHoursPersonResponseSchema,
  staffHoursResponseSchema,
} from '@app/shared';
import authApi from './authApi';
import { downloadName } from './orgsApi';

// STAFF HOURS (ROADMAP 32a-i, 32a-ii): the signed-in person's own clock and hours, and everybody's for
// whoever looks after them, who approves, corrects and exports them. The server decides who may; each answer is read through its contract, so a body
// this screen cannot read is an error, never "no hours".
async function read(schema, what, request) {
  const res = await request;
  const parsed = schema.safeParse(res.data);
  if (!parsed.success) {
    const err = new Error(`response for ${what} did not match its contract`);
    err.isContractError = true;
    throw err;
  }
  return parsed.data;
}

const base = (gymId) => `/v1/orgs/${encodeURIComponent(gymId)}/staff-hours`;
const shifts = (gymId, userId) => `${base(gymId)}/people/${encodeURIComponent(userId)}/entries`;

/** `query`: `{ period }`, one of the named periods, or `{ from, to }`. */
export const staffHoursService = {
  clock: (gymId) => read(staffClockSchema, 'your clock', authApi.get(`${base(gymId)}/clock`)),
  /** `key`: one press; sent again after a lost answer, it starts nothing twice. */
  clockIn: (gymId, key) => read(staffClockSchema, 'clock in', authApi.post(`${base(gymId)}/clock-in`, { key })),
  /** `finished`: `{ day, time }` typed afterwards; without it, now. */
  clockOut: (gymId, entryId, finished = null) =>
    read(staffClockSchema, 'clock out', authApi.post(`${base(gymId)}/clock-out`, finished === null ? { entryId } : { entryId, finished })),
  mine: (gymId, query) => read(staffHoursPersonResponseSchema, 'your hours', authApi.get(`${base(gymId)}/mine`, { params: query })),
  all: (gymId, query) => read(staffHoursResponseSchema, 'staff hours', authApi.get(base(gymId), { params: query })),
  person: (gymId, userId, query) =>
    read(staffHoursPersonResponseSchema, "that person's hours", authApi.get(`${base(gymId)}/people/${encodeURIComponent(userId)}`, { params: query })),
  setRecords: (gymId, userId, on) =>
    read(recordsHoursResponseSchema, 'Records hours', authApi.put(`${base(gymId)}/people/${encodeURIComponent(userId)}/records`, { on })),
  setWeekStart: (gymId, weekStart) => read(hoursWeekStartResponseSchema, 'the week', authApi.put(`${base(gymId)}/week-start`, { weekStart })),
  /** `ask`: `{ key, mark, from, to }`, and `userId` for one person's; `mark` is what was on the screen. */
  approve: (gymId, ask) => read(approveHoursResponseSchema, 'approve hours', authApi.post(`${base(gymId)}/approve`, ask)),
  /** `ask`: `{ key, start, finish, reason }`, each time `{ day, time }` on the business's own clock. */
  addHours: (gymId, userId, ask) => read(correctHoursResponseSchema, 'add hours', authApi.post(shifts(gymId, userId), ask)),
  /** With `seen`, the times it had on the screen: a shift somebody else changed since is refused. */
  changeHours: (gymId, userId, entryId, ask) => read(correctHoursResponseSchema, 'change hours', authApi.put(`${shifts(gymId, userId)}/${encodeURIComponent(entryId)}`, ask)),
  removeHours: (gymId, userId, entryId, ask) => read(correctHoursResponseSchema, 'remove hours', authApi.post(`${shifts(gymId, userId)}/${encodeURIComponent(entryId)}/remove`, ask)),
  /** The days as an Excel file, and the name the server gave it. */
  exportFile: async (gymId, days) => {
    const res = await authApi.post(`/v1/orgs/${encodeURIComponent(gymId)}/staff-hours/export.xlsx`, days, { responseType: 'blob' });
    return { blob: res.data, filename: downloadName(res.headers?.['content-disposition']) };
  },
};
