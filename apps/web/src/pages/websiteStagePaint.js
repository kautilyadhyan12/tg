// HOW THE PICTURES OF X-RAY, PAPER CUTOUTS, PULL-BACK, FLYOVER AND 3D GALLERY MOVE (ROADMAP Stage 2 item 29, Q13-b and Q13-c; spec Part 3 §16.11). Each
// writes only `transform` and `opacity` on pieces that are already drawn, which a browser moves without drawing them again: the
// demo's changing masks halved a cheap phone's frames. Handed `null` each takes its own writing off again, and the styles draw the
// still picture.
import { ease } from './websiteMotion';
import { APART, inMiddle, litAt, turnedBy } from './websiteRing';
import { stopsAt } from './websiteStops';

/** What each piece was last told, so that one that stands still is not told again: every telling is work for the phone. */
const told = new WeakMap();
const NOTHING = { transform: '', opacity: '', visibility: '' };
function put(el, now = {}) {
  const before = told.get(el) ?? NOTHING;
  const next = { ...NOTHING, ...now };
  for (const name of Object.keys(NOTHING)) if (next[name] !== before[name]) el.style[name] = next[name];
  told.set(el, next);
}

/** The words: the business's name and its buttons first, then its stops, one at a time. What cannot be seen cannot be pressed. */
export function paintWords(pin, p) {
  const opening = pin.querySelector('.pg-opening');
  const stops = [...pin.querySelectorAll('.pg-stop')];
  const seen = stopsAt(p, stops.length);
  put(opening, { opacity: seen.opening === 1 ? '' : seen.opening.toFixed(3) });
  const pressed = seen.opening > 0.5 ? '' : 'none';
  if (opening.style.pointerEvents !== pressed) opening.style.pointerEvents = pressed;
  stops.forEach((el, j) => {
    const o = seen.stops[j];
    put(el, o === 0 ? {} : { opacity: o.toFixed(3), visibility: 'visible', transform: `translateY(${((1 - o) * 22).toFixed(1)}px)` });
  });
  const hint = pin.querySelector('.pg-scroll-hint');
  if (hint !== null) put(hint, { opacity: p > 0.02 ? '0' : '' });
}

/** The words while a visitor drives through the picture by hand: only those of the stop they are by, `near`, null for none. */
export function paintNear(pin, near) {
  const opening = pin.querySelector('.pg-opening');
  put(opening, { opacity: '0', visibility: 'hidden' });
  opening.style.pointerEvents = 'none';
  pin.querySelectorAll('.pg-stop').forEach((el, j) => put(el, j === near ? { opacity: '1', visibility: 'visible' } : {}));
}

/** Pull-back, `k` of the way from the first picture to the last: each is half the size it was by the time the next, which shows
 *  twice as much, has taken its place. */
export function paintSteps(box, k) {
  const steps = [...box.querySelectorAll('.pg-step')];
  for (const el of steps) {
    if (k === null) {
      put(el);
      continue;
    }
    const i = Number(el.dataset.step);
    const past = ease(k) * (steps.length - 1) - i;
    const o = i === steps.length - 1 ? 1 : 1 - ease((past - 0.05) / 0.85);
    // Whole behind one that covers it, or gone: not drawn at all.
    put(el, { transform: `scale(${(2 ** -past).toFixed(4)})`, opacity: o.toFixed(3), visibility: o === 0 || past < -1 ? 'hidden' : 'visible' });
  }
}

/** Whether a first screen this wide has its words beside its picture, not under it: `websiteStage.css` asks the same. A tablet held
 *  upright has them under it, a window as wide that is wider than it is tall beside. */
export const besidePicture = (width) => width >= 760 && (window.innerWidth >= 900 || window.innerWidth > window.innerHeight);
/** The window of a phone, or of a tablet held upright, for a picture's `media`: the same question. */
export const UPRIGHT = '(max-width: 759.98px), (max-width: 899.98px) and (orientation: portrait)';

