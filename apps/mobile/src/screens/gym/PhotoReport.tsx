import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { personPicturePath, reportedPersonPictureResponseSchema, type GymPostReportReason, type PersonPicture } from "@app/shared";
import { Button } from "../../look/Button";
import { Sheet } from "../../look/Sheet";
import { fonts, Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { OptionRow } from "./ByLine";
import { askPicturesAgain } from "./personPictures";
import { ReportFields } from "./ReportFields";
import { REPORT_REASONS, pressFailed, reportBox, reportNoteLine } from "./updatesView";

type Step = { kind: "options" } | { kind: "ask" } | { kind: "busy" } | { kind: "failed"; text: string } | { kind: "done"; text: string };

/** What can be done about somebody's own photo, behind the dots on their page (44d): Report, as for a post. */
export function PhotoReport({ open, picture, name, place, onClose }: { open: boolean; picture: PersonPicture | null; name: string; place: { id: string; name: string }; onClose: () => void }) {
  const { session } = useSession();
  const [step, setStep] = useState<Step>({ kind: "options" });
  const [reason, setReason] = useState<GymPostReportReason | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (open) return;
    setStep({ kind: "options" });
    setReason(null);
    setNote("");
  }, [open]);
  const words = reportBox(place.name);

  const send = async () => {
    if (picture === null || reason === null) return;
    setStep({ kind: "busy" });
    const typed = note.trim();
    const answer = await session.signedIn({ method: "POST", path: `${personPicturePath(place.id, picture.pictureId)}/report`, body: { reason, ...(typed === "" ? {} : { note: typed }) } }, reportedPersonPictureResponseSchema);
    if (answer.kind === "ok" || (answer.kind === "refused" && answer.status === 404)) askPicturesAgain(place.id);
    setStep(answer.kind === "ok" ? { kind: "done", text: words.done } : { kind: "failed", text: pressFailed(answer.kind === "refused" ? answer.message : null) });
  };

  if (step.kind === "options")
    return (
      <Sheet open={open} title={name} place="middle" onClose={onClose}>
        <View testID="photo-options">
          {picture?.reported === true ? (
            <OptionRow first icon="flag" label="Photo reported" colour="textFaint" onPress={null} />
          ) : (
            <OptionRow
              first
              icon="flag"
              label="Report photo"
              say={`Report ${name}'s photo`}
              onPress={() => {
                setStep({ kind: "ask" });
              }}
            />
          )}
        </View>
      </Sheet>
    );
  return (
    <Sheet open={open} title="Report this photo" place="middle" onClose={onClose}>
      {step.kind === "done" ? (
        <View testID="photo-report-done" style={styles.gap}>
          <Txt colour="text" style={styles.semibold}>
            {step.text}
          </Txt>
          <Button label="Done" kind="quiet" style={styles.middle} onPress={onClose} />
        </View>
      ) : (
        <View testID="photo-report" style={styles.gap}>
          <ReportFields
            line={`The staff at ${place.name} will look at it. ${name} isn't told who reported it.`}
            noteLabel={words.noteLabel}
            notePlaceholder="What is wrong with this photo?"
            reasons={REPORT_REASONS}
            reason={reason}
            onReason={setReason}
            note={note}
            onNote={setNote}
            disabled={step.kind === "busy"}
          />
          {step.kind === "failed" ? <Txt colour="badText">{step.text}</Txt> : null}
          <Button label={words.confirm} wide greyOff busy={step.kind === "busy"} disabled={reason === null || reportNoteLine(note).over} onPress={() => void send()} />
          <Button label={words.cancel} kind="quiet" style={styles.middle} disabled={step.kind === "busy"} onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  semibold: { fontFamily: fonts.semibold },
  middle: { alignSelf: "center" },
});
