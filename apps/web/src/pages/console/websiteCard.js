// A business's card with its QR (ROADMAP Stage 2 item 29, Q4; spec Part 3 §16.11): to print and put up, and to post. Drawn
// in the browser from the business's website as visitors see it, in its colour, with its photo, logo and words.
//
// Three designs, which the business picks from, each in two sizes: a page to print and a square to post (Kd, 2026-12-18).
// A printed QR is for good, so it holds only the website's own address, as the server sends it, with one word saying which
// size it is (`?from=print`, Q5), and it is read back from the card as drawn: a QR that does not read as exactly that
// address is never on a card.
import { isCoachSpot, WEBSITE_OWN_LOOK, WEBSITE_SOURCES } from '@app/shared';
import { PAGE_COLOURS, PAGE_LOOKS, lookOf } from '../gymPageLooks';
import { offerEndsWords } from '../gymPublicView';

/** The three designs, in the order Get your card shows them, each named after the website look it comes from. */
export const CARD_DESIGNS = ['photo', 'clean', 'calm'];

/** The two sizes, and the word each one's QR carries (Q5). */
export const CARD_SIZES = ['print', 'post'];

/** The design a business is first shown: its website's own look, and Big photo for Bold. */
export function firstDesign(look) {
  return CARD_DESIGNS.includes(look) ? look : 'photo';
}

// Letter paper where it is the paper sold; A4 everywhere else.
const LETTER_COUNTRIES = new Set(['US', 'CA']);

/** A size in pixels, and for the printed one the paper and its size in millimetres, at 300 dots an inch. */
export function cardSize(size, country) {
  if (size === 'print') {
    return LETTER_COUNTRIES.has(country ?? '')
      ? { width: 2550, height: 3300, paper: 'Letter', mm: [215.9, 279.4] }
      : { width: 2480, height: 3508, paper: 'A4', mm: [210, 297] };
  }
  if (size === 'post') return { width: 1080, height: 1080, paper: null, mm: null };
  throw new Error(`no card size ${String(size)}`);
}

/** The address a size's QR opens: the website's own address with its word, and nothing else. Only an https address, or
 *  this console's own on a computer with no websites' address, of a page whose path is the business's own. */
export function cardLink(address, slug, size) {
  if (!CARD_SIZES.includes(size) || !WEBSITE_SOURCES.includes(size)) throw new Error(`no card size ${String(size)}`);
  return withSource(address, slug, size);
}

/** The copied link with its word (Q5). */
export function copiedLink(address, slug) {
  return withSource(address, slug, 'link');
}

/** Your website's Open: the business's own look at its website, never counted as a visit. */
export function ownLink(address, slug) {
  return withSource(address, slug, WEBSITE_OWN_LOOK);
}

function withSource(address, slug, word) {
  const url = new URL(address);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const path = decodeURIComponent(url.pathname);
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:'))) throw new Error('a card opens only an https address');
  if (!(path === `/${slug}` || path === `/gyms/${slug}`)) throw new Error('a card opens only its own business’s website');
  url.search = '';
  url.hash = '';
  url.searchParams.set('from', word);
  return url.href;
}

/** The address as it is printed under the QR, for a phone that cannot scan: no `https://`, no word. */
export function printedAddress(address) {
  const url = new URL(address);
  return `${url.host}${url.pathname}`;
}

/** What a card can say, read from the website as visitors see it (the public page), so a card never prints what the website
 *  hides, and never a word the business did not write on it. `lines`: the big lines it may have at the top, best first: its
 *  special offer with its last day; Book a free trial (or Book a trial); Join today; its headline; none. `photos`: its photos,
 *  the top photo first, never a coach's (a coach agreed to the website, not to a poster). `highlights`: its Why choose us.
 *  `place` and `phone`: whether the website shows them. No price: a printed price is wrong the day it changes. */
export function cardChoices(page, now = new Date()) {
  const memberships = page?.parts?.includes('memberships') && Array.isArray(page.memberships) ? page.memberships : [];
  const joins = memberships.some((line) => line.ask === 'join');
  const trial = memberships.find((line) => line.ask === 'trial') ?? null;
  const said = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
  const offer = said(page?.offer?.title);
  const headline = said(page?.headline);
  const lines = [
    offer === null ? null : { key: 'offer', title: offer, sub: offerEndsWords(page.offer.ends, now, { country: page.country }) || null },
    trial === null ? null : { key: 'trial', title: trial.free ? 'Book a free trial' : 'Book a trial', sub: null },
    joins ? { key: 'join', title: 'Join today', sub: null } : null,
    headline === null ? null : { key: 'headline', title: headline, sub: null },
    { key: 'none', title: null, sub: null },
  ].filter((line) => line !== null);
  const photos = (Array.isArray(page?.photos) ? page.photos : [])
    .filter((photo) => typeof photo?.id === 'string' && !isCoachSpot(String(photo.place)))
    .sort((a, b) => placeRank(a.place) - placeRank(b.place));
  const highlights = (Array.isArray(page?.highlights) ? page.highlights : []).map((one) => said(one?.title)).filter((title) => title !== null);
  const phone = said(page?.reach?.phone);
  return {
    lines,
    photos,
    highlights,
    place: said(page?.reach?.address),
    phone,
    whatsapp: phone !== null && said(page?.reach?.whatsapp) !== null,
    scan: joins ? 'Scan to join' : trial !== null ? 'Scan to book' : 'Scan to visit',
  };
}

