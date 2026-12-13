import { Globe } from 'lucide-react';

// Each service's own mark beside its name on a business's website (Kd, at Q11's click-through: "will social media symbols
// beside occur for things like instagram"), drawn in the same outline as the page's other icons, in the words' colour.
// Instagram, Facebook and YouTube are lucide's brand icons of before 1.0 (ISC), TikTok tabler's (MIT); lucide 1.x has none.
const MARKS = {
  instagram: (
    <>
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
  tiktok: <path d="M21 7.917v4.034a9.948 9.948 0 0 1-5-1.951v4.5a6.5 6.5 0 1 1-8-6.326v4.326a2.5 2.5 0 1 0 4 2V3h4.083A6.005 6.005 0 0 0 21 7.917z" />,
  youtube: (
    <>
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3z" />
    </>
  ),
};

/** The mark of the service a link goes to (`GYM_PAGE_LINKS`); a globe for the business's own website. Hidden from screen
 *  readers: the link's words already name it. */
export default function PageLinkIcon({ link, className = 'pg-ic' }) {
  const mark = MARKS[link];
  if (mark === undefined) return <Globe aria-hidden="true" className={className} />;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-mark={link}
    >
      {mark}
    </svg>
  );
}
