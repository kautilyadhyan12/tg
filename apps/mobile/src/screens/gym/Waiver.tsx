import { useCallback, useEffect, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import {
  WAIVER_AGREE_LABEL,
  WAIVER_GUARDIAN_AGREE_LABEL,
  WAIVER_GUARDIAN_LINE,
  WAIVER_GUARDIAN_NAME_LABEL,
  WAIVER_NAME_MAX_CHARS,
  WAIVER_WORDS,
  cleanSignedName,
  myWaiverResponseSchema,
  orgWords,
  signWaiverResponseSchema,
  waiverReadyToSign,
  type MyWaiverResponse,
  type WaiverSigned,
} from "@app/shared";
import { Button } from "../../look/Button";
import { objects, sizes } from "../../look/colours";
import { CoverPage } from "../../look/CoverPage";
import { Icon } from "../../look/Icon";
import { Clipboard, PaperRule, PaperSlip, SignLine, SignedLine } from "../../look/Paper";
import { pictures } from "../../look/pictures";
import { ResultBand } from "../../look/ResultBand";
import { StandLight } from "../../look/Shelves";
import { Tick } from "../../look/Tick";
import { StickerTop } from "../../look/StickerTop";
import { Txt } from "../../look/Txt";
import { useSession } from "../../session/SessionProvider";
import { placeLine } from "../Invitation";
import { PlaceCircle } from "./PlaceCircle";
import { NO_ANSWER } from "../SignIn";
import {
  WAIVER_ASK_TITLE,
  WAIVER_NOT_READY,
  WAIVER_NOT_READY_GUARDIAN,
  signedDay,
  signedLine,
  signedTitle,
  waiverAskLine,
  waiverNotRead,
  waiverPath,
  waiverSignPath,
} from "./waiverView";

// A business's waiver for somebody already its member (ROADMAP Stage 5 item 20b; Kd's drawing of
// 2026-11-07; spec Part 3 §10.10): the line on its card on the Gym tab while they have not signed its
// words as they are today, and the page it opens: a sheet of paper on a clipboard (44a, Kd's drawing), the
// business at its head, the words in full, the line their name is written on, the tick, and Sign held at the foot. Join's own waiver is the Invitation page's. Under 18 their
// parent or guardian signs, typing their own name (14e-ii-b).
//
// A page belongs to ONE business: an answer is shown only when it names the business it asked about,
// and only the newest read stands. What is signed is the wording on the screen; the server refuses any
// other, and the page then shows the words as they are now.

export interface WaiverPlace {
  id: string;
  name: string;
  orgType: string;
  city: string | null;
  logoId: string | null;
}

/** The ask on the card, above Show my pass; `lean` where it lies over another place's card. */
export function WaiverAsk({ gymId, gymName, lean, onOpen }: { gymId: string; gymName: string; lean?: "left" | "right"; onOpen: () => void }) {
  return <PaperSlip testID={`waiver-ask-${gymId}`} picture="topwaiver" title={WAIVER_ASK_TITLE} line={waiverAskLine(gymName)} {...(lean === undefined ? {} : { lean })} onPress={onOpen} />;
}

type Held = { kind: "loading" } | { kind: "failed"; status: number | "other" | null } | { kind: "ok"; view: MyWaiverResponse };

/** The page over the Gym tab; closed while `place` is null. */
export function WaiverPage({ place, onClose, onSigned }: { place: WaiverPlace | null; onClose: () => void; onSigned: (gymId: string) => void }) {
  return place === null ? null : <Body key={place.id} place={place} onClose={onClose} onSigned={onSigned} />;
}

function Body({ place, onClose, onSigned }: { place: WaiverPlace; onClose: () => void; onSigned: (gymId: string) => void }) {
  const { session } = useSession();
  const [held, setHeld] = useState<Held>({ kind: "loading" });
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Signed on this page: said here, in place of the words.
  const [done, setDone] = useState<WaiverSigned | null>(null);
  const started = useRef(0);
  const live = useRef(true);

  const load = useCallback(async () => {
    started.current += 1;
    const number = started.current;
    const answer = await session.signedIn({ method: "GET", path: waiverPath(place.id) }, myWaiverResponseSchema);
    if (!live.current || number !== started.current) return;
    if (answer.kind === "ok") setHeld(answer.data.gymId === place.id ? { kind: "ok", view: answer.data } : { kind: "failed", status: "other" });
    else setHeld({ kind: "failed", status: answer.kind === "refused" ? answer.status : null });
  }, [session, place.id]);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  const view = held.kind === "ok" ? held.view : null;
  // Under 18 (14e-ii-b): their parent or guardian signs, with their own name.
  const minor = view?.minor === true;
  const toSign = view !== null && view.waiver !== null && view.signed === null ? view.waiver : null;
  const ready = waiverReadyToSign(name, agreed);
  // "A parent or guardian signs" is said once: over the parent's box once it shows, at the foot until then.
  const said = minor && problem === WAIVER_GUARDIAN_LINE ? "" : problem;

  const sign = async () => {
    if (toSign === null || !ready || busy) return;
    setBusy(true);
    setProblem("");
    const answer = await session.signedIn(
      { method: "POST", path: waiverSignPath(place.id), body: { waiverId: toSign.id, name: cleanSignedName(name), signer: minor ? "guardian" : "person" } },
      signWaiverResponseSchema,
    );
    if (!live.current) return;
    setBusy(false);
    if (answer.kind === "ok") {
      setDone(answer.data.signed);
      // The card says signed at once, with no signal too; the places read again on closing.
      onSigned(place.id);
      return;
    }
    setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
    // The business changed or stopped its waiver while this was open: show what it asks now. Or who signs changed (a
    // date of birth changed, or an 18th birthday came): the name was the wrong person's, so it goes too.
    const resign = answer.kind === "refused" && (answer.error === "guardian_needed" || answer.error === "person_signs");
    if (answer.kind === "refused" && (answer.error === "waiver_changed" || answer.error === "waiver_not_in_use" || resign)) {
      setAgreed(false);
      if (resign) setName("");
      void load();
    }
  };

  const person = orgWords(place.orgType).person;
  // The black band of the pages inside the Gym tab, with Kd's sticker (43f-ii).
  const top = <StickerTop sticker="topwaiver" eyebrow={place.name} title="Waiver" />;
  const nameLabel = (signer: "guardian" | undefined) => (signer === "guardian" ? WAIVER_GUARDIAN_NAME_LABEL : "Full name");

  if (done !== null) {
    return (
      <CoverPage open title="Waiver" onClose={onClose} hero={top} back foot={<Button label="Done" wide onPress={onClose} />}>
        <View testID="waiver-done" style={styles.done}>
          <View style={styles.doneSticker}>
            <Image source={pictures.topwaiver} resizeMode="contain" style={styles.donePicture} accessible={false} />
            <StandLight round />
          </View>
          <ResultBand title={signedTitle(place.name, done.signer)} line={signedLine(done, view?.timezone)} />
        </View>
      </CoverPage>
    );
  }

  const foot =
    toSign === null ? (
      held.kind === "ok" ? <Button label="Done" wide onPress={onClose} /> : undefined
    ) : (
      <>
        {said === "" ? null : <Txt colour="badText">{said}</Txt>}
        <Button label="Sign" wide greyOff busy={busy} disabled={busy || !ready} say={`Sign ${place.name}'s waiver`} onPress={() => void sign()} />
        {ready ? null : (
          <Txt kind="small" style={styles.centre}>
            {minor ? WAIVER_NOT_READY_GUARDIAN : WAIVER_NOT_READY}
          </Txt>
        )}
      </>
    );

  return (
    <CoverPage open title="Waiver" onClose={onClose} hero={top} back foot={foot}>
      {held.kind === "loading" ? (
        <Txt kind="small">Loading…</Txt>
      ) : held.kind === "failed" ? (
        <View testID="waiver-paper-failed" style={styles.plain}>
          <Txt colour="badText">{waiverNotRead(held.status, place.name, person)}</Txt>
          {held.status === 404 ? null : (
            <Button
              label="Try again"
              kind="soft"
              small
              onPress={() => {
                setHeld({ kind: "loading" });
                void load();
              }}
            />
          )}
        </View>
      ) : held.view.waiver === null ? (
        <Txt colour="text" style={styles.stopped}>
          {WAIVER_WORDS.waiver_not_in_use(place.name)}
        </Txt>
      ) : (
        <Clipboard testID="waiver-paper">
          <View style={styles.head}>
            <PlaceCircle gymId={place.id} name={place.name} logoId={place.logoId} size={48} />
            <View style={styles.grow}>
              <Txt kind="paperStrong">{place.name}</Txt>
              <Txt kind="paperSmall">{placeLine(place.orgType, place.city)}</Txt>
            </View>
          </View>
          <PaperRule />
          <Txt kind="printed" colour="ink">
            Waiver
          </Txt>
          <Txt kind="paper">{held.view.waiver.text}</Txt>
          <PaperRule thin />
          {held.view.signed === null ? null : (
            <>
              <SignedLine label={nameLabel(held.view.signed.signer)} name={held.view.signed.name} day={signedDay(held.view.signed.at, held.view.timezone)} />
              <View style={styles.signed}>
                <Icon name="check" size={16} colour="inkGood" />
                <Txt kind="paperSmall" colour="inkGood" style={styles.grow}>
                  {signedLine(held.view.signed, held.view.timezone)}
                </Txt>
              </View>
            </>
          )}
          {toSign === null ? null : (
            <>
              {minor ? (
                <Txt kind="paperSmall" colour="inkOrange">
                  {WAIVER_GUARDIAN_LINE}
                </Txt>
              ) : null}
              {/* The phone's own saved name is the member's, never the parent's: it is not offered for the parent's. */}
              <SignLine
                label={nameLabel(minor ? "guardian" : undefined)}
                value={name}
                onChange={setName}
                fills={minor ? "off" : "name"}
                maxLength={WAIVER_NAME_MAX_CHARS}
                disabled={busy}
              />
              <Tick
                onPaper
                label={minor ? WAIVER_GUARDIAN_AGREE_LABEL : WAIVER_AGREE_LABEL}
                ticked={agreed}
                disabled={busy}
                onPress={() => {
                  setAgreed((now) => !now);
                }}
              />
            </>
          )}
        </Clipboard>
      )}
    </CoverPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  signed: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  centre: { textAlign: "center" },
  plain: { gap: 12, paddingTop: 8 },
  stopped: { fontSize: 15, lineHeight: 22, paddingTop: 8 },
  done: { marginTop: -16 },
  // His sticker on black that runs to the phone's sides, so its square never shows.
  doneSticker: { marginHorizontal: -sizes.edge, height: 292, alignItems: "center", justifyContent: "center", experimental_backgroundImage: objects.wallBoth },
  donePicture: { width: 210, height: 210 },
});
