import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AGREEMENT_AGREE_LABEL,
  WAIVER_NAME_MAX_CHARS,
  cleanSignedName,
  myAgreementResponseSchema,
  signMyAgreementResponseSchema,
  waiverReadyToSign,
  type AgreementEmailed,
  type MyAgreementResponse,
  type MySignedAgreement,
} from "@app/shared";
import { Button } from "../../look/Button";
import { Pill } from "../../look/Card";
import { colours } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Field } from "../../look/Field";
import { PaperSlip } from "../../look/Paper";
import { ResultBand } from "../../look/ResultBand";
import { Tick } from "../../look/Tick";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { NO_ANSWER } from "../SignIn";
import { PageHeading } from "./BuyLook";
import {
  AGREEMENT_PAGE_TITLE,
  THE_DETAILS,
  SIGN_AGREEMENT_BUTTON,
  YOUR_FULL_NAME,
  UNSIGNED_SIGN_HERE,
  agreementAskLine,
  agreementDoneTitle,
  agreementNotRead,
  agreementPath,
  agreementSignPath,
  agreementSignedLine,
  copyLine,
  notInAppLine,
  termsHeading,
} from "./agreementView";
import { WAIVER_NOT_READY } from "./waiverView";

// A member's own membership agreement (ROADMAP Stage 5 item 20c; spec Part 3 §14.8; Kd's drawing of 2026-11-07): the
// ask on the business's card on the Gym tab while a membership of theirs has one to sign, and the page it opens — the
// membership's details first, as the website's sign page lists them, then the business's own words, their full name,
// the tick and Sign held at the foot. My membership opens the same page, to sign or to read what was signed.
//
// A page belongs to ONE membership of ONE business: an answer is shown only when it names both, and only the newest
// read stands. What is signed is the details and the words on the screen; the server refuses any other, and the page
// then shows them as they are now.

export interface AgreementPlace {
  /** The business. */
  id: string;
  name: string;
  membershipId: string;
  membershipName: string;
}

/** The ask on the card, above Show my pass: one membership's, or one for several (`testId` names which). */
export function AgreementAsk({ testId, title, line, onOpen }: { testId: string; title: string; line: string; onOpen: () => void }) {
  return <PaperSlip testID={testId} picture="topmembership" title={title} line={line} onPress={onOpen} />;
}

/** Where the business stops new bookings until the agreement is signed and the member can sign it here: the line,
 *  and the button that opens the agreement. */
export function SignToBook({ onSign }: { onSign: () => void }) {
  return (
    <View testID="sign-to-book" style={styles.stop}>
      <Txt kind="small" colour="orange">
        {UNSIGNED_SIGN_HERE}
      </Txt>
      <Button label={SIGN_AGREEMENT_BUTTON} kind="link" icon="pen" small onPress={onSign} />
    </View>
  );
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | "other" | null } | { kind: "ok"; view: MyAgreementResponse };

/** The page over the tab or over My membership; closed while `place` is null. */
export function AgreementPage({ place, onClose, onSigned }: { place: AgreementPlace | null; onClose: () => void; onSigned: (gymId: string, membershipId: string) => void }) {
  return place === null ? null : <Body key={`${place.id}:${place.membershipId}`} place={place} onClose={onClose} onSigned={onSigned} />;
}

