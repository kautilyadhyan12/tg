import { HELD_STATUS_WORDS } from '@app/shared';

/** The colour of each status the app itself gives. */
const TONES = {
  [HELD_STATUS_WORDS.upcoming]: 'soft',
  [HELD_STATUS_WORDS.active]: 'good',
  [HELD_STATUS_WORDS.frozen]: 'info',
  [HELD_STATUS_WORDS.ended]: 'plain',
  [HELD_STATUS_WORDS.cancelled]: 'plain',
};

/** A row's status as pills, from `rowCells`. `ours`: this person holds a membership in the app, so the words are the app's
 *  own: they have a colour, and a payment that is in order sits beside the status ("Active · Paid"). Without it they are
 *  the business's own words from its file, whose meaning the app cannot know ("Active" beside "Defaulter"): each is a plain
 *  pill of its own. A payment the server says is owed is amber, or red once it is overdue, for both. */
export function memberStatus(cells, past, ours = false) {
  const said = (w) => (w === null || w === undefined || w === '' ? null : w);
  const own = said(cells.status);
  const payment = past ? null : said(cells.payment);
  const settled = ours && !cells.owes ? payment : null;
  const words = [own, settled].filter((w) => w !== null).join(' · ');
  return {
    status: words === '' ? null : { words, settled, tone: ours ? (TONES[own] ?? 'plain') : 'plain' },
    pay: payment === null || settled !== null ? null : { words: payment, tone: !cells.owes ? 'plain' : cells.overdue ? 'bad' : 'warn' },
  };
}
