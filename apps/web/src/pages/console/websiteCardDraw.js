// The card drawn (Q4), with the QR maker and the QR reader it needs: loaded only when Get your card is opened, so the console
// carries neither until then. jsQR is the reader the check-in desk already uses.
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { drawCard, loadCardFonts } from './websiteCard';

/** Reads the QR in pixels as a phone does: its words, or null. */
export function readQr(data, width, height) {
  return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

/** Draws `card` on `canvas` once its design's fonts are loaded; `{ link, width, height, qr }`. */
export async function makeCard(canvas, card) {
  await loadCardFonts(card.design);
  return drawCard(canvas, card, { qrcode, readQr });
}