function Body({ place, onClose, onSigned }: { place: AgreementPlace; onClose: () => void; onSigned: (gymId: string, membershipId: string) => void }) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Signed on this page: said here, in place of the words.
  const [done, setDone] = useState<{ signed: MySignedAgreement; emailed: AgreementEmailed } | null>(null);
  const started = useRef(0);
  const live = useRef(true);

  const load = useCallback(async () => {
    started.current += 1;
    const number = started.current;
    const answer = await session.signedIn({ method: "GET", path: agreementPath(place.id, place.membershipId) }, myAgreementResponseSchema);
    if (!live.current || number !== started.current) return;
    if (answer.kind === "ok") {
      const ours = answer.data.gymId === place.id && answer.data.membershipId === place.membershipId;
      setHeld(ours ? { kind: "ok", view: answer.data } : { kind: "failed", status: "other" });
    } else setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
  }, [session, place.id, place.membershipId]);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  const view = held.kind === "ok" ? held.view : null;
  const toSign = view !== null && view.state === "to_sign" && view.agreement !== null && view.factsKey !== null ? { agreementId: view.agreement.id, factsKey: view.factsKey } : null;
  const ready = waiverReadyToSign(name, agreed);

  const sign = async () => {
    if (toSign === null || !ready || busy) return;
    setBusy(true);
    setProblem("");
    const answer = await session.signedIn(
      { method: "POST", path: agreementSignPath(place.id, place.membershipId), body: { ...toSign, name: cleanSignedName(name) } },
      signMyAgreementResponseSchema,
    );
    if (!live.current) return;
    setBusy(false);
    if (answer.kind === "ok") {
      setDone(answer.data);
      // The card and My membership say signed at once; they read again on closing.
      onSigned(place.id, place.membershipId);
      return;
    }
    setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
    // The details, the words or who signs changed while this was open: show what is asked now.
    if (answer.kind === "refused" && answer.status === 409) {
      setAgreed(false);
      void load();
    }
  };

  const foot =
    done !== null || view?.state === "signed" ? (
      <Button label="Done" kind="plain" wide onPress={onClose} />
    ) : toSign === null ? undefined : (
      <>
        {problem === "" ? null : <Txt colour="badText">{problem}</Txt>}
        <Button label="Sign" wide greyOff busy={busy} disabled={busy || !ready} say={`Sign ${place.name}'s membership agreement`} onPress={() => void sign()} />
        {ready ? null : (
          <Txt kind="small" style={styles.centre}>
            {WAIVER_NOT_READY}
          </Txt>
        )}
      </>
    );

  // Signing: the details worked out now; signed: the details as they were signed.
  const facts = view === null ? null : view.state === "signed" ? (view.signed?.facts ?? null) : view.facts;
  const words = view === null ? null : view.state === "signed" ? (view.signed?.text ?? null) : (view.agreement?.text ?? null);
  const wordsName = view === null ? null : view.state === "signed" ? (view.signed?.agreementName ?? null) : (view.agreement?.name ?? null);

  return (
    <CoverPage open under={place.name} title={AGREEMENT_PAGE_TITLE} onClose={onClose} foot={foot}>
      {held.kind === "loading" ? (
        <Txt kind="small">Loading…</Txt>
      ) : held.kind === "failed" ? (
        <View testID="agreement-failed" style={styles.failed}>
          <Txt colour="badText">{agreementNotRead(held.status)}</Txt>
          {held.status === 404 ? null : (
            <Button
              label="Try again"
              kind="plain"
              small
              onPress={() => {
                setHeld({ kind: "loading" });
                void load();
              }}
            />
          )}
        </View>
      ) : facts === null || words === null ? (
        <View testID="agreement-none" style={styles.section}>
          {done === null ? null : <Signed place={place} done={done} timeZone={view?.timezone} />}
          {problem === "" || problem === notInAppLine(held.view) ? null : <Txt colour="badText">{problem}</Txt>}
          {done === null ? <Txt colour="text">{notInAppLine(held.view)}</Txt> : null}
        </View>
      ) : (
        <View testID="agreement-paper" style={styles.page}>
          {done !== null ? null : held.view.state === "signed" && held.view.signed !== null ? (
            <View style={styles.section}>
              <Pill label="Signed" tone="good" icon="check" />
              <Txt kind="small" colour="text">
                {agreementSignedLine(held.view.signed, held.view.timezone)}
              </Txt>
            </View>
          ) : (
            <Txt colour="text">{agreementAskLine(place.name, held.view.membershipName)}</Txt>
          )}
          <View style={styles.section}>
            <PageHeading>{THE_DETAILS}</PageHeading>
            <View testID="agreement-facts">
              {facts.map((fact, i) => (
                <View key={fact.label} style={[styles.fact, i === 0 ? null : styles.rule]}>
                  <Txt kind="small" style={styles.factLabel}>
                    {fact.label}
                  </Txt>
                  <Txt kind="strong" style={styles.factValue}>
                    {fact.value}
                  </Txt>
                </View>
              ))}
            </View>
          </View>
          <View style={styles.section}>
            <PageHeading>{termsHeading(place.name, wordsName)}</PageHeading>
            <Txt colour="text" style={styles.words}>
              {words}
            </Txt>
          </View>
          {/* Signed on this page: said where the name and the tick were, which is where the person is. */}
          {done !== null ? <Signed place={place} done={done} timeZone={view?.timezone} /> : null}
          {toSign === null || done !== null ? null : (
            <View style={styles.section}>
              <Field label="Full name" placeholder={YOUR_FULL_NAME} value={name} onChange={setName} fills="name" name maxLength={WAIVER_NAME_MAX_CHARS} disabled={busy} />
              <Tick
                label={AGREEMENT_AGREE_LABEL}
                ticked={agreed}
                disabled={busy}
                onPress={() => {
                  setAgreed((now) => !now);
                }}
              />
            </View>
          )}
        </View>
      )}
    </CoverPage>
  );
}

/** Signed, said large, with the day, the name, and where the copy went. */
function Signed({ place, done, timeZone }: { place: AgreementPlace; done: { signed: MySignedAgreement; emailed: AgreementEmailed }; timeZone: string | undefined }) {
  return (
    <View testID="agreement-done" style={styles.section}>
      <ResultBand title={agreementDoneTitle(place.name).replace(/\.$/, "")} line={agreementSignedLine(done.signed, timeZone)} />
      <Txt kind="small" colour="text">
        {copyLine(done.emailed, place.name)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 22 },
  section: { gap: 10 },
  failed: { gap: 12, alignItems: "flex-start" },
  stop: { gap: 4, alignItems: "flex-start" },
  fact: { flexDirection: "row", gap: 14, paddingVertical: 10 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  // The label and its value at the two ends of a line; each grows with the largest text.
  factLabel: { flex: 2 },
  factValue: { flex: 3, textAlign: "right" },
  words: { lineHeight: 21 },
  centre: { textAlign: "center" },
});
