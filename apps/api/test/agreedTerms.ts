// The tick above Create (ROADMAP Stage 4 item 15c), for every test that makes a business through POST /v1/orgs: the
// versions in force today, so a test never pins a version that a later change would move.
import { businessAgreedNow } from "@app/shared";

export const AGREED_TERMS = { agreed: businessAgreedNow() } as const;
