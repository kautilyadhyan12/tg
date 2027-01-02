import { createContext, useContext } from 'react';
import { postedText } from '../gym/postsView';

/** The business's own time zone and its 12-hour or 24-hour clock, for the parts of a page that say when something was posted. */
export const BusinessClockContext = createContext({ timezone: undefined, clockFormat: '24h' });

/** `(iso) => "7 Oct, 12:05"`: when something was posted, on the business's own clock. */
export function usePostedText() {
  const { timezone, clockFormat } = useContext(BusinessClockContext);
  return (iso) => postedText(iso, new Date(), timezone, clockFormat === '12h' ? '12h' : '24h');
}