/** The most Why choose us a card holds. */
export const CARD_MOST_HIGHLIGHTS = 3;

// The website's own photo places, the top photo first; a business's own sections after them, a coach's never.
const CARD_PHOTO_PLACES = ['main', 'about', 'memberships', 'facilities', 'faq', 'wheel'];
const placeRank = (place) => {
  const at = CARD_PHOTO_PLACES.indexOf(place);
  return at === -1 ? CARD_PHOTO_PLACES.length : at;
};

/** What a card shows before the business changes anything: the first big line, the top photo, the first three of Why choose
 *  us, the address and the phone. */
export function firstPicks(choices) {
  return {
    line: choices.lines[0]?.key ?? 'none',
    photoId: choices.photos[0]?.id ?? null,
    highlights: choices.highlights.slice(0, CARD_MOST_HIGHLIGHTS),
    place: choices.place !== null,
    phone: choices.phone !== null,
  };
}

/** The words a card is drawn with: what the business picked, of what its website shows, and nothing else. A pick the website
 *  no longer has (an offer that ended, a point taken off) is left off, never printed. */
export function cardWords(choices, picks = firstPicks(choices)) {
  const line = choices.lines.find((one) => one.key === picks.line) ?? null;
  return {
    hook: line === null || line.title === null ? null : { title: line.title, sub: line.sub },
    scan: choices.scan,
    highlights: choices.highlights.filter((title) => picks.highlights.includes(title)).slice(0, CARD_MOST_HIGHLIGHTS),
    place: picks.place ? choices.place : null,
    phone: picks.phone ? choices.phone : null,
    whatsapp: picks.phone && choices.whatsapp,
  };
}

/** The QR's squares for `text`: `size` across and `dark(row, col)`. Error correction M, which a print and a screen both
 *  read; the text is the address alone, letters a QR keeps byte for byte. */
export function qrSquares(qrcode, text) {
  if (!/^[\x21-\x7e]+$/.test(text)) throw new Error('a card’s QR holds a plain address only');
  const code = qrcode(0, 'M');
  code.addData(text, 'Byte');
  code.make();
  const size = code.getModuleCount();
  return { size, dark: (row, col) => code.isDark(row, col) };
}

/** The squares as a picture's pixels (white around them, `cell` pixels a square), as a phone's camera sees them. */
export function qrPixels(squares, cell = 4, quiet = 4) {
  const side = (squares.size + quiet * 2) * cell;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let row = 0; row < squares.size; row += 1) {
    for (let col = 0; col < squares.size; col += 1) {
      if (!squares.dark(row, col)) continue;
      for (let y = 0; y < cell; y += 1) {
        for (let x = 0; x < cell; x += 1) {
          const at = (((row + quiet) * cell + y) * side + (col + quiet) * cell + x) * 4;
          data[at] = 0;
          data[at + 1] = 0;
          data[at + 2] = 0;
        }
      }
    }
  }
  return { data, width: side, height: side };
}

// ── DRAWING ──
// Made to stop somebody walking past (Kd, 2026-12-18: "they need to be eye catching and unique"): the business's own photo
// large, its offer or free trial as the biggest words, its Why choose us, where it is and its phone, and a QR of its own
// colour on a tab that says what scanning does. Big photo puts the words on a dark band over the foot of the photo, Clean
// puts everything on the photo itself, Calm puts the photo in an arch under a line in italic.

/** Each design's fonts, as on the website (gymPage.css). */
const CARD_FONTS = {
  clean: { head: 'PG Plus Jakarta Sans', text: 'PG Plus Jakarta Sans', radius: 28 },
  photo: { head: 'PG Archivo', text: 'PG Manrope', radius: 24, stretch: 'semi-expanded' },
  calm: { head: 'PG Fraunces', text: 'PG Lora', radius: 44, italicHook: true },
};

const fontOf = (family, weight, size, italic = false) => `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px "${family}"`;
const headFont = (K) => (s) => fontOf(K.head, 800, s);
const hookFont = (K) => (s) => (K.italicHook ? fontOf(K.head, 600, s, true) : fontOf(K.head, 800, s));
const textFont = (K, weight = 500) => (s) => fontOf(K.text, weight, s);

/** The fonts a card of `design` draws with, loaded before it is drawn (a font still loading would draw in another). */
export async function loadCardFonts(design, fonts = globalThis.document?.fonts) {
  if (!fonts) return;
  const K = CARD_FONTS[design] ?? CARD_FONTS.photo;
  const all = [headFont(K), hookFont(K), textFont(K, 500), textFont(K, 600), textFont(K, 700)];
  await Promise.all(all.map((font) => fonts.load(font(64))));
}

function setFont(ctx, font, spacing = 0, stretch = 'normal') {
  ctx.font = font;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}

