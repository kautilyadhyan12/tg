import { BADGES, BADGE_KEYS, type Badge, type BadgeKey } from "@app/shared";

// A made-up person's badges as the server sends them, for the rules' tests and the screens'.

const XP = { bronze: 50, silver: 100, gold: 200, platinum: 400 } as const;
/** Where each stage begins, as the server gives it. */
export const FROM = Object.fromEntries(BADGE_KEYS.map((key) => [key, BADGES[key].stages.map(([, , from]) => from)])) as Record<BadgeKey, number[]>;
/** A badge's rows: its first `held` stages earned, one a day from 1 November, the figure now `count`. */
export const rows = (key: BadgeKey, held: number, count: number): Badge[] =>
  BADGES[key].stages.map(([code, tier, target], i) => {
    const earned = i < held;
    return { code, badge: key, tier, xp: XP[tier], earnedAt: earned ? new Date(2026, 10, 1 + i, 12).toISOString() : null, current: earned ? target : Math.min(count, target), target, count };
  });
