import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import {
  MY_CANCEL_REASON_QUESTION,
  myCancelAskSchema,
  myCancelDoneSchema,
  myCancelReasonResponseSchema,
  myKeepAskSchema,
  myKeepDoneSchema,
  type MyCancelAsk,
  type MyCancelDone,
  type MyCancelReason,
  type MyCancelWhen,
  type MyKeepAsk,
  type MyKeepDone,
} from "@app/shared";
import { Button } from "../../look/Button";
import { Options } from "../../look/Choice";
import { colours } from "../../look/colours";
import { Sheet } from "../../look/Sheet";
import { RECEIPT_MOST } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import {
  CLOSE,
  COULD_NOT_READ,
  DONE,
  EMAILED,
  GO_BACK,
  NOTHING_HERE,
  NO_ANSWER_PRESS,
  REASON_NOT_SAVED,
  REASON_OPTIONS,
  REASON_THANKS,
  SKIP,
  cancelTitle,
  keepTitle,
  myCancelAskPath,
  myCancelPath,
  myCancelReasonPath,
  myKeepPath,
  refusedLine,
} from "./cancelView";
import { newRequestKey } from "./classesView";
import { SaidBand } from "./PayPart";

// The boxes from the bottom under Cancel membership and Keep my membership (ROADMAP Stage 5 item 20k). Nothing changes
// until the member presses a button the box shows; that button sends back the box's own key, so the server refuses a
// cancel or keep whose box has changed since it was read. A press whose answer was lost is sent again with the same
// request key when pressed again, so it is one cancel, answered as it was.

/** The membership a box is open for. */
export interface BoxFor {
  membershipId: string;
  name: string;
}

/** `failed`: the box could not be read, with what to say over Try again. */
type Step<A, D> = { kind: "loading" } | { kind: "failed"; line: string } | { kind: "ask"; ask: A } | { kind: "done"; done: D };

/** A press whose answer was lost: pressed again, it is sent with the same request key. */
type Lost = { membershipId: string; what: string; key: string; requestKey: string };

export interface LostPress {
  keyFor: (membershipId: string, what: string, key: string) => string;
  keep: (lost: Lost) => void;
}

/** Held by the page the box opens from, so a press whose answer was lost stays the same press however often the box closes. */
export function useLostPress(): LostPress {
  const lost = useRef<Lost | null>(null);
  return {
    /** The request key for this press: the lost one's where it is the same press of the same box. */
    keyFor: (membershipId: string, what: string, key: string): string => {
      const was = lost.current;
      lost.current = null;
      return was !== null && was.membershipId === membershipId && was.what === what && was.key === key ? was.requestKey : newRequestKey();
    },
    keep: (l: Lost) => {
      lost.current = l;
    },
  };
}

/** The box under Cancel membership: when it ends and what is still to pay, one button a way; once cancelled, said in
 *  the box, then the reason (never a must). `onDone` gives the place what to say under the membership. */
