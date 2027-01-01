import { useState } from 'react';
import { useAuth } from './AuthContext';

/** A sign-out the server has not heard, wherever the browser would otherwise read as signed out: the sign-in page, the
 *  admin page and a check-in desk. Nobody's account opens in this browser meanwhile (AuthContext.jsx). */
export default function SignOutOwed() {
  const { signOutOwed, finishSignOut } = useAuth();
  const [asking, setAsking] = useState(false);
  const [finished, setFinished] = useState(false);
  const tryAgain = async () => {
    setAsking(true);
    setFinished(await finishSignOut());
    setAsking(false);
  };
  if (signOutOwed) {
    return (
      <div role="alert" className="c-stack-s" data-testid="sign-out-owed">
        <p className="c-s15 c-w6 c-t1 c-door-p">KWAZO couldn’t finish signing out on this device. Check the internet connection, then press Try again.</p>
        <div>
          <button type="button" className="c-btn c-btn-s" onClick={() => void tryAgain()} disabled={asking}>
            {asking ? 'Signing out…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }
  return finished ? (
    <p role="status" className="c-s15 c-w6 c-t1 c-door-p">
      Signed out.
    </p>
  ) : null;
}
