import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AGREEMENT_LINK_DAYS, waiverReadyToSign } from '@app/shared';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { SignPage } from '../../components/console/ConsoleBoxes';
import { SignHere, SignPaper, WhoSigns } from './SignParts';
import { deskSigner, whereToSignLine } from './waiverView';
import { UNSIGNED_STOPS_LINE, agreementBoxWords, agreementCardLine, agreementCopyLine, agreementLineParts, agreementLinkSentLine, agreementResentLine, agreementSignedBy, agreementSignedLine, membershipAddedLine } from './agreementView';

// THE MEMBERSHIP AGREEMENT UNDER ONE MEMBERSHIP (ROADMAP 18u-i; rulings/2026-10-23-18u-i.md),
// on a person's page. The line says whether this membership's agreement was signed; Sign
// agreement opens a page over the whole window (`SignPage`): staff hand the screen over and the
// person (or, for somebody under 18, a parent or guardian) reads the membership's details and the
// business's terms, types their name and ticks, with nothing staff wrote on the screen in their
// hands until staff press Done. View opens what was signed, word for word, under the line. For somebody not
// at the desk, Email a link to sign sends the record's address a link to sign it themselves
// (18u-ii-b), beside Sign agreement and beside Sign later.
//
// The details are the server's: the box sends back the key of the ones it showed, and changed
// details or words are read again before anything is signed.

const TAG = { good: 'c-tag-good', warn: 'c-tag-warn' };

