// What a moving design must reach to be let onto a business's website (ROADMAP Stage 2 item 29, Q14-b), read by the tool that
// measures it (`website-speed.mjs`) and by the test GitHub runs (`src/pages/websiteSpeed.test.js`).

/** `fps`: the frames a second at least; `late`: the share of frames slower than 34 ms at most, in a hundred; `kb`: the
 *  design's drawings and lettering at most, for one visit. */
export const SPEED_LIMITS = {
  phone: { name: 'an ordinary phone', fps: 45, late: 10, kb: 450 },
  weak: { name: 'a weak phone', fps: 45, late: 10, kb: 450 },
  computer: { name: 'a computer', fps: 50, late: 5, kb: 900 },
  real: { name: 'a real phone', fps: 45, late: 10, kb: 450 },
};

/** How far from its foot a page may be left and still count as scrolled through: a page that never moved is always smooth. */
const FOOT_PX = 100;

/** Whether what was measured passes. On a weak phone a design that turned itself into its still picture does too: that is what
 *  the visitor should get there. */
export function passes(where, got) {
  const { fps, late, kb } = SPEED_LIMITS[where];
  if (!(got.kb > 0 && got.kb <= kb) || got.began !== 'on' || !(Math.abs(got.foot) <= FOOT_PX)) return false;
  return (where === 'weak' && got.still) || (!got.still && got.fps >= fps && got.late <= late);
}
