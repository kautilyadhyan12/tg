import { useEffect, useState } from 'react';
import { orgService } from '../../api/orgsApi';

// Which of the business's address, phone and email its live website shows (ROADMAP Stage 2 item 29, Q9-a), for Settings to
// say so beside each box: a change there changes the website too. Nothing is said while it loads, or if it cannot be read.

const NOTHING = { address: false, phone: false, email: false };
const filled = (value) => typeof value === 'string' && value.trim() !== '';

/** What a live website shows: each detail only while it is ticked and Settings has it. */
export function websiteShows(page) {
  // Taken down by KWAZO (Q6), visitors see none of it.
  if (page?.shown !== true || page?.takenDownAt) return NOTHING;
  const shows = (key) => page.reach?.[key] === true && filled(page.contact?.[key]);
  return { address: shows('address'), phone: shows('phone'), email: shows('email') };
}

/** `held` is what Settings holds now, as `{ address, phone, email }` (a panel gives the ones it has). The website is read
 *  again when one of them is saved, since emptying a detail takes it off the website, and when staff come back to the
 *  window, since Your website may have changed its ticks in another. Never said beside a box Settings holds empty. */
export function useWebsiteShows(gymId, held) {
  const [shows, setShows] = useState(NOTHING);
  const heldKey = ['address', 'phone', 'email'].map((key) => (filled(held?.[key]) ? held[key].trim() : '')).join('\n');
  useEffect(() => {
    if (!gymId) return undefined;
    let gone = false;
    const read = () =>
      orgService.getGymPage(gymId).then(
        (res) => {
          if (!gone) setShows(websiteShows(res.data.page));
        },
        () => {},
      );
    read();
    // `focus` is another window on the same screen; `visibilitychange` is another tab.
    const back = () => {
      if (document.visibilityState === 'visible') read();
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [gymId, heldKey]);
  return { address: shows.address && filled(held?.address), phone: shows.phone && filled(held?.phone), email: shows.email && filled(held?.email) };
}

export const SHOWN_ON_WEBSITE = 'Also shown on your website.';
