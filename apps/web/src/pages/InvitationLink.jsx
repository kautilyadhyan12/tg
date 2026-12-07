// The invitation email's link, `/join/{slug}` (Part 3 §9.12, §10.2). Members join in the
// phone app (Kd, 2026-12-07: the browser has no member pages), so this page tells them to
// open it and sign in there with the address the invitation was sent to; the invitation
// hangs on the address, never on this link. The email's button will open the app itself
// once the app is in the stores (ROADMAP Stage 5 item 13b). Drawn in the console's third
// look, as the staff invitation's page is.
import { useLocation } from 'react-router-dom';
import { Dumbbell, Smartphone } from 'lucide-react';
import { consoleLook } from './console/consoleMenu';

export default function InvitationLink() {
  const location = useLocation();
  return (
    <div className={`c-console t-${consoleLook(location.search, import.meta.env.DEV)} c-door-page`}>
      <div className="c-door-side">
        <div className="c-door-col c-stack-m">
          <div className="c-door-brand">
            <span className="c-gymicon" aria-hidden="true">
              <Dumbbell size={18} />
            </span>
            <span className="c-s16 c-w7 c-t1">KWAZO</span>
          </div>
          <div className="c-card c-stack-m c-door-card">
            <span className="c-invite-ic" aria-hidden="true">
              <Smartphone size={22} />
            </span>
            <div className="c-stack-xs">
              <h1 className="c-h1">You&apos;re invited</h1>
              <p className="c-sub">Open the KWAZO app on your phone and sign in with the email address this invitation was sent to. Your invitation will be waiting.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
