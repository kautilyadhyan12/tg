import { useState } from 'react';
import { zoneWords } from './timeZoneWords';

/** The business's time zone as a person reads it, with today's hours from GMT: "India · GMT+5:30". */
export default function ZoneNow({ zone }) {
  const [now] = useState(() => new Date());
  return zoneWords(zone, now);
}
