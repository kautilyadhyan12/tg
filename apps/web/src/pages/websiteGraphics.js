// DOTS DRAWN BY THE PHONE'S OWN GRAPHICS (ROADMAP Stage 2 item 29, Q13-b and Q13-c; spec Part 3 §16.11): what Liquid (`websiteFlow.js`)
// and Dots (`websiteField.js`) share. Each says what a dot is and where it goes; this draws them while they are in sight, and leaves
// the still picture where a phone has no graphics to give.

/** Where a grid of dots lies in a box `W` by `H`: a dot's place, `cell`, and the grid's left and top. */
export function gridAt({ w, foot, across, down, byWidth, byHeight }, W, H) {
  const cell = Math.min(W * byWidth, H * byHeight);
  return { cell, left: across * W - (w / 2) * cell, top: down * H - foot * cell };
}

/** A colour of the page's, `#rrggbb`, as the graphics take it. */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.trim().slice(i, i + 2), 16) / 255);

function programOf(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** A grid's picture, read back a point a dot; null where it cannot be. */
async function pointsOf(src, { w, h }) {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
}

/** A browser paints a canvas whose graphics are gone white, over the still picture. */
const hide = (canvas) => {
  canvas.style.visibility = 'hidden';
};

/** While nobody scrolls or points, the dots are drawn again this often, in milliseconds: they move slowly, and a phone's battery
 *  has no more to give for it. */
const REST_MS = 30;

/** Draws dots on `canvas`, all over its box, while it is in sight. `pick(width)` names the grid for a box that wide and where its
 *  picture is, `[name, src]`. The design gives:
 *  - `vertex` and `fragment`, its two programs, and `numbers`, the names of what they are told;
 *  - `parts`, what is known of each dot, `[name, how many numbers]`;
 *  - `grids`, its grids by name;
 *  - `lay({ grid, points, W, H, scale, tell, colour })`, every dot of a box of a new size, in one list; it tells the programs what stays;
 *  - `frame({ tell, since, passed, scale })`, before each drawing: what has changed. True while more is moving than the slow drift.
 *  `tell[name](...)` tells the programs a number, two or three. `box.dataset.flows` is `yes` once it is drawn: the still picture gives
 *  way. Returns `wake`, to draw at once, and `stop`; null where there are no graphics. */
export function runDots(box, canvas, pick, { vertex, fragment, numbers, parts, grids, lay, frame }) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  const program = gl ? programOf(gl, vertex, fragment) : null;
  if (program === null) {
    hide(canvas);
    return null;
  }
  gl.useProgram(program);
  const tell = Object.fromEntries(
    numbers.map((name) => {
      const place = gl.getUniformLocation(program, name);
      return [name, (...all) => gl[`uniform${String(all.length)}f`](place, ...all)];
    }),
  );
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const each = parts.reduce((sum, [, n]) => sum + n, 0);
  let from = 0;
  for (const [name, n] of parts) {
    const where = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(where);
    gl.vertexAttribPointer(where, n, gl.FLOAT, false, each * 4, from * 4);
    from += n;
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let count = 0;
  let scale = 1;
  let turn = 0;
  let going = true;
  let seen = false;
  let began = null;
  let drawnAt = 0;
  let changed = true;
  let sized = '';

  const draw = (now) => {
    turn = 0;
    if (!going || !seen || count === 0) return;
    turn = requestAnimationFrame(draw);
    if (!changed && now - drawnAt < REST_MS) return;
    began ??= now;
    const passed = drawnAt === 0 ? 16.7 : now - drawnAt;
    drawnAt = now;
    changed = frame({ tell, since: (now - began) / 1000, passed, scale }) === true;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, count);
    box.dataset.flows = 'yes';
  };
  const start = () => {
    if (turn === 0 && going) turn = requestAnimationFrame(draw);
  };
  const wake = () => {
    changed = true;
    start();
  };

  const fit = async () => {
    const [W, H] = [box.clientWidth, box.clientHeight];
    if (W === 0 || H === 0) return;
    const [name, src] = pick(W);
    const size = `${name} ${W} ${H}`;
    if (size === sized) return;
    sized = size;
    const grid = grids[name];
    const points = await pointsOf(src, grid);
    if (!going || sized !== size || points === null) return;
    scale = Math.min(2, window.devicePixelRatio || 1);
    [canvas.width, canvas.height] = [Math.round(W * scale), Math.round(H * scale)];
    gl.viewport(0, 0, canvas.width, canvas.height);
    const said = getComputedStyle(box);
    const dots = lay({ name, grid, points, W: canvas.width, H: canvas.height, scale, tell, colour: (variable) => rgb(said.getPropertyValue(variable)) });
    count = dots.length / each;
    gl.bufferData(gl.ARRAY_BUFFER, dots, gl.STATIC_DRAW);
    wake();
  };

  const sight = new IntersectionObserver(([one]) => {
    seen = one.isIntersecting;
    if (seen) start();
  });
  sight.observe(box);
  const shape = new ResizeObserver(() => void fit());
  shape.observe(box);
  const stop = () => {
    going = false;
    cancelAnimationFrame(turn);
    sight.disconnect();
    shape.disconnect();
    delete box.dataset.flows;
  };
  // The phone took its graphics back: the still picture is there.
  const lost = () => {
    stop();
    hide(canvas);
  };
  canvas.addEventListener('webglcontextlost', lost, { once: true });
  return {
    wake,
    stop() {
      stop();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
