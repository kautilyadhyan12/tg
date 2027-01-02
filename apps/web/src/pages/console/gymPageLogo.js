// The business's logo, picked in Your page and made ready to send (ROADMAP Stage 2 item 29, Q2). Its see-through edges are
// trimmed off, so a logo saved with a wide empty border never shows small inside it; it is drawn at most 1,200 px on its
// longest side and never enlarged; it goes as a PNG, so a see-through background stays see-through. The server cleans it
// again whatever the browser did. The drawing takes its window, so a test can hand it a fake one.
import { GYM_LOGO_SEND_SIDE, GYM_LOGO_SHARP_SIDE, GYM_LOGO_SMALL_SIDE, GYM_PAGE_PHOTO_MAX_BYTES, GYM_PAGE_SMALL_MAX_BYTES, PAYMENT_DETAILS_WORDS, isPaymentQr } from '@app/shared';
import { qrWordsIn } from '../../utils/readQr';
import { fitWithin } from '../../utils/shrinkPhoto';
import { bytesToBase64 } from './memberListView';
import { say } from '../../utils/ownWords';

/** Longest side the edges are looked for at: twice what is sent, so a huge file never makes a huge canvas. */
const LOOK_SIDE = GYM_LOGO_SEND_SIDE * 2;
/** Tried in turn until the logo fits in 2 MB; a PNG of 600 px always does. */
const SIDES = [GYM_LOGO_SEND_SIDE, 900, 600];

/** The smallest box holding every pixel that is not fully see-through, in RGBA bytes; null when the whole picture is. */
export function seenBounds(data, width, height) {
  let top = -1;
  let bottom = -1;
  let left = width;
  let right = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if (data[row + x * 4 + 3] !== 0) {
        if (top === -1) top = y;
        bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  return top === -1 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** The box found on the smaller copy, in the file's own pixels, never past its edges. */
export function inFilePixels(seen, look, natural) {
  const sx = natural.width / look.width;
  const sy = natural.height / look.height;
  const x = Math.max(0, Math.floor(seen.x * sx));
  const y = Math.max(0, Math.floor(seen.y * sy));
  const right = Math.min(natural.width, Math.ceil((seen.x + seen.width) * sx));
  const bottom = Math.min(natural.height, Math.ceil((seen.y + seen.height) * sy));
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

function canvasOf(dom, size) {
  const canvas = dom.document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  return canvas;
}

/** The logo's small copy (Q6): the same trimmed logo at most 600 px on its longest side, as a PNG; null where it would be
 *  over 300 KB or cannot be drawn. */
async function smallLogo(dom, img, crop) {
  const size = fitWithin(crop.width, crop.height, GYM_LOGO_SMALL_SIDE);
  const canvas = canvasOf(dom, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob && blob.size <= GYM_PAGE_SMALL_MAX_BYTES ? blob : null;
}

/** file → `{ base64, smallBase64, preview, width, height }`, or throws `unreadable`, `empty`, `too_big` or `payment_qr`
 *  (a logo holding a payment QR code, Q6). `smallBase64`: its small copy, or null. */
export async function prepareLogo(file, dom = globalThis) {
  const url = dom.URL.createObjectURL(file);
  try {
    const img = new dom.Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('unreadable');
    }
    const natural = { width: img.naturalWidth, height: img.naturalHeight };
    const look = fitWithin(natural.width, natural.height, LOOK_SIDE);
    const lookCtx = canvasOf(dom, look).getContext('2d', { willReadFrequently: true });
    if (!lookCtx) throw new Error('unreadable');
    lookCtx.drawImage(img, 0, 0, look.width, look.height);
    const seen = seenBounds(lookCtx.getImageData(0, 0, look.width, look.height).data, look.width, look.height);
    if (seen === null) throw new Error('empty');
    const crop = inFilePixels(seen, look, natural);
    for (const side of SIDES) {
      const size = fitWithin(crop.width, crop.height, side);
      const canvas = canvasOf(dom, size);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('unreadable');
      ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('unreadable');
      if (blob.size <= GYM_PAGE_PHOTO_MAX_BYTES) {
        const words = await qrWordsIn(blob, dom);
        if (words !== null && isPaymentQr(words)) throw new Error('payment_qr');
        const small = await smallLogo(dom, img, crop);
        return {
          base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())),
          smallBase64: small === null ? null : bytesToBase64(new Uint8Array(await small.arrayBuffer())),
          preview: dom.URL.createObjectURL(blob),
          width: size.width,
          height: size.height,
        };
      }
    }
    throw new Error('too_big');
  } finally {
    dom.URL.revokeObjectURL(url);
  }
}

/** What the owner reads when a picked logo could not be used, by the file's name. */
export function logoProblem(reason, name) {
  if (reason === 'empty') return `“${name}” has nothing in it to show. Choose another file.`;
  if (reason === 'too_big') return `“${name}” is too large even made smaller. Choose a smaller file.`;
  if (reason === 'payment_qr') return `“${name}” ${say(PAYMENT_DETAILS_WORDS.qr)}`;
  return `We couldn't open “${name}”. Choose a PNG, JPEG or WebP logo.`;
}

/** Said under a logo too small to print sharply; null for one that is big enough. */
export function smallLogoLine(size) {
  if (size === null || Math.max(size.width, size.height) >= GYM_LOGO_SHARP_SIDE) return null;
  return `This logo is small (${size.width} × ${size.height} pixels), so it may look blurry when printed. Use a bigger file if you have one.`;
}
