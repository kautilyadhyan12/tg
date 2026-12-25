// A 3D WORLD DRAWN ON A CANVAS (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), with nothing but the browser's own
// graphics. The world comes from its file with its light already in it (`websiteWorldFile.js`); this hangs the photos and the business's
// name in it, gives it the business's colour, and draws one picture of it at a time, from wherever it is asked to.
import { cornersOf, CORNER, FLAT, flatsOf, folded, openWorld, placeIn, solidsOf } from './websiteWorldFile';
import { GRAINS, nameSign, softShadow, treesOutside } from './websiteWorldPictures';
import { building, PICTURE_COLOUR, PICTURE_CORNERS, SOLID_COLOUR, SOLID_CORNERS } from './websiteWorldShaders';
import { SIGNS } from './websiteWorldStills';
import { asLight, cross, sheetAt, unit, viewOf } from './websiteWorldView';

/** Lets the page breathe between two pieces of work, so that a scroll is never held up by a world being made ready. */
const breathe = () => new Promise((go) => setTimeout(go, 0));

const NOWHERE = [0, 0, 0];
/** How many numbers each of many alike has: where and how big, how it is turned, its colour, and how it leans. */
const EACH = 14;
/** What shining things mirror is kept this many points wide and high, from three places. */
const AIR = [64, 32, 3];

/** The frame round a photo: four bars, lit as the wall behind it is. `into` takes its faces. */
function frame(into, { at, n, w, h, lit, thick, deep, back }) {
  const right = unit(cross([0, 1, 0], n));
  const P = (x, y, z) => [at[0] + right[0] * x + n[0] * z, at[1] + y, at[2] + right[2] * x + n[2] * z];
  const face = (corners, way, k) => {
    const from = into.corners.length;
    for (const p of corners) into.corners.push({ p, n: way, lit: lit.map((v) => v * k) });
    into.index.push(from, from + 1, from + 2, from, from + 2, from + 3);
  };
  const left = right.map((v) => -v);
  const bar = (x0, x1, y0, y1) => {
    face([P(x0, y0, deep), P(x1, y0, deep), P(x1, y1, deep), P(x0, y1, deep)], n, 1);
    face([P(x0, y1, deep), P(x1, y1, deep), P(x1, y1, 0), P(x0, y1, 0)], [0, 1, 0], 1.5);
    face([P(x0, y0, 0), P(x1, y0, 0), P(x1, y0, deep), P(x0, y0, deep)], [0, -1, 0], 0.35);
    face([P(x1, y0, deep), P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, deep)], right, 0.7);
    face([P(x0, y0, 0), P(x0, y0, deep), P(x0, y1, deep), P(x0, y1, 0)], left, 0.7);
  };
  const [a, b] = [w / 2, h / 2];
  bar(-a - thick, a + thick, b, b + thick);
  bar(-a - thick, a + thick, -b - thick, -b);
  bar(-a - thick, -a, -b, b);
  bar(a, a + thick, -b, b);
  // One that stands by itself is seen from behind as well.
  if (back) face([P(a + thick, -b - thick, 0), P(-a - thick, -b - thick, 0), P(-a - thick, b + thick, 0), P(a + thick, b + thick, 0)], n.map((v) => -v), 0.6);
}
const WALL_FRAME = { thick: 0.028, deep: 0.03, back: false };
const BOARD_FRAME = { thick: 0.09, deep: 0.05, back: true };

/** The frames as a solid, made of the world's own material for them. */
function framesOf(head, { corners, index }) {
  const to = cornersOf(corners.length);
  corners.forEach(({ p, n, lit }, i) => {
    for (let a = 0; a < 3; a += 1) {
      to.places[i * 6 + a] = placeIn(head, p[a], a);
      to.bytes[i * CORNER + 8 + a] = Math.min(255, Math.sqrt(lit[a] / 4) * 255);
    }
    const [u, v] = folded(n);
    to.signed[i * CORNER + 6] = u * 127;
    to.signed[i * CORNER + 7] = v * 127;
    to.bytes[i * CORNER + 11] = head.marks.more.frame;
  });
  return { name: 'frames', bytes: to.bytes, index: new Uint16Array(index) };
}

