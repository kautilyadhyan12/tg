import { useCallback, useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { orgWords } from '@app/shared';
import { registerService } from '../../api/registerApi';
import { errorText } from '../../api/orgsApi';
import { viewerPrivileges } from '../../pages/console/consoleView';
import { canManageOrg } from '../../pages/console/gymDetailsView';
import { cancelledLine, noAddressLine, receiptDay, receiptLines, receiptNotes, receiptPayer, receiptPerson, receiptChargesTax, receiptLegalNote, receiptPlaceOfSupply, receiptPrintHtml, receiptReference, receiptRegisteredName, receiptTaxNumbers, receiptTitle } from '../../pages/console/receiptView';
import { missingTaxNumber, taxNumberSavedLine } from '../../pages/console/taxNumbersView';
import { printHtml } from './receiptPrint';
import PostalAddressBox from './PostalAddressBox';
import TaxNumberBox from './TaxNumberBox';
import SentencePlace from './SentencePlace';
import { MiddleBox } from './ConsoleBoxes';

// ONE RECEIPT, OPENED UNDER THE ROW WHOSE BUTTON WAS PRESSED (spec Part 3 §14.3; ROADMAP
// 18g-i). It is read from the server each time it opens, so it says what the gym's notebook
// says now: a payment voided since reads Voided. Print prints the receipt alone, laid
// out as a page of its own (`receiptPrintHtml`).
// A gym with no postal address is asked for it here, by whoever may add it, and one with no tax number on a receipt that
// charged tax (30a-i): this receipt keeps none, and the ones after it have it. `inMiddle`: it opens in the middle of the
// screen instead (a member's page, V2b-ii); Escape and pressing outside are its Close.

export default function ReceiptBox({ gymId, gym, number, onClose, inMiddle = false }) {
  const [state, setState] = useState({ number: null, asked: 0, receipt: null, error: null });
  const [asked, setAsked] = useState(0);
  const words = orgWords(gym?.orgType);
  const mayAddAddress = canManageOrg(viewerPrivileges(gym));
  // The number this business's receipts are missing. `open` is which box is open under the receipt, `saved` the name of
  // the number just saved.
  const missing = missingTaxNumber(gym);
  const [added, setAdded] = useState({ number, open: null, saved: null });
  const { open, saved } = added.number === number ? added : { open: null, saved: null };
  const openBox = (which) => setAdded({ number, open: which, saved });

  useEffect(() => {
    let live = true;
    registerService.receipt(gymId, number).then(
      (receipt) => live && setState({ number, asked, receipt, error: null }),
      (err) => live && setState({ number, asked, receipt: null, error: errorText(err, "We couldn't open this receipt. Try again.") }),
    );
    return () => {
      live = false;
    };
  }, [gymId, number, asked]);

  const again = useCallback(() => setAsked((n) => n + 1), []);
  // Reading: another receipt's answer, or Try again pressed after a failed read. A receipt
  // already on screen stays there while it is read again (its address just added).
  const loading = state.number !== number || (state.receipt === null && state.asked !== asked);
  const receipt = loading ? null : state.receipt;
  const asksTax = receipt !== null && saved === null && missing !== null && receiptChargesTax(receipt);

  const box = (
    <div className="flex flex-col gap-3" data-testid="receipt-box">
      {loading ? (
        <p className="c-s14 c-t2 m-0 flex items-center gap-2">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
          Opening the receipt…
        </p>
      ) : receipt === null ? (
        <p className="c-s14 c-t1 m-0" role="alert">
          {state.error}
        </p>
      ) : (
        <div className="c-receipt flex flex-col gap-1" data-testid="receipt">
          <p className="c-s16 c-w7 c-t1 m-0">{receipt.gym.name}</p>
          {receiptRegisteredName(receipt) !== null ? <p className="c-s14 c-t1 m-0">{receiptRegisteredName(receipt)}</p> : null}
          {receipt.gym.address !== null ? (
            <p className="c-s14 c-t2 m-0" style={{ whiteSpace: 'pre-line' }}>
              {receipt.gym.address}
            </p>
          ) : null}
          {receiptTaxNumbers(receipt).map((line) => (
            <p key={line} className="c-s14 c-t1 m-0" style={{ overflowWrap: 'anywhere' }} data-testid="receipt-tax-number">
              {line}
            </p>
          ))}
          {receiptPlaceOfSupply(receipt) !== null ? <p className="c-s14 c-t1 m-0">{receiptPlaceOfSupply(receipt)}</p> : null}
          <p className="c-s15 c-w7 c-t1 m-0 pt-3" data-testid="receipt-title">
            {receiptTitle(receipt)}
          </p>
          {receiptLegalNote(receipt) !== null ? <p className="c-s14 c-t1 m-0">{receiptLegalNote(receipt)}</p> : null}
          <p className="c-s14 c-t2 m-0">{[receiptDay(receipt), receiptReference(receipt)].filter((part) => part !== null).join(' · ')}</p>
          <p className="c-s14 c-t1 m-0">{`For: ${receiptPerson(receipt)}`}</p>
          {receiptPayer(receipt) !== null ? (
            <p className="c-s14 c-t1 m-0" data-testid="receipt-paid-by">{`${receiptPayer(receipt).label}: ${receiptPayer(receipt).name}`}</p>
          ) : null}
          {receipt.cancelled ? (
            <p className="c-s14 c-w6 m-0 pt-1" style={{ color: 'var(--bad)' }} data-testid="receipt-cancelled">
              {cancelledLine(receipt)}
            </p>
          ) : null}
          <div className="flex flex-col pt-2" data-testid="receipt-lines">
            {receiptLines(receipt).map((line, i) => (
              <div key={`${String(i)}-${line.label}`} className={`c-receipt-line c-s14${line.total ? ' c-receipt-total' : ''}${line.strong ? ' c-w7' : ''}`}>
                <span>
                  {line.label}
                  {line.mark !== undefined ? <span className="c-s14 c-t2 block">{line.mark}</span> : null}
                </span>
                {line.amount !== null ? <span className="c-num whitespace-nowrap">{line.amount}</span> : null}
              </div>
            ))}
          </div>
          {receiptNotes(receipt).map((note) => (
            <p key={note} className="c-s14 c-t2 m-0">
              {note}
            </p>
          ))}
        </div>
      )}
      {receipt !== null && receipt.gym.address === null ? (
        <div className="flex flex-col gap-2" data-testid="receipt-no-address">
          <p className="c-s14 c-t1 m-0">{noAddressLine(words)}</p>
          {!mayAddAddress ? (
            <SentencePlace kind="postalAddress" gym={gym} />
          ) : asksTax && open !== 'address' ? (
            // Two things to add: each is a line and its button, so both are in sight above Print and Close.
            <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={() => openBox('address')}>
              Add your address
            </button>
          ) : (
            <PostalAddressBox gymId={gymId} onSaved={again} />
          )}
        </div>
      ) : null}
      {saved !== null ? (
        <p className="c-s14 c-t1 m-0" role="status">
          {taxNumberSavedLine(saved)}
        </p>
      ) : asksTax ? (
        <div className="flex flex-col gap-2" data-testid="receipt-no-tax-number">
          <p className="c-s14 c-t1 m-0">{missing.line}</p>
          {open === 'tax' ? (
            <TaxNumberBox gym={gym} kind={missing.kind} onSaved={() => setAdded({ number, open: null, saved: missing.name })} onCancel={() => openBox(null)} />
          ) : (
            <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={() => openBox('tax')}>
              {missing.button}
            </button>
          )}
        </div>
      ) : null}
      <div className={inMiddle ? 'c-inbox-a c-ask-foot c-receipt-foot' : 'c-inbox-a'}>
        {receipt !== null ? (
          <button type="button" className="c-btn c-btn-p c-btn-sm" onClick={() => printHtml(receiptPrintHtml(receipt))}>
            <Printer aria-hidden="true" className="w-4 h-4" />
            Print
          </button>
        ) : null}
        {!loading && receipt === null ? (
          <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={again}>
            Try again
          </button>
        ) : null}
        <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
  if (!inMiddle) return box;
  return (
    <MiddleBox label={`Receipt #${String(number)}`} onClose={onClose} role="dialog">
      {box}
    </MiddleBox>
  );
}
