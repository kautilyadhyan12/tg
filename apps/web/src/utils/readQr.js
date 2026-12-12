// The words of a QR code in a picture, as a phone reads them (ROADMAP Stage 2 item 29, Q6): a photo or a logo for a
// business's website is read for one before it is sent, and a payment QR code is refused (Kd, 2026-12-12). Drawn at most
// 1,200 px on its longest side, where a QR on a poster in a photo is still big enough to read. jsQR is the reader the
// check-in desk already uses, loaded only when a picture is read. Anything that cannot be read is no QR code.
import { fitWithin } from './shrinkPhoto';

const READ_SIDE = 1200;

export async function qrWordsIn(blob, dom = globalThis) {
  const url = dom.URL.createObjectURL(blob);
  try {
    const img = new dom.Image();
    img.src = url;
    await img.decode();
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, READ_SIDE);
    const canvas = dom.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    // A see-through logo on white, as it is printed and seen: a QR drawn in black on nothing is still read.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    const { default: jsQR } = await import('jsqr');
    const found = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
    return found?.data ?? null;
  } catch {
    return null;
  } finally {
    dom.URL.revokeObjectURL(url);
  }
}
