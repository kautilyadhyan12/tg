import { Button } from "../../look/Button";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { MY_WORKOUT_MOST } from "../../library/myWorkout";

/** My Workout holds as many exercises as a saved workout may (63e): a plus, or Add to workout, opens this box under the
 *  press instead of doing nothing, with the way to My Workout, where one can be taken out. */
export function MyWorkoutFull({ open, onClose, onOpenMine }: { open: boolean; onClose: () => void; onOpenMine: () => void }) {
  return (
    <Sheet open={open} title="My Workout is full" onClose={onClose}>
      <Txt kind="body">{`It holds ${String(MY_WORKOUT_MOST)} exercises. Remove one to add another.`}</Txt>
      <Button
        label="Open My Workout"
        wide
        raised
        onPress={() => {
          onClose();
          onOpenMine();
        }}
      />
    </Sheet>
  );
}