/** The membership's details as a list of label and value. */
function Facts({ facts }) {
  return (
    <dl className="m-0 grid gap-x-4 gap-y-1" style={{ gridTemplateColumns: 'minmax(7rem, max-content) 1fr' }}>
      {facts.map((fact) => (
        <div key={fact.label} className="contents">
          <dt className="c-s14 c-t2">{fact.label}</dt>
          <dd className="c-s14 c-t1 m-0" style={{ overflowWrap: 'anywhere' }}>
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Terms({ label, text }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="c-area c-s14 c-t1 max-h-72 overflow-y-auto"
      style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      {text}
    </div>
  );
}

// `open`: this membership's box is the one open on the page; `justGiven`: it opened by itself
// after Add membership, so its way out is Sign later. `when` writes a day in the business's calendar.
// `hasEmail`: the record has an address to email a link to; `onLinkSent` takes the link that works now.
// `stopsBookings`: the business stops this person's new bookings until they sign (18u-iv).
// `inApp`: where they may sign it besides here (the server's `agreementInApp`).
// `onSigning`: told the membership while the page to sign is up, its thanks included, and null after: whoever draws this
// keeps drawing it meanwhile, whatever is read, or the page would vanish from the member's hands.
export default function MembershipAgreement({ gymId, entryId, membership, inUse, signable, readOnly, open, justGiven, onOpen, onClose, onSigned, when, hasEmail = false, onLinkSent, stopsBookings = false, inApp = 'no', onSigning }) {
  const [box, setBox] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState(null);
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null);
  /** What Email a link to sign did: said until the membership reads as signed (Stage 4 item 18:
   *  signed from the link while this page is open, it would otherwise sit under Agreement signed). */
  const [linkLine, setLinkLine] = useState(null);
  const [copyLine, setCopyLine] = useState(null);
  const [sending, setSending] = useState(false);
  /** Settled as it opens: the page to sign, or what was signed. Signed from the emailed link meanwhile, the screen in
   *  the member's hands stays on the page to sign. */
  const [toSign, setToSign] = useState(membership.agreement == null);
  /** Signed here, and the screen still in the member's hands. */
  const [thanks, setThanks] = useState(false);
  const lineRef = useRef(null);

  // Opened or closed, by this box or by the page: nothing typed or ticked before is kept, so
  // a tick given to one wording or one set of details never signs another.
  const [openSeen, setOpenSeen] = useState(open);
  if (open !== openSeen) {
    setOpenSeen(open);
    if (open) {
      setToSign(membership.agreement == null);
      setLinkLine(null);
    }
    setLoadError(null);
    setBox(null);
    setPicked(null);
    setName('');
    setAgreed(false);
    setProblem(null);
    setCopyLine(null);
  }

  const signPage = (open && toSign) || thanks;
  const asDrawn = useRef(membership);
  useEffect(() => {
    asDrawn.current = membership;
  });
  useEffect(() => {
    if (!signPage) return undefined;
    onSigning?.(asDrawn.current);
    return () => onSigning?.(null);
  }, [signPage, onSigning]);

  // The box reads the details and the words each time it opens, and again after a change.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    orgService.getMembershipAgreement(gymId, entryId, membership.id).then(
      (res) => {
        if (!live) return;
        setLoadError(null);
        setBox(res.data);
      },
      (err) => {
        if (live) setLoadError(errorText(err, "We couldn't load the agreement."));
      },
    );
    return () => {
      live = false;
    };
  }, [open, gymId, entryId, membership.id, attempt]);

  const parts = agreementLineParts(membership, inUse, signable, when);
  if (parts === null && !open && !thanks) return null;

  const signer = box === null ? null : deskSigner(box.minor, picked);
  const words = box === null || signer === null ? null : agreementBoxWords(box.personName, signer, box.minor);
  const canSign = box?.agreement != null && box.facts !== null && box.signed === null && signer !== null && waiverReadyToSign(name, agreed) && !busy && !readOnly;

  const reset = () => {
    setLoadError(null);
    setBox(null);
    setPicked(null);
    setName('');
    setAgreed(false);
    setProblem(null);
    setCopyLine(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const sign = async () => {
    if (!canSign) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await orgService.signMembershipAgreement(gymId, entryId, membership.id, { agreementId: box.agreement.id, factsKey: box.factsKey, signer, name });
      reset();
      setThanks(true);
      setDone(agreementSignedLine(res.data.emailed));
      onSigned(res.data.signed.at);
    } catch (err) {
      const code = errorCode(err);
      setProblem(errorText(err, "We couldn't sign the agreement. Try again."));
      // New details or words, or the record now says under 18: the box reads again, and the
      // tick is pressed again for what is on screen.
      if (code === 'facts_changed' || code === 'agreement_changed' || code === 'guardian_needed' || code === 'person_signs') {
        if (code === 'guardian_needed' || code === 'person_signs') setName('');
        setAgreed(false);
        setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const emailCopy = async () => {
    setBusy(true);
    setCopyLine(null);
    try {
      const res = await orgService.emailAgreementCopy(gymId, entryId, membership.id);
      setCopyLine(agreementResentLine(res.data.emailed));
      setAttempt((n) => n + 1);
    } catch (err) {
      setCopyLine(errorText(err, "The copy didn't send. Try again later."));
    } finally {
      setBusy(false);
    }
  };

  const emailLink = async () => {
    setSending(true);
    setDone(null);
    setLinkLine(null);
    try {
      const res = await orgService.sendAgreementLink(gymId, entryId, membership.id);
      setLinkLine(agreementLinkSentLine(res.data.emailed, AGREEMENT_LINK_DAYS));
      if (res.data.link !== null) onLinkSent?.(res.data.link);
      if (open) close();
    } catch (err) {
      setLinkLine(errorText(err, "The link didn't send. Try again later."));
    } finally {
      setSending(false);
    }
  };
  const linkButton = (className) =>
    hasEmail && !readOnly ? (
      <button type="button" className={className} disabled={sending || busy} onClick={() => void emailLink()}>
        {sending ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        {parts?.linkSent ? 'Send link again' : 'Email a link to sign'}
      </button>
    ) : null;

  const signed = box?.signed ?? null;
  const viewing = open && !toSign;
  /** The page to sign has nothing to sign: it only says why, with Close. */
  const nothing = loadError !== null || signed !== null || (box !== null && (box.agreement === null || box.past === true || box.facts === null));

  const closeButton = (className) => (
    <button type="button" onClick={close} disabled={busy} className={className}>
      Close
    </button>
  );
  const body =
    loadError !== null ? (
      <p className="c-banner-danger rounded-xl px-3 py-2 c-s14 m-0" role="alert">
        {loadError}
      </p>
    ) : box === null ? (
      <p className="c-hint m-0 flex items-center gap-2">
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Loading the agreement…
      </p>
    ) : signed !== null ? (
      <>
        <p className="c-s15 c-w6 c-t1 m-0">{agreementSignedBy(signed, when)}</p>
        {box.card != null ? <p className="c-s14 c-t2 m-0" data-testid="agreement-card">{agreementCardLine(box.card, when)}</p> : null}
        <Facts facts={signed.facts} />
        {signed.agreementName != null ? <span className="c-label">{signed.agreementName}</span> : null}
        <Terms label={signed.agreementName ?? `${box.gymName}'s terms`} text={signed.text} />
        <p className="c-s14 c-t2 m-0">{copyLine ?? agreementCopyLine(signed, box.hasEmail, when)}</p>
        <div className="flex flex-wrap items-center gap-2">
          {box.hasEmail ? (
            <button type="button" onClick={() => void emailCopy()} disabled={busy || readOnly} className="c-btn c-btn-s">
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Email a copy
            </button>
          ) : null}
          {viewing ? closeButton('c-btn c-btn-s') : null}
        </div>
      </>
    ) : box.agreement === null ? (
      <p className="c-s14 c-t2 m-0">{box.gymName} is not asking for a membership agreement right now. There is nothing to sign.</p>
    ) : box.past ? (
      <p className="c-s14 c-t2 m-0">{box.personName === '' ? 'This person is' : `${box.personName} is`} no longer on your list, so there is nothing to sign.</p>
    ) : box.facts === null ? (
      <p className="c-s14 c-t2 m-0">This membership is over, cancelled or frozen, so it can&apos;t be signed now.</p>
    ) : (
      <>
        {justGiven ? <p className="c-s16 c-t1 m-0">{membershipAddedLine(box.personName, inApp)}</p> : null}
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
            <span className="c-label">The membership</span>
            <Facts facts={box.facts} />
            {box.agreement.name == null ? <span className="c-label">{`${box.gymName}'s terms`}</span> : null}
            <SignPaper label={box.agreement.name ?? `${box.gymName}'s terms`} text={box.agreement.text} />
            <SignHere nameLabel={words.nameLabel} name={name} onName={setName} agree={words.agree} agreed={agreed} onAgree={setAgreed} disabled={busy} />
          </>
        ) : null}
      </>
    );

  return (
    <div className="flex flex-col gap-2" data-testid="held-agreement">
      {parts !== null ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p ref={lineRef} tabIndex={-1} className="c-back-to flex flex-wrap items-center gap-x-1.5 gap-y-1 c-s14 c-t2 m-0" data-testid="held-agreement-line">
            <span className={`c-tag ${TAG[parts.tone]}`}>{parts.label}</span>
            {parts.rest !== '' ? <span>{parts.rest}</span> : null}
            {!parts.signed && !readOnly && whereToSignLine(inApp) !== null ? <span>{whereToSignLine(inApp)}</span> : null}
            {!parts.signed && stopsBookings ? <span data-testid="held-agreement-stops">{UNSIGNED_STOPS_LINE}</span> : null}
          </p>
          {!viewing ? (
            <button
              type="button"
              className="c-btn c-btn-s"
              disabled={readOnly && !parts.signed}
              onClick={() => {
                setDone(null);
                setLinkLine(null);
                onOpen();
              }}
            >
              {parts.signed ? 'View' : 'Sign agreement'}
            </button>
          ) : null}
          {!open && !parts.signed ? linkButton('c-btn c-btn-s') : null}
        </div>
      ) : null}
      {done !== null || (linkLine !== null && parts?.signed !== true && !open) ? (
        <p role="status" className="c-s14 c-t2 m-0">
          {done ?? linkLine}
        </p>
      ) : null}
      {viewing ? (
        <div className="rounded-[14px] p-3 flex flex-col gap-3" style={{ background: 'var(--raise)' }} role="group" aria-label="The signed agreement">
          {body}
          {nothing && signed === null ? closeButton('c-btn c-btn-s self-start') : null}
        </div>
      ) : null}
      {signPage ? (
        <SignPage
          label="Sign the agreement"
          title={box?.agreement?.name ?? 'Membership agreement'}
          thanks={thanks ? 'Thank you. The agreement is signed.' : null}
          onDone={() => setThanks(false)}
          backTo={lineRef}
          foot={
            nothing ? (
              closeButton('c-btn c-btn-s c-btn-lg')
            ) : (
              <>
                {problem !== null || linkLine !== null ? (
                  <p className="c-banner-warn rounded-xl px-3 py-2 c-s14 m-0 w-full" role="alert">
                    {problem ?? linkLine}
                  </p>
                ) : null}
                {box !== null ? (
                  <button type="button" onClick={() => void sign()} disabled={!canSign} className="c-btn c-btn-p c-btn-lg">
                    {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                    {busy ? 'Signing…' : 'Sign'}
                  </button>
                ) : null}
                <button type="button" onClick={close} disabled={busy} className="c-btn c-btn-s c-btn-lg">
                  {justGiven ? 'Sign later' : 'Cancel'}
                </button>
                {box !== null ? linkButton('c-btn c-btn-s c-btn-lg') : null}
              </>
            )
          }
        >
          {body}
        </SignPage>
      ) : null}
    </div>
  );
}
