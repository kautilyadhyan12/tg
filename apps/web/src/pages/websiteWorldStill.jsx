import { bestLines, lineUnder, SHOTS, SIGNS } from './websiteWorldStills';
import { cross, seenAt, unit, viewOf } from './websiteWorldView';

// THE STILL PICTURE OF A 3D WORLD (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): what every visitor sees first, and all
// that is seen where the page stands still. It was drawn from the world itself (`tools/website-worlds/stills.mjs`) with the business's colour left
// white and its signs empty: the styles lay its colour over the white (`own` says where), and its name is written on the signs here.

const url = (src) => `url("${src}")`;

/** The name on a sign, as it is seen in a picture `w` by `h` from `at`: the sign's own sides, across and up, and where its middle is, in the picture's
 *  points for one of the `size`, in metres, it is written in. Null for one that is not in it. */
function signIn({ at, n }, from, [w, h], size) {
  const view = viewOf({ ...from, aspect: w / h });
  const spot = (across, up) => {
    const right = unit(cross([0, 1, 0], n));
    const [x, y, far] = seenAt(view, [at[0] + right[0] * across, at[1] + up, at[2] + right[2] * across]);
    return [((x + 1) / 2) * w, ((1 - y) / 2) * h, far];
  };
  const middle = spot(0, 0);
  if (middle[2] <= 0 || middle[0] < 0 || middle[0] > w || middle[1] < 0 || middle[1] > h) return null;
  const [right, up] = [spot(size, 0), spot(0, size)];
  return [right[0] - middle[0], right[1] - middle[1], middle[0] - up[0], middle[1] - up[1], middle[0], middle[1]].map((v) => Number(v.toFixed(4)));
}

function Name({ sign, name, from, size }) {
  const { lines, size: part } = bestLines(name, sign);
  // The styles have the letters 100 high.
  const seen = signIn(sign, from, size, (part * sign.w) / 100);
  if (seen === null) return null;
  const { fill } = SIGNS[sign.say] ?? { fill: 'var(--pg-on-fill)' };
  return (
    <text transform={`matrix(${seen.join(' ')})`} fill={fill}>
      {lines.map((line, i) => (
        <tspan key={i} x="0" y={(lineUnder(i, lines.length) * 100).toFixed(1)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** `shot`: its files, `{ phone, wide, ownPhone, ownWide }`; `of`: which of `SHOTS` it is; `at(wide)`: where it was drawn from, null where no sign is in it;
 *  `signs`: where the name goes. */
export function WorldStill({ shot, of, at, signs, name }) {
  const files = { '--pic-phone': url(shot.phone), '--pic-wide': url(shot.wide), '--own-phone': url(shot.ownPhone), '--own-wide': url(shot.ownWide) };
  return (
    <div className="pg-shot" data-of={of} style={files}>
      <div className="pg-shot-pic" />
      <div className="pg-shot-own" />
      {at === null
        ? null
        : ['phone', 'wide'].map((screen) => (
            <svg key={screen} className="pg-shot-name" data-screen={screen} data-story aria-hidden="true" viewBox={`0 0 ${SHOTS[of][screen].join(' ')}`} preserveAspectRatio="none">
              {signs.filter((sign) => sign.seen.includes(of)).map((sign) => (
                <Name key={sign.at.join()} sign={sign} name={name} from={at(screen === 'wide')} size={SHOTS[of][screen]} />
              ))}
            </svg>
          ))}
    </div>
  );
}
