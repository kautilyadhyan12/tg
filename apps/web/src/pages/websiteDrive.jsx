import { WorldAround, WorldBand, WorldClose, WorldFirst } from './websiteWorld';
import { TOWN_SIGNS, townStills } from './websiteWorldStills';

// DRIVE (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it on 2026-12-25: a little town where people train, each kind of
// business its own way, and a small car that scrolling drives round its track, past a place for each stop. The business's own photos stand on
// boards along the track, whole, and a press opens one full size.

const DRIVE = { code: () => import('./websiteTown').then(({ townOf }) => townOf), signs: TOWN_SIGNS, stills: { ...townStills, band: null } };

export const DriveAround = (props) => <WorldAround {...props} style={DRIVE} />;
export const DriveFirst = (props) => <WorldFirst {...props} longer={1.5} />;
export const DriveBand = WorldBand;
export const DriveClose = WorldClose;
