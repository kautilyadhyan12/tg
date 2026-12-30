// A business's website as the SERVER draws it, before any of the page's code has come (`websiteDraw.jsx`; ROADMAP Stage 2
// item 29, Q14-a). Run without a browser, as the server runs it.
//
// THE WORST THING, the first two tests: a price on the page that is not the business's, or words a business typed running as
// code on the page where people pay. The words are real attacks from OWASP's XSS Filter Evasion and prevention cheat sheets
// (cheatsheetseries.owasp.org), and the page drawn with them is opened by a real HTML parser that runs any script it finds.
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { drawWebsite } from './websiteDraw';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const id = (n) => `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, '0')}`;
const DRAWN = { at: '2026-12-22T10:00:00.000Z', embedded: false };

/** A page with something in every box a business types in, all of it `words`. */
const everyBox = (words) => ({
  name: words,
  city: words,
  orgType: 'gym',
  headline: words,
  about: words,
  facilities: ['showers'],
  ownFacilities: [words],
  photos: [{ id: A, width: 2000, height: 1500, place: 'main', small: { width: 1200, height: 900 } }],
  logo: { id: B, small: true },
  hours: { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [{ day: '2026-12-22', note: words }] },
  robotCheckKey: 'site-key',
  memberships: [{ typeId: id(1), name: words, description: words, ask: 'join', free: false, price: words, amount: '$45.00', per: 'every month', details: [words] }],
  reach: { address: words, phone: words, whatsapp: null, email: words },
  highlights: [{ title: words.slice(0, 40), line: words }],
  questions: [{ question: words, answer: words }],
  offer: { title: words.slice(0, 40), line: words, ends: '2027-01-31' },
  sections: [{ id: A, title: words.slice(0, 40), words }],
  coaches: [{ id: C, name: words, role: words, words }],
  parts: ['about', 'highlights', 'memberships', 'classes', 'coaches', 'facilities', 'faq', 'hours', A],
  timetable: {
    today: '2026-12-22',
    clockFormat: '24h',
    cutDays: [],
    kinds: [{ name: words, description: words }],
    classes: [{ day: '2026-12-22', startMinute: 1080, minutes: 45, name: words, coach: words, cancelled: false, online: false }],
  },
});

/** The page as a browser opens it, any script in it run; `ran` says what one did. */
function opened(html) {
  const ran = [];
  // Read as a whole page is, not set as an element's words, which would run nothing.
  const dom = new JSDOM(`<!doctype html><html><body><div id="root">${html}</div></body></html>`, {
    runScripts: 'dangerously',
    beforeParse: (window) => {
      window.alert = (what) => ran.push(String(what));
    },
  });
  return { ran, document: dom.window.document };
}
/** Every element there is, with the names of its attributes: what a business's words must never change. */
const shape = (document) => [...document.querySelectorAll('*')].map((el) => `${el.tagName} ${el.getAttributeNames().join(' ')}`);

const ATTACKS = [
  '<script>alert(1)</script>',
  '"><script>alert(document.cookie)</script>',
  "'><img src=x onerror=alert(1)>",
  '</script><script>alert(1)</script>',
  '</div></main><script>alert(1)</script>',
  '<!--website-page--><script>alert(1)</script>',
  '--><script>alert(1)</script>',
  '<svg/onload=alert(1)>',
  '" onmouseover="alert(1)',
  '" autofocus onfocus=alert(1) x="',
  '</textarea><script>alert(1)</script>',
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  '\u2028</script>\u2029<script>alert(1)//',
  "$& $' $` $1 $$",
];

