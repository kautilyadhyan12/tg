// THE PROGRAMS A 3D WORLD IS DRAWN WITH (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11). The light was worked out
// beforehand and is in the world's file, so a phone only looks it up: solids carry it on their corners, flat surfaces in a picture. `FLAT`
// draws the flat surfaces; `MANY` draws one shape many times over, for what moves and has no light of its own: people and what they hold.

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DArray;`;

/** As many different materials as a world may have. */
export const MATERIALS = 80;

export const SOLID_CORNERS = `${HEAD}
#ifdef FLAT
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
layout(location = 2) in vec2 aLit;
layout(location = 4) in vec2 aGrain;
out vec2 vLit;
out vec2 vGrain;
#else
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aNor;
layout(location = 2) in vec3 aLight;
out vec3 vLight;
uniform vec4 uBox;
#ifdef MANY
layout(location = 4) in vec4 iMove;
layout(location = 5) in vec4 iTurn;
layout(location = 6) in vec4 iTint;
layout(location = 7) in vec2 iRoll;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uSun;
uniform vec3 uSunAt;
#define uMove iMove
#define uTurn iTurn
#define uRoll iRoll
const vec3 uTurnAt = vec3(0.0);
#else
uniform vec4 uMove;
uniform vec4 uTurn;
uniform vec3 uTurnAt;
uniform vec2 uRoll;
#endif
#endif
layout(location = 3) in float aMat;
uniform mat4 uView;
uniform float uUp;
uniform vec4 uCol[${MATERIALS}];
uniform vec4 uProp[${MATERIALS}];
uniform vec3 uOwn;
out vec3 vPos;
out vec3 vNor;
out vec3 vCol;
out vec4 vProp;

#ifndef FLAT
// Leaning to the side, then forward, then round the upright line.
vec3 turned(vec3 p) {
  p = vec3(uRoll.y * p.x - uRoll.x * p.y, uRoll.x * p.x + uRoll.y * p.y, p.z);
  p = vec3(p.x, uTurn.w * p.y - uTurn.z * p.z, uTurn.z * p.y + uTurn.w * p.z);
  return vec3(uTurn.y * p.x + uTurn.x * p.z, p.y, -uTurn.x * p.x + uTurn.y * p.z);
}
#endif

void main() {
  int m = int(aMat + 0.5);
#ifdef FLAT
  vec3 p = aPos;
  vec3 n = aNor;
  vLit = aLit;
  vGrain = aGrain;
#else
  vec3 p = turned((aPos * uBox.w + uBox.xyz - uTurnAt) * uMove.w) + uMove.xyz + uTurnAt;
  vec3 n = vec3(aNor.x, 1.0 - abs(aNor.x) - abs(aNor.y), aNor.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0);
  n = turned(n);
  vLight = aLight * aLight * 4.0;
#ifdef MANY
  vLight = mix(uGround, uSky, 0.5 + 0.5 * n.y) + uSun * max(0.0, dot(normalize(n), uSunAt));
#endif
#endif
  vPos = p;
  vNor = n;
  vCol = mix(uCol[m].rgb, uOwn, uCol[m].a);
  vProp = uProp[m];
#ifdef MANY
  vCol = mix(vCol, iTint.rgb, iTint.a);
#endif
  gl_Position = uView * vec4(p.x, p.y * uUp, p.z, 1.0);
}`;

export const SOLID_COLOUR = `${HEAD}
in vec3 vPos;
in vec3 vNor;
in vec3 vCol;
in vec4 vProp;
#ifdef FLAT
in vec2 vLit;
in vec2 vGrain;
uniform sampler2D uMap;
uniform sampler2D uGrain;
uniform float uShine;
uniform vec4 uPaper;
#else
in vec3 vLight;
uniform sampler2DArray uAir;
uniform vec4 uAirAt;
#endif
uniform vec3 uEye;
uniform float uBright;
uniform vec4 uFar;
uniform vec3 uFarCol;
out vec4 oCol;

