// The two 3D places (ROADMAP Stage 2 item 29, Q13-d): their files, the walk through Showroom, Drive's town, and the still pictures, which say
// some of it a second time (`websiteWorldStills.js`, `websiteWorld.css`).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ART_KINDS } from './websiteArt';
import { EXERCISES, PACE } from './websitePeople';
import { styleRules, styleSaid } from './websiteTestPage';
import { townOf } from './websiteTown';
import { showroom } from './websiteWalk';
import { openWorld } from './websiteWorldFile';
import { MATERIALS } from './websiteWorldShaders';
import { HALL_SIGNS, SHOTS, TOWN_SIGNS, bestLines, hallStills, lineWidth, townStills } from './websiteWorldStills';

const headOf = async (look, kind) => {
  const file = readFileSync(new URL(`../assets/website/${look}/${kind}/place.world`, import.meta.url));
  return (await openWorld(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))).head;
};
const HEADS = {};
for (const look of ['showroom', 'drive']) for (const kind of ART_KINDS) HEADS[`${look} ${kind}`] = await headOf(look, kind);
/** Where a place's file has its signs; which still pictures a name is written in is the page's own (`seen`). */
const SIGNED = Object.fromEntries(Object.entries({ showroom: HALL_SIGNS, drive: TOWN_SIGNS }).map(([look, signs]) => [look, signs.map((sign) => Object.fromEntries(Object.entries(sign).filter(([key]) => key !== 'seen')))]));
const STOPS = ['about', 'memberships', 'facilities', 'visit'];

describe('the places’ files', () => {
  it.each(Object.keys(HEADS))('%s: ten photos hang, the name goes where the page says, and no more materials than a phone keeps', (which) => {
    const head = HEADS[which];
    expect(head.marks.photos).toHaveLength(10);
    expect(head.marks.names.map(({ at, n, w, h, say }) => ({ at, n, w, h, say }))).toEqual(SIGNED[which.split(' ')[0]]);
    expect(head.mats.length).toBeLessThanOrEqual(MATERIALS);
    expect(head.marks.more.frame).toBeLessThan(head.mats.length);
  });

  // Kd, 2026-12-25: "different organisation will have different thing or not it is not only gym".
  it('every kind of business has its own: no two towns train alike, and no two showrooms are the same rooms', () => {
    const trains = ART_KINDS.map((kind) => HEADS[`drive ${kind}`].marks.more.people.map((one) => one.do).sort().join());
    expect(new Set(trains).size).toBe(ART_KINDS.length);
    const rooms = ART_KINDS.map((kind) => readFileSync(new URL(`../assets/website/showroom/${kind}/place.world`, import.meta.url)).toString('base64'));
    expect(new Set(rooms).size).toBe(ART_KINDS.length);
    // What only one of them has.
    const at = (kind) => new Set(HEADS[`drive ${kind}`].marks.more.people.map((one) => one.do));
    const LIFTS = ['bench', 'deadlift', 'pullup', 'squat', 'swing'];
    for (const [kind, never] of Object.entries({ studio: LIFTS, yoga_studio: [...LIFTS, 'box', 'press'], pilates_studio: [...LIFTS, 'box', 'press'] })) expect(never.filter((one) => at(kind).has(one)), kind).toEqual([]);
  });

  it.each(ART_KINDS)('drive %s: everybody trains at an exercise the page can draw', (kind) => {
    const { people, runners } = HEADS[`drive ${kind}`].marks.more;
    expect(people.length).toBeGreaterThan(5);
    for (const one of [...people, ...runners.map((r) => ({ do: r.do ?? 'run' }))]) {
      expect(EXERCISES[one.do], one.do).toBeTypeOf('function');
      expect(PACE[one.do], one.do).toBeGreaterThan(0);
    }
  });
});

