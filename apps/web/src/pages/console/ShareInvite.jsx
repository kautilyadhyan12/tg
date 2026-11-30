import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { inviteShareText, joinLink } from './memberListPeople';

// The invitation's words and link, with a Copy button: after an Invite, and from a
// person's page (Share the invitation). Drawn from `console.css` (spec Part 3 §17).

export function ShareInvite({ gymName, slug, email = null }) {
  const text = inviteShareText({ gymName, link: joinLink(window.location.origin, slug), email });
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-2" data-testid="share-invite">
      <textarea readOnly aria-label="The invitation's words" value={text} rows={7} onFocus={(e) => e.target.select()} className="c-area c-share-words" />
      <button type="button" onClick={() => void copy()} className="c-btn c-btn-s self-start">
        {copied ? <Check aria-hidden="true" className="w-4 h-4" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
