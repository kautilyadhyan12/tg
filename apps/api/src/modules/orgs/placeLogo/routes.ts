// A business's logo for the people it is named to in the app (ROADMAP Stage 5 item 44a):
//   GET /v1/orgs/:gymId/logo/:logoId   a member, somebody lately removed, or somebody invited; anybody else 404
// Authenticate, then who the caller is at this business, then the limit, then the picture.
import type { FastifyInstance } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { sendPhoto } from "../gymPage/routes.js";
import type { PhotoStore } from "../gymPage/photoStore.js";
import type { InviteSettings } from "../invites/settings.js";
import { placeLogo } from "./service.js";

const paramsSchema = z.object({ gymId: z.uuid(), logoId: z.uuid() }).strict();
const HOUR_MS = 60 * 60 * 1000;

export function registerPlaceLogoRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike; invites: InviteSettings | null; photos: PhotoStore }): void {
  // A phone keeps each logo it has read, so a person asks once for each place and once more when it changes. A business's
  // members share its one wi-fi address: 200 of them, each at a few places.
  const readLimit = createDualRateLimit({
    name: "place_logo_read",
    max: 300,
    ipMax: 6000,
    windowMs: HOUR_MS,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.get("/v1/orgs/:gymId/logo/:logoId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      return reply.status(400).send({
        error: "validation_error",
        message: params.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.code}`).join("; "),
        requestId: req.id,
      });
    }
    const caller = req.authUser;
    if (caller === undefined) throw new Error("authenticate preHandler did not run");
    const file = await placeLogo(deps, caller, params.data.gymId, params.data.logoId, async () => {
      await readLimit(req, reply);
      return !reply.sent;
    });
    if (file === null) return;
    return sendPhoto(reply, file, "private, no-store");
  });
}