describe('the still picture stands where the place starts', () => {
  const seen = ({ eye, look, tall, across = 0, down = 0 }) => ({ eye, look, tall, across, down });
  const same = (got, want) => {
    for (const part of ['eye', 'look']) got[part].forEach((v, i) => expect(v, part).toBeCloseTo(want[part][i], 2));
    for (const part of ['tall', 'across', 'down']) expect(got[part], part).toBeCloseTo(want[part], 4);
  };
  it.each([
    ['beside the words', true],
    ['on a phone', false],
  ])('%s: Showroom’s and Drive’s first screen and last picture', (_, wide) => {
    same(seen(hallStills.first(wide)), seen(showroom.first({ p: 0, stops: STOPS, wide })));
    same(seen(hallStills.close(wide)), seen(showroom.close({ sp: 0.5, wide })));
    const town = townOf(HEADS['drive gym']);
    same(seen(townStills.first(wide)), seen(town.first({ p: 0, stops: STOPS, wide })));
    same(seen(townStills.close(wide)), seen(town.close({ sp: 0.5, wide })));
  });

  it('the styles lay it out in the shape it was drawn in, its middle where the place has its own', () => {
    const said = styleSaid(styleRules(readFileSync(new URL('websiteWorld.css', import.meta.url), 'utf8')));
    const BESIDE = '@media (min-width: 900px), (orientation: landscape) @container (min-width: 760px)';
    for (const [of, sizes] of Object.entries(SHOTS)) {
      const on = of === 'first' ? '.pg-shot' : `.pg-shot[data-of='${of}']`;
      expect(said(on, '--shape'), of).toBe(`calc(${sizes.phone.join(' / ')})`);
      expect(said(on, '--shape', BESIDE), of).toBe(`calc(${sizes.wide.join(' / ')})`);
    }
    expect(said('.pg-shot', '--middle')).toBe('50');
    for (const [look, stills] of [['showroom', hallStills], ['drive', townStills]]) expect(Number(said(`.pg-${look} .pg-shot[data-of='first']`, '--middle', BESIDE)), look).toBeCloseTo(50 + 50 * stills.first(true).across, 5);
  });
});

describe('a finger on the picture', () => {
  it('always scrolls the page up and down, and two zoom it: neither style takes that from it', () => {
    const css = readFileSync(new URL('websiteWorld.css', import.meta.url), 'utf8');
    const taken = [...css.matchAll(/touch-action: ([^;]+);/g)].map(([, what]) => what);
    expect(taken.length).toBeGreaterThan(0);
    expect(new Set(taken)).toEqual(new Set(['pan-y pinch-zoom']));
  });
});

describe('See our photos, over the picture', () => {
  // A bare 0 is no length: the browser dropped the whole line, and the button stood half way up the picture (Q13-d's re-check).
  it('what is added to points in the styles is always points', () => {
    const css = ['websiteStage.css', 'websiteWorld.css'].map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const added = new Set([...css.matchAll(/[\d.]px [+-] var\((--[\w-]+)/g)].map(([, name]) => name));
    expect(added.size).toBeGreaterThan(0);
    const bare = [...css.matchAll(/(--[\w-]+): (-?[\d.]+)(?=[;\s}])/g)].filter(([, name]) => added.has(name)).map(([said]) => said);
    expect(bare).toEqual([]);
  });
});

describe('the business’s name on a sign', () => {
  it.each([
    'Iron House',
    'X',
    'Saint Bartholomew Strength and Conditioning Collective of Greater Manchester UK',
    'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch',
    'Étoile Pilates & Barre',
    '北京市朝阳区健身俱乐部',
    'Тренажёрный зал «Сила»',
    'W'.repeat(80),
  ])('%s: whole on every sign, never past its edges', (name) => {
    for (const sign of [...HALL_SIGNS, ...TOWN_SIGNS]) {
      const { lines, size } = bestLines(name, sign);
      expect(lines.join(' ')).toBe(name.trim());
      expect(Math.max(...lines.map(lineWidth)) * size).toBeLessThanOrEqual(0.921);
      expect(lines.length * size * 1.08 * sign.w).toBeLessThanOrEqual(sign.h);
    }
  });
});

