import { useRef } from 'react';
import { WorldAround, WorldBand, WorldClose, WorldFirst } from './websiteWorld';
import { HALL_SIGNS, hallStills } from './websiteWorldStills';

// SHOWROOM (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it in the demo of 2026-12-25: scrolling walks the visitor in at the
// business's front door and from room to room, with a place for each stop. A mouse or a sideways finger looks round; the business's own photos hang
// on the walls, whole, and a press opens one full size.

const SHOWROOM = { code: () => import('./websiteWalk').then(({ showroom }) => () => showroom), signs: HALL_SIGNS, stills: { ...hallStills, band: null } };

export const ShowroomAround = (props) => <WorldAround {...props} style={SHOWROOM} />;

export function ShowroomFirst(props) {
  const stage = useRef(null);
  return <WorldFirst {...props} stage={stage} longer={1} />;
}
export const ShowroomBand = WorldBand;
export const ShowroomClose = WorldClose;