/** Where X-ray's line starts and how far it goes, in hundredths of its picture: the styles say the same for the still page
 *  (`--x0`, `--x1`). On a computer the first screen's starts beside the words. */
export const SCANS = { phone: [8, 84], wide: [42, 52], band: [4, 92], close: [-15, 130] };
/** How wide the window onto the plan is, and how much of it is behind the line. */
const WINDOW = { wide: 46, behind: 45 };

/** X-ray, its line `k` of the way across. The plan is seen through a window that goes with the line, and is moved back in it by as
 *  much, so the plan itself stands still. Each is told in hundredths of its own width: nothing has to be measured for it. */
function paintLine(box, k, [x0, x1]) {
  const x = k === null ? null : x0 + x1 * k;
  const go = (name, share) => {
    const el = box.querySelector(name);
    if (el !== null) put(el, x === null ? {} : { transform: `translateX(${share.toFixed(3)}%)` });
  };
  go('.pg-scan-window', ((x - WINDOW.behind) / WINDOW.wide) * 100);
  go('.pg-scan-plan', WINDOW.behind - x);
  go('.pg-scan-line', x);
}
export const paintScan = (box, p) => paintLine(box, p, besidePicture(box.clientWidth) ? SCANS.wide : SCANS.phone);
export const paintScanBand = (band, sp) => paintLine(band, sp, SCANS.band);
export const paintScanClose = (pic, sp) => paintLine(pic, sp, SCANS.close);

/** Where each of Paper cutouts' drawings lies on the board: left, top and width in hundredths of it, and how far it is turned. */
export const BOARD = [
  [4, 6, 50, -4],
  [46, 10, 46, 3.5],
  [8, 40, 44, 2.5],
  [48, 44, 44, -3],
  [22, 22, 48, -1.5],
  [26, 52, 46, 2.5],
];
/** How many of them the page arrives with; the others drop onto the board one after another. */
export const LAID = 2;

/** The board, `p` of the way through the first screen. */
export function paintBoard(box, p) {
  const drop = (p ?? 0) * (BOARD.length - LAID);
  box.querySelectorAll('.pg-laid').forEach((el, j) => {
    if (p === null || j < LAID) return put(el);
    const k = ease((drop - (j - LAID + 1) + 0.8) / 0.6);
    const turn = BOARD[j][3] + (1 - k) * (j % 2 === 1 ? 16 : -16);
    return put(el, { opacity: k > 0.01 ? '1' : '0', transform: `translate(${((1 - k) * 30).toFixed(1)}%, ${((1 - k) * -80).toFixed(1)}%) rotate(${turn.toFixed(2)}deg) scale(${(1.2 - 0.2 * k).toFixed(3)})` });
  });
  // The things cut out of paper go by faster the nearer they are, in two flocks: six told one by one cost a phone a frame in five.
  for (const el of box.querySelectorAll('.pg-flock')) put(el, p === null ? {} : { transform: `translateY(${(-7 * p * Number(el.dataset.depth)).toFixed(1)}px)` });
}

/** Paper cutouts' band, `sp` of the way past: the drawings go along it and are laid down one after another. */
export function paintTaped(band, sp) {
  const track = band.querySelector('.pg-track');
  put(track, sp === null ? {} : { transform: `translateX(calc(10cqw - ${sp.toFixed(4)} * (100% - 80cqw)))` });
  band.querySelectorAll('.pg-taped').forEach((el, k) => {
    if (sp === null) return put(el);
    const down = Math.min(1, Math.max(0, sp * 7 - k * 0.75));
    return put(el, { opacity: Math.min(1, down * 3).toFixed(3), transform: `translateY(${((1 - down) * -50).toFixed(1)}%) rotate(${((1 - down) * (k % 2 === 1 ? 12 : -12)).toFixed(2)}deg)` });
  });
  for (const el of band.querySelectorAll('.pg-flock')) put(el, sp === null ? {} : { transform: `translateY(${((sp - 0.5) * -6 * Number(el.dataset.depth)).toFixed(1)}px)` });
}

