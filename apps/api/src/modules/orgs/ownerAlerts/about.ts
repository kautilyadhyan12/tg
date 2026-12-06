// What one owner alert email, and the page its button opens, is about: one change, or a summary's run of one person's
// changes (Kd, 2026-12-06; rulings/2026-12-06-sign-in-passes.md). Read in one place, so the email and its page say the same.
import type { Sql } from "postgres";
import type { OwnerAlertPutBack } from "@app/shared";
import type { OrgRow } from "../repo.js";
import { noteLine } from "../staffActivity/service.js";
import { putBackOfAll } from "./actions.js";
import * as repo from "./repo.js";

export interface AlertAbout {
  /** The first change, as Staff activity says it. */
  line: string;
  /** A summary's other listed changes, oldest first. */
  more: string[];
  total: number;
  at: Date;
  /** A summary's last change; null for one change. */
  lastAt: Date | null;
  /** The device, or a summary's few devices joined; null when none was seen. */
  browser: string | null;
  putBack: OwnerAlertPutBack;
}

/** A summary names this many of its devices. */
const DEVICES_SHOWN = 3;

export async function alertAbout(sql: Sql, org: Pick<OrgRow, "id" | "orgType" | "country" | "currencyDisplay">, alert: repo.AlertRow): Promise<AlertAbout> {
  const group = await repo.readGroup(sql, alert);
  const lines: string[] = [];
  for (const change of group.shown) lines.push(await noteLine(sql, org, change));
  const [first = await noteLine(sql, org, alert), ...more] = lines;
  return {
    line: first,
    more,
    total: group.total,
    at: group.shown[0]?.at ?? alert.at,
    lastAt: group.total > 1 ? group.lastAt : null,
    browser: group.browsers.length === 0 ? null : group.browsers.slice(0, DEVICES_SHOWN).join(", "),
    putBack: putBackOfAll(group.actions),
  };
}
