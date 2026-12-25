// WHAT SHOWROOM'S BIG ROOM HAS FOR EACH KIND OF BUSINESS (Kd, 2026-12-25): the floor and what stands on it. The front, the reception, the
// passage with the photos and the seats at the end are everybody's (`showroom.mjs`).
//
// `fill(t)` sets a kind's things down with `t.put(x, z, turn, size, make, key, y)`. The room is x -7 to 8 and z -30 to -13.4, 4.4 high, its
// windows on the right (x 8), and the visitor walks along x -3.4 from its near end to z -25: nothing stands from x -4.4 to -2.3.
import * as A from './parts.mjs';
import * as G from './gear.mjs';
const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;
/** The left wall and the ceiling's beams. */
const WALL = -6.985;
const BEAM = 4.05;
const RUBBER = ['rubber', 2, 2];
const OAK = ['deck2', 1, 3, 0.16];
const mats = (t, list, turn = 0) => list.forEach(([x, z, n = 'own']) => t.put(x, z, turn, 1, (S) => G.mat(S, n), `mat${n}`));
const TONES = ['own', 'sage', 'linen'];

/** Plants by the windows, in every one of them. */
const plants = (t, more = []) => [[7.2, -13.95, 4.3, 1.218, 1], [7.35, -24.2, 6.0, 1.341, 2], ...more].forEach(([x, z, turn, size, seed]) => t.put(x, z, turn, size, (S) => A.plant(S, 1.7, seed), `plant${seed - 1}`));
const hanging = (t) => t.put(7.72, -19, RIGHT, 1.2, (S) => A.hanging(S, 1.3, 5), undefined, 3.1);
export const HALL = {
  gym: {
    floor: RUBBER,
    fill(t) {
      const {
        S
      } = t;
      // Racks to the left of the way, treadmills along the windows, dumb-bells and benches between.
      for (const z of [-17.2, -20.4, -23.4]) {
        t.put(-5.6, z, LEFT, 1, () => A.rack(S), 'rack');
      }
      t.put(0.9, -23.6, 0, 1, () => A.rack(S), 'rack');
      t.put(-1.75, -23.8, 0.35, 1, () => A.platesTree(S));
      for (let i = 0; i < 6; i++) {
        t.put(6.35, -15.2 - i * 1.42, LEFT + Math.PI, 1, () => A.treadmill(S, true), 'treadmill');
      }
      t.put(2.15, -16.6, -0.62, 1, () => A.dumbbellRack(S, 2.8, 3));
      t.put(0.75, -18.2, 0.5, 1, () => A.bench(S, 0.75));
      t.put(2.55, -19.2, -0.5, 1, () => A.bench(S));
      t.put(3.3, -21.6, -0.6, 1, () => A.cable(S));
      t.put(-0.5, -16.3, 0.3, 1, () => A.box3(S, 0.5));
      A.kettlebell(S, -1.15, -15.75, 0.125, 'own');
      A.kettlebell(S, -1.5, -16.15, 0.115);
      for (const [x, z, turn] of [[0.1, -19.1, 0.5], [0.42, -18.95, 0.2]]) {
        t.put(x, z, turn, 1, () => A.dumbbell(S, 0, 0, 0, 0.08), undefined, 0.07);
      }
      plants(t);
      hanging(t);
      t.put(-6.2, -14.4, 0.4, 1, () => A.towels(S));
    }
  },
  studio: {
    floor: OAK,
    fill(t) {
      const {
        S
      } = t;
      // A wall of mirrors with a rail before it, a class set out, and bikes along the windows.
      t.put(WALL, -19.2, LEFT, 1, () => G.mirrors(S, 10, 2.5));
      t.put(WALL, -19.2, LEFT, 1, () => G.barre(S, 9.8));
      for (const [i, x] of [-1.2, 0.7, 2.6].entries()) {
        for (const [j, z] of [-16.6, -19.1, -21.6].entries()) {
          t.put(x, z, -0.35, 1, () => {
            S.at(0, 0, 0, 0, 1, () => G.step(S));
          }, 'step');
          t.put(x + 0.62, z + 0.34, 0.2, 1, () => {
            for (const d of [-0.1, 0.1]) {
              S.at(d, 0.07, 0, 0, 1, () => A.dumbbell(S, 0, 0, 0, 0.06));
            }
          }, 'weights');
          void i;
          void j;
        }
      }
      for (let i = 0; i < 6; i++) {
        t.put(6.2, -15.3 - i * 1.4, RIGHT - 0.5, 1, () => G.spinBike(S), 'bike');
      }
      t.put(-0.2, -24.6, 0.1, 1, () => G.ballRack(S, 2.2));
      t.put(2.9, -24.4, -0.2, 1, () => A.dumbbellRack(S, 2.4, 3));
      t.put(-5.9, -14.2, 0.5, 1, () => G.matShelf(S, 1.6, 5));
      plants(t);
      hanging(t);
    }
  },
  crossfit_box: {
    floor: RUBBER,
    fill(t) {
      const {
        S
      } = t;
      // A long frame to hang from, rowers along the windows, boxes, ropes from the beams and the clock.
      t.put(3.2, -18.7, LEFT, 1, () => G.longRig(S, 3, {
        deep: 1.5,
        rings: [1]
      }));
      for (let i = 0; i < 5; i++) {
        t.put(6.1, -15.6 - i * 1.65, RIGHT, 1, () => G.rower(S), 'rower');
      }
      for (const [x, z] of [[-1.2, -25.4], [-6.1, -25.4]]) {
        t.put(x, z, 0, 1, () => G.climbRope(S, 3.75), 'climb', BEAM);
      }
      for (const [x, z, turn, y] of [[0.3, -18.6, 0.3, 0], [0.4, -19.3, 0.1, 0], [0.35, -18.9, 0.5, 0.5]]) {
        t.put(x, z, turn, 1, () => A.box3(S, 0.5), 'box', y);
      }
      t.put(-0.6, -16.3, 0.5, 1, () => G.colourBar(S));
      t.put(0.9, -22.6, 0.25, 1, () => G.colourBar(S));
      t.put(-1.3, -20.6, 0.3, 1, () => G.tyre(S));
      t.put(-5.9, -16.6, LEFT, 1, () => G.wallBalls(S, 2.4));
      t.put(-6.2, -19.6, LEFT, 1.1, () => G.plateStack(S, 14));
      t.put(WALL, -18.4, LEFT, 1.15, () => G.sessionBoard(S), undefined, 2.55);
      t.put(WALL + 0.04, -22.4, LEFT, 1.15, () => G.timer(S, null), undefined, 2.9);
      for (const [x, z, r, n] of [[-5.9, -14.5, 0.13, 'own'], [-5.45, -14.35, 0.12, 'iron'], [-6.3, -14.75, 0.12, 'iron'], [1.9, -24.3, 0.13, 'own'], [2.35, -24.5, 0.12, 'iron']]) {
        t.put(x, z, 0.4, 1, () => A.kettlebell(S, 0, 0, r, n));
      }
      plants(t);
    }
  },
  yoga_studio: {
    floor: OAK,
    fill(t) {
      const {
        S
      } = t;
      // Mats set out in rows, each with its cushion and block, under paper lanterns.
      const rows = [[-1.0, -16.2], [1.5, -16.2], [4.0, -16.2], [-1.0, -19.4], [1.5, -19.4], [4.0, -19.4], [-1.0, -22.6], [1.5, -22.6], [4.0, -22.6]];
      mats(t, rows.map(([x, z], i) => [x, z, TONES[(i + Math.floor(i / 3)) % 3]]), 0.0);
      rows.forEach(([x, z], i) => {
        t.put(x, z + 0.72, 0, 1, () => G.bolster(S, TONES[(i + 1) % 3]), `bolster${(i + 1) % 3}`);
        t.put(x + 0.5, z - 0.5, 0.2, 1, () => G.block(S), 'block');
      });
      t.put(6.4, -19.4, RIGHT, 1, () => G.mat(S, 'own'), 'matown');
      t.put(6.4, -18.4, 0, 1.1, () => G.bowl(S));
      t.put(6.3, -20.6, 0.3, 1, () => G.cushion(S, 'own'));
      for (const [x, z, drop, r] of [[0.2, -17.8, 1.15, 0.36], [2.8, -19.2, 0.85, 0.46], [0.4, -21.2, 1.3, 0.32], [3.4, -22.8, 1.1, 0.38], [-5.2, -20.6, 1.2, 0.34]]) {
        t.put(x, z, 0, 1, () => G.lantern(S, drop, r), undefined, 4.4);
      }
      t.put(-6.55, -17.6, LEFT, 1, () => G.matShelf(S, 3.0, 5));
      t.put(-6.4, -21.0, LEFT, 1, () => {
        S.box(0, 0.2, 0, 1.9, 0.08, 0.5, 'oak', {
          edge: 0.02
        });
        for (const x of [-0.8, 0.8]) {
          S.box(x, 0.08, 0, 0.08, 0.16, 0.42, 'oak');
        }
      });
      for (const [z, n] of [[-20.45, 'own'], [-21.0, 'linen'], [-21.55, 'sage']]) {
        t.put(-6.4, z, 0.2, 1, () => G.cushion(S, n), `cushion${n}`, 0.24);
      }
      plants(t, [[-6.35, -14.3, 2.1, 1.1, 3], [-6.4, -23.4, 1.2, 1.25, 1], [5.6, -14.1, 0.6, 0.85, 3], [6.9, -16.4, 3.0, 0.9, 1]]);
      hanging(t);
    }
  },
  pilates_studio: {
    floor: OAK,
    fill(t) {
      const {
        S
      } = t;
      // Reformers in a row towards the windows, a floor of mats, mirrors, balls and rings.
      for (let i = 0; i < 5; i++) {
        t.put(4.7, -15.4 - i * 1.95, RIGHT - 0.28, 1, () => G.reformer(S), 'reformer');
      }
      mats(t, [[0.2, -16.6, 'own'], [0.2, -19.2, 'sage'], [0.2, -21.8, 'linen']], LEFT - 0.28);
      for (const [z, n] of [[-16.2, 'own'], [-21.4, 'linen']]) {
        t.put(-1.35, z - 0.6, 0, 1, () => G.bigBall(S, 0.31, n), `ball${n}`);
      }
      for (const [x, z] of [[0.6, -18.6], [0.7, -21.1]]) {
        t.put(x, z, 0.4, 1, () => S.at(0, 0, 0, 0, 1, () => G.pilatesRing(S), -1.5), 'ring', 0.03);
      }
      t.put(WALL, -18.0, LEFT, 1, () => G.mirrors(S, 6.25, 2.5));
      t.put(WALL, -18.0, LEFT, 1, () => G.barre(S, 6.0));
      t.put(-6.1, -22.6, LEFT, 1, () => G.barrel(S), 'barrel');
      t.put(-0.5, -24.7, 0.05, 1, () => G.ballRack(S, 2.9));
      t.put(-6.3, -14.2, 0.5, 1, () => G.matShelf(S, 1.3, 5));
      plants(t, [[2.2, -14.2, 1.0, 0.95, 3]]);
      hanging(t);
    }
  },
  personal_trainer: {
    floor: RUBBER,
    fill(t) {
      const {
        S
      } = t;
      // One of each, room to work, a table to be treated on, and two seats to talk in.
      t.put(-5.6, -20.4, LEFT, 1, () => A.rack(S), 'rack');
      S.box(0.9, 0.012, -19.6, 2.2, 0.024, 9.4, 'turf', {
        edge: 0.004,
        step: 0.6
      });
      for (let k = 0; k < 6; k++) {
        S.box(0.9, 0.0255, -15.6 - k * 1.6, 2.0, 0.004, 0.05, 'white', {
          edge: 0
        });
      }
      t.put(3.9, -16.6, -0.7, 1, () => A.dumbbellRack(S, 2.4, 3));
      t.put(3.7, -19.2, -0.6, 1, () => A.bench(S, 0.75), 'bench');
      t.put(3.9, -22.2, -0.6, 1, () => A.cable(S));
      for (const z of [-15.4, -17.2]) {
        t.put(6.4, z, LEFT + Math.PI, 1, () => A.treadmill(S, true), 'treadmill');
      }
      t.put(6.3, -19.6, RIGHT - 0.4, 1, () => G.spinBike(S), 'bike');
      t.put(6.2, -22.4, 0.25, 1, () => G.couch(S));
      t.put(0.6, -16.4, 0.5, 1, () => A.box3(S, 0.5), 'box');
      t.put(-0.9, -18.4, 0, 1, () => G.bigBall(S, 0.34), 'ball');
      t.put(-1.0, -21.6, 0.3, 1, () => G.mat(S, 'own'), 'matown');
      A.kettlebell(S, 1.3, -18.6, 0.125, 'own');
      A.kettlebell(S, 0.85, -18.9, 0.115);
      t.put(WALL + 0.07, -23.2, LEFT, 1, () => G.rungs(S, 1.1));
      t.put(-6.1, -16.4, LEFT, 1, () => A.towels(S));
      plants(t, [[-6.3, -14.3, 1.0, 1.1, 3]]);
      hanging(t);
    }
  }
};
