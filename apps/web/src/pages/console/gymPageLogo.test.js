// The business's logo in Your page (ROADMAP Stage 2 item 29, Q2): how a picked logo is made ready, and what the draft and
// Save do with it. Pure, with a fake window for the drawing, as `gymPagePhotos.test.js` does.
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_PHOTO_MAX_BYTES } from '@app/shared';
import { inFilePixels, logoProblem, prepareLogo, seenBounds, smallLogoLine } from './gymPageLogo';
import { chooseLogo, keptLogo, logoPlan, pageChanged, pageDraft, removeLogo } from './gymPageView';

const L = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const M = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** RGBA bytes of a width × height picture, each pixel's colour and alpha from `at(x, y)`. */
function pixels(width, height, at) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(at(x, y), (y * width + x) * 4);
  }
  return data;
}
const CLEAR = [0, 0, 0, 0];
const ORANGE = [232, 89, 12, 255];
const WHITE = [255, 255, 255, 255];

describe('the see-through edges', () => {
  it('a logo in a wide see-through border is found inside it', () => {
    const data = pixels(10, 6, (x, y) => (x >= 3 && x <= 7 && y >= 1 && y <= 2 ? ORANGE : CLEAR));
    expect(seenBounds(data, 10, 6)).toEqual({ x: 3, y: 1, width: 5, height: 2 });
  });

  it('only what is fully see-through is trimmed: a faint edge, and white, are part of the logo', () => {
    const faint = pixels(5, 5, (x, y) => (x === 0 && y === 4 ? [0, 0, 0, 1] : x === 2 && y === 2 ? ORANGE : CLEAR));
    expect(seenBounds(faint, 5, 5)).toEqual({ x: 0, y: 2, width: 3, height: 3 });
    const white = pixels(4, 3, () => WHITE);
    expect(seenBounds(white, 4, 3)).toEqual({ x: 0, y: 0, width: 4, height: 3 });
  });

  it('one pixel is a logo of one pixel; nothing seen at all is null', () => {
    expect(seenBounds(pixels(3, 3, (x, y) => (x === 2 && y === 0 ? ORANGE : CLEAR)), 3, 3)).toEqual({ x: 2, y: 0, width: 1, height: 1 });
    expect(seenBounds(pixels(3, 3, () => CLEAR), 3, 3)).toBeNull();
  });

  it('the box found on a smaller copy is the same box in the file, never past its edges', () => {
    expect(inFilePixels({ x: 100, y: 50, width: 200, height: 100 }, { width: 2400, height: 1200 }, { width: 4800, height: 2400 })).toEqual({
      x: 200,
      y: 100,
      width: 400,
      height: 200,
    });
    expect(inFilePixels({ x: 0, y: 0, width: 3, height: 3 }, { width: 3, height: 3 }, { width: 7, height: 7 })).toEqual({ x: 0, y: 0, width: 7, height: 7 });
  });
});

/** A window whose picture decodes at the size given, whose smaller copy reads as `data`, and whose canvas hands back PNGs
 *  of the sizes given, one per side tried. */
function fakeDom({ decodes = true, natural = [600, 300], data = null, sizes = [50_000] } = {}) {
  const canvases = [];
  const types = [];
  const draws = [];
  let n = 0;
  class Image {
    decode() {
      if (!decodes) return Promise.reject(new Error('EncodingError'));
      [this.naturalWidth, this.naturalHeight] = natural;
      return Promise.resolve();
    }
  }
  const dom = {
    Image,
    document: {
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (...args) => draws.push(args.slice(1)),
            getImageData: (_x, _y, w, h) => ({ data: data ?? pixels(w, h, () => ORANGE) }),
          }),
          toBlob: (cb, type) => {
            types.push(type);
            const size = sizes[Math.min(n, sizes.length - 1)];
            n += 1;
            cb(new Blob([new Uint8Array(size)], { type }));
          },
        };
        canvases.push(canvas);
        return canvas;
      },
    },
    URL: { createObjectURL: () => 'blob:logo', revokeObjectURL: () => undefined },
  };
  return { dom, canvases, types, draws };
}

