import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LEGAL_FACTS,
  LEGAL_PATHS,
  LEGAL_UPDATED_ON,
  businessTerms,
  dataProcessingAgreement,
  legalDayText,
  privacyPolicy,
  termsOfUse,
  washingtonHealthDataPolicy,
} from '@app/shared';
import { ACCENT, INK, LINE, MUTED } from './GymPublicPage';

// KWAZO's own documents (ROADMAP Stage 5 21b-i): the Privacy Policy, the Terms of Use and Washington's
// page, and for businesses the Business Terms and the Data Processing Agreement (Stage 4 item 15a), at the addresses in LEGAL_PATHS. Public, no sign-in, in the light look of a gym's public page.
// The words live once, in @app/shared's legal.ts; the phone opens these same pages.

const DOCUMENTS = {
  privacy: privacyPolicy,
  terms: termsOfUse,
  washington: washingtonHealthDataPolicy,
  businessTerms,
  dataAgreement: dataProcessingAgreement,
};

const OTHERS = [
  { key: 'privacy', label: 'Privacy Policy' },
  { key: 'terms', label: 'Terms of Use' },
  { key: 'washington', label: 'Washington Consumer Health Data Privacy Policy' },
  { key: 'deleteAccount', label: 'Account Deletion' },
  { key: 'businessTerms', label: 'Business Terms' },
  { key: 'dataAgreement', label: 'Data Processing Agreement' },
];

/** A line of words, with the support address as a link where it appears. */
function Words({ text }) {
  const email = LEGAL_FACTS.supportEmail;
  if (email === null || !text.includes(email)) return text;
  const parts = text.split(email);
  return parts.map((part, i) => (
    <span key={i}>
      {part}
      {i < parts.length - 1 ? (
        <a href={`mailto:${email}`} style={{ color: ACCENT }} className="underline">
          {email}
        </a>
      ) : null}
    </span>
  ));
}