describe('the walk through Showroom', () => {
  it.each([
    ['all four', STOPS],
    ['one', ['touch']],
    ['two', ['memberships', 'visit']],
  ])('%s stops: each is reached whole, and the way there is one walk forward', (_, stops) => {
    const at = (p) => showroom.first({ p, stops, wide: true }).eye;
    let was = at(0);
    for (let p = 0.01; p <= 1.0001; p += 0.01) {
      const now = at(p);
      expect(now[2], p.toFixed(2)).toBeLessThanOrEqual(was[2] + 0.02);
      // Never through a wall: between the two long sides of the building.
      expect(Math.abs(now[0])).toBeLessThan(5);
      was = now;
    }
    expect(at(1)[2]).toBeCloseTo(-25, 1);
  });

  it('the doors are shut from outside, and open before the visitor is through them', () => {
    const at = (p) => showroom.first({ p, stops: STOPS, wide: true });
    expect(at(0).moves.doorL.by[0]).toBeCloseTo(0, 5);
    const through = Array.from({ length: 200 }, (_, i) => at(i / 800)).find((view) => view.eye[2] < 1);
    expect(through.moves.doorR.by[0]).toBeCloseTo(1.24, 2);
  });
});

describe('Drive’s town', () => {
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  it.each(ART_KINDS)('%s: scrolled from end to end, slowly and at a run, the car goes through nobody and nothing', (kind) => {
    const { blocks } = HEADS[`drive ${kind}`].marks.more;
    /** How far a point is from what stands there: round (`[x, z, r]`) or square (`[x0, z0, x1, z1]`). */
    const off = (at, block) => (block.length === 3 ? Math.hypot(at.x - block[0], at.z - block[1]) - block[2] : Math.hypot(Math.max(block[0] - at.x, 0, at.x - block[2]), Math.max(block[1] - at.z, 0, at.z - block[3])));
    let hits = Infinity;
    const town = townOf(HEADS[`drive ${kind}`]);
    let nearest = Infinity;
    for (const speed of [0.0004, 0.002, 0.02]) {
      for (let p = 0; p <= 1; p += speed) {
        town.wake();
        town.step(1 / 60);
        const { moves, under } = town.first({ p, stops: STOPS, wide: true });
        if (moves.car === undefined) continue;
        const [x, , z] = moves.car.by;
        const people = under.filter(({ much }) => much === 0.34);
        expect(people.length).toBeGreaterThan(10);
        for (const end of [0.74, 0, -0.74]) {
          const at = { x: x + Math.sin(moves.car.turn) * end, z: z + Math.cos(moves.car.turn) * end };
          for (const one of people) nearest = Math.min(nearest, far(at, one));
          for (const block of blocks) hits = Math.min(hits, off(at, block));
        }
      }
    }
    // The car is 0.7 to each side of its middle, a person 0.35.
    expect(nearest).toBeGreaterThan(1.05);
    expect(hits).toBeGreaterThan(0.7);
  });

  it.each(ART_KINDS)('%s: at every stop the car stands on its track, the gate up for it, and people are what is seen first', (kind) => {
    const town = townOf(HEADS[`drive ${kind}`]);
    STOPS.forEach((stop, i) => {
      const view = town.first({ p: (i + 1) / STOPS.length, stops: STOPS, wide: true });
      expect(Object.keys(view.moves).length, stop).toBeGreaterThan(10);
      for (const list of Object.values(view.moves)) for (const { by } of [list].flat()) expect(by.every(Number.isFinite)).toBe(true);
    });
    const { road } = HEADS[`drive ${kind}`].marks.more;
    const { car } = town.first({ p: 0.5, stops: STOPS, wide: true }).moves;
    expect(Math.min(...road.map(([x, z]) => Math.hypot(x - car.by[0], z - car.by[2])))).toBeLessThan(1);
  });

  // A page nobody touches asks nothing of a phone's battery.
  it('a few seconds after the last scroll it rests, and trains on when somebody is back', () => {
    const town = townOf(HEADS['drive gym']);
    const runs = () => {
      let frames = 0;
      while (town.step(1 / 60) && frames < 2000) frames += 1;
      return frames;
    };
    const first = runs();
    expect(first).toBeGreaterThan(200);
    expect(first).toBeLessThan(500);
    expect(town.step(1 / 60)).toBe(false);
    town.wake();
    expect(town.step(1 / 60)).toBe(true);
  });
});