// Q13-c: a photo waits for the page's code (Q14-a), and on 3D gallery's wheel an empty card was a black hole.
describe('3D gallery’s wheel before the page’s code has come', () => {
  it.each([[3], [7]])('with %i photos of the business, each has a card of its own shape with its place on it, and none is fetched yet', (n) => {
    const photos = Array.from({ length: n }, (_, i) => ({ id: id(i), width: 1600, height: 900, place: 'wheel', small: { width: 640, height: 360 } }));
    const { document } = opened(drawWebsite({ slug: 'iron-house', page: { ...everyBox('Iron House'), look: 'gallery', colour: 'orange', photos }, drawn: DRAWN }));
    const cards = [...document.querySelectorAll('.pg-ring .pg-card')];
    expect(cards).toHaveLength(10);
    const own = cards.filter((card) => card.dataset.photo !== undefined);
    expect(own).toHaveLength(n >= 5 ? 10 : n);
    for (const card of own) {
      expect(card.querySelector('.pg-fill')).not.toBeNull();
      expect(card.querySelector('img')).toBeNull();
    }
    for (const card of cards.filter((one) => !own.includes(one))) expect(card.querySelector('img.pg-fill')).not.toBeNull();
    expect(document.querySelector('.pg-ring').innerHTML).not.toContain('/photos/');
  });
});

describe('the worst thing', () => {
  it('a price: every membership is drawn with its own price and period, as the business’s data gives them, and no other price is on the page', () => {
    // Amounts and periods as `pageMembership` words them: whole, with cents, thousands, another currency's sign after it, a
    // pack, a free trial, two memberships at one price, and a name that itself reads like a price.
    const lines = [
      ['Gold', '$45.00', 'every month'],
      ['Gold for students', '$45.00', 'every 4 weeks'],
      ['Year', '$1,299.99', 'every year'],
      ['Ten classes', '£120.00', 'for 10 classes'],
      ['Euro', '35,00 €', 'every month'],
      ['Monatlich', '₹2,500.00', 'every 3 months'],
      ['First class', 'Free', ''],
      ['Was $99.00', '$9.00', 'every week'],
    ].map(([name, amount, per], n) => ({ typeId: id(n), name, description: null, ask: name === 'First class' ? 'trial' : 'join', free: amount === 'Free', price: `${amount} ${per}`.trim(), amount, per, details: [] }));
    const { document } = opened(drawWebsite({ slug: 'iron-house', page: { ...everyBox('Iron House'), memberships: lines }, drawn: DRAWN }));
    const drawn = [...document.querySelectorAll('[data-testid="page-membership"]')].map((el) => [
      el.querySelector('h3').textContent,
      el.querySelector('.pg-amount').textContent,
      el.querySelector('.pg-per')?.textContent ?? '',
    ]);
    expect(drawn).toEqual(lines.map((m) => [m.name, m.amount, m.per]));
    expect(document.querySelectorAll('.pg-amount')).toHaveLength(lines.length);
  });

  it.each(ATTACKS)('typed words are words, in every box: they make no element, change none, and run nothing: %s', (attack) => {
    const { ran, document } = opened(drawWebsite({ slug: 'iron-house', page: everyBox(attack), drawn: DRAWN }));
    const plain = opened(drawWebsite({ slug: 'iron-house', page: everyBox('Iron House'), drawn: DRAWN }));
    expect(ran).toEqual([]);
    expect(shape(document)).toEqual(shape(plain.document));
    // Read as they were typed, not dropped: in About us, and in the headline.
    expect(document.querySelector('#pg-about .pg-text').textContent).toBe(attack);
    expect(document.querySelector('h1').textContent).toBe(attack);
    // No link leaves for a script of theirs.
    for (const el of document.querySelectorAll('[href]')) expect(el.getAttribute('href')).not.toMatch(/^\s*(javascript|data|vbscript):/i);
  });

  it('the parser above does run a script when one is there, or it would prove nothing', () => {
    expect(opened('<script>alert(7)</script>').ran).toEqual(['7']);
  });
});

