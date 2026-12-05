import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { FRESH_CODE_WORDS as W, confirmCodeSentResponseSchema } from '@app/shared';
import { authService } from '../../api/authApi';
import { errorText } from '../../api/orgsApi';
import { OpenUnder } from './ConsoleBoxes';

// CONFIRM IT'S YOU (owner alerts, Kd 2026-12-04; rulings/2026-12-05-owner-alerts.md). Before the business's Square
// account is connected, changed or disconnected, the server asks for a code emailed to the person's own address and
// typed in this browser in the last 10 minutes. The press is tried first; only when the server asks
// (`needsFreshCode`, freshCodeView.js) does this open, under the button that was pressed, send the code, and, once it is right, do
// what was pressed. A code typed in the last 10 minutes, or the code this sign-in was made with, is never asked again.

/** The steps, wherever they are shown: sends the code when it opens, then the field, Confirm and Cancel.
 *  `what` ends the sentence "Enter it to …": "connect Square". */
export function FreshCodeForm({ what, onConfirmed, onCancel, sendCode = authService.sendConfirmCode, checkCode = authService.checkConfirmCode }) {
  const fieldId = useId();
  const [email, setEmail] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('send');
  const [problem, setProblem] = useState(null);
  const [resent, setResent] = useState(false);
  const field = useRef(null);
  const asked = useRef(false);

  const send = useCallback(
    async (again) => {
      setBusy('send');
      setProblem(null);
      setResent(false);
      try {
        const res = await sendCode();
        const sent = confirmCodeSentResponseSchema.parse(res.data);
        setEmail(sent.email);
        if (again) setResent(true);
        field.current?.focus();
      } catch (err) {
        setProblem(errorText(err, W.sendFailed));
      } finally {
        setBusy(null);
      }
    },
    [sendCode],
  );

  // Sent once when the box opens, however often it is drawn.
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void send(false);
  }, [send]);

  const confirm = async (event) => {
    event.preventDefault();
    if (code.length !== 6 || busy !== null) return;
    setBusy('check');
    setProblem(null);
    try {
      await checkCode(code);
      setBusy(null);
      onConfirmed();
    } catch (err) {
      setProblem(errorText(err, "That code isn't right. Check it and try again."));
      setBusy(null);
    }
  };

  return (
    <form onSubmit={confirm} className="c-stack" aria-label={W.title} data-testid="fresh-code">
      <h2 className="c-h2">{W.title}</h2>
      <p className="c-s14 c-t1" role="status">
        {email === null ? (busy === 'send' ? W.sending : W.needed) : W.sent(email, what)}
      </p>
      <div className="c-field">
        <label htmlFor={fieldId} className="c-label">
          {W.label}
        </label>
        <input
          id={fieldId}
          ref={field}
          className="c-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          disabled={busy === 'check'}
          data-autofocus
        />
      </div>
      {problem !== null ? (
        <p role="alert" className="c-err">
          {problem}
        </p>
      ) : null}
      {resent ? <p className="c-s14 c-t2">{W.resent}</p> : null}
      <div className="c-flow-s">
        <button type="submit" disabled={code.length !== 6 || busy !== null} className="c-btn c-btn-lg c-btn-p">
          {busy === 'check' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {W.confirm}
        </button>
        <button type="button" onClick={onCancel} disabled={busy === 'check'} className="c-btn c-btn-lg c-btn-s">
          {W.cancel}
        </button>
        <button type="button" onClick={() => void send(true)} disabled={busy !== null} className="c-btn-link c-s14">
          {W.resend}
        </button>
      </div>
    </form>
  );
}

/** The same steps in a box under the button that was pressed. */
export default function FreshCodeBox({ anchorRef, what, onConfirmed, onClose, sendCode, checkCode }) {
  return (
    <OpenUnder anchorRef={anchorRef} label={W.title} onClose={onClose}>
      <FreshCodeForm what={what} onConfirmed={onConfirmed} onCancel={onClose} {...(sendCode ? { sendCode } : {})} {...(checkCode ? { checkCode } : {})} />
    </OpenUnder>
  );
}
