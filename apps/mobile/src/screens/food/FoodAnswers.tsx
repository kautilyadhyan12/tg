import { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { DIETS, MEALS_PER_DAY } from "@app/shared";
import { Button } from "../../look/Button";
import { Grid, Options } from "../../look/Choice";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { Section } from "../setup/SetupScreens";
import { LOAD_FAILED, useSetupAnswers } from "../setup/useSetupAnswers";

// The two food answers, asked where they are first needed (ROADMAP Stage 5 item 14f). Setup no longer
// asks how a person eats or how many meals a day, so the meal ideas and the meal plan ask here, in a
// box over the page the person is on. They are setup's own two answers on setup's own route, and "Your
// plan" still opens setup's Food screen for them: each tap saves at once, as it does there. The button
// waits for both answers and for every save to land, then does what the person came for.

interface FoodAnswersProps {
  open: boolean;
  /** The button's words: what happens once both are answered ("Show meal ideas", "Make my plan"). */
  done: string;
  onClose: () => void;
  /** Both answered and saved. */
  onDone: () => void;
  /** Once the box has left the screen. */
  onGone?: () => void;
}

export function FoodAnswers({ open, done, onClose, onDone, onGone }: FoodAnswersProps) {
  return (
    <Sheet open={open} title="How do you eat?" onClose={onClose} onGone={onGone}>
      {open ? <Answers done={done} onDone={onDone} /> : null}
    </Sheet>
  );
}

function Answers({ done, onDone }: Pick<FoodAnswersProps, "done" | "onDone">) {
  const { height } = useWindowDimensions();
  const ob = useSetupAnswers();
  const [busy, setBusy] = useState(false);
  if (ob.status === "failed") {
    return (
      <View style={styles.list}>
        <Txt>{LOAD_FAILED}</Txt>
        <Button label="Try again" kind="plain" onPress={ob.retry} />
      </View>
    );
  }
  const ready = ob.status === "ready";
  const diet = ob.answers.diet ?? null;
  const mealsPerDay = ob.answers.mealsPerDay ?? null;
  const finish = async () => {
    setBusy(true);
    const saved = await ob.settled();
    setBusy(false);
    if (saved) onDone();
  };
  return (
    <>
      <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={styles.list}>
        <Options
          options={DIETS}
          selected={diet}
          disabled={!ready}
          onPick={(value) => {
            if (diet !== value) ob.save({ diet: value });
          }}
        />
        <Section title="How many meals a day?" hint="Snacks count">
          <Grid
            columns={MEALS_PER_DAY.length}
            cells={MEALS_PER_DAY.map((n) => ({
              key: String(n),
              label: String(n),
              say: `${String(n)} meals a day`,
              selected: mealsPerDay === n,
              disabled: !ready,
              onPress: () => {
                if (mealsPerDay !== n) ob.save({ mealsPerDay: n });
              },
            }))}
          />
        </Section>
      </ScrollView>
      {ob.problem === null ? null : (
        <Txt kind="small" colour="badText">
          {ob.problem}
        </Txt>
      )}
      <Button label={done} wide disabled={!ready || diet === null || mealsPerDay === null} busy={busy} onPress={() => void finish()} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 18 },
});
