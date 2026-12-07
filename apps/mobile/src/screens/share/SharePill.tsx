import { Button } from "../../look/Button";

/** Share, wherever a run, a workout or a meal can be shared: the look's own orange button with the drawing's arrow out of a
 *  tray, never words alone or dark glass (Kd, 39c's click-through: *"share is not visually visible ... i was searching
 *  everywhere"*). On a page's own picture, across from its ✕, and in a meal's box; `compact` at the end of a line that says
 *  a run was saved or a meal was added. */
export function SharePill({ onPress, say, compact = false }: { onPress: () => void; say: string; compact?: boolean }) {
  return compact ? <Button kind="main" compact icon="shareUp" label="Share" say={say} onPress={onPress} /> : <Button kind="main" small icon="shareUp" label="Share" say={say} onPress={onPress} />;
}
