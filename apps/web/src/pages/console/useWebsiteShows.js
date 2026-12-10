import { useEffect, useState } from 'react';
import { orgService } from '../../api/orgsApi';

// Which of the business's address, phone and email its live website shows (ROADMAP Stage 2 item 29, Q9-a), for Settings to
// say so beside each box: a change there changes the website too. Nothing is said while it loads, or if it cannot be read.

const NOTHING = { address: false, phone: false, email: false };

export function websiteShows(page) {
  if (page?.shown !== true) return NOTHING;
  return { address: page.reach?.address === true, phone: page.reach?.phone === true, email: page.reach?.email === true };
}

export function useWebsiteShows(gymId) {
  const [shows, setShows] = useState(NOTHING);
  useEffect(() => {
    if (!gymId) return undefined;
    let gone = false;
    orgService.getGymPage(gymId).then(
      (res) => {
        if (!gone) setShows(websiteShows(res.data.page));
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [gymId]);
  return shows;
}

export const SHOWN_ON_WEBSITE = 'Also shown on your website.';