/** Starts a world on `canvas`: `bytes` its file, `light` its light's picture, `colours` the page's own, the business's and what is written on
 *  it (`{ page, own, on }`), `name` the business's, `photos` a picture for each place one hangs. `sharp`: the most points drawn for each of the
 *  page's. Returns `draw(view)`, which draws one picture, `photoAt(x, y)`, which photo is under a point of the last one, `head`, what the file
 *  says of the world, and `stop`. Null where the browser has no such graphics; it throws where they fail. */
export async function startWorld(canvas, { bytes, light, colours, name = '', photos = [], sharp = 1.5 }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (gl === null) return null;
  const solidOnes = { corners: SOLID_CORNERS, colour: SOLID_COLOUR };
  const built = building(gl, [solidOnes, { ...solidOnes, as: 'FLAT' }, { ...solidOnes, as: 'MANY' }, { corners: PICTURE_CORNERS, colour: PICTURE_COLOUR }]);
  const world = await openWorld(bytes);
  const { head, body } = world;
  const { more } = head.marks;

  // ── What the graphics are given to keep.
  const keep = (data, kind = gl.ARRAY_BUFFER) => {
    gl.bindBuffer(kind, gl.createBuffer());
    gl.bufferData(kind, data, gl.STATIC_DRAW);
  };
  const takes = (at, size, type, whole, stride, from) => {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, type, whole, stride, from);
  };
  const shapeOf = (fill) => {
    const shape = gl.createVertexArray();
    gl.bindVertexArray(shape);
    fill();
    gl.bindVertexArray(null);
    return shape;
  };
  const crowd = gl.createBuffer();
  const alike = more.open?.names ?? [];
  const solids = [];
  const addSolid = ({ name: of, bytes: corners, index }) => {
    const many = alike.includes(of);
    const shape = shapeOf(() => {
      if (many) {
        gl.bindBuffer(gl.ARRAY_BUFFER, crowd);
        for (const [at, size, from] of [[4, 4, 0], [5, 4, 4], [6, 4, 8], [7, 2, 12]]) {
          takes(at, size, gl.FLOAT, false, EACH * 4, from * 4);
          gl.vertexAttribDivisor(at, 1);
        }
      }
      keep(corners);
      takes(0, 3, gl.UNSIGNED_SHORT, true, CORNER, 0);
      takes(1, 2, gl.BYTE, true, CORNER, 6);
      takes(2, 3, gl.UNSIGNED_BYTE, true, CORNER, 8);
      takes(3, 1, gl.UNSIGNED_BYTE, false, CORNER, 11);
      keep(index, gl.ELEMENT_ARRAY_BUFFER);
    });
    solids.push({ name: of, many, shape, count: index.length });
  };
  await breathe();
  for (const solid of solidsOf(world)) addSolid(solid);
  await breathe();
  const flats = flatsOf(world).map(({ grain, shine, paper, corners, index }) => ({
    grain,
    shine,
    paper,
    count: index.length,
    shape: shapeOf(() => {
      keep(new Float32Array(corners));
      [[0, 3, 0], [1, 3, 3], [2, 2, 6], [4, 2, 8], [3, 1, 10]].forEach(([at, size, from]) => takes(at, size, gl.FLOAT, false, FLAT * 4, from * 4));
      keep(new Uint16Array(index), gl.ELEMENT_ARRAY_BUFFER);
    }),
  }));

  const sharpen = gl.getExtension('EXT_texture_filter_anisotropic');
  const textureOf = (picture, { smaller = true, wrap = gl.CLAMP_TO_EDGE } = {}) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (smaller) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smaller ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (smaller && sharpen !== null) gl.texParameterf(gl.TEXTURE_2D, sharpen.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return texture;
  };
  await breathe();
  const map = textureOf(light, { smaller: false });
  const grains = new Map();
  for (const { grain } of flats) if (!grains.has(grain)) grains.set(grain, textureOf(GRAINS[grain](), { wrap: gl.REPEAT }));
  const [airWide, airHigh, places] = AIR;
  const seen = Object.values(head.probes);
  const air = new Uint8Array(airWide * airHigh * 4 * places).fill(255);
  for (let layer = 0; layer < places; layer += 1) {
    const from = new Uint8Array(body, seen[Math.min(layer, seen.length - 1)], airWide * airHigh * 3);
    for (let i = 0; i < airWide * airHigh; i += 1) for (let a = 0; a < 3; a += 1) air[(layer * airWide * airHigh + i) * 4 + a] = from[i * 3 + a];
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, airWide, airHigh, places, 0, gl.RGBA, gl.UNSIGNED_BYTE, air);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // ── What hangs in it: a flat sheet each, standing at a place and facing a way.
  await breathe();
  const sheets = [];
  const sheetShape = (corners) =>
    shapeOf(() => {
      keep(new Float32Array(corners));
      takes(0, 3, gl.FLOAT, false, 20, 0);
      takes(1, 2, gl.FLOAT, false, 20, 12);
    });
  const hang = (texture, { at, n, w, h, off, lit = [1, 1, 1], shade = 1, photo = null }) => {
    const right = unit(cross([0, 1, 0], n));
    const middle = at.map((v, i) => v + n[i] * off);
    const corners = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]].map(([a, b, s, t]) => [middle[0] + (right[0] * a * w) / 2, middle[1] + (b * h) / 2, middle[2] + (right[2] * a * w) / 2, s, t]);
    sheets.push({ shape: sheetShape(corners.flat()), texture, lit, shade, photo, corners: corners.map((c) => c.slice(0, 3)) });
  };
  const bright = more.bright ?? 1.15;
  const soft = textureOf(softShadow());
  const bars = { corners: [], index: [] };
  head.marks.photos.forEach((place, i) => {
    const picture = photos[i];
    if (picture === undefined) return;
    // Whole, at its own shape, as big as its place takes.
    const shape = (picture.naturalWidth ?? picture.width) / (picture.naturalHeight ?? picture.height);
    const w = Math.min(place.w, place.h * shape);
    const h = w / shape;
    const lit = head.marks.spots?.[`photo${String(i)}`] ?? [1, 1, 1];
    if (!place.free) hang(soft, { at: [place.at[0], place.at[1] - 0.05, place.at[2]], n: place.n, w: (w + 0.06) * 1.88, h: (h + 0.06) * 1.88, off: 0.006, lit: NOWHERE, shade: 0.5 });
    hang(textureOf(picture), { at: place.at, n: place.n, w, h, off: 0.017, lit: lit.map((v) => Math.min(1.1, 0.5 + 0.42 * v * bright)), photo: i });
    frame(bars, { at: place.at, n: place.n, w, h, lit, ...(place.free ? BOARD_FRAME : WALL_FRAME) });
  });
  if (bars.index.length > 0) addSolid(framesOf(head, bars));
  if (name !== '') {
    for (const sign of head.marks.names) {
      const said = nameSign(name, { ...(SIGNS[sign.say] ?? { fill: colours.on }), w: sign.w, h: sign.h });
      hang(textureOf(said.picture), { at: sign.at, n: sign.n, w: said.w, h: said.h, off: 0.01, lit: sign.say === 'light' ? [1, 1, 1] : [0.96, 0.95, 0.93] });
    }
  }
  let trees = null;
  if (more.trees !== undefined) {
    const { x, y, z } = more.trees;
    trees = { texture: textureOf(treesOutside(), { wrap: gl.MIRRORED_REPEAT }), shape: sheetShape([x, y[0], z[0], 0, 1, x, y[0], z[1], 2, 1, x, y[1], z[1], 2, 0, x, y[1], z[0], 0, 0]) };
  }
  const ground = sheetShape([-0.5, 0, 0.5, 0, 1, 0.5, 0, 0.5, 1, 1, 0.5, 0, -0.5, 1, 0, -0.5, 0, -0.5, 0, 0]);

  // ── What the programs are told once.
  await breathe();
  const [solid, flat, many, picture] = built();
  const own = asLight(colours.own);
  for (const { program, told } of [solid, flat, many]) {
    gl.useProgram(program);
    gl.uniform4fv(told.uCol, head.mats.flatMap((m) => m.slice(0, 4)));
    gl.uniform4fv(told.uProp, head.mats.flatMap((m) => [m[4], m[5], m[6], 0]));
    gl.uniform3fv(told.uOwn, own);
  }
  for (const { program, told } of [solid, many]) {
    gl.useProgram(program);
    gl.uniform4f(told.uBox, ...head.lo, head.big);
    gl.uniform1i(told.uAir, 1);
    gl.uniform4f(told.uAirAt, ...(more.air ?? [-0.05, -10.5]), 0, 0);
  }
  if (more.open !== undefined) {
    gl.useProgram(many.program);
    gl.uniform3fv(many.told.uSky, more.open.sky);
    gl.uniform3fv(many.told.uGround, more.open.ground);
    gl.uniform3fv(many.told.uSun, more.open.sun.rgb);
    gl.uniform3fv(many.told.uSunAt, unit(more.open.sun.dir));
  }
  gl.useProgram(flat.program);
  gl.uniform1i(flat.told.uMap, 0);
  gl.uniform1i(flat.told.uGrain, 2);
  gl.useProgram(picture.program);
  gl.uniform1i(picture.told.uPic, 0);
  const page = [1, 3, 5].map((i) => parseInt(colours.page.trim().slice(i, i + 2), 16) / 255);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(...page, 1);

  // ── One picture of it. `up` is -1 for the world upside down under its own shining floor.
  const drawSolids = (up, moves, hide) => {
    const { program, told } = solid;
    gl.useProgram(program);
    gl.uniform1f(told.uUp, up);
    for (const one of solids) {
      if (one.many || hide.includes(one.name)) continue;
      gl.bindVertexArray(one.shape);
      for (const { by = NOWHERE, turn = 0, over = 0, roll = 0, size = 1 } of [moves[one.name] ?? {}].flat()) {
        gl.uniform4f(told.uMove, ...by, size);
        gl.uniform2f(told.uRoll, Math.sin(roll), Math.cos(roll));
        gl.uniform4f(told.uTurn, Math.sin(turn), Math.cos(turn), Math.sin(over), Math.cos(over));
        gl.drawElements(gl.TRIANGLES, one.count, gl.UNSIGNED_SHORT, 0);
      }
    }
  };
  const tints = new Map([['own', own]]);
  const tintOf = (hex) => {
    if (!tints.has(hex)) tints.set(hex, asLight(hex));
    return tints.get(hex);
  };
  /** Many of one shape in one go: people's limbs, and what they hold. */
  const drawCrowd = (moves) => {
    gl.useProgram(many.program);
    gl.uniform1f(many.told.uUp, 1);
    for (const one of solids) {
      const list = one.many ? (moves[one.name] ?? []) : [];
      if (list.length === 0) continue;
      const all = new Float32Array(list.length * EACH);
      list.forEach(({ by, turn = 0, over = 0, roll = 0, size = 1, tint }, i) => {
        all.set([...by, size, Math.sin(turn), Math.cos(turn), Math.sin(over), Math.cos(over)], i * EACH);
        if (tint !== undefined) all.set([...tintOf(tint), 1], i * EACH + 8);
        all.set([Math.sin(roll), Math.cos(roll)], i * EACH + 12);
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, crowd);
      gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(one.shape);
      gl.drawElementsInstanced(gl.TRIANGLES, one.count, gl.UNSIGNED_SHORT, 0, list.length);
    }
  };
  const inOpen = (head.marks.spots?.open ?? [1, 1, 1]).slice(0, 3);
  const drawFlats = (up, which) => {
    const { program, told } = flat;
    gl.useProgram(program);
    gl.uniform1f(told.uUp, up);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.activeTexture(gl.TEXTURE2);
    for (const one of flats.filter(which)) {
      gl.bindTexture(gl.TEXTURE_2D, grains.get(one.grain));
      gl.uniform1f(told.uShine, up > 0 ? one.shine : 0);
      gl.uniform4f(told.uPaper, ...inOpen, one.paper ? 1 : 0);
      gl.bindVertexArray(one.shape);
      gl.drawElements(gl.TRIANGLES, one.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
  };
  const drawPictures = (up, view, under, hide) => {
    const { program, told } = picture;
    gl.useProgram(program);
    gl.uniformMatrix4fv(told.uView, false, view);
    gl.uniform1f(told.uUp, up);
    gl.uniform4f(told.uSpan, 0, 0, 0, 1);
    const one = (texture, shape, lit) => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform4f(told.uLit, ...lit);
      gl.bindVertexArray(shape);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
    };
    if (trees !== null && !hide.includes('trees')) {
      gl.disable(gl.CULL_FACE);
      one(trees.texture, trees.shape, [1, 1, 1, 1]);
      gl.enable(gl.CULL_FACE);
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    for (const { x, y = 0.04, z, wide, long, turn = 0, much = 0.5 } of under) {
      gl.uniform4f(told.uSpot, x, y, z, 0);
      gl.uniform4f(told.uSpan, wide * 1.88, long * 1.88, Math.sin(turn), Math.cos(turn));
      one(soft, ground, [0, 0, 0, much]);
    }
    gl.uniform4f(told.uSpan, 0, 0, 0, 1);
    for (const s of sheets) one(s.texture, s.shape, [...s.lit, s.shade]);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  };

  const fit = () => {
    const scale = Math.min(sharp, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(canvas.clientWidth * scale), Math.round(canvas.clientHeight * scale)];
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, canvas.width, canvas.height);
    return canvas.clientWidth / Math.max(1, canvas.clientHeight);
  };
  const shines = flats.some((one) => one.shine > 0);
  let last = null;
  return {
    head,
    /** `eye`, `look`, `tall`, `across`, `down`, `near`: where it is seen from (`viewOf`). `moves[name]`: how a solid of that name stands
     *  (`{ by, turn, over, roll, size }`), or a list for one that stands in many places. `hide`: the solids left out. `under`: soft shadows on
     *  the ground. `far`: `[from, to, how much]`, where it fades into the page. */
    draw({ moves = {}, hide = [], under = [], far = null, ...from }) {
      const view = viewOf({ ...from, aspect: fit() });
      last = view;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const { program, told } of [solid, flat, many]) {
        gl.useProgram(program);
        gl.uniformMatrix4fv(told.uView, false, view);
        gl.uniform3fv(told.uEye, from.eye);
        gl.uniform1f(told.uBright, bright);
        gl.uniform4f(told.uFar, far?.[0] ?? 0, far?.[1] ?? 1, 0, far?.[2] ?? 0);
        gl.uniform3fv(told.uFarCol, page);
      }
      if (shines) {
        // The room upside down under its own floor, then the floor laid over it, a little of it seen through.
        gl.frontFace(gl.CW);
        drawFlats(-1, (one) => one.shine === 0);
        drawSolids(-1, moves, hide);
        drawPictures(-1, view, [], hide);
        gl.frontFace(gl.CCW);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND);
        drawFlats(1, (one) => one.shine > 0);
        gl.disable(gl.BLEND);
      }
      drawFlats(1, (one) => one.shine === 0);
      drawSolids(1, moves, hide);
      drawCrowd(moves);
      drawPictures(1, view, under, hide);
      gl.bindVertexArray(null);
    },
    /** Which photo, by its place, is under a point of the picture, 0 to 1 across and down it; null for none. */
    photoAt: (x, y) => (last === null ? null : (sheetAt(last, sheets.filter((s) => s.photo !== null), x, y)?.photo ?? null)),
    stop: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
