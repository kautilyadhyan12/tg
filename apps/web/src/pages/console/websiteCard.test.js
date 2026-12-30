// Your card (ROADMAP Stage 2 item 29, Q4): its address and its words.
//
// THE WORST THING THIS CARD COULD DO: open another business's website, or none, once printed and stuck on a wall. So the first
// tests read every size's QR back the way a phone does, for two businesses whose names are nearly the same, and refuse any
// address that is not the business's own. Then the words: only what the website shows, as the business picked it.
import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { CARD_DESIGNS, CARD_MOST_HIGHLIGHTS, CARD_SIZES, cardChoices, cardLink, cardSize, cardWords, copiedLink, firstDesign, firstPicks, printedAddress, qrPixels, qrSquares } from './websiteCard';

const readBack = (text) => {
  const { data, width, height } = qrPixels(qrSquares(qrcode, text), 3);
  return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
};

describe('the worst thing: a card that opens another business’s website, or none', () => {
  const near = [
    { address: 'https://kwazo.fyi/iron-house', slug: 'iron-house' },
    { address: 'https://kwazo.fyi/iron-house-2', slug: 'iron-house-2' },
    { address: 'https://kwazo.fyi/ironhouse', slug: 'ironhouse' },
  ];

  it('every size’s QR reads back as its own business’s address with its own word, and no other', () => {
    const read = [];
    for (const { address, slug } of near) {
      for (const size of CARD_SIZES) {
        const link = cardLink(address, slug, size);
        expect(link).toBe(`${address}?from=${size}`);
        expect(readBack(link)).toBe(link);
        read.push(readBack(link));
      }
      expect(readBack(copiedLink(address, slug))).toBe(`${address}?from=link`);
    }
    expect(new Set(read).size).toBe(near.length * CARD_SIZES.length);
  });

  it('this console’s own address, where the server has no websites’ address, reads back too', () => {
    const link = cardLink('http://localhost:5183/gyms/iron-house', 'iron-house', 'print');
    expect(readBack(link)).toBe('http://localhost:5183/gyms/iron-house?from=print');
  });

  it('refuses an address that is not the business’s own website: another path, another business, a plain http address, a script', () => {
    const refused = [
      ['https://kwazo.fyi/iron-house-2', 'iron-house'],
      ['https://kwazo.fyi/iron-house/extra', 'iron-house'],
      ['https://kwazo.fyi/', 'iron-house'],
      ['http://kwazo.fyi/iron-house', 'iron-house'],
      ['javascript:alert(1)//iron-house', 'iron-house'],
      ['https://evil.example/gyms/iron-house@kwazo.fyi', 'iron-house'],
      ['not an address', 'iron-house'],
    ];
    for (const [address, slug] of refused) expect(() => cardLink(address, slug, 'print'), address).toThrow();
    expect(() => cardLink('https://kwazo.fyi/iron-house', 'iron-house', 'poster')).toThrow();
  });

  it('a word or anchor already in the address is replaced, never carried onto the card', () => {
    expect(cardLink('https://kwazo.fyi/iron-house?from=print&x=1#top', 'iron-house', 'post')).toBe('https://kwazo.fyi/iron-house?from=post');
    expect(printedAddress('https://kwazo.fyi/iron-house')).toBe('kwazo.fyi/iron-house');
  });

  it('a QR holds a plain address only', () => {
    expect(() => qrSquares(qrcode, 'https://kwazo.fyi/iron house')).toThrow();
    expect(() => qrSquares(qrcode, 'https://kwazo.fyi/ironé')).toThrow();
  });
});

describe('the card’s size and design', () => {
  it('Letter paper in the United States and Canada, A4 everywhere else, and a square to post', () => {
    expect(cardSize('print', 'US')).toMatchObject({ width: 2550, height: 3300, paper: 'Letter' });
    expect(cardSize('print', 'CA')).toMatchObject({ width: 2550, height: 3300, paper: 'Letter' });
    for (const country of ['GB', 'IN', 'AU', null]) expect(cardSize('print', country)).toMatchObject({ width: 2480, height: 3508, paper: 'A4' });
    expect(cardSize('post', 'US')).toMatchObject({ width: 1080, height: 1080 });
  });

  it('starts on the website’s own look where it is one of the three, otherwise Big photo', () => {
    for (const look of CARD_DESIGNS) expect(firstDesign(look)).toBe(look);
    for (const look of ['bold', 'comic', 'xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive', undefined, 'nonsense']) expect(firstDesign(look)).toBe('photo');
  });
});

