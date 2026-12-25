// A 3D WORLD ON THE PAGE (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): one world for the whole page, drawn on one
// canvas that goes to whichever of its boxes is in sight (the first screen, the band, the last picture). Each box keeps its still picture
// under it. It draws only while something moves.
import { HALF } from './websiteWorldDesk';
import { startWorld } from './websiteWorldDraw';
import { pictureOf, SIGN_FONT } from './websiteWorldPictures';
import { clamp } from './websiteWorldView';

/** A photo is no bigger than this on a wall, in points. */
const PHOTO_PX = 768;
async function pictureFrom(src) {
  const img = new Image();
  // The console draws the website from the api's address: the graphics may read a picture from there only when it is asked for like this,
  // and the api gives a business's own photos there only to whoever is signed in.
  img.crossOrigin = 'use-credentials';
  img.src = src;
  await img.decode();
  return img;
}
/** A photo as it hangs: whole, and no bigger than is seen of it. */
async function hung({ src, instead }) {
  const img = await pictureFrom(src).catch(() => pictureFrom(instead));
  const k = Math.min(1, PHOTO_PX / Math.max(img.naturalWidth, img.naturalHeight));
  if (k === 1) return img;
  return pictureOf(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)), (pen, w, h) => pen.drawImage(img, 0, 0, w, h));
}
async function bytesFrom(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`the world did not come: ${String(res.status)}`);
  return res.arrayBuffer();
}

/** How much of a box can be seen, in points down the window. */
const inSight = (el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return Math.min(bottom, window.innerHeight) - Math.max(top, 0);
};

/** Fetches a world and runs it on the boxes of `desk`. `files`: `{ world, light }`; `photos`: `{ src, instead }` for each place one hangs;
 *  `makes(head)`: the style's own part, `{ first, band, close, step?, wake? }`; `isWide(width)`: whether a first screen that wide has its words
 *  beside it. `ready()`: it is drawn; `frame(ms)`: how long a frame took; `failed()`: it cannot be drawn here. Returns `stop`. */
export function runWorld(desk, { files, photos, name, colours, makes, isWide, ready, frame, failed }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pg-world-live pg-world-comes';
  let world = null;
  let style = null;
  let going = true;
  let where = null;
  let turn = 0;
  let last = 0;
  /** What is drawn, which glides after what the page last said. */
  const shown = { first: 0, band: HALF, close: HALF, head: [0, 0] };
  /** The first screen glides by itself; the world only catches up with it once, from the still picture the page came with. */
  let caught = false;

  const viewNow = () => {
    const box = desk.boxes.get('first');
    const wide = isWide((box ?? canvas).clientWidth);
    if (where === 'first') return style.first({ p: shown.first, stops: desk.stops, wide, head: shown.head });
    return style[where]({ sp: shown[where], wide });
  };
  /** Takes the canvas to the box that is most in sight. One it leaves while that can still be seen keeps the last picture of it. */
  const go = () => {
    let best = null;
    let most = 0;
    for (const [of, el] of desk.boxes) {
      const seen = inSight(el);
      if (seen > most) [best, most] = [of, seen];
    }
    if (best === null) return false;
    const box = desk.boxes.get(best);
    if (canvas.parentElement === box) return true;
    const left = canvas.parentElement;
    if (left !== null && left.isConnected && inSight(left) > 0) {
      world.draw(viewNow());
      const kept = pictureOf(canvas.width, canvas.height, (pen) => pen.drawImage(canvas, 0, 0));
      kept.className = 'pg-world-live';
      left.append(kept);
    } else if (left !== null) delete left.dataset.live;
    if (left !== null) canvas.classList.remove('pg-world-comes');
    where = best;
    if (box.dataset.live === undefined && best !== 'first') shown[best] = desk.at[best];
    box.replaceChildren(canvas);
    box.dataset.live = '';
    return true;
  };

  const tick = (now) => {
    turn = 0;
    if (!going || !go()) {
      last = 0;
      return;
    }
    const ms = last === 0 ? 16.7 : now - last;
    const dt = clamp(ms / 1000, 0.001, 0.05);
    const near = 1 - Math.exp(-dt * 8);
    let moves = false;
    if (where === 'first') {
      const gap = desk.at.first - shown.first;
      if (caught || Math.abs(gap) < 0.002) {
        caught = true;
        shown.first = desk.at.first;
        // On to the next frame for as long as the page scrolls, so that each is timed: a phone too slow for the place is told by them.
        moves = gap !== 0;
      } else {
        shown.first += gap * near;
        moves = true;
      }
      const turned = 1 - Math.exp(-dt * 5);
      shown.head = shown.head.map((v, i) => v + (desk.head[i] - v) * turned);
      moves ||= shown.head.some((v, i) => Math.abs(v - desk.head[i]) > 0.001);
      moves = style.step?.(dt, desk.hand) === true || moves;
    } else {
      const gap = desk.at[where] - shown[where];
      shown[where] += gap * near;
      moves = Math.abs(gap) > 0.0001;
      moves = style.step?.(dt, desk.hand) === true || moves;
    }
    world.draw(viewNow());
    told?.();
    if (last !== 0) frame(ms);
    last = moves ? now : 0;
    if (moves) want();
  };
  let told = null;
  const want = () => {
    if (turn === 0 && going && world !== null) turn = requestAnimationFrame(tick);
  };
  const stop = () => {
    going = false;
    cancelAnimationFrame(turn);
    canvas.removeEventListener('webglcontextlost', lost);
    for (const box of desk.boxes.values()) {
      box.replaceChildren();
      delete box.dataset.live;
    }
    desk.run = null;
    world?.stop();
  };
  const fail = () => {
    if (!going) return;
    stop();
    failed();
  };
  /** The phone took its graphics back. */
  const lost = (e) => {
    e.preventDefault();
    fail();
  };

  desk.run = {
    /** Called at every scroll, press and move of the mouse. */
    wake() {
      style?.wake?.();
      want();
    },
    style: () => style,
    /** Which photo is under a point of the window, by the place it hangs; null for none. */
    photoAt(x, y) {
      if (world === null || where !== 'first') return null;
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const [across, down] = [(x - left) / width, (y - top) / height];
      return across < 0 || across > 1 || down < 0 || down > 1 ? null : world.photoAt(across, down);
    },
    /** `tell` is called after every picture, for whoever says words beside it; null for nobody. */
    onDrawn(tell) {
      told = tell;
    },
  };
  const begin = async () => {
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot open a world');
    const [bytes, light, ...hangs] = await Promise.all([bytesFrom(files.world), pictureFrom(files.light), ...photos.map(hung), document.fonts?.load(SIGN_FONT).catch(() => {})]);
    if (!going) return;
    hangs.pop();
    canvas.addEventListener('webglcontextlost', lost);
    const made = await startWorld(canvas, { bytes, light, photos: hangs, name, colours });
    if (made === null) throw new Error('this browser has no such graphics');
    if (!going) {
      made.stop();
      return;
    }
    world = made;
    style = makes(made.head);
    // Off the page it has no size: it takes its box first, then its first picture.
    if (go()) world.draw(viewNow());
    ready();
    want();
  };
  begin().catch(fail);
  return stop;
}
