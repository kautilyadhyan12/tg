import { laneShare } from "../achievements/achievementsRules";

// How a board of people is drawn (44c, Kd's drawing): the first three the server sent on a podium, everybody after them in
// lanes. Pure, so tested alone. Nobody is added, moved or named here: the server has already left hidden people out.

/** The rows as the podium and the lanes hold them, in the server's own order. */
export function splitBoard<T>(rows: readonly T[]): { podium: readonly T[]; lanes: readonly T[] } {
  return { podium: rows.slice(0, 3), lanes: rows.slice(3) };
}

/** The podium's three seats from left to right: the second row sent, the first in the middle, the third. An empty seat is
 *  null. */
export function seatsOf<T>(podium: readonly T[]): readonly [T | null, T | null, T | null] {
  return [podium[1] ?? null, podium[0] ?? null, podium[2] ?? null];
}

/** A step's height is its place's, so two who share a place stand level. */
export const STEP_TALL: Readonly<Record<1 | 2 | 3, number>> = { 1: 96, 2: 68, 3: 48 };
export const stepOf = (place: number): 1 | 2 | 3 => (place <= 1 ? 1 : place === 2 ? 2 : 3);

/** How far along its lane a person's torch is: their number against the leader's; where the lowest wins, the leader's
 *  against theirs, so the fastest is still the furthest along. */
export function laneLength(value: number, leader: number, lowestWins: boolean): number {
  return lowestWins ? laneShare(leader, value) : laneShare(value, leader);
}
