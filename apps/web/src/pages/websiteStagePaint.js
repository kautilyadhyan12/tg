// HOW THE FIRST SCREENS OF X-RAY, PAPER CUTOUTS AND PULL-BACK MOVE (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11). Each
// writes only `transform` and `opacity` on pieces that are already drawn, which a browser moves without drawing them again: the
// demo's changing masks halved a cheap phone's frames. Handed `null` each takes its own writing off again, and the styles draw the
// still picture.
import { ease } from './websiteMotion';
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
