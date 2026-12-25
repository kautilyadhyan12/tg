// The page `stills.mjs` draws the still pictures on: the website's own code for the two 3D places, told to stand still.
import { PAGE_LOOKS } from '../../src/pages/gymPageLooks.js';
import { showroom } from '../../src/pages/websiteWalk.js';
import { townOf } from '../../src/pages/websiteTown.js';
import { SHOTS } from '../../src/pages/websiteWorldStills.js';
import { startWorld } from '../../src/pages/websiteWorldDraw.js';

const pictureFrom = async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};
/** Each picture is drawn this many times as wide and high, and made small after: finer edges. */
const FINER = 2;

/** The world drawn with the business's parts in `own`, its signs empty, each shot as its points: `{ first-phone: ImageData, ... }`. */
async function drawn({ style, world, light, photos }, own) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0';
  document.body.replaceChildren(canvas);
  const bytes = await (await fetch(world)).arrayBuffer();
  const place = await startWorld(canvas, { bytes, light: await pictureFrom(light), photos: await Promise.all(photos.map(pictureFrom)), colours: { page: PAGE_LOOKS[style].bg, own, on: '#ffffff' }, sharp: 1 });
  const seen = style === 'drive' ? townOf(place.head) : showroom;
  const shots = {};
  for (const [of, sizes] of Object.entries(SHOTS)) {
    for (const [screen, [w, h]] of Object.entries(sizes)) {
      canvas.style.width = `${w * FINER}px`;
      canvas.style.height = `${h * FINER}px`;
      const wide = screen === 'wide';
      place.draw(of === 'first' ? seen.first({ p: 0, stops: ['visit'], wide }) : seen[of]({ sp: 0.5, wide }));
      const small = document.createElement('canvas');
      [small.width, small.height] = [w, h];
      const pen = small.getContext('2d', { willReadFrequently: true });
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(canvas, 0, 0, w, h);
      shots[`${of}-${screen}`] = { small, points: pen.getImageData(0, 0, w, h) };
    }
  }
  place.stop();
  return shots;
}

/** How much of each point is the business's colour: what is lost when that colour goes from white to black. In eight steps, which pack small. */
function ownPart(white, black) {
  const { width, height } = white.points;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const pen = canvas.getContext('2d');
  const out = pen.createImageData(width, height);
  const [a, b] = [white.points.data, black.points.data];
  for (let i = 0; i < a.length; i += 4) {
    const part = 1 - (b[i] + b[i + 1] + b[i + 2]) / Math.max(1, a[i] + a[i + 1] + a[i + 2]);
    out.data.set([255, 255, 255, part < 0.06 ? 0 : Math.min(255, Math.ceil(part * 8) * 32)], i);
  }
  pen.putImageData(out, 0, 0);
  return canvas.toDataURL('image/png');
}

window.stills = async (what) => {
  const white = await drawn(what, '#ffffff');
  const black = await drawn(what, '#000000');
  return Object.fromEntries(Object.keys(white).flatMap((key) => [[key, white[key].small.toDataURL('image/png')], [key.replace('-', '-own-'), ownPart(white[key], black[key])]]));
};
document.title = 'ready';
