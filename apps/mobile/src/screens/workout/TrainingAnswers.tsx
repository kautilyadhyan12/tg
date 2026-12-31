import { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { screenAnswered } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, orangeGradient } from "../../look/colours";
import { Sheet } from "../../look/Sheet";
import { Txt } from "../../look/Txt";
import { SoftBar } from "../../look/Waiting";
import { EquipmentScreen, TrainingScreen } from "../setup/SetupScreens";
import { LOAD_FAILED, useSetupAnswers } from "../setup/useSetupAnswers";

// Workout's questions, asked where they are first needed (ROADMAP Stage 5 item 14f): in two steps in a box from the
// bottom, over the page the person is on. Setup's own two screens, on setup's own route, so "Your plan" shows and changes
// the same answers: each tap saves at once. Next waits for the level; the last button waits for the places and the
// equipment, then says what was pressed ("Start", "Start run") and does it.

interface TrainingAnswersProps {
  open: boolean;
  done: string;
  onClose: () => void;
  onDone: () => void;
  /** Once the box has left the screen. */
  onGone?: () => void;
}

const TITLES = ["Your training", "Where you train"] as const;

export function TrainingAnswers({ open, done, onClose, onDone, onGone }: TrainingAnswersProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const close = () => {
    setStep(0);
    onClose();
  };
  return (
    <Sheet
      open={open}
      title={TITLES[step]}
      onClose={close}
      onGone={onGone}
      onBack={() => {
        if (step === 0) return false;
        setStep(0);
        return true;
      }}
    >
      {open ? (
        <Steps
          step={step}
          done={done}
          onStep={setStep}
          onDone={() => {
            setStep(0);
            onDone();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Steps({ step, done, onStep, onDone }: { step: 0 | 1; done: string; onStep: (step: 0 | 1) => void; onDone: () => void }) {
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
  const answered = ready && (step === 0 ? screenAnswered("training", ob.answers) : screenAnswered("equipment", ob.answers));
  const next = async () => {
    setBusy(true);
    const saved = await ob.settled();
    setBusy(false);
    if (!saved) return;
    if (step === 0) onStep(1);
    else onDone();
  };
  return (
    <>
      <View accessible accessibilityLabel={`Step ${String(step + 1)} of 2`} style={styles.steps}>
        <View style={[styles.stepBar, styles.stepDone]} />
        <View style={[styles.stepBar, step === 1 ? styles.stepDone : null]} />
      </View>
      <ScrollView key={step} style={{ maxHeight: height * 0.62 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {!ready ? (
          // While the answers load, the shape of what is coming: never an empty box (found on the folding phone's walk).
          <View accessible accessibilityLabel="Loading your answers" style={styles.list}>
            <SoftBar kind="strong" width="55%" />
            {[0, 1, 2].map((n) => (
              <SoftBar key={n} kind="hero" width="100%" />
            ))}
          </View>
        ) : step === 0 ? (
          <TrainingScreen answers={ob.answers} save={ob.save} />
        ) : (
          <EquipmentScreen answers={ob.answers} save={ob.save} />
        )}
      </ScrollView>
      {ob.problem === null ? null : (
        <Txt kind="small" colour="badText">
          {ob.problem}
        </Txt>
      )}
      <View style={styles.foot}>
        {step === 1 ? (
          <Button
            label="Back"
            kind="plain"
            style={styles.back}
            onPress={() => {
              onStep(0);
            }}
          />
        ) : null}
        <Button label={step === 0 ? "Next" : done} style={styles.grow} wide={step === 0} disabled={!answered} busy={busy} onPress={() => void next()} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 18 },
  steps: { flexDirection: "row", gap: 4, width: 60, alignSelf: "center" },
  stepBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colours.track },
  stepDone: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  foot: { flexDirection: "row", gap: 10 },
  back: { minWidth: 100 },
  grow: { flex: 1 },
});