/** Words in lines no wider than `width`; `broke` when a word had to be cut to fit. */
function wrap(ctx, words, width, joiner = ' ') {
  const out = [];
  let line = '';
  let broke = false;
  for (const word of words) {
    const tried = line === '' ? word : `${line}${joiner}${word}`;
    if (ctx.measureText(tried).width <= width) {
      line = tried;
      continue;
    }
    if (line !== '') out.push(line);
    line = word;
    while (ctx.measureText(line).width > width && line.length > 1) {
      broke = true;
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut -= 1;
      out.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line !== '') out.push(line);
  return { lines: out, broke };
}

/** `text` as a block of lines at the biggest size from `max` down to `min` that fits `width` in `lines` without cutting a
 *  word; only at `min` is a word too long for a line cut, and then every line is kept: nothing a card says is left off.
 *  `address`: an address, wrapped only after a / or a -. */
function textBlock(ctx, text, { font, max, min, width, lines, spacing = 0, stretch = 'normal', lead = 1.15, address = false, balance = false }) {

  const words = address ? text.split(/(?<=[/-])/) : text.split(/\s+/).filter(Boolean);
  const joiner = address ? '' : ' ';
  const step = Math.max(1, Math.round(max / 80));
  let size = Math.max(min, Math.round(max));
  let got = null;
  for (; size >= min; size -= step) {
    setFont(ctx, font(size), spacing * size, stretch);
    const tried = wrap(ctx, words, width, joiner);
    if (!tried.broke && tried.lines.length <= lines) {
      got = tried.lines;
      break;
    }
  }
  if (got === null) {
    size = Math.round(min);
    setFont(ctx, font(size), spacing * size, stretch);
    got = wrap(ctx, words, width, joiner).lines;
  }
  setFont(ctx, font(size), spacing * size, stretch);
  if (balance && got.length > 1) {
    let lo = width * 0.4;
    let hi = width;
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) / 2;
      const tried = wrap(ctx, words, mid, joiner);
      if (!tried.broke && tried.lines.length <= got.length) hi = mid;
      else lo = mid;
    }
    got = wrap(ctx, words, hi, joiner).lines;
  }
  const wide = Math.max(0, ...got.map((line) => ctx.measureText(line).width - spacing * size));
  return { lines: got, size, font, spacing, stretch, step: size * lead, h: got.length * size * lead, w: wide };
}

/** Draws a block from its top; each line where `align` puts it in `width` from `x`. The bottom it reached. */
function drawBlock(ctx, block, x, y, width, align, colour) {
  setFont(ctx, block.font(block.size), block.spacing * block.size, block.stretch);
  ctx.fillStyle = colour;
  let top = y;
  for (const line of block.lines) {
    const w = ctx.measureText(line).width - block.spacing * block.size;
    ctx.fillText(line, align === 'center' ? x + (width - w) / 2 : x, top + (block.step - block.size) / 2 + block.size * 0.8);
    top += block.step;
  }
  return top;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The picture's middle part that fills `w`×`h`, as the photo across the top of the website is shown. */
function cover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** A tick in a round of `fill`. */
function tick(ctx, x, y, s, fill, ink) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = s * 0.13;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + s * 0.28, y + s * 0.52);
  ctx.lineTo(x + s * 0.44, y + s * 0.67);
  ctx.lineTo(x + s * 0.73, y + s * 0.35);
  ctx.stroke();
}

/** A map pin. */
function pin(ctx, x, y, s, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s * 0.38, s * 0.34, Math.PI * 0.85, Math.PI * 0.15);
  ctx.lineTo(x + s / 2, y + s * 0.98);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s * 0.38, s * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

/** A phone. */
function phoneIcon(ctx, x, y, s, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = s * 0.11;
  roundRect(ctx, x + s * 0.24, y + s * 0.04, s * 0.52, s * 0.92, s * 0.1);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.fillRect(x + s * 0.42, y + s * 0.78, s * 0.16, s * 0.07);
}

/** An arrow pointing down. */
function arrowDown(ctx, cx, y, s, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = s * 0.16;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(cx, y + s);
  ctx.moveTo(cx - s * 0.36, y + s * 0.62);
  ctx.lineTo(cx, y + s);
  ctx.lineTo(cx + s * 0.36, y + s * 0.62);
  ctx.stroke();
}

/** The QR's squares, rounded, with its three corner eyes in the business's colour (`eye`, a dark one); or plain black squares.
 *  On whole pixels, so no seam shows. */
function drawQr(ctx, squares, x, y, cell, quiet, eye, plain) {
  const n = squares.size;
  const inEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  ctx.fillStyle = '#000000';
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!squares.dark(row, col) || (!plain && inEye(row, col))) continue;
      const px = x + (col + quiet) * cell;
      const py = y + (row + quiet) * cell;
      if (plain) ctx.fillRect(px, py, cell, cell);
      else {
        roundRect(ctx, px, py, cell, cell, cell * 0.32);
        ctx.fill();
      }
    }
  }
  if (plain) return;
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    const ex = x + (c + quiet) * cell;
    const ey = y + (r + quiet) * cell;
    ctx.fillStyle = eye;
    roundRect(ctx, ex, ey, cell * 7, cell * 7, cell * 1.9);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, ex + cell, ey + cell, cell * 5, cell * 5, cell * 1.3);
    ctx.fill();
    ctx.fillStyle = eye;
    roundRect(ctx, ex + cell * 2, ey + cell * 2, cell * 3, cell * 3, cell * 0.9);
    ctx.fill();
  }
}