/** `newTab`: a link to another document opens beside the page, as in a sign-up form, so the form under it is kept. */
export function LegalBlock({ block, newTab = false }) {
  if (block.kind === 'h3') {
    return (
      <h3 className="text-[17px] font-semibold leading-snug mt-2" style={{ color: INK }}>
        {block.text}
      </h3>
    );
  }
  if (block.kind === 'strong') {
    return <p className="text-[15px] leading-7 font-semibold">{block.text}</p>;
  }
  if (block.kind === 'p') {
    return (
      <p className="text-[15px] leading-7 break-words">
        <Words text={block.text} />
      </p>
    );
  }
  if (block.kind === 'list') {
    return (
      <ul className="list-disc pl-5 flex flex-col gap-2 text-[15px] leading-7">
        {block.items.map((item) => (
          <li key={item}>
            <Words text={item} />
          </li>
        ))}
      </ul>
    );
  }
  if (block.kind === 'links') {
    return (
      <ul className="flex flex-col gap-2 text-[15px] leading-7">
        {block.items.map((item) =>
          item.to.startsWith('#') ? (
            <li key={item.to}>
              <a href={item.to} style={{ color: ACCENT }} className="underline">
                {item.label}
              </a>
            </li>
          ) : (
            <li key={item.to}>
              <Link to={item.to} style={{ color: ACCENT }} className="underline" {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                {item.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    );
  }
  // On a phone each row is a block of its own, every column under its name, so a wide table
  // never runs off the side of the screen. A two-column table needs no names: its first column is the title.
  const named = block.head.length > 2;
  return (
    <div className="sm:overflow-x-auto rounded-xl" style={{ border: `1px solid ${LINE}` }}>
      <table className="w-full text-left text-[14px] leading-6 max-sm:block">
        <thead className="max-sm:sr-only" style={{ background: '#F1EFEA' }}>
          <tr>
            {block.head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-semibold align-top">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {block.rows.map((row) => (
            <tr key={row[0]} className="border-t max-sm:first:border-t-0 max-sm:block max-sm:py-2" style={{ borderColor: LINE }}>
              {row.map((cell, i) => (
                <td
                  key={i}
                  data-label={named && i > 0 ? block.head[i] : undefined}
                  className={`px-3 py-2 align-top max-sm:block max-sm:py-1 ${i === 0 ? 'font-semibold' : 'max-sm:before:block max-sm:before:font-semibold max-sm:before:text-[#5E5A52] max-sm:before:content-[attr(data-label)]'}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A document's sections, numbered clause by clause, as the public page shows them. */
function LegalSections({ doc, newTab = false }) {
  return doc.sections.map((section) => (
    <section key={section.id} id={section.id} className="min-w-0 flex flex-col gap-3 scroll-mt-6">
      <h2 className="text-[20px] font-bold leading-snug" style={{ color: INK }}>{section.heading}</h2>
      {section.blocks.map((block, i) => (
        <LegalBlock key={i} block={block} newTab={newTab} />
      ))}
    </section>
  ));
}

/** One of the two business documents, read in the console over the page that asked (15c): the same words as its
 *  public page, on the same light paper. A link to another document opens in a new tab, so the form behind is kept. */
export function LegalPaper({ which }) {
  const doc = DOCUMENTS[which]();
  return (
    <div className="min-w-0 flex flex-col gap-6 rounded-xl p-5" style={{ background: '#F6F5F2', color: INK }} data-testid={`legal-paper-${which}`}>
      {doc.lead.map((para) => (
        <p key={para} className="text-[16px] leading-7">
          {para}
        </p>
      ))}
      <LegalSections doc={doc} newTab />
    </div>
  );
}

export default function LegalPage({ which }) {
  const doc = DOCUMENTS[which]();
  const { hash } = useLocation();

  useEffect(() => {
    document.title = `${doc.title} · KWAZO`;
  }, [doc.title]);

  // The app's thin dark scrollbar all but vanishes on these light pages: a standard one while a legal page is open.
  useEffect(() => {
    document.documentElement.classList.add('legal-page');
    return () => document.documentElement.classList.remove('legal-page');
  }, []);

  // A link to one part ("#members") opens at that part, as a browser does for a page drawn on arrival.
  useEffect(() => {
    if (hash === '') {
      window.scrollTo(0, 0);
      return;
    }
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, which]);

  return (
    <div className="min-h-screen px-4 py-8 sm:py-12" style={{ background: '#F6F5F2', color: INK }}>
      <main className="mx-auto w-full max-w-[720px] min-w-0 flex flex-col gap-8">
        <header className="min-w-0 flex flex-col gap-2">
          <p className="text-sm font-bold tracking-wide" style={{ color: ACCENT }}>
            KWAZO
          </p>
          <h1 className="text-[28px] sm:text-[34px] font-bold leading-tight" style={{ color: INK }}>{doc.title}</h1>
          {doc.version !== undefined ? (
            <p className="text-sm" style={{ color: MUTED }}>
              Version {doc.version}
            </p>
          ) : null}
          <p className="text-sm" style={{ color: MUTED }}>
            Last updated {legalDayText(doc.updatedOn ?? LEGAL_UPDATED_ON)}
          </p>
          {doc.lead.map((para) => (
            <p key={para} className="text-[16px] leading-7 mt-2">
              {para}
            </p>
          ))}
        </header>

        <LegalSections doc={doc} />

        <footer className="flex flex-col gap-2 pt-6 text-sm" style={{ borderTop: `1px solid ${LINE}`, color: MUTED }}>
          {OTHERS.filter((o) => o.key !== which).map((o) => (
            <Link key={o.key} to={LEGAL_PATHS[o.key]} style={{ color: ACCENT }} className="underline">
              {o.label}
            </Link>
          ))}
          <Link to="/login" style={{ color: MUTED }} className="underline">
            Back to KWAZO
          </Link>
        </footer>
      </main>
    </div>
  );
}