export function CancelBox({ gymId, open, lost, onDone, onClose }: { gymId: string; open: BoxFor | null; lost: LostPress; onDone: (membershipId: string, line: string) => void; onClose: () => void }) {
  const { session } = useSession();
  const { height } = useWindowDimensions();
  const [step, setStep] = useState<Step<MyCancelAsk, MyCancelDone>>({ kind: "loading" });
  const [busy, setBusy] = useState<MyCancelWhen | null>(null);
  const [problem, setProblem] = useState<{ line: string; final: boolean; above?: boolean } | null>(null);
  const [reason, setReason] = useState<{ picked: MyCancelReason | null; busy: boolean; failed: string | null; sent: boolean }>({ picked: null, busy: false, failed: null, sent: false });
  // Reads are numbered as they start: an answer stands only if no later read has started. A press always stands: the box
  // cannot be closed, so no read starts, while a press is on its way.
  const asked = useRef(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const read = useCallback(
    async (target: BoxFor) => {
      asked.current += 1;
      const number = asked.current;
      const answer = await session.signedIn({ method: "GET", path: myCancelAskPath(gymId, target.membershipId, Platform.OS === "ios") }, myCancelAskSchema);
      if (!live.current || number !== asked.current) return;
      // Only the membership pressed is shown in its box.
      if (answer.kind === "ok" && answer.data.membership.id === target.membershipId) setStep({ kind: "ask", ask: answer.data });
      else if (answer.kind === "refused" && refusedLine(answer.status, answer.error, answer.message).final) setProblem({ line: refusedLine(answer.status, answer.error, answer.message).line, final: true });
      // A fault or too many tries: Try again reads it again, under the refusal's own words.
      else setStep({ kind: "failed", line: answer.kind === "refused" ? refusedLine(answer.status, answer.error, answer.message).line : COULD_NOT_READ });
    },
    [session, gymId],
  );

  useEffect(() => {
    if (open === null) return;
    setStep({ kind: "loading" });
    setBusy(null);
    setProblem(null);
    setReason({ picked: null, busy: false, failed: null, sent: false });
    void read(open);
  }, [open, read]);

  const press = useCallback(
    async (target: BoxFor, when: MyCancelWhen, key: string) => {
      if (busy !== null) return;
      setBusy(when);
      setProblem(null);
      const requestKey = lost.keyFor(target.membershipId, when, key);
      const answer = await session.signedIn({ method: "POST", path: myCancelPath(gymId, target.membershipId), body: { requestKey, when, key } }, myCancelDoneSchema);
      if (!live.current) return;
      setBusy(null);
      if (answer.kind === "ok") {
        setStep({ kind: "done", done: answer.data });
        onDone(target.membershipId, answer.data.line);
        return;
      }
      if (answer.kind === "no_answer") {
        // It may have gone through: never said as cancelled, and pressed again it is the same press.
        lost.keep({ membershipId: target.membershipId, what: when, key, requestKey });
        setProblem({ line: NO_ANSWER_PRESS, final: false });
        return;
      }
      const refused = refusedLine(answer.status, answer.error, answer.message);
      setProblem({ line: refused.line, final: refused.final, above: refused.reread });
      if (refused.reread) await read(target);
    },
    [busy, session, gymId, lost, onDone, read],
  );

  const sendReason = useCallback(
    async (cancelId: string, picked: MyCancelReason) => {
      if (reason.busy) return;
      setReason({ picked, busy: true, failed: null, sent: false });
      const answer = await session.signedIn({ method: "POST", path: myCancelReasonPath(gymId, cancelId), body: { reason: picked } }, myCancelReasonResponseSchema);
      if (!live.current) return;
      // The server keeps the first reason saved and answers with it, so any answer means a reason stands.
      if (answer.kind === "ok") {
        setReason({ picked, busy: false, failed: null, sent: true });
        return;
      }
      const failed = answer.kind === "refused" ? refusedLine(answer.status, answer.error, answer.message).line : REASON_NOT_SAVED;
      setReason({ picked: null, busy: false, failed, sent: false });
    },
    [reason.busy, session, gymId],
  );

  const title = open === null ? "" : step.kind === "ask" ? cancelTitle(step.ask.membership.name) : cancelTitle(open.name);
  // Not closed while a press is on its way, so its answer is always the box's.
  const close = () => {
    if (busy === null && !reason.busy) onClose();
  };
  const [question, note] = MY_CANCEL_REASON_QUESTION.split(" · ");
  // One way: everything there is to know is over its button. Two: each has its own points over its own button.
  const oneWay = step.kind === "ask" && step.ask.choices.length <= 1;
  const said = problem === null ? null : <Problem testID="cancel-problem" line={problem.line} />;
  return (
    <Sheet open={open !== null} title={step.kind === "done" ? (question ?? "") : title} {...(step.kind === "done" && note !== undefined ? { titleNote: `· ${note}` } : {})} onClose={close}>
      {open === null ? null : (
        <ScrollView testID="cancel-box" style={[styles.scroll, { maxHeight: height * RECEIPT_MOST }]} contentContainerStyle={styles.body}>
          {step.kind === "loading" && problem === null ? <Txt kind="small">Loading…</Txt> : null}
          {/* What changed is read before what is asked now; anything else is said over the button it is about. */}
          {step.kind === "ask" && oneWay && problem?.above !== true ? null : said}
          {step.kind === "failed" ? (
            <>
              <Txt colour="badText">{step.line}</Txt>
              <Button
                label="Try again"
                kind="plain"
                small
                onPress={() => {
                  setStep({ kind: "loading" });
                  void read(open);
                }}
              />
            </>
          ) : null}
          {step.kind === "ask" ? (
            <>
              {step.ask.choices.map((c) => (
                <View key={c.when} testID={`cancel-way-${c.when}`} style={styles.way}>
                  {c.lines.map((line) => (
                    <Point key={line} line={line} />
                  ))}
                  {oneWay ? step.ask.notes.map((one) => <Point key={one} line={one} />) : null}
                  {oneWay && problem?.above !== true ? said : null}
                  {problem?.final === true ? null : (
                    <Button label={c.button} kind="danger" wide busy={busy === c.when} disabled={busy !== null && busy !== c.when} onPress={() => void press(open, c.when, c.key)} />
                  )}
                </View>
              ))}
              {oneWay && step.ask.choices.length > 0 ? null : step.ask.notes.map((one) => <Point key={one} line={one} />)}
              {oneWay && step.ask.choices.length === 0 && problem?.above !== true ? said : null}
              {step.ask.choices.length === 0 && step.ask.notes.length === 0 ? <Txt colour="text">{NOTHING_HERE}</Txt> : null}
            </>
          ) : null}
          {step.kind === "done" ? (
            <>
              <View testID="cancel-done" style={styles.way}>
                <SaidBand tone="good" line={step.done.line} />
                {step.done.emailed ? <Txt kind="small">{EMAILED}</Txt> : null}
              </View>
              {reason.sent ? (
                <View testID="reason-sent" style={styles.way}>
                  <Txt colour="text">{REASON_THANKS}</Txt>
                  <Button label={DONE} kind="plain" wide onPress={onClose} />
                </View>
              ) : (
                <>
                  <Options markFirst options={REASON_OPTIONS} selected={reason.picked} disabled={reason.busy} onPick={(r) => void sendReason(step.done.cancelId, r)} />
                  {reason.failed === null ? null : <Txt colour="badText">{reason.failed}</Txt>}
                  <Button label={SKIP} kind="quiet" style={styles.middle} disabled={reason.busy} onPress={close} />
                </>
              )}
            </>
          ) : null}
          {step.kind === "done" ? null : <Button label={step.kind === "ask" && step.ask.choices.length > 0 && problem?.final !== true ? GO_BACK : CLOSE} kind="quiet" style={styles.middle} disabled={busy !== null} onPress={close} />}
        </ScrollView>
      )}
    </Sheet>
  );
}

/** One thing to know before pressing, on a line of its own (Kd, 2026-12-23). */
function Point({ line }: { line: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.dot} />
      <Txt colour="text" style={styles.grow}>
        {line}
      </Txt>
    </View>
  );
}