/**
 * Draws a card on `canvas` (sized here). `card`: { design, size, country, colour, name, words (from `cardWords`), logo, photo,
 * address, slug }, `logo` and `photo` pictures already loaded (or null). `qrcode`: the QR maker. `readQr`: reads a QR from
 * pixels, as a phone does. The QR is read back from the card as drawn; a QR of the business's colour that does not read as
 * exactly the card's address is drawn again in plain black squares, and a card whose QR still does not read is never made.
 */
export function drawCard(canvas, card, { qrcode, readQr }) {
  const design = CARD_DESIGNS.includes(card.design) ? card.design : 'photo';
  const { width: W, height: H } = cardSize(card.size, card.country);
  const { colour } = lookOf({ look: design, colour: card.colour });
  const L = PAGE_LOOKS[design];
  const C = PAGE_COLOURS[colour].light;
  const K = CARD_FONTS[design];
  const link = cardLink(card.address, card.slug, card.size);
  const squares = qrSquares(qrcode, link);
  const check = qrPixels(squares, 3);
  if (readQr(check.data, check.width, check.height) !== link) throw new Error('the QR did not read back as the card’s address');
  const words = card.words ?? { hook: null, scan: 'Scan to visit', highlights: [], place: null, phone: null, whatsapp: false };

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.textBaseline = 'alphabetic';
  const u = W / 1000;
  const square = card.size === 'post';
  const pad = (square ? 60 : 70) * u;
  const c = { ctx, card, W, H, u, square, pad, inner: W - pad * 2, L, C, K, design, photo: card.photo ?? null, logo: card.logo ?? null, name: card.name.trim(), hook: words.hook, words, ticked: 0 };
  ctx.fillStyle = L.bg;
  ctx.fillRect(0, 0, W, H);

  // The QR in its frame: a tab of the business's colour saying what scanning does, with an arrow; the QR; the address.
  const quiet = 4;
  c.frameOf = (side) => {
    const border = Math.max(6, Math.round(10 * u));
    const cell = Math.max(2, Math.floor((side - border * 2) / (squares.size + quiet * 2)));
    const qr = cell * (squares.size + quiet * 2);
    const fw = qr + border * 2;
    const grow = (side / (400 * u)) ** 0.5;
    const tab = textBlock(ctx, words.scan.toUpperCase(), { font: textFont(K, 700), max: 34 * u * grow, min: 20 * u, width: fw * 0.72, lines: 1, spacing: 0.08, lead: 1 });
    const tabH = tab.size * 2.1;
    const addressBlock = textBlock(ctx, printedAddress(card.address), { font: textFont(K, 700), max: 30 * u * grow, min: 18 * u, width: qr - 20 * u, lines: 2, lead: 1.2, address: true });
    // The QR sits a half tab under the frame's top, so the tab never reaches its white margin.
    const fh = tabH + qr + addressBlock.h + 26 * u + border * 2;
    return { side, border, cell, qr, fw, fh, tab, tabH, addressBlock };
  };
  c.drawFrame = (f, x, y, fill = C.fill, on = C.on) => {
    const top = y + f.tabH / 2;
    ctx.fillStyle = fill;
    roundRect(ctx, x, top, f.fw, f.fh - f.tabH / 2, K.radius * u);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, x + f.border, top + f.border, f.qr, f.fh - f.tabH / 2 - f.border * 2, Math.max(4, K.radius * u - f.border));
    ctx.fill();
    const tw = f.tab.w + f.tabH * 2.1;
    const tx = x + (f.fw - tw) / 2;
    ctx.fillStyle = fill;
    roundRect(ctx, tx, y, tw, f.tabH, f.tabH / 2);
    ctx.fill();
    drawBlock(ctx, f.tab, tx + f.tabH * 0.6, y + (f.tabH - f.tab.step) / 2, f.tab.w, 'left', on);
    arrowDown(ctx, tx + tw - f.tabH * 0.6, y + f.tabH * 0.28, f.tabH * 0.44, on);
    const qx = Math.round(x + f.border);
    const qy = Math.round(top + f.border + f.tabH / 2);
    drawBlock(ctx, f.addressBlock, x, qy + f.qr + 6 * u, f.fw, 'center', '#1A1916');
    return { qx, qy };
  };
  /** The biggest frame from `most` down that fits `h` high and `w` wide. */
  c.frameIn = (most, w, h, least = 240 * u) => {
    let f = c.frameOf(most);
    for (let side = most - 10 * u; side >= least && (f.fh > h || f.fw > w); side -= 10 * u) f = c.frameOf(side);
    return f;
  };

  const layout = design === 'calm' ? archCard : design === 'clean' ? fullCard : bandCard;
  const { qx, qy, f } = layout(c);
  drawQr(ctx, squares, qx, qy, f.cell, quiet, C.ink, false);
  if (!readsBack(ctx, readQr, qx, qy, f.qr, link)) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qx, qy, f.qr, f.qr);
    drawQr(ctx, squares, qx, qy, f.cell, quiet, C.ink, true);
    if (!readsBack(ctx, readQr, qx, qy, f.qr, link)) throw new Error('the QR did not read back as the card’s address');
  }
  return { link, width: W, height: H, qr: { x: qx, y: qy, side: f.qr }, highlights: c.ticked };
}