describe('a picked logo made ready', () => {
  it('its see-through border is trimmed off, it is never enlarged, and it goes as a PNG', async () => {
    // 600 × 300, the logo itself 400 × 200 in the middle.
    const data = pixels(600, 300, (x, y) => (x >= 100 && x < 500 && y >= 50 && y < 250 ? ORANGE : CLEAR));
    const { dom, canvases, types, draws } = fakeDom({ natural: [600, 300], data });
    const ready = await prepareLogo(new Blob(['raw']), dom);
    expect([canvases[1].width, canvases[1].height]).toEqual([400, 200]);
    expect(draws.at(-1)).toEqual([100, 50, 400, 200, 0, 0, 400, 200]);
    // The logo, then its small copy (Q6), both PNGs: this one is already under 600 px, so its copy is the same size.
    expect(types).toEqual(['image/png', 'image/png']);
    expect(ready).toMatchObject({ width: 400, height: 200, preview: 'blob:logo' });
    expect(atob(ready.base64)).toHaveLength(50_000);
    expect(atob(ready.smallBase64)).toHaveLength(50_000);
  });

  it('a big logo is drawn at most 1,200 px on its longest side, keeping its shape', async () => {
    const wide = fakeDom({ natural: [3000, 1500] });
    expect(await prepareLogo(new Blob(['raw']), wide.dom)).toMatchObject({ width: 1200, height: 600 });
    // The edges were looked for on a copy of at most 2,400 px.
    expect([wide.canvases[0].width, wide.canvases[0].height]).toEqual([2400, 1200]);
    const tall = fakeDom({ natural: [500, 2000] });
    expect(await prepareLogo(new Blob(['raw']), tall.dom)).toMatchObject({ width: 300, height: 1200 });
  });

  it('a logo still over 2 MB is drawn smaller, and refused only if the smallest is too', async () => {
    const fits = fakeDom({ natural: [3000, 3000], sizes: [GYM_PAGE_PHOTO_MAX_BYTES + 1, GYM_PAGE_PHOTO_MAX_BYTES] });
    expect(await prepareLogo(new Blob(['raw']), fits.dom)).toMatchObject({ width: 900, height: 900 });
    const never = fakeDom({ natural: [3000, 3000], sizes: [GYM_PAGE_PHOTO_MAX_BYTES + 1] });
    await expect(prepareLogo(new Blob(['raw']), never.dom)).rejects.toThrow('too_big');
    expect(never.canvases.slice(1).map((c) => c.width)).toEqual([1200, 900, 600]);
  });

  it('a big logo has a small copy at most 600 px on its longest side (Q6)', async () => {
    const wide = fakeDom({ natural: [3000, 1500] });
    const ready = await prepareLogo(new Blob(['raw']), wide.dom);
    expect(wide.canvases.map((c) => [c.width, c.height]).at(-1)).toEqual([600, 300]);
    expect(ready.smallBase64).not.toBeNull();
  });

  it('a file the browser cannot open, and one with nothing in it, are refused', async () => {
    await expect(prepareLogo(new Blob(['raw']), fakeDom({ decodes: false }).dom)).rejects.toThrow('unreadable');
    await expect(prepareLogo(new Blob(['raw']), fakeDom({ natural: [20, 10], data: pixels(20, 10, () => CLEAR) }).dom)).rejects.toThrow('empty');
  });

  it('says why a logo could not be used, by name', () => {
    expect(logoProblem('unreadable', 'logo.svg')).toBe('We couldn\'t open “logo.svg”. Choose a PNG, JPEG or WebP logo.');
    expect(logoProblem('empty', 'blank.png')).toBe('“blank.png” has nothing in it to show. Choose another file.');
    expect(logoProblem('too_big', 'poster.png')).toBe('“poster.png” is too large even made smaller. Choose a smaller file.');
    expect(logoProblem('payment_qr', 'paytm-qr.png')).toBe(
      '“paytm-qr.png” has a payment QR code in it. Payment details can\'t go on your website. Members pay at your front desk or through KWAZO.',
    );
  });

  it('a logo under 500 px on its longest side may print blurry, and says so with its size', () => {
    expect(smallLogoLine({ width: 180, height: 60 })).toBe('This logo is small (180 × 60 pixels), so it may look blurry when printed. Use a bigger file if you have one.');
    expect(smallLogoLine({ width: 499, height: 499 })).not.toBeNull();
    expect(smallLogoLine({ width: 500, height: 120 })).toBeNull();
    expect(smallLogoLine(null)).toBeNull();
  });
});

describe('the logo in the draft', () => {
  const page = (logo) => ({ shown: true, about: '', facilities: [], ownFacilities: [], photos: [], memberships: [], logo, slug: 's', mayChange: true });
  const picked = { base64: 'b64', preview: 'blob:new', width: 800, height: 400 };

  it('a page with no logo and nothing picked: nothing to save', () => {
    expect(logoPlan(pageDraft(page(null)), page(null))).toBeNull();
    expect(pageChanged(pageDraft(page(null)), page(null))).toBe(false);
    // A page read from an older server, with no logo at all, is the same.
    expect(pageDraft({ ...page(null), logo: undefined }).logo).toBeNull();
  });

  it('a picked logo is saved by Save, in place of the one there or where there was none', () => {
    for (const saved of [null, { id: L }]) {
      const draft = chooseLogo(pageDraft(page(saved)), picked);
      expect(draft.logo).toEqual({ id: null, smallBase64: null, ...picked });
      expect(logoPlan(draft, page(saved))).toBe('set');
      expect(pageChanged(draft, page(saved))).toBe(true);
    }
  });

  it('Remove logo takes the page\'s off on Save; removing one only picked here leaves nothing to save', () => {
    expect(logoPlan(removeLogo(pageDraft(page({ id: L }))), page({ id: L }))).toBe('remove');
    expect(logoPlan(removeLogo(chooseLogo(pageDraft(page(null)), picked)), page(null))).toBeNull();
  });

  it('after a refused save, a picked or removed logo waits for the next Save; one left alone is what the server has now', () => {
    const pickedDraft = chooseLogo(pageDraft(page({ id: L })), picked);
    expect(keptLogo(pickedDraft, page({ id: L }))).toEqual(pickedDraft.logo);
    expect(keptLogo(removeLogo(pageDraft(page({ id: L }))), page({ id: L }))).toBeNull();
    expect(keptLogo(pageDraft(page({ id: L })), page({ id: M }))).toEqual({ id: M });
  });
});
