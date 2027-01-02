import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { waiverReadyToSign } from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { SignPage } from '../../components/console/ConsoleBoxes';
import { SignHere, SignPaper, WhoSigns } from './SignParts';
import { deskBoxWords, deskSignedLine, deskSigner, deskWaiverParts } from './waiverView';

// A WAIVER SIGNED AT THE DESK (ROADMAP 3e-ii; spec Part 3 §10.10), on a person's page.
// The card says whether this record has signed the waiver the gym asks for today; Sign
// waiver opens a page over the whole window (`SignPage`): staff hand the screen over and the
// person, or for somebody under 18 a parent or guardian, reads the gym's words and types their
// own name, and nothing staff wrote is on the screen in their hands until staff press Done.

const WAIVER_TAG = { good: 'c-tag-good', warn: 'c-tag-warn' };

// `when` writes a day in the gym's own calendar. `onSigned` takes the signature made.
// `ask`: a press of Sign waiver in the strip under the person's name (V2a), new each press: the
// box opens as its own button opens it, and is brought into view. `onScreen` is told whether the page to
// sign is up, so the person's page keeps this drawn until it is done with.
export default function DeskWaiver({ gymId, entry, readOnly, when, onSigned, ask = 0, onScreen }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null);
  /** Signed, and the screen still in the member's hands. */
  const [thanks, setThanks] = useState(false);
  // Drawn afresh, the press it was drawn with counts as seen: only a new press opens the box.
  const [askSeen, setAskSeen] = useState(ask);
  const [askOpened, setAskOpened] = useState(0);
  const sectionRef = useRef(null);
  const titleRef = useRef(null);
  if (ask !== askSeen) {
    setAskSeen(ask);
    if (ask !== 0 && !readOnly && entry.waiverDesk == null) {
      setDone(null);
      setOpen(true);
      setAskOpened(ask);
    }
  }
  useEffect(() => {
    if (askOpened !== 0) sectionRef.current?.scrollIntoView?.({ block: 'center' });
  }, [askOpened]);

  const signing = open || thanks;
  useEffect(() => {
    if (!signing) return undefined;
    onScreen?.(true);
    return () => onScreen?.(false);
  }, [signing, onScreen]);

  // The box reads the gym's words each time it opens, and again after they changed.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    orgService.getDeskWaiver(gymId, entry.entryId).then(
      (res) => {
        if (live) setBox(res.data);
      },
      (err) => {
        if (live) setLoadError(errorText(err, "We couldn't load your waiver."));
      },
    );
    return () => {
      live = false;
    };
  }, [open, gymId, entry.entryId, attempt]);

  const parts = deskWaiverParts(entry, when);
  const signer = box === null ? null : deskSigner(box.minor, picked);
  const words = signer === null ? null : deskBoxWords(box.personName, signer, box.minor);
  const canSign = box?.waiver != null && signer !== null && waiverReadyToSign(name, agreed) && !busy && !readOnly;

  const close = () => {
    setOpen(false);
    setLoadError(null);
    setBox(null);
    setPicked(null);
    setName('');
    setAgreed(false);
    setProblem(null);
  };

  const sign = async () => {
    if (!canSign) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await orgService.signAtDesk(gymId, entry.entryId, { waiverId: box.waiver.id, signer, name });
      close();
      setThanks(true);
      setDone(deskSignedLine(entry.fullName ?? ''));
      onSigned(res.data.signed);
    } catch (err) {
      const code = errorCode(err);
      setProblem(errorText(err, "We couldn't sign the waiver. Try again."));
      // New words, or the record now says under 18: the box reads again, and the tick is
      // pressed again for what is on screen.
      if (code === 'waiver_changed' || code === 'guardian_needed' || code === 'person_signs') {
        // Somebody else signs now: the name typed was the other person's.
        if (code !== 'waiver_changed') setName('');
        setAgreed(false);
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section ref={sectionRef} className="c-card px-4 py-3 md:px-5 md:py-4" data-testid="desk-waiver">
      <h3 ref={titleRef} tabIndex={-1} className="c-h2 c-back-to mb-1">
        Waiver
      </h3>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 c-s14 c-t2 m-0" data-testid="waiver-line">
        <span className={`c-tag ${WAIVER_TAG[parts.tone]}`}>{parts.label}</span>
        <span>{parts.rest}</span>
      </p>
      {done !== null ? (
        <p role="status" className="c-s14 c-t2 mt-2 mb-0">
          {done}
        </p>
      ) : null}
      {entry.waiverDesk == null ? (
        <button type="button" onClick={() => { setDone(null); setOpen(true); }} disabled={readOnly} className="c-btn c-btn-s mt-3">
          Sign waiver
        </button>
      ) : null}
      {signing ? (
        <SignPage
          label="Sign the waiver"
          title={box === null || box.waiver === null ? 'Waiver' : `${box.gymName}'s waiver`}
          thanks={thanks ? 'Thank you. The waiver is signed.' : null}
          onDone={() => setThanks(false)}
          backTo={titleRef}
          foot={
            loadError !== null || box?.waiver === null ? (
              <button type="button" onClick={close} className="c-btn c-btn-s c-btn-lg">
                Close
              </button>
            ) : (
              <>
                {problem !== null ? (
                  <p className="c-banner-warn rounded-xl px-3 py-2 c-s14 m-0 w-full" role="alert">
                    {problem}
                  </p>
                ) : null}
                {box !== null ? (
                  <button type="button" onClick={sign} disabled={!canSign} className="c-btn c-btn-p c-btn-lg">
                    {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                    {busy ? 'Signing…' : 'Sign'}
                  </button>
                ) : null}
                <button type="button" onClick={close} disabled={busy} className="c-btn c-btn-s c-btn-lg">
                  Cancel
                </button>
              </>
            )
          }
        >
          {loadError !== null ? (
            <p className="c-banner-danger rounded-xl px-3 py-2 c-s14 m-0" role="alert">
              {loadError}
            </p>
          ) : box === null ? (
            <p className="c-hint m-0 flex items-center gap-2">
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading your waiver…
            </p>
          ) : box.waiver === null ? (
            <p className="c-s14 c-t2 m-0">{box.gymName} is not asking for a waiver right now. There is nothing to sign.</p>
          ) : (
            <>
              {box.minor === null ? (
                <WhoSigns
                  personName={box.personName}
                  picked={picked}
                  onPick={(who) => {
                    setPicked(who);
                    setName('');
                    setAgreed(false);
                  }}
                />
              ) : null}
              {words !== null ? (
                <>
                  <p className="c-s16 c-w6 c-t1 m-0">{words.handOver}</p>
                  <SignPaper label={`${box.gymName}'s waiver`} text={box.waiver.text} />
                  <SignHere nameLabel={words.nameLabel} name={name} onName={setName} agree={words.agree} agreed={agreed} onAgree={setAgreed} disabled={busy} />
                </>
              ) : null}
            </>
          )}
        </SignPage>
      ) : null}
    </section>
  );
}
