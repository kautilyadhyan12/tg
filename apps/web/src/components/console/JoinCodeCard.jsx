import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { codeState, orgWords } from '../../pages/console/consoleView';

// The join code, big enough to read across a front desk — Part 3 §4.0 step 4
// ("show code big") and §4.3's invite sheet, minus the QR and the poster PDF,
// neither of which has a server side yet. Drawn from `console.css` (the third look, V11-f).
//
// THE STATE LINE IS NOT DECORATION. A paused, expired or used-up code is
// refused by the join path, so printing one under "share this with your
// members" would be the app promising something it will not honour. When a code
// is not live the screen says which of the three it is, and the invitation
// sentence is withheld rather than reworded.

// SINCE THE MANAGEMENT PANEL LANDED, THIS CARD IS ONE OF TWO PLACES THE CODE
// APPEARS, and the duplication is deliberate: this is "the code to hand out"
// (§4.0 step 4's "show code big", readable across a front desk, with Copy),
// while the panel below is "every code and what you can do to it". A test that
// asks whether a code is on screen at all can no longer tell the two apart, so
// this card carries a `data-testid` and the hero assertions are scoped to it —
// weakening them to `getAllByText` would have quietly dropped the claim that
// this card shows the first LIVE code rather than merely the oldest.

/** `orgType` picks the invitation's words: a trainer hands the code to CLIENTS
 *  (Kd 2026-09-07), a gym to members. Absent, the gym's words. */
export default function JoinCodeCard({ code, orgType }) {
  const [copied, setCopied] = useState(false);
  const state = codeState(code);
  const words = orgWords(orgType);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard permission (or an insecure context): the code is on screen
      // to be read and typed, so this is a missing convenience and not a
      // failure worth interrupting anybody with.
    }
  };

  return (
    <section className="c-card c-jcode" aria-label="Join code">
      <div data-testid="join-code-card" className="c-jcode-top">
        <div className="c-jcode-words">
          <span className="c-eyebrow">Join code · {code.label}</span>
          <span className={state.live ? 'c-jcode-big' : 'c-jcode-big c-jcode-off'}>{code.code}</span>
        </div>
        <button type="button" onClick={copy} className="c-btn c-btn-soft">
          {copied ? <Check aria-hidden="true" className="w-4 h-4" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {state.live ? (
        <p className="c-s15 c-t2 m-0">
          Give this code to your {words.people}. They enter it in the app to join your {words.it}.
        </p>
      ) : (
        <p className="c-s15 c-w6 m-0" style={{ color: 'var(--bad)' }}>
          {state.reason === 'paused'
            ? 'This code is paused — nobody can join with it right now.'
            : state.reason === 'expired'
              ? 'This code has expired — nobody can join with it.'
              : 'This code has been used the maximum number of times — nobody else can join with it.'}
        </p>
      )}
    </section>
  );
}
