import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { rememberSharedTick } from '../../context/sharedComputer';
import { leaveOr } from '../../components/console/leaveGuard';

/** SIGNING OUT OF THE CONSOLE — one implementation, two callers.
 *
 *  **THE WAY OUT IS SIGN OUT, NOT A LINK INTO THE MEMBER APP** (Kd ruling
 *  2026-08-19): members train in the phone app, and the browser has no member
 *  pages (Kd, 2026-12-07).
 *
 *  **IT EXISTS AS A HOOK BECAUSE THE UNSKIPPABLE PROMPT NEEDED THE SAME BUTTON**
 *  (2026-08-28). The shell's rail and phone bar are BEHIND that overlay, so the
 *  prompt carries its own Sign out — and the gym-created screen draws the prompt
 *  outside the shell entirely. Copying three lines into each would be three
 *  sign-out paths, which is exactly the shape :1239 records: a guarantee that
 *  depends on every copy remembering something is a guarantee waiting for the
 *  copy that forgets.
 *
 *  `signingOut` is FEEDBACK, NOT A GUARD (T3 round 1, L8 on the shell): the
 *  console has no transition overlay, so without a pending state a press on a
 *  slow connection looks like a dead button and invites a second press. */
export function useConsoleSignOut() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  // A page holding changes not saved asks first (Settings, V11-a).
  const signOut = () =>
    leaveOr(async () => {
      setSigningOut(true);
      await logout();
      navigate('/login');
    });

  // SWITCH PERSON (Kd, 2026-12-04): the same sign-out, of this computer only, and the sign-in page opens for the
  // next person with Shared computer ticked. Its button asks first (`SwitchPerson.jsx`). Says whether the sign-out
  // has begun, or a page holding changes not saved is asking about them.
  const switchPerson = () =>
    leaveOr(async () => {
      setSigningOut(true);
      await logout();
      rememberSharedTick(true);
      navigate('/login');
    });

  return { signingOut, signOut, switchPerson };
}
