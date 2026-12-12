// The public pages' form colours and the input's look. On a business's website they take the page's look (its `--pg-*`
// colours); on the other public pages, their own light look.
import { PUBLIC_PAGE_INK } from './gymPublicView';

export const INK = PUBLIC_PAGE_INK;
export const MUTED = '#5E5A52';
export const LINE = '#E4E1DA';
export const ACCENT = '#E8590C';

/** The form's colours: the page's look where it sits on a gym's page, the public pages' own anywhere else. */
export const V = {
  ink: `var(--pg-ink, ${INK})`,
  muted: `var(--pg-muted, ${MUTED})`,
  field: 'var(--pg-field, #fff)',
  fieldLine: `var(--pg-field-line, ${LINE})`,
  line: `var(--pg-line, ${LINE})`,
  fill: `var(--pg-fill, ${ACCENT})`,
  onFill: 'var(--pg-on-fill, #fff)',
  accent: `var(--pg-accent, ${ACCENT})`,
  bad: 'var(--pg-bad, #B42318)',
  round: 'var(--pg-r-btn, 12px)',
};

export const inputClass = 'w-full rounded-xl px-3.5 py-3 text-[16px] outline-none focus:ring-2';
export const inputStyle = { border: `1px solid ${V.fieldLine}`, background: V.field, color: V.ink, '--tw-ring-color': V.accent };