describe('the page as it arrives', () => {
  const page = everyBox('Iron House');
  const { document } = opened(drawWebsite({ slug: 'iron-house', page, drawn: DRAWN }));

  it('has the name, the prices and Join to read and to press with none of the page’s code', () => {
    expect(document.querySelector('h1').textContent).toBe('Iron House');
    // The menu's Join goes to the prices, by itself.
    const join = [...document.querySelectorAll('.pg-nav a')].find((a) => a.textContent === 'Join');
    expect(join.getAttribute('href')).toBe('#pg-memberships');
    expect(document.getElementById('pg-memberships')).not.toBeNull();
    // A membership's own Join goes to that membership, and its address is what opens the form once the code has come.
    const own = [...document.querySelectorAll('#pg-memberships [role="button"]')].find((a) => a.textContent === 'Join');
    expect(own.getAttribute('href')).toBe(`#pg-join-${id(1)}`);
    expect(document.getElementById(`pg-join-${id(1)}`).textContent).toContain('$45.00');
  });

  it('asks for no photo: each has its place, at its own shape, so the form’s code is not kept waiting by them', () => {
    const photos = [...document.querySelectorAll('img')].filter((img) => !img.closest('.pg-nav'));
    expect(photos).toHaveLength(1);
    for (const img of photos) {
      expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/);
      expect(decodeURIComponent(img.getAttribute('src'))).toContain("width='2000' height='1500'");
      expect(img.getAttribute('srcset')).not.toContain('/photos/');
      // In the photo's own widths, each at its shape.
      expect(decodeURIComponent(img.getAttribute('srcset')).match(/width='\d+' height='\d+'\/> \d+w/g)).toEqual(["width='1200' height='900'/> 1200w", "width='2000' height='1500'/> 2000w"]);
    }
    expect(document.querySelector('link[href*="/photos/"]')).toBeNull();
  });

  it.each([
    ['clean', ['plus-jakarta-sans-400-800']],
    ['bold', ['barlow-condensed-800', 'barlow-400']],
    ['photo', ['archivo', 'manrope-400-800']],
    ['calm', ['fraunces-600-italic', 'lora-400-700']],
    ['comic', ['patrick-hand-400', 'plus-jakarta-sans-400-800']],
    ['xray', ['inter']],
    ['cutouts', ['inter']],
    ['liquid', ['inter']],
    ['pull', ['inter']],
    ['flyover', ['inter']],
    ['gallery', ['inter']],
    ['dots', ['inter']],
    ['showroom', ['inter']],
    ['drive', ['inter']],
  ])('asks at once for the lettering of its own look, and no other’s: %s', (look, fonts) => {
    const drawn = opened(drawWebsite({ slug: 'iron-house', page: { ...page, look }, drawn: DRAWN })).document;
    const asked = [...drawn.querySelectorAll('link[rel="preload"][as="font"]')].map((link) => link.getAttribute('href').replace(/^.*\//, '').replace(/(-latin)?\.woff2$/, ''));
    expect(asked).toEqual(fonts);
  });

  it('has nothing to send: a form’s button waits for the code that sends it, and no box carries its words into an address', () => {
    const form = document.querySelector('#pg-contact form');
    expect(form.querySelector('button[type="submit"]').disabled).toBe(true);
    expect([...form.elements].filter((el) => el.name !== '').map((el) => el.name)).toEqual(['enq_hp']);
  });

  it('writes a day as the business’s country writes it', () => {
    const ends = (country) => opened(drawWebsite({ slug: 'iron-house', page: { ...page, country }, drawn: DRAWN })).document.querySelector('.pg-offer-ends').textContent;
    expect(ends('US')).toBe('Ends January 31, 2027');
    expect(ends('GB')).toBe('Ends 31 January 2027');
    expect(ends('IN')).toBe('Ends 31 January 2027');
    expect(ends(null)).toBe('Ends 31 January 2027');
  });

  it('a website nobody sees says so, and the form alone is only the form', () => {
    expect(opened(drawWebsite({ slug: 'iron-house', page: null, drawn: DRAWN })).document.body.textContent).toMatch(/This page isn.t available\./);
    const alone = opened(drawWebsite({ slug: 'iron-house', page, drawn: { ...DRAWN, embedded: true } })).document;
    expect(alone.querySelector('h1').textContent).toBe('Get in touch with Iron House');
    expect(alone.getElementById('pg-memberships')).toBeNull();
  });

  it('a page the website could not read is not drawn: it would be asked for again under the visitor’s eyes', () => {
    expect(() => drawWebsite({ slug: 'iron-house', page: { ...page, name: undefined }, drawn: DRAWN })).toThrow();
  });
});
