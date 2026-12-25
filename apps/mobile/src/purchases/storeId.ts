// The id RevenueCat knows a person by (ROADMAP Stage 5 21e-v): a random one the server makes for this alone and tells
// its own person alone, never their KWAZO id. RevenueCat's key is inside every copy of the app, and with it anybody who
// knows an id can read and write that customer's record; other members of a business see a person's KWAZO id.
import { storeIdAnswerSchema } from "@app/shared";
import type { Session } from "../session/session";

/** This person's store id, asked of the server as them; null where it did not answer, or somebody else is signed in
 *  before or after: one person's id is never kept as another's. */
export async function askStoreId(session: Session, userId: string): Promise<string | null> {
  const isMe = (): boolean => {
    const now = session.state();
    return now.kind === "in" && now.user.id === userId;
  };
  if (!isMe()) return null;
  const answer = await session.signedIn({ method: "POST", path: "/v1/subscription/store-id" }, storeIdAnswerSchema);
  return answer.kind === "ok" && isMe() ? answer.data.storeId : null;
}
