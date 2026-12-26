import {
  hoursWeekStartResponseSchema,
  recordsHoursResponseSchema,
  staffClockSchema,
  staffHoursPersonResponseSchema,
  staffHoursResponseSchema,
} from '@app/shared';
import authApi from './authApi';

// STAFF HOURS (ROADMAP 32a-i): the signed-in person's own clock and hours, and everybody's for
// the owner. The server decides who may; each answer is read through its contract, so a body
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
};