/** How close Flyover's view comes (`big`: how many times the whole place) and where in its box the place is looked at, in hundredths of it: the
 *  styles say the same (`websiteFlyover.css`). */
export const FLIGHT = { phone: { big: 2.1, across: 50, down: 52 }, wide: { big: 1.9, across: 68, down: 48 } };
/** What of the place is looked at from stop `j` of `n`, across it and down it, 0 to 1: from the door, low on the left, to the far end, higher on
 *  the right; before the first stop, all of it. */
export function lookedAt(j, n) {
  if (j === 0) return [0.5, 0.5];
  const far = n === 1 ? 0.5 : (j - 1) / (n - 1);
  return [0.2 + 0.62 * far, 0.6 - 0.16 * far];
}
/** How much the view rises between two stops. */
const RISE = 0.14;
/** The place, so that `x, y` of it is at `across` and `down` its box, `size` of its whole size. */
const placed = (x, y, size, across, down) => ({ transform: `translate(calc(${String(across)}cqw - ${(x * size * 100).toFixed(2)}%), calc(${String(down)}cqh - ${(y * size * 100).toFixed(2)}%)) scale(${size.toFixed(4)})` });

/** Flyover, `p` of the way over the place, past `n` stops. */
export function paintFlight(box, p, n) {
  const place = box.querySelector('.pg-place');
  if (p === null) return put(place);
  const { big, across, down } = besidePicture(box.clientWidth) ? FLIGHT.wide : FLIGHT.phone;
  const at = p * n;
  const i = Math.min(n - 1, Math.floor(at));
  const k = ease(at - i);
  const [[x0, y0], [x1, y1]] = [lookedAt(i, n), lookedAt(i + 1, n)];
  const size = i === 0 ? (1 + (big - 1) * k) / big : 1 - RISE * Math.sin(Math.PI * k);
  return put(place, placed(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, size, across, down));
}
/** The same view on its way past, `sp`, close all the time: `from` one part of the place `to` another. */
const flown = (box, sp, [from, to]) => {
  const place = box.querySelector('.pg-place');
  if (place !== null) put(place, sp === null ? {} : placed(from[0] + (to[0] - from[0]) * sp, from[1] + (to[1] - from[1]) * sp, 1, 50, 50));
};
export const paintFlightBand = (band, sp) => flown(band, sp, [[0.14, 0.62], [0.86, 0.38]]);
export const paintFlightClose = (pic, sp) => flown(pic, sp, [[0.24, 0.58], [0.76, 0.42]]);

/** 3D gallery's ring, `p` of the way past `n` stops and turned `spin` further by hand, in degrees. */
export function paintRing(box, p, n, spin) {
  const ring = box.querySelector('.pg-ring');
  const angle = spin - (p === null ? 0 : turnedBy(p, n));
  const still = p === null && spin === 0;
  put(ring, still ? {} : { transform: `translateZ(calc(var(--far) * -1)) rotateX(-13deg) rotateY(${angle.toFixed(2)}deg)` });
  [...ring.children].forEach((card, i) => {
    const pic = card.querySelector('.pg-fill');
    if (pic !== null) put(pic, still ? {} : { opacity: litAt(i * APART + angle).toFixed(2) });
  });
}
/** Its curved wall, on its way past. */
export const paintWall = (band, sp) => put(band.querySelector('.pg-wall'), sp === null ? {} : { transform: `perspective(calc(var(--far) * 1.4)) translateZ(var(--far)) rotateY(calc(${inMiddle(sp).toFixed(3)} * var(--step)))` });
/** Its last picture, which hangs beside the words. */
export const paintHung = (pic, sp) => put(pic.querySelector('.pg-hung'), sp === null ? {} : { transform: `perspective(1000px) rotateY(${((sp - 0.5) * -34).toFixed(2)}deg)` });