vec3 film(vec3 c) {
  return (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
}
// By the brightest of the three, mostly: each by itself turns a bright orange yellow.
vec3 tone(vec3 c) {
  c *= uBright;
  float m = max(max(c.r, c.g), max(c.b, 0.001));
  return pow(clamp(mix(film(c), c * (film(vec3(m)).r / m), 0.72), 0.0, 1.0), vec3(1.0 / 2.2));
}
#ifndef FLAT
// What a shining thing mirrors: the world as seen from the nearest of three places in it.
vec3 air(vec3 d, float dull) {
  float at = vPos.z > uAirAt.x ? 0.0 : vPos.z > uAirAt.y ? 1.0 : 2.0;
  vec3 c = textureLod(uAir, vec3(atan(d.z, d.x) / 6.2831853, acos(clamp(d.y, -1.0, 1.0)) / 3.1415927, at), dull).rgb;
  return c * c * 12.0;
}
#endif

void main() {
  vec3 n = normalize(vNor);
  vec3 e = normalize(uEye - vPos);
  float nv = max(0.0, dot(n, e));
  float alpha = 1.0;
#ifdef FLAT
  vec3 l = texture(uMap, vLit).rgb;
  l = l * l * 4.0;
  vec3 c = vCol * texture(uGrain, vGrain).rgb * 2.0 * l;
  alpha = 1.0 - uShine * (0.25 + 0.75 * pow(1.0 - nv, 4.0));
#else
  float gloss = vProp.x;
  float metal = vProp.y;
  vec3 c = vCol * vLight * (1.0 - metal * 0.75) + vCol * vProp.z;
  if (gloss > 0.01) {
    float f = (0.04 + 0.5 * pow(1.0 - nv, 5.0)) * gloss;
    c += air(reflect(-e, n), 4.0 - 3.6 * gloss) * mix(vec3(f), vCol * gloss, metal) * clamp(dot(vLight, vec3(0.5)), 0.12, 1.0);
  }
#endif
  vec3 shown = tone(c);
#ifdef FLAT
  // The ground a town stands on is the page itself, only darker where something shades it.
  if (uPaper.w > 0.0) shown = uFarCol * mix(vec3(1.0), pow(clamp(l / uPaper.rgb, 0.0, 1.0), vec3(0.4545)), 0.9);
#endif
  if (uFar.w > 0.0) shown = mix(shown, uFarCol, uFar.w * smoothstep(uFar.x, uFar.y, length(vPos.xz - uEye.xz)));
  oCol = vec4(shown * alpha, alpha);
}`;

/** A flat picture standing in the world, or a shadow lying at `uSpot`, `uSpan.xy` big and turned by `uSpan.zw`. */
export const PICTURE_CORNERS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aAt;
uniform mat4 uView;
uniform float uUp;
uniform vec4 uSpot;
uniform vec4 uSpan;
out vec2 vAt;
void main() {
  vAt = aAt;
  vec3 p = aPos;
  if (uSpan.x > 0.0) {
    vec2 q = p.xz * uSpan.xy;
    p = vec3(uSpot.x + uSpan.w * q.x + uSpan.z * q.y, uSpot.y, uSpot.z - uSpan.z * q.x + uSpan.w * q.y);
  }
  gl_Position = uView * vec4(p.x, p.y * uUp, p.z, 1.0);
}`;
export const PICTURE_COLOUR = `${HEAD}
in vec2 vAt;
uniform sampler2D uPic;
uniform vec4 uLit;
out vec4 oCol;
void main() {
  vec4 c = texture(uPic, vAt);
  oCol = vec4(min(c.rgb * uLit.rgb, vec3(c.a)), c.a) * uLit.a;
}`;

/** Sets the browser to building the programs; the function it returns hands them over, `{ program, told }`, and throws where one
 *  cannot be built. Between the two a browser that can builds them beside the page's own work. */
export function building(gl, wanted) {
  const begun = wanted.map(({ corners, colour, as }) => {
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, corners],
      [gl.FRAGMENT_SHADER, colour],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, as === undefined ? text : text.replace('#version 300 es', `#version 300 es\n#define ${as}`));
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  });
  return () =>
    begun.map((program) => {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('the world cannot be drawn here');
      const told = {};
      for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i += 1) {
        const { name } = gl.getActiveUniform(program, i);
        told[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
      }
      return { program, told };
    });
}
