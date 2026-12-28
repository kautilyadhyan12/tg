import { HELD_STATUS_WORDS } from '@app/shared';

/** The colour of each status the app itself gives; the gym's own words, from its file, get none. */
const TONES = {
  [HELD_STATUS_WORDS.upcoming]: 'soft',
  [HELD_STATUS_WORDS.active]: 'good',
  [HELD_STATUS_WORDS.frozen]: 'info',
  [HELD_STATUS_WORDS.ended]: 'plain',
  [HELD_STATUS_WORDS.cancelled]: 'plain',
};

/** A row's status as pills, from `rowCells`: the status with a payment that is in order in one ("Active · Paid"),
 *  and a payment owed in a pill of its own, amber, or red once it is overdue. */
export function memberStatus(cells, past) {
  const settled = !past && cells.payment !== null && !cells.owes ? cells.payment : null;
  const words = [cells.status, settled].filter((w) => w !== null && w !== undefined && w !== '').join(' · ');
  return {
    status: words === '' ? null : { words, settled, tone: TONES[cells.status] ?? 'plain' },
    pay: !past && cells.owes ? { words: cells.payment, tone: cells.overdue ? 'bad' : 'warn' } : null,
  };
}
