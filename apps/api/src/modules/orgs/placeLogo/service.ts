// Who may read a business's logo in the app (ROADMAP Stage 5 item 44a), by the very rules that name the business to them:
// their places, the places that lately removed them, and the invitations their proved address may answer. To anybody else
// it is not there, the same answer as a business with no logo or a logo since changed.
import { GYM_PAGE_LOGO_WORDS } from "@app/shared";
import type { Sql } from "postgres";
import { logoWithSmall } from "../gymPage/repo.js";
import { smallLogoFile, type PhotoFile } from "../gymPage/service.js";
import type { PhotoStore } from "../gymPage/photoStore.js";
import { callerAddress, type Caller } from "../invites/join.js";
import { invitationsForAddress } from "../invites/repo.js";
import type { InviteSettings } from "../invites/settings.js";
import { OrgsError } from "../service.js";
import { belongsOrLately } from "./repo.js";

export interface PlaceLogoDeps {
  sql: Sql;
  invites: InviteSettings | null;
  photos: PhotoStore;
}

const notThere = (): OrgsError => new OrgsError(404, "logo_not_found", GYM_PAGE_LOGO_WORDS.gone);

async function invitedTo(deps: PlaceLogoDeps, caller: Caller, gymId: string): Promise<boolean> {
  const address = await callerAddress(deps, caller);
  if (address.hmac === null) return false;
  const waiting = await invitationsForAddress(deps.sql, { hmac: address.hmac, email: address.email, userId: caller.id });
  return waiting.some((one) => one.gymId === gymId);
}

/** The logo, its small copy where it has one; null once the limit has answered. */
export async function placeLogo(deps: PlaceLogoDeps, caller: Caller, gymId: string, logoId: string, limit: () => Promise<boolean>): Promise<PhotoFile | null> {
  if (!(await belongsOrLately(deps.sql, gymId, caller.id)) && !(await invitedTo(deps, caller, gymId))) throw notThere();
  if (!(await limit())) return null;
  const logo = await logoWithSmall(deps.sql, gymId);
  const file = await smallLogoFile(deps, logo.key, logo.smallType, logoId);
  if (file === null) throw notThere();
  return file;
}