const NOW = new Date('2026-12-18T12:00:00Z');
const PAGE = {
  name: 'Iron House',
  headline: 'Train hard, feel strong',
  parts: ['about', 'memberships', 'highlights', 'contact'],
  memberships: [
    { typeId: 'a', ask: 'join', free: false },
    { typeId: 'b', ask: 'trial', free: true },
  ],
  offer: { title: 'First month half price', ends: '2027-01-31' },
  highlights: [{ title: 'Open 24/7' }, { title: 'Free parking' }, { title: 'Personal training' }, { title: 'Sauna' }],
  reach: { address: '12 Mill Road, Leeds', phone: '0113 496 0000', email: null, whatsapp: '441134960000' },
  photos: [
    { id: 'p-about', place: 'about' },
    { id: 'p-coach', place: 'coach:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    { id: 'p-main', place: 'main' },
    { id: 'p-section', place: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
  ],
};

describe('what the card says: only what the website shows, as the business picked it', () => {
  it('the big lines on offer, best first, each from the website; the top photo first, never a coach’s', () => {
    const choices = cardChoices(PAGE, NOW);
    expect(choices.lines.map((line) => line.key)).toEqual(['offer', 'trial', 'join', 'headline', 'none']);
    expect(choices.lines[0].title).toBe('First month half price');
    expect(choices.lines[0].sub).toMatch(/31 January/);
    // The day as the website itself writes it, in the business's own country's way.
    expect(cardChoices({ ...PAGE, country: 'GB' }, NOW).lines[0].sub).toMatch(/31 January/);
    expect(cardChoices({ ...PAGE, country: 'US' }, NOW).lines[0].sub).toMatch(/January 31/);
    expect(choices.lines[1].title).toBe('Book a free trial');
    expect(choices.lines[3].title).toBe('Train hard, feel strong');
    expect(choices.photos.map((photo) => photo.id)).toEqual(['p-main', 'p-about', 'p-section']);
    expect(choices.scan).toBe('Scan to join');
  });

  it('starts on the first line, the top photo, the first three of Why choose us, the address and the phone', () => {
    const choices = cardChoices(PAGE, NOW);
    const words = cardWords(choices);
    expect(words.hook.title).toBe('First month half price');
    expect(words.highlights).toEqual(['Open 24/7', 'Free parking', 'Personal training']);
    expect(words.place).toBe('12 Mill Road, Leeds');
    expect(words.phone).toBe('0113 496 0000');
    expect(words.whatsapp).toBe(true);
    expect(firstPicks(choices).photoId).toBe('p-main');
  });

  it('what the business picks: another line, other points, no address, no phone, no big line', () => {
    const choices = cardChoices(PAGE, NOW);
    const picks = { ...firstPicks(choices), line: 'headline', highlights: ['Sauna', 'Open 24/7'], place: false, phone: false };
    const words = cardWords(choices, picks);
    expect(words.hook).toEqual({ title: 'Train hard, feel strong', sub: null });
    expect(words.highlights).toEqual(['Open 24/7', 'Sauna']);
    expect(words.place).toBeNull();
    expect(words.phone).toBeNull();
    expect(words.whatsapp).toBe(false);
    expect(cardWords(choices, { ...picks, line: 'none' }).hook).toBeNull();
  });

  it('never prints a pick the website no longer has, nor more than three points, nor what a hidden part holds', () => {
    const choices = cardChoices(PAGE, NOW);
    const stale = { ...firstPicks(choices), line: 'offer', highlights: ['Sauna', 'Gone point', 'Open 24/7', 'Free parking', 'Personal training'] };
    const ended = cardChoices({ ...PAGE, offer: null, highlights: PAGE.highlights.slice(0, 3) }, NOW);
    expect(cardWords(ended, stale).hook).toBeNull();
    expect(cardWords(choices, stale).highlights).toHaveLength(CARD_MOST_HIGHLIGHTS);
    expect(cardWords(choices, stale).highlights).not.toContain('Gone point');
    const hidden = cardChoices({ ...PAGE, parts: ['about', 'contact'] }, NOW);
    expect(hidden.lines.map((line) => line.key)).toEqual(['offer', 'headline', 'none']);
    expect(hidden.scan).toBe('Scan to visit');
  });

  it('a website with nothing but its name: no big line, no photo, no points, no address or phone', () => {
    const bare = cardChoices({ name: 'Calm Studio', parts: [] }, NOW);
    expect(bare.lines.map((line) => line.key)).toEqual(['none']);
    expect(bare.photos).toEqual([]);
    const words = cardWords(bare);
    expect(words).toEqual({ hook: null, scan: 'Scan to visit', highlights: [], place: null, phone: null, whatsapp: false });
  });
});