function Problem({ testID, line }: { testID: string; line: string }) {
  return (
    <View testID={testID}>
      <Txt colour="badText">{line}</Txt>
    </View>
  );
}

/** The box under Keep my membership: the next payment and the card, and one button; once kept, said in the box. */
export function KeepBox({ gymId, open, lost, onDone, onClose }: { gymId: string; open: BoxFor | null; lost: LostPress; onDone: (membershipId: string, line: string) => void; onClose: () => void }) {
  const { session } = useSession();
  const { height } = useWindowDimensions();
  const [step, setStep] = useState<Step<MyKeepAsk, MyKeepDone>>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ line: string; final: boolean; above?: boolean } | null>(null);
  const asked = useRef(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const read = useCallback(
    async (target: BoxFor) => {
      asked.current += 1;
      const number = asked.current;
      const answer = await session.signedIn({ method: "GET", path: myKeepPath(gymId, target.membershipId) }, myKeepAskSchema);
      if (!live.current || number !== asked.current) return;
      if (answer.kind === "ok" && answer.data.membership.id === target.membershipId) setStep({ kind: "ask", ask: answer.data });
      else if (answer.kind === "refused" && refusedLine(answer.status, answer.error, answer.message).final) setProblem({ line: refusedLine(answer.status, answer.error, answer.message).line, final: true });
      // A fault or too many tries: Try again reads it again, under the refusal's own words.
      else setStep({ kind: "failed", line: answer.kind === "refused" ? refusedLine(answer.status, answer.error, answer.message).line : COULD_NOT_READ });
    },
    [session, gymId],
  );

  useEffect(() => {
    if (open === null) return;
    setStep({ kind: "loading" });
    setBusy(false);
    setProblem(null);
    void read(open);
  }, [open, read]);

  const press = useCallback(
    async (target: BoxFor, key: string) => {
      if (busy) return;
      setBusy(true);
      setProblem(null);
      const requestKey = lost.keyFor(target.membershipId, "keep", key);
      const answer = await session.signedIn({ method: "POST", path: myKeepPath(gymId, target.membershipId), body: { requestKey, key } }, myKeepDoneSchema);
      if (!live.current) return;
      setBusy(false);
      if (answer.kind === "ok") {
        setStep({ kind: "done", done: answer.data });
        onDone(target.membershipId, answer.data.line);
        return;
      }
      if (answer.kind === "no_answer") {
        lost.keep({ membershipId: target.membershipId, what: "keep", key, requestKey });
        setProblem({ line: NO_ANSWER_PRESS, final: false });
        return;
      }
      const refused = refusedLine(answer.status, answer.error, answer.message);
      setProblem({ line: refused.line, final: refused.final, above: refused.reread });
      if (refused.reread) await read(target);
    },
    [busy, session, gymId, lost, onDone, read],
  );

  const title = open === null ? "" : step.kind === "done" ? open.name : keepTitle(step.kind === "ask" ? step.ask.membership.name : open.name);
  const choice = step.kind === "ask" ? step.ask.choice : null;
  // Not closed while a press is on its way, so its answer is always the box's.
  const close = () => {
    if (!busy) onClose();
  };
  const said = problem === null ? null : <Problem testID="keep-problem" line={problem.line} />;
  return (
    <Sheet open={open !== null} title={title} onClose={close}>
      {open === null ? null : (
        <ScrollView testID="keep-box" style={[styles.scroll, { maxHeight: height * RECEIPT_MOST }]} contentContainerStyle={styles.body}>
          {step.kind === "loading" && problem === null ? <Txt kind="small">Loading…</Txt> : null}
          {step.kind === "ask" && problem?.above !== true ? null : said}
          {step.kind === "failed" ? (
            <>
              <Txt colour="badText">{step.line}</Txt>
              <Button
                label="Try again"
                kind="plain"
                small
                onPress={() => {
                  setStep({ kind: "loading" });
                  void read(open);
                }}
              />
            </>
          ) : null}
          {step.kind === "ask" ? (
            <>
              {choice === null ? null : choice.lines.map((line) => <Point key={line} line={line} />)}
              {step.ask.notes.map((note) => (
                <Point key={note} line={note} />
              ))}
              {choice === null && step.ask.notes.length === 0 ? <Txt colour="text">{NOTHING_HERE}</Txt> : null}
              {problem?.above === true ? null : said}
              {choice === null || problem?.final === true ? null : <Button label={choice.button} wide busy={busy} onPress={() => void press(open, choice.key)} />}
            </>
          ) : null}
          {step.kind === "done" ? (
            <View testID="keep-done" style={styles.way}>
              <SaidBand tone="good" line={step.done.line} />
              {step.done.emailed ? <Txt kind="small">{EMAILED}</Txt> : null}
            </View>
          ) : null}
          {step.kind === "done" ? <Button label={DONE} kind="plain" wide disabled={busy} onPress={close} /> : <Button label={choice !== null && problem?.final !== true ? GO_BACK : CLOSE} kind="quiet" style={styles.middle} disabled={busy} onPress={close} />}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // Room round the buttons, so the main one's glow is not cut off by the scroll's edge.
  scroll: { marginHorizontal: -14 },
  body: { gap: 14, paddingHorizontal: 14, paddingBottom: 18 },
  way: { gap: 12 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  // Level with the first line's letters.
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: colours.textSoft },
  grow: { flex: 1 },
  middle: { alignSelf: "center" },
});
