// KWAZO's documents on the website (ROADMAP Stage 5 21b-i; the two for businesses, Stage 4 item 15a).
//
// THE WORST THING THESE PAGES COULD DO: say something to a person that is not what the app does. The
// words are held to the code in apps/api/test/legal.unit.test.ts; here, that each page shows ALL of its
// words, who runs KWAZO and how to reach us, and that each page can reach the other two.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  BUSINESS_DOCUMENTS,
  LEGAL_OWNER,
  LEGAL_PATHS,
  businessTerms,
  dataProcessingAgreement,
  legalDayText,
  privacyPolicy,
  termsOfUse,
  washingtonHealthDataPolicy,
} from '@app/shared';
import LegalPage from './LegalPage';

afterEach(cleanup);

function open(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={LEGAL_PATHS.privacy} element={<LegalPage which="privacy" />} />
        <Route path={LEGAL_PATHS.terms} element={<LegalPage which="terms" />} />
        <Route path={LEGAL_PATHS.washington} element={<LegalPage which="washington" />} />
        <Route path={LEGAL_PATHS.businessTerms} element={<LegalPage which="businessTerms" />} />
        <Route path={LEGAL_PATHS.dataAgreement} element={<LegalPage which="dataAgreement" />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Every line of words a document holds, as the page must show it. */
function linesOf(doc) {
  return doc.sections.flatMap((s) => [
    s.heading,
    ...s.blocks.flatMap((b) =>
      b.kind === 'p' || b.kind === 'h3' || b.kind === 'strong' ? [b.text] : b.kind === 'list' ? b.items : b.kind === 'links' ? b.items.map((i) => i.label) : b.rows.flat(),
    ),
  ]);
}

describe.each([
  ['the Privacy Policy', LEGAL_PATHS.privacy, privacyPolicy()],
  ['the Terms of Use', LEGAL_PATHS.terms, termsOfUse()],
  ['Washington\'s page', LEGAL_PATHS.washington, washingtonHealthDataPolicy()],
  ['the Business Terms', LEGAL_PATHS.businessTerms, businessTerms()],
  ['the Data Processing Agreement', LEGAL_PATHS.dataAgreement, dataProcessingAgreement()],
])('%s', (_name, path, doc) => {
  it('shows its title, its date and every one of its lines', () => {
    open(path);
    expect(screen.getByRole('heading', { level: 1, name: doc.title })).toBeTruthy();
    expect(screen.getByText(/^Last updated \d{1,2} [A-Z][a-z]+ \d{4}$/)).toBeTruthy();
    const page = document.body.textContent ?? '';
    expect(linesOf(doc).filter((line) => !page.includes(line))).toEqual([]);
  });

  it('opens the other two documents', () => {
    open(path);
    const footer = screen.getByRole('contentinfo');
    const links = within(footer).getAllByRole('link').map((a) => a.getAttribute('href'));
    const others = Object.values(LEGAL_PATHS).filter((p) => p !== path);
    expect(others.filter((p) => !links.includes(p))).toEqual([]);
  });
});

describe('who runs KWAZO, and the parts for each kind of person', () => {
  it('the Privacy Policy names its owner under Contact Information, and gives the support address (21a-ii)', () => {
    open(LEGAL_PATHS.privacy);
    expect(document.getElementById('contact')?.textContent).toContain(`KWAZO is provided by ${LEGAL_OWNER}, trading as KWAZO, based in India.`);
    expect(document.getElementById('scope')?.textContent).toContain('Our contact email address is support@getkwazo.com.');
    expect(document.body.textContent?.indexOf(LEGAL_OWNER)).toBeGreaterThan(document.body.textContent?.indexOf('16. Contact Information') ?? Infinity);
  });

  it('each kind of person has a part, and the list at the top opens it', () => {
    open(LEGAL_PATHS.privacy);
    for (const id of ['on-your-own', 'members', 'businesses', 'added-by-a-business']) {
      expect(document.getElementById(id)).not.toBeNull();
      expect(document.querySelector(`a[href="#${id}"]`)).not.toBeNull();
    }
  });

  it('a member reads what their business can never see, the health answer among it', () => {
    open(LEGAL_PATHS.privacy);
    const members = document.getElementById('members');
    expect(members?.textContent).toContain('Your response to the health-related screening question.');
    expect(members?.textContent).toContain('Your recorded running routes.');
  });
});

describe('somebody whose old sign-in has run out', () => {
  it('still reads the three pages: a failed sign-in never sends them to /login from here', async () => {
    const { isSignedOutPage } = await import('../api/authApi');
    expect(Object.values(LEGAL_PATHS).filter((p) => !isSignedOutPage(p))).toEqual([]);
    expect(['/privacy/', '/terms/'].filter((p) => !isSignedOutPage(p))).toEqual([]);
    expect(isSignedOutPage('/dashboard')).toBe(false);
  });
});

describe('the two documents a business agrees to (15a)', () => {
  it.each([
    [LEGAL_PATHS.businessTerms, BUSINESS_DOCUMENTS.businessTerms],
    [LEGAL_PATHS.dataAgreement, BUSINESS_DOCUMENTS.dataAgreement],
  ])('%s shows its own version and the day it took effect', (path, meta) => {
    open(path);
    expect(screen.getByText(`Version ${meta.version}`)).toBeTruthy();
    expect(screen.getByText(`Last updated ${legalDayText(meta.updatedOn)}`)).toBeTruthy();
  });

  it('the Terms of Use send a business to both, and the Business Terms open the Data Processing Agreement', () => {
    open(LEGAL_PATHS.terms);
    const part = document.getElementById('businesses');
    expect(within(part).getByRole('link', { name: 'Business Terms' }).getAttribute('href')).toBe(LEGAL_PATHS.businessTerms);
    expect(within(part).getByRole('link', { name: 'Data Processing Agreement' }).getAttribute('href')).toBe(LEGAL_PATHS.dataAgreement);
    cleanup();
    open(LEGAL_PATHS.businessTerms);
    const general = document.getElementById('general');
    expect(within(general).getByRole('link', { name: 'Data Processing Agreement' }).getAttribute('href')).toBe(LEGAL_PATHS.dataAgreement);
  });

  it('on a phone a wide table reads as blocks: each cell after the first carries its column name, a two-column table none', () => {
    open(LEGAL_PATHS.dataAgreement);
    const [details, subprocessors] = document.querySelectorAll('table');
    const firstRow = subprocessors.querySelector('tbody tr').querySelectorAll('td');
    expect([...firstRow].map((td) => td.getAttribute('data-label'))).toEqual([null, 'Purpose', 'Personal data received', 'Location']);
    expect(details.querySelectorAll('td[data-label]')).toHaveLength(0);
  });

  it("a legal page wears the standard scrollbar while it is open, and leaves the app's own behind it", () => {
    open(LEGAL_PATHS.businessTerms);
    expect(document.documentElement.classList.contains('legal-page')).toBe(true);
    cleanup();
    expect(document.documentElement.classList.contains('legal-page')).toBe(false);
  });

  it('the documents everybody accepts carry no version line', () => {
    open(LEGAL_PATHS.privacy);
    expect(screen.queryByText(/^Version /)).toBeNull();
  });
});

// Kd, 2026-12-04, reading the Data Processing Agreement in the agreement box: "some text are geting very compacted and
// coming in two line". A table's headings, and a two-column table's names when all are short, keep to one line; the
// Privacy Policy's retention table, whose names are long, wraps them, or it runs off the side (measured 1219 px over).
describe("the documents' tables", () => {
  const oneLine = (cell) => cell.className.split(' ').includes('sm:whitespace-nowrap');

  it('the Data Processing Agreement: its headings and its short names on one line', () => {
    open(LEGAL_PATHS.dataAgreement);
    expect(oneLine(screen.getByText('Subject matter'))).toBe(true);
    expect(oneLine(screen.getByText('Special categories'))).toBe(true);
    expect(oneLine(screen.getByRole('columnheader', { name: 'Personal data received' }))).toBe(true);
    expect(oneLine(screen.getByText('Amazon Web Services (AWS)'))).toBe(false);
  });

  it("the Privacy Policy's retention table: its long names wrap", () => {
    open(LEGAL_PATHS.privacy);
    const table = screen.getByRole('columnheader', { name: 'Category of Retained Information' }).closest('table');
    const firsts = [...table.querySelectorAll('tbody tr')].map((row) => row.cells[0]);
    expect(firsts.length).toBeGreaterThan(0);
    expect(firsts.filter(oneLine)).toEqual([]);
  });
});
