// HAVE A LOOK (ROADMAP Stage 2 item 14b): free trials with a clue that they are an older business opening again. A clue, never proof:
// nothing is blocked and the business is told nothing. Kd clears a warning, or closes the business.
import { ADMIN_LOOKS_SHOWN, type AdminClearLookRequest, type AdminLooksResponse } from "@app/shared";
import { businessOf, type BusinessesDeps } from "./businesses.js";
import * as businesses from "./businessesRepo.js";
import * as repo from "./looksRepo.js";

export async function listLooks(deps: BusinessesDeps): Promise<AdminLooksResponse> {
  const { looks, total } = await repo.openLooks(deps.sql, ADMIN_LOOKS_SHOWN);
  if (looks.length === 0) return { looks: [], total: 0 };
  const [rows, others] = await Promise.all([
    businesses.listBusinesses(deps.sql, { search: null, kind: null, only: looks.map((l) => l.gymId), after: null, limit: looks.length, now: deps.now() }),
    repo.otherBusinesses(deps.sql, [...new Set(looks.flatMap((l) => l.clues.map((c) => c.gymId)))]),
  ]);
  const byId = new Map(rows.map((row) => [row.id, businessOf(row)]));
  return {
    looks: looks.flatMap((look) => {
      const business = byId.get(look.gymId);
      if (business === undefined) return [];
      const clues = look.clues.map((clue) => {
        const other = others.get(clue.gymId);
        return { ...clue, name: other?.name ?? null, plan: other?.plan ?? ("none" as const) };
      });
      return [{ gymId: look.gymId, name: business.name, city: business.city, ownerEmail: look.ownerEmail, trialStartedOn: look.trialStartedOn, clues, business }];
    }),
    total,
  };
}

export async function clearLook(deps: BusinessesDeps, adminId: string, gymId: string, body: AdminClearLookRequest): Promise<{ cleared: true }> {
  await repo.clearLook(deps.sql, { gymId, adminId, clues: body.clues, now: deps.now() });
  deps.log.info({ event: "admin.look_cleared", gymId }, "a have-a-look warning was cleared");
  return { cleared: true };
}