/** The QR as drawn, read at two sizes a phone sees it: close, and from across a room. */
function readsBack(ctx, readQr, x, y, side, link) {
  return [600, 220].every((to) => {
    const canvas = ctx.canvas.ownerDocument?.createElement?.('canvas') ?? new OffscreenCanvas(to, to);
    canvas.width = to;
    canvas.height = to;
    const small = canvas.getContext('2d', { willReadFrequently: true });
    small.fillStyle = '#FFFFFF';
    small.fillRect(0, 0, to, to);
    small.drawImage(ctx.canvas, x, y, side, side, 0, 0, to, to);
    const px = small.getImageData(0, 0, to, to);
    return readQr(px.data, to, to) === link;
  });
}

/** The logo on a white plate. */
function drawLogo(ctx, logo, x, y, maxW, maxH, r) {
  const k = Math.min(maxW / logo.width, maxH / logo.height);
  const w = logo.width * k;
  const h = logo.height * k;
  const plate = maxH * 0.16;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, x, y, w + plate * 2, h + plate * 2, r);
  ctx.fill();
  ctx.drawImage(logo, x + plate, y + plate, w, h);
  return { w: w + plate * 2, h: h + plate * 2 };
}

/** The photo across `x, y, w, h`, or with no photo the business's colour with two big soft rounds, never a flat box. */
function drawPhoto(c, x, y, w, h) {
  const { ctx, C, photo } = c;
  if (photo) {
    cover(ctx, photo, x, y, w, h);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = C.fill;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = C.on;
  for (const [cx, cy, r] of [
    [0.92, 0.1, 0.42],
    [0.05, 0.95, 0.3],
  ]) {
    ctx.beginPath();
    ctx.arc(x + w * cx, y + h * cy, Math.max(w, h) * r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The hook (and its last day under it) at the biggest size that fits: two lines if it can, three if it must. */
function hookBlocks(c, font, max, width, subMax) {
  const { ctx, u, K, hook } = c;
  if (!hook) return null;
  const opts = { font, max, width, stretch: K.stretch, spacing: K.italicHook ? 0 : -0.02, lead: 1.02, balance: true };
  let title = textBlock(ctx, hook.title, { ...opts, min: max * 0.62, lines: 2 });
  if (title.lines.length > 2) title = textBlock(ctx, hook.title, { ...opts, min: 44 * u, lines: 3 });
  const sub = hook.sub ? textBlock(ctx, hook.sub, { font: textFont(K, 700), max: subMax, min: 20 * u, width: width * 0.9, lines: 1 }) : null;
  return { title, sub };
}

/** The address and the phone: side by side when there is room for both, else one under the other. `h` and `draw`. */
function contactOf(c, width, { size, sideBySide }) {
  const { ctx, u, K, words } = c;
  const iconS = size * 1.25;
  const both = words.place !== null && words.phone !== null;
  const apart = sideBySide && both;
  const placeW = (apart ? width * 0.56 : width) - iconS - 18 * u;
  const phoneW = (apart ? width * 0.4 : width) - iconS - 18 * u;
  const phoneText = words.phone ? `${words.phone}${words.whatsapp ? ' · Call or WhatsApp' : ''}` : null;
  const place = words.place ? textBlock(ctx, words.place, { font: textFont(K, 600), max: size, min: 20 * u, width: placeW, lines: 3, lead: 1.2 }) : null;
  const phone = phoneText ? textBlock(ctx, phoneText, { font: textFont(K, 700), max: size, min: 20 * u, width: phoneW, lines: 2, lead: 1.2 }) : null;
  const placeH = place ? Math.max(iconS, place.h) : 0;
  const phoneH = phone ? Math.max(iconS, phone.h) : 0;
  const h = apart ? Math.max(placeH, phoneH) : placeH + (both ? 14 * u : 0) + phoneH;
  const draw = (x, y, ink) => {
    let cx = x;
    let cy = y;
    if (place) {
      pin(ctx, cx, cy + (place.step - iconS) / 2, iconS, ink);
      drawBlock(ctx, place, cx + iconS + 18 * u, cy, placeW, 'left', ink);
      if (apart) cx = x + width * 0.6;
      else cy += placeH + 14 * u;
    }
    if (phone) {
      phoneIcon(ctx, cx, cy + (phone.step - iconS) / 2, iconS, ink);
      drawBlock(ctx, phone, cx + iconS + 18 * u, cy, phoneW, 'left', ink);
    }
  };
  return { h, draw };
}

function drawKwazo(c, x, base, align, ink) {
  const { ctx, u, K, square } = c;
  const said = 'Made with KWAZO';
  setFont(ctx, textFont(K, 600)((square ? 20 : 22) * u));
  ctx.fillStyle = ink;
  const w = ctx.measureText(said).width;
  ctx.fillText(said, align === 'right' ? x - w : x, base);
}

/** The foot strip: the address and the phone, "Made with KWAZO" under them; on the business's colour (Big photo), or on
 *  white with a line of the colour (Calm). `h` and `draw`, which gives back its top. */
function stripOf(c, onColour) {
  const { ctx, W, H, u, pad, inner, L, C, square } = c;
  const contact = contactOf(c, inner, { size: (square ? 26 : 32) * u, sideBySide: true });
  const sp = (square ? 24 : 34) * u;
  const foot = (square ? 20 : 22) * u * 2.2;
  const h = (contact.h > 0 ? contact.h + sp * 2 : sp) + foot;
  const draw = () => {
    const top = H - h;
    const ink = onColour ? C.on : L.ink;
    ctx.fillStyle = onColour ? C.fill : L.surface;
    ctx.fillRect(0, top, W, h);
    if (!onColour) {
      ctx.fillStyle = C.fill;
      ctx.fillRect(0, top, W, 5 * u);
    }
    if (contact.h > 0) contact.draw(pad, top + sp, ink);
    drawKwazo(c, W - pad, H - foot * 0.36, 'right', ink);
    return top;
  };
  return { h, draw };
}

/** Ticks of Why choose us, each a line or two, in `width`. */
function tickBlocks(c, count, width, size) {
  const { ctx, u, K, words } = c;
  const s = size * 1.2;
  const said = words.highlights.slice(0, count);
  const opts = { font: textFont(K, 700), width: width - s - 20 * u, lead: 1.2 };
  const ones = said.map((t) => textBlock(ctx, t, { ...opts, max: size, min: size * 0.78, lines: 1 }));
  const blocks = ones.every((b) => b.lines.length === 1)
    ? said.map((t) => textBlock(ctx, t, { ...opts, max: Math.min(...ones.map((b) => b.size)), min: 1, lines: 1 }))
    : said.map((t) => textBlock(ctx, t, { ...opts, max: size, min: 22 * u, lines: 2, balance: true }));
  const gap = size * 0.6;
  const h = blocks.reduce((sum, b, i) => sum + (i > 0 ? gap : 0) + Math.max(s, b.h), 0);
  const w = blocks.length ? Math.max(...blocks.map((b) => b.w)) + s + 20 * u : 0;
  return { blocks, h, w, s, gap };
}

function drawTicks(c, ticks, x, y, ink, fill, on) {
  const { ctx, u } = c;
  c.ticked = ticks.blocks.length;
  let cy = y;
  ticks.blocks.forEach((b, i) => {
    if (i > 0) cy += ticks.gap;
    const rowH = Math.max(ticks.s, b.h);
    tick(ctx, x, cy + (rowH - ticks.s) / 2, ticks.s, fill, on);
    drawBlock(ctx, b, x + ticks.s + 20 * u, cy + (rowH - b.h) / 2, Infinity, 'left', ink);
    cy += rowH;
  });
}

/** As many ticks as fit in `h` (from three down to none). */
function ticksIn(c, width, h, size) {
  for (let n = 3; n > 0; n -= 1) {
    const t = tickBlocks(c, n, width, size);
    if (t.blocks.length < n) continue;
    if (t.h <= h) return t;
  }
  return tickBlocks(c, 0, width, size);
}

/**
 * Big photo: the photo across the top, clear, with the logo on it; under it the hook on a band of the business's colour, then
 * the name and the ticks; the QR on the right from the band down, in the colour's dark shade; the strip of the business's
 * colour. Nothing is laid over the photo but the logo (Kd, 2026-12-18), and the photo takes what the rest leaves, at least
 * about a third of the card. With no photo the top is the colour, and with no hook the name goes on the band.
 */
function bandCard(c) {
  const { ctx, W, H, u, square, pad, inner, L, C, K, logo } = c;
  const strip = stripOf(c, true);
  const stripTop = H - strip.h;
  const gap = (square ? 28 : 44) * u;
  const f = square ? c.frameIn(330 * u, inner * 0.42, H * 0.46) : c.frameOf(380 * u);
  const colW = inner - f.fw - (square ? 36 : 50) * u;
  const big = hookBlocks(c, headFont(K), (square ? 72 : 100) * u, colW, (square ? 24 : 32) * u);
  const onBand = big ? big.title : textBlock(ctx, c.name, { font: headFont(K), max: (square ? 72 : 100) * u, min: 38 * u, width: colW, lines: 4, stretch: K.stretch, spacing: -0.02, lead: 1.02, balance: true });
  const sub = big?.sub ?? null;
  const pillH = sub ? sub.size * 1.9 : 0;
  const bandPad = (square ? 26 : 40) * u;
  const bandH = onBand.h + (sub ? 16 * u + pillH : 0) + bandPad * 2;
  const name = big ? textBlock(ctx, c.name, { font: headFont(K), max: (square ? 54 : 84) * u, min: 34 * u, width: colW, lines: 3, stretch: K.stretch, spacing: -0.02, lead: 1.06, balance: true }) : null;
  const nameH = name ? name.h : 0;
  const nameGap = name ? (square ? 20 : 28) * u : 0;
  const frameDrop = 16 * u;

  // The photo takes what the band, the body and the QR leave, never under about a third of the card; the ticks give way first.
  const leastPhoto = H * (square ? 0.3 : 0.32);
  const ticks = ticksIn(c, colW, stripTop - gap - leastPhoto - bandH - gap - nameH - nameGap, (square ? 24 : 34) * u);
  const leftH = nameH + (ticks.blocks.length ? nameGap + ticks.h : 0);
  const below = Math.max(bandH + (leftH > 0 ? gap + leftH : 0), frameDrop + f.fh) + gap;
  const photoH = Math.min(H * 0.5, Math.max(leastPhoto, stripTop - below));

  drawPhoto(c, 0, 0, W, photoH);
  if (logo) drawLogo(ctx, logo, pad, pad * 0.8, (square ? 220 : 300) * u, (square ? 74 : 100) * u, 20 * u);
  ctx.fillStyle = C.fill;
  ctx.fillRect(0, photoH, W, bandH);
  const by = drawBlock(ctx, onBand, pad, photoH + bandPad, colW, 'left', C.on);
  if (sub) {
    ctx.fillStyle = C.on;
    roundRect(ctx, pad, by + 16 * u, sub.w + pillH, pillH, pillH / 2);
    ctx.fill();
    drawBlock(ctx, sub, pad + pillH / 2, by + 16 * u + (pillH - sub.step) / 2, sub.w, 'left', C.fill);
  }

  // Under the band, the name and the ticks, in the middle of the room left above the strip.
  const bodyTop = photoH + bandH + gap;
  let y = bodyTop + Math.max(0, (stripTop - gap - bodyTop - leftH) / 2);
  if (name) y = drawBlock(ctx, name, pad, y, colW, 'left', L.ink) + nameGap;
  if (ticks.blocks.length) drawTicks(c, ticks, pad, y, L.ink, C.fill, C.on);
  const at = c.drawFrame(f, W - pad - f.fw, photoH + frameDrop, C.ink, '#FFFFFF');
  strip.draw();
  return { ...at, f };
}

/**
 * Clean: the photo over the whole card, darkened, and everything on it in white: the logo, the hook as the biggest words with
 * its last day, the name, the ticks on a page to print; the address and the phone bottom left, the QR bottom right. With no
 * photo, the business's colour.
 */
function fullCard(c) {
  const { ctx, W, H, u, square, pad, inner, C, K, photo, logo } = c;
  drawPhoto(c, 0, 0, W, H);
  if (photo) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(0, 0, W, H);
  }
  const ink = photo ? '#FFFFFF' : C.on;
  const markFill = photo ? C.fill : '#FFFFFF';
  const markOn = photo ? C.on : C.ink;
  const f = c.frameOf((square ? 340 : photo ? 420 : 440) * u);
  const fx = W - pad - f.fw;
  const fy = H - pad - f.fh;
  const colW = fx - pad - 36 * u;

  // Bottom left: the address and the phone, "Made with KWAZO" under them.
  const contact = contactOf(c, colW, { size: (square ? 26 : 32) * u, sideBySide: false });
  const kwazoBase = fy + f.fh - 4 * u;
  const contactTop = kwazoBase - (square ? 20 : 22) * u * 1.8 - contact.h;

  // The words at the top, measured first: with no photo, the room left over goes above them as well as under them.
  const logoH = logo ? (square ? 90 : 110) * u * 1.32 + (square ? 30 : 44) * u : 0;
  const big = hookBlocks(c, headFont(K), (square ? 110 : 150) * u, inner, (square ? 32 : 40) * u);
  const bigH = big ? big.title.h + (big.sub ? 10 * u + big.sub.h : 0) + (square ? 24 : 40) * u : 0;
  const nameOf = (width) =>
    textBlock(ctx, c.name, { font: headFont(K), max: (big ? (square ? 56 : 84) : square ? 96 : 130) * u, min: 34 * u, width, lines: 2, spacing: -0.02, lead: 1.04 });
  let name = nameOf(inner);
  if (pad + logoH + bigH + name.h > fy - 30 * u) name = nameOf(colW);
  const tickGap = 40 * u;
  const wordsH = logoH + bigH + name.h;
  const ticks = square ? tickBlocks(c, 0, colW, 38 * u) : ticksIn(c, colW, contactTop - 50 * u - (pad + wordsH + tickGap), 38 * u);
  const allH = wordsH + (ticks.blocks.length ? tickGap + ticks.h : 0);
  const bottom = Math.min(fy, contactTop) - 50 * u;
  let y = pad + (photo ? 0 : Math.max(0, bottom - pad - allH) * 0.4);

  if (logo) {
    drawLogo(ctx, logo, pad, y, (square ? 260 : 320) * u, (square ? 90 : 110) * u, 20 * u);
    y += logoH;
  }
  if (big) {
    y = drawBlock(ctx, big.title, pad, y, inner, 'left', ink);
    if (big.sub) y = drawBlock(ctx, big.sub, pad, y + 10 * u, inner, 'left', ink);
    y += (square ? 24 : 40) * u;
  }
  y = drawBlock(ctx, name, pad, y, inner, 'left', ink);
  if (ticks.blocks.length) drawTicks(c, ticks, pad, y + tickGap, ink, markFill, markOn);
  contact.draw(pad, contactTop, ink);
  drawKwazo(c, pad, kwazoBase, 'left', ink);
  const at = c.drawFrame(f, fx, fy, markFill, markOn);
  return { ...at, f };
}

/**
 * Calm: the hook in italic at the top, the photo in an arch with soft rounds of the colour, the name and the ticks beside
 * the QR, and a white strip with a line of the colour. On a page to print they stand one under the other; on a square the
 * arch is on the left and the name and the QR on the right. With no hook the name is the line in italic.
 */
function archCard(c) {
  const { ctx, W, H, u, square, pad, inner, L, C, K, logo, hook } = c;
  const strip = stripOf(c, false);
  const stripTop = H - strip.h;
  const gap = (square ? 30 : 40) * u;
  const topLine = hook
    ? hookBlocks(c, hookFont(K), (square ? 76 : 92) * u, inner, (square ? 26 : 32) * u)
    : { title: textBlock(ctx, c.name, { font: hookFont(K), max: (square ? 76 : 92) * u, min: 40 * u, width: inner, lines: 2, lead: 1.05 }), sub: null };
  let y = pad;
  y = drawBlock(ctx, topLine.title, pad, y, inner, 'center', C.ink);
  if (topLine.sub) y = drawBlock(ctx, topLine.sub, pad, y + 8 * u, inner, 'center', L.muted);
  y += gap;
  const tickFill = C.fill;
  const nameOf = (width, max) => textBlock(ctx, c.name, { font: headFont(K), max, min: 36 * u, width, lines: 3, lead: 1.06 });

  const arch = (ax, ay, aw, ah) => {
    ctx.fillStyle = C.fill;
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.arc(ax + aw * 0.95, ay + ah * 0.22, aw * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ax + aw * 0.02, ay + ah * 0.85, aw * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ax, ay, aw, ah, [aw / 2, aw / 2, 18 * u, 18 * u]);
    ctx.clip();
    drawPhoto(c, ax, ay, aw, ah);
    ctx.restore();
    if (logo) drawLogo(ctx, logo, ax + 20 * u, ay + ah - (square ? 96 : 124) * u, (square ? 190 : 240) * u, (square ? 60 : 76) * u, 14 * u);
  };

  let at;
  let f;
  if (square) {
    const aw = inner * 0.44;
    const colX = pad + aw + 44 * u;
    const colW = W - pad - colX;
    const bottom = stripTop - gap;
    const name = hook ? nameOf(colW, 60 * u) : null;
    const nameH = name ? name.h + 24 * u : 0;
    f = c.frameIn(330 * u, colW, bottom - y - nameH);
    const ticks = ticksIn(c, colW, bottom - y - nameH - f.fh - 24 * u, 26 * u);
    arch(pad, y, aw, bottom - y);
    let cy = y;
    if (name) cy = drawBlock(ctx, name, colX, cy, colW, 'left', L.ink) + 24 * u;
    if (ticks.blocks.length) drawTicks(c, ticks, colX, cy, L.ink, tickFill, C.on);
    at = c.drawFrame(f, colX + (colW - f.fw) / 2, bottom - f.fh);
  } else {
    const avail = stripTop - gap * 2 - y;
    const bodyMost = avail - H * 0.27;
    f = c.frameIn(400 * u, inner * 0.45, bodyMost, 340 * u);
    const colW = inner - f.fw - 50 * u;
    const name = hook ? nameOf(colW, 84 * u) : null;
    const nameH = name ? name.h : 0;
    const ticks = ticksIn(c, colW, bodyMost - nameH - (name ? 30 * u : 0), 34 * u);
    const leftH = (t) => nameH + (t.blocks.length ? (name ? 30 * u : 0) + t.h : 0);
    const bodyH = (t) => Math.max(f.fh, leftH(t));
    let archH = avail - bodyH(ticks);
    const most = H * 0.42;
    const spare = Math.max(0, archH - most) / 3;
    archH = Math.min(archH, most);
    const aw = Math.min(W * 0.66, archH * 1.25);
    arch((W - aw) / 2, y + spare, aw, archH);
    const bodyTop = y + spare + archH + gap + spare;
    const bh = bodyH(ticks);
    let ly = bodyTop + (bh - leftH(ticks)) / 2;
    if (name) ly = drawBlock(ctx, name, pad, ly, colW, 'left', L.ink) + 30 * u;
    if (ticks.blocks.length) drawTicks(c, ticks, pad, ly, L.ink, tickFill, C.on);
    const alone = leftH(ticks) === 0;
    at = c.drawFrame(f, alone ? (W - f.fw) / 2 : W - pad - f.fw, bodyTop + (bh - f.fh) / 2);
  }
  strip.draw();
  return { ...at, f };
}
