// The body measures (ROADMAP 50c-iii, spec Part 2 §12.2 stage 4) on bodies made by hand, where
// the right answer is known: each body is drawn on the picture exactly as its 3D points lie, then
// changed in one way only (the phone tilted, the picture's shape, nearer, smaller, a foot lifted).
import { describe, expect, it } from "vitest";
import { KP, type Down } from "@app/shared/movement";
import { BODY_MEASURES, BodyMeasures, FOOT_MEASURES, MEASURE_LIMITS, MEASURE_LIST, sideOf, type MeasureName, type MeasuredBody, type Reading, type SteadyBody } from "../src/index.js";

type P = [number, number, number];

/** A body seen from its left side, facing the picture's left, sitting with thighs level, shins
 *  upright, upper arms hanging and forearms reaching forward: every joint at 90° or 0°. Metres,
 *  centred between the hips, y down, z away from the camera (the near side is the left). */
function seated(): P[] {
  const body: P[] = Array.from({ length: 33 }, (): P => [-0.08, -0.68, 0]);
  const both = (left: number, right: number, x: number, y: number): void => {
    body[left] = [x, y, -0.1];
    body[right] = [x, y, 0.1];
  };
  both(KP.left_shoulder, KP.right_shoulder, 0, -0.5);
  both(KP.left_elbow, KP.right_elbow, 0, -0.22);
  both(KP.left_wrist, KP.right_wrist, -0.25, -0.22);
  both(KP.left_pinky, KP.right_pinky, -0.31, -0.21);
  both(KP.left_index, KP.right_index, -0.32, -0.22);
  both(KP.left_thumb, KP.right_thumb, -0.29, -0.24);
  both(KP.left_hip, KP.right_hip, 0, 0);
  both(KP.left_knee, KP.right_knee, -0.42, 0);
  both(KP.left_ankle, KP.right_ankle, -0.42, 0.42);
  both(KP.left_heel, KP.right_heel, -0.36, 0.48);
  both(KP.left_foot_index, KP.right_foot_index, -0.55, 0.48);
  return body;
}

/** The same side-on body standing: legs straight, arms hanging. */
function standingSide(): P[] {
  const body = seated();
  const set = (left: number, right: number, x: number, y: number): void => {
    body[left] = [x, y, -0.1];
    body[right] = [x, y, 0.1];
  };
  set(KP.left_wrist, KP.right_wrist, 0, 0.04);
  set(KP.left_knee, KP.right_knee, 0, 0.42);
  set(KP.left_ankle, KP.right_ankle, 0, 0.84);
  set(KP.left_heel, KP.right_heel, 0.06, 0.9);
  set(KP.left_foot_index, KP.right_foot_index, -0.13, 0.9);
  return body;
}

/** Lying on a bench with the head towards the camera, as from the head end of the bench: the
 *  trunk runs away from the camera, its shoulders 3 cm higher on the picture than its hips. */
function lyingHeadToCamera(): P[] {
  const body: P[] = Array.from({ length: 33 }, (): P => [0, -0.06, -0.72]);
  const both = (left: number, right: number, x: number, y: number, z: number): void => {
    body[left] = [x, y, z];
    body[right] = [-x, y, z];
  };
  both(KP.left_shoulder, KP.right_shoulder, 0.2, -0.03, -0.5);
  both(KP.left_elbow, KP.right_elbow, 0.32, 0.05, -0.45);
  both(KP.left_wrist, KP.right_wrist, 0.3, -0.2, -0.45);
  both(KP.left_hip, KP.right_hip, 0.1, 0, 0);
  both(KP.left_knee, KP.right_knee, 0.15, 0, 0.42);
  both(KP.left_ankle, KP.right_ankle, 0.15, 0.42, 0.45);
  both(KP.left_heel, KP.right_heel, 0.15, 0.48, 0.42);
  both(KP.left_foot_index, KP.right_foot_index, 0.15, 0.48, 0.6);
  return body;
}

/** Facing the phone, standing tall, arms hanging (or with `reach`, held straight out towards the
 *  phone, as in a bodyweight squat); each thigh turned `thigh`° towards the phone and each shin
 *  `shin`° away from it, so the knee bends in a plane that points at the camera (a squat filmed
 *  from the front). With `split` metres, the left leg reaches that far forward and the right that
 *  far back, both straight (a split stance filmed from the front). */
function facing(thigh = 0, shin = thigh, split = 0, reach = false): P[] {
  const body: P[] = Array.from({ length: 33 }, (): P => [0, -0.65, -0.08]);
  const rad = (d: number): number => (d * Math.PI) / 180;
  const both = (left: number, right: number, x: number, y: number, z: number): void => {
    body[left] = [x, y, z];
    body[right] = [-x, y, z];
  };
  both(KP.left_shoulder, KP.right_shoulder, 0.18, -0.5, 0);
  if (reach) {
    both(KP.left_elbow, KP.right_elbow, 0.18, -0.5, -0.28);
    both(KP.left_wrist, KP.right_wrist, 0.18, -0.5, -0.53);
    both(KP.left_pinky, KP.right_pinky, 0.2, -0.49, -0.6);
    both(KP.left_index, KP.right_index, 0.18, -0.5, -0.62);
    both(KP.left_thumb, KP.right_thumb, 0.15, -0.52, -0.58);
  } else {
    both(KP.left_elbow, KP.right_elbow, 0.2, -0.22, 0);
    both(KP.left_wrist, KP.right_wrist, 0.21, 0.04, 0);
    both(KP.left_pinky, KP.right_pinky, 0.22, 0.1, 0.01);
    both(KP.left_index, KP.right_index, 0.21, 0.11, -0.01);
    both(KP.left_thumb, KP.right_thumb, 0.19, 0.08, -0.02);
  }
  both(KP.left_hip, KP.right_hip, 0.1, 0, 0);
  for (const [side, x, reach] of [
    ["left", 0.1, -split],
    ["right", -0.1, split],
  ] as const) {
    const knee: P = split === 0 ? [x, 0.42 * Math.cos(rad(thigh)), -0.42 * Math.sin(rad(thigh))] : [x, Math.sqrt(0.42 ** 2 - (reach / 2) ** 2), reach / 2];
    const ankle: P = split === 0 ? [x, knee[1] + 0.42 * Math.cos(rad(shin)), knee[2] + 0.42 * Math.sin(rad(shin))] : [x, 2 * knee[1], reach];
    const k = side === "left" ? KP.left_knee : KP.right_knee;
    const a = side === "left" ? KP.left_ankle : KP.right_ankle;
    const h = side === "left" ? KP.left_heel : KP.right_heel;
    const f = side === "left" ? KP.left_foot_index : KP.right_foot_index;
    body[k] = knee;
    body[a] = ankle;
    body[h] = [x, ankle[1] + 0.06, ankle[2] + 0.05];
    body[f] = [x, ankle[1] + 0.06, ankle[2] - 0.13];
  }
  return body;
}

interface Look {
  readonly aspect?: number;
  /** Picture heights a metre. */
  readonly size?: number;
  readonly down?: Down | null;
  /** Points the possible-body check refused. */
  readonly hidden?: readonly number[];
  /** Where the body's middle is on the picture, metres from the picture's top left. */
  readonly at?: readonly [number, number];
  /** Points drawn this many metres higher on the picture than their 3D place, as a phone above
   *  them draws what is further away (perspective). */
  readonly raise?: { readonly points: readonly number[]; readonly metres: number };
}

/** One frame: the 3D points drawn on the picture as they lie, depth dropped. */
function frame(t: number, world: readonly P[], look: Look = {}): SteadyBody {
  const aspect = look.aspect ?? 9 / 16;
  const size = look.size ?? 0.45;
  const [ax, ay] = look.at ?? [0.6, 0.9];
  const hidden = new Set(look.hidden ?? []);
  const up = (i: number): number => (look.raise?.points.includes(i) === true ? look.raise.metres : 0);
  const points = world.map((w, i) => {
    if (hidden.has(i)) return null;
    const x = (size * (ax + w[0])) / aspect;
    const y = size * (ay + w[1] - up(i));
    return { x, y, world: w, raw: { x, y } };
  });
  return { t, aspect, down: look.down === undefined ? [0, 1, 0] : look.down, size, points, refused: points.map((p) => (p === null ? "hidden" : null)), fresh: false };
}

/** `frames` of one body through one BodyMeasures, in order; the last one's measures. */
function measure(frames: readonly SteadyBody[]): MeasuredBody[] {
  const m = new BodyMeasures();
  return frames.map((f) => m.next(f));
}
function once(world: readonly P[], look: Look = {}): MeasuredBody {
  const last = measure([frame(0, world, look)])[0];
  if (last === undefined) throw new Error("no frame");
  return last;
}
function read(body: MeasuredBody, name: MeasureName): Reading {
  const r = body.readings.get(name);
  if (r === undefined) throw new Error(`no ${name}`);
  return r;
}

function rotateInPicture(p: readonly number[], degrees: number): P {
  const a = (degrees * Math.PI) / 180;
  const [x = 0, y = 0, z = 0] = p;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
}
function pitch(p: readonly number[], degrees: number): P {
  const a = (degrees * Math.PI) / 180;
  const [x = 0, y = 0, z = 0] = p;
  return [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
}

describe("the worst thing: a part pointing at the camera is never read on the flat picture", () => {
  it("the lying man's trunk, seen from the head end of the bench: refused flat, about 90° in 3D", () => {
    const body = once(lyingHeadToCamera());
    const trunk = read(body, "trunk lean");
    // On the picture the trunk is 6 cm long against 1 m of its two sides together, and points
    // up: read flat it would say "upright". Each side alone shows 0.2 of itself.
    expect(trunk.flat).toBeNull();
    expect(trunk.shown).toBeCloseTo(0.06 / Math.hypot(0.06, 1), 6);
    expect(trunk.world).toBeCloseTo((Math.acos(0.06 / Math.hypot(0.06, 1)) * 180) / Math.PI, 6);
  });

  it("a joint one of whose parts points at the camera is refused flat; the same joint across the picture is read", () => {
    const body = seated();
    // The left forearm reaches straight at the camera instead of forward.
    body[KP.left_wrist] = [0, -0.22, -0.35];
    const m = once(body);
    expect(read(m, "left elbow").flat).toBeNull();
    expect(read(m, "left elbow").world).toBeCloseTo(90, 6);
    expect(read(m, "right elbow").flat).toBeCloseTo(90, 6);
  });
});

describe("the worst thing: a flat reading is never given further from the truth than its limit", () => {
  // Bodies made by hand: their 3D points are the truth, and the picture is drawn from them.
  const within = (m: MeasuredBody): void => {
    for (const { name, unit } of MEASURE_LIST) {
      const r = read(m, name);
      if (r.flat === null) continue;
      const limit = unit === "degrees" ? MEASURE_LIMITS.angle : MEASURE_LIMITS.length;
      expect([name, Math.abs(r.flat - (r.world ?? Number.NaN)) <= limit + 1e-9]).toEqual([name, true]);
    }
  };

  it("a squat filmed from the front: the knee bends towards the camera and looks straight on the picture", () => {
    // With the arms hanging and with them reaching to the phone: most of the body then points at
    // the camera, which must not make the bent legs look as if they lay across the picture.
    for (const reach of [false, true]) {
      for (const turn of [5, 10, 12, 13, 15, 20, 30, 45]) {
        const m = once(facing(turn, turn, 0, reach));
        const knee = read(m, "left knee");
        const thigh = read(m, "left thigh lean");
        expect(knee.world).toBeCloseTo(180 - 2 * turn, 6);
        // Flat it reads 180°, straight, whatever the bend: refused once that is more than the limit.
        if (2 * turn > MEASURE_LIMITS.angle) expect([reach, turn, knee.flat]).toEqual([reach, turn, null]);
        else expect([reach, turn, knee.flat]).toEqual([reach, turn, expect.closeTo(180, 6)]);
        if (turn > MEASURE_LIMITS.angle) expect([reach, turn, thigh.flat]).toEqual([reach, turn, null]);
        within(m);
      }
    }
  });

  it("a knee bent to 120° from the front is never read straight, though each part shows 0.87 of itself", () => {
    const knee = read(once(facing(30)), "left knee");
    expect(knee.flat).toBeNull();
    expect(knee.shown).toBeCloseTo(Math.cos(Math.PI / 6), 6);
    expect(knee.off).toBeCloseTo(60, 6);
  });

  it("a split stance filmed from the front: the feet far apart front to back are not read as close together", () => {
    const m = once(facing(0, 0, 0.35));
    const feet = read(m, "feet apart");
    const trunk = Math.hypot(0.08, 0.5);
    expect(feet.world).toBeCloseTo(Math.hypot(0.2, 0.7) / trunk, 6);
    expect(feet.flat).toBeNull();
    within(m);
  });

  it("a shorter split: the line between the feet shows 0.55 of itself, above half, and is still refused", () => {
    const m = once(facing(0, 0, 0.15));
    const feet = read(m, "feet apart");
    const trunk = Math.hypot(0.08, 0.5);
    // Flat the feet are 0.2 m apart, in 3D 0.36 m: given, it would be 0.32 of a trunk short.
    expect(feet.shown).toBeCloseTo(0.2 / Math.hypot(0.2, 0.3), 6);
    expect(feet.world).toBeCloseTo(Math.hypot(0.2, 0.3) / trunk, 6);
    expect(feet.flat).toBeNull();
    within(m);
  });

  it("stepping back from the phone with the far foot hidden: the floor moves with the body", () => {
    const far = [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index];
    // From 1 s the body is 7, 10, 13 or 20 in 100 smaller on the picture, as from a phone about
    // 0.8 m up, whose line of sight runs 10 cm below the hips: that line stays put on the picture
    // and the feet rise towards it. Below the size change, the floor follows the foot a second
    // later, since the foot is as far below the hips as before (the legs did not move); above it,
    // at once.
    for (const after of [0.42, 0.405, 0.39, 0.36]) {
      const run = measure(
        Array.from({ length: 121 }, (_, n) => {
          const t = Math.round((n * 1000) / 30);
          const size = t < 1000 ? 0.45 : after;
          return frame(t, standingSide(), { hidden: far, size, at: [0.6, 0.45 / size - 0.1] });
        }),
      );
      const settled = after < 0.45 * (1 - MEASURE_LIMITS.sizeChange) ? 1000 : 1000 + MEASURE_LIMITS.floorWindow / 2 + 100;
      for (const m of run.filter((x) => x.t < 1000 || x.t >= settled)) {
        expect([after, m.t, read(m, "hips height").flat]).toEqual([after, m.t, expect.closeTo(0.9 / 0.84, 6)]);
        expect([after, m.t, read(m, "left ankle height").flat]).toEqual([after, m.t, expect.closeTo(0.06 / 0.84, 6)]);
        expect([after, m.t, read(m, "hips height").world]).toEqual([after, m.t, expect.closeTo(0.9 / 0.84, 6)]);
      }
    }
  });

  it("stepping back with only the foot that was higher on the picture left in view: the floor still moves", () => {
    // Both feet stand on the floor; the near one is drawn 2 cm higher on the picture, as a phone
    // above them can draw one foot of two. Then the far leg is hidden and the body steps back 13 in
    // 100. The near foot was never the lowest on the picture, yet it stood on the floor.
    const far = [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index];
    const near = [KP.left_ankle, KP.left_heel, KP.left_foot_index];
    const run = measure(
      Array.from({ length: 121 }, (_, n) => {
        const t = Math.round((n * 1000) / 30);
        const size = t < 1000 ? 0.45 : 0.39;
        return frame(t, standingSide(), { hidden: t < 1000 ? [] : far, size, at: [0.6, 0.45 / size - 0.1], raise: { points: near, metres: 0.02 } });
      }),
    );
    const settled = run.filter((m) => m.t >= 1000 + MEASURE_LIMITS.floorWindow / 2 + 100);
    expect(settled.length).toBeGreaterThan(20);
    for (const m of settled) {
      // Stood on the near foot, 2 cm above the true floor: within the tolerance a lift is judged by.
      expect([m.t, Math.abs((read(m, "hips height").flat ?? Number.NaN) - 0.9 / 0.84) <= MEASURE_LIMITS.footLift]).toEqual([m.t, true]);
      expect([m.t, Math.abs((read(m, "left ankle height").flat ?? Number.NaN) - 0.06 / 0.84) <= MEASURE_LIMITS.footLift]).toEqual([m.t, true]);
    }
  });
});

describe("a body whose answers are known", () => {
  const m = once(seated());

  it("every measure of the list is read or refused, none missing", () => {
    expect([...m.readings.keys()]).toEqual(MEASURE_LIST.map((x) => x.name));
  });

  it("the joints, flat and in 3D", () => {
    for (const [name, angle] of [
      ["left knee", 90],
      ["left hip", 90],
      ["left elbow", 90],
      ["left shoulder", 0],
      ["right knee", 90],
    ] as const) {
      expect([name, read(m, name).flat]).toEqual([name, expect.closeTo(angle, 6)]);
      expect([name, read(m, name).world]).toEqual([name, expect.closeTo(angle, 6)]);
      expect([name, read(m, name).shown]).toEqual([name, expect.closeTo(1, 6)]);
    }
  });

  it("the leans against down", () => {
    for (const [name, angle] of [
      ["trunk lean", 0],
      ["left thigh lean", 90],
      ["left shin lean", 0],
      ["left upper arm lean", 0],
      ["left forearm lean", 90],
    ] as const) {
      expect([name, read(m, name).flat]).toEqual([name, expect.closeTo(angle, 6)]);
      expect([name, read(m, name).world]).toEqual([name, expect.closeTo(angle, 6)]);
    }
  });

  it("the heights above the floor, in legs (0.84 m), and the body's own lengths", () => {
    expect(m.leg).toBeCloseTo(0.84, 9);
    expect(m.trunk).toBeCloseTo(0.5, 9);
    expect(read(m, "hips height").flat).toBeCloseTo(0.48 / 0.84, 6);
    expect(read(m, "hips height").world).toBeCloseTo(0.48 / 0.84, 6);
    expect(read(m, "left ankle height").flat).toBeCloseTo(0.06 / 0.84, 6);
    expect(read(m, "left wrist height").world).toBeCloseTo(0.7 / 0.84, 6);
  });

  it("the feet apart across the body, which the side view cannot show: 3D only", () => {
    expect(read(m, "feet apart").world).toBeCloseTo(0.2 / 0.5, 6);
    expect(read(m, "feet apart").flat).toBeNull();
    expect(read(m, "feet apart").shown).toBeCloseTo(0, 6);
  });

  it("left against right: the left's reading less the right's", () => {
    const body = seated();
    body[KP.right_ankle] = [-0.42 - 0.42 * Math.sin(Math.PI / 6), 0.42 * Math.cos(Math.PI / 6), 0.1];
    body[KP.right_heel] = [-0.6, 0.45, 0.1];
    body[KP.right_foot_index] = [-0.75, 0.38, 0.1];
    const r = read(once(body), "knees, left against right");
    expect(r.flat).toBeCloseTo(-30, 6);
    expect(r.world).toBeCloseTo(-30, 6);
  });
});

describe("both upper arms as one lean (54d): the arms the picture shows, flat and in 3D from the same arms", () => {
  // Side on, the left arm raised straight forward to level and the right hanging: both lie across the picture.
  const raisedSide = (): P[] => {
    const body = standingSide();
    body[KP.left_elbow] = [-0.28, -0.5, -0.1];
    body[KP.left_wrist] = [-0.53, -0.5, -0.1];
    return body;
  };
  // Facing the phone, the left arm raised straight towards it (pointing at the camera) and the right hanging.
  const towardsPhone = (): P[] => {
    const body = facing(0, 0, 0, true);
    body[KP.right_elbow] = [-0.2, -0.22, 0];
    body[KP.right_wrist] = [-0.21, 0.04, 0];
    return body;
  };

  it("both arms on the picture: the middle of the two", () => {
    const m = once(raisedSide());
    expect(read(m, "left upper arm lean").flat).toBeCloseTo(90, 6);
    expect(read(m, "right upper arm lean").flat).toBeCloseTo(0, 6);
    expect(read(m, "upper arms lean").flat).toBeCloseTo(45, 6);
    expect(read(m, "upper arms lean").world).toBeCloseTo(45, 6);
  });

  it("one arm pointing at the camera: the other alone, and its 3D reading alone, so the two never differ by more than its limit", () => {
    const m = once(towardsPhone());
    expect(read(m, "left upper arm lean").flat).toBeNull();
    expect(read(m, "left upper arm lean").world).toBeCloseTo(90, 6);
    // The hanging arm stands 2 cm out at the elbow: 4.1 degrees.
    const right = read(m, "right upper arm lean");
    expect(right.flat).toBeCloseTo(4.09, 2);
    expect(read(m, "upper arms lean").flat).toBeCloseTo(right.flat ?? Number.NaN, 9);
    expect(read(m, "upper arms lean").world).toBeCloseTo(right.world ?? Number.NaN, 9);
  });

  it("one arm hidden: the other alone", () => {
    const m = once(raisedSide(), { hidden: [KP.right_elbow] });
    expect(read(m, "upper arms lean").flat).toBeCloseTo(90, 6);
    expect(read(m, "upper arms lean").world).toBeCloseTo(90, 6);
  });

  it("neither arm on the picture: no flat reading, and in 3D the middle of both", () => {
    const m = once(facing(0, 0, 0, true));
    expect(read(m, "upper arms lean").flat).toBeNull();
    expect(read(m, "upper arms lean").world).toBeCloseTo(90, 6);
  });

  it("neither arm seen at all: nothing", () => {
    const m = once(raisedSide(), { hidden: [KP.left_elbow, KP.right_elbow] });
    expect(read(m, "upper arms lean")).toEqual({ flat: null, world: null, shown: null, off: null });
  });

  it("is read from its sides, so the engine's own limits are set from the measures read from the body alone, the list before it", () => {
    const own = ["left heel lift", "right heel lift", "left hip over toes", "right hip over toes", "hips up the picture", "shoulders up the picture", "hips over the middle", "shoulders over hands", "hands over shoulders", "left hand up the picture", "right hand up the picture", "left arm round", "right arm round"];
    expect(MEASURE_LIST.map((m) => m.name).filter((n) => !BODY_MEASURES.some((b) => b.name === n))).toEqual([
      ...own,
      "upper arms lean",
      "both hips",
      "heels lift",
      "hips over toes",
      "forearms lean",
      "both elbows",
      "wrists height",
      "both knees",
      "thighs lean",
      "shins lean",
      "hands up the picture",
      "arms round",
      "higher upper arm lean",
      "higher arm elbow",
      "straighter elbow",
      "more bent knee",
      "more bent knee thigh lean",
    ]);
    expect(BODY_MEASURES.length).toBe(MEASURE_LIST.length - 30);
  });
});

describe("the arm raised higher, read whole (54s-i): its lean and that same arm's elbow, never the other arm's", () => {
  // Side on, the left arm pressed straight overhead and the right held straight out forward at level for balance, as a
  // one-arm kettlebell push press holds the free arm.
  const oneArmUp = (bent = false): P[] => {
    const body = standingSide();
    body[KP.left_elbow] = bent ? [-0.1, -0.78, -0.1] : [0, -0.78, -0.1];
    body[KP.left_wrist] = bent ? [-0.33, -0.86, -0.1] : [0, -1.03, -0.1];
    body[KP.right_elbow] = [-0.28, -0.5, 0.1];
    body[KP.right_wrist] = [-0.53, -0.5, 0.1];
    return body;
  };

  it("one arm overhead, the free arm out at level: the higher arm's lean is the raised arm's, not the middle of the two", () => {
    const m = once(oneArmUp());
    expect(read(m, "left upper arm lean").flat).toBeCloseTo(180, 6);
    expect(read(m, "right upper arm lean").flat).toBeCloseTo(90, 6);
    expect(read(m, "upper arms lean").flat).toBeCloseTo(135, 6);
    expect(read(m, "higher upper arm lean").flat).toBeCloseTo(180, 6);
    expect(read(m, "higher upper arm lean").world).toBeCloseTo(180, 6);
  });

  it("the raised arm's elbow bent while the free arm is held straight: the higher arm's elbow is the bent one, never the straighter", () => {
    const m = once(oneArmUp(true));
    const raised = read(m, "left elbow");
    expect(read(m, "right elbow").flat).toBeCloseTo(180, 6);
    expect(raised.flat).toBeLessThan(130);
    expect(read(m, "higher arm elbow")).toEqual(raised);
  });

  it("the raised arm refused on the picture (pointing at the camera): no flat reading of it, never the free arm's on the picture", () => {
    const body = oneArmUp();
    // The left arm raised straight towards the camera instead, read in 3D only; the free arm lies across the picture.
    body[KP.left_elbow] = [0, -0.56, -0.28];
    body[KP.left_wrist] = [0, -0.62, -0.53];
    const m = once(body);
    const raised = read(m, "left upper arm lean");
    expect(raised.flat).toBeNull();
    expect(raised.world ?? 0).toBeGreaterThan(100);
    expect(read(m, "higher upper arm lean")).toEqual(raised);
    expect(read(m, "higher arm elbow")).toEqual(read(m, "left elbow"));
  });

  it("neither arm seen at all: nothing", () => {
    const m = once(oneArmUp(), { hidden: [KP.left_elbow, KP.right_elbow] });
    expect(read(m, "higher upper arm lean")).toEqual({ flat: null, world: null, shown: null, off: null });
    expect(read(m, "higher arm elbow")).toEqual({ flat: null, world: null, shown: null, off: null });
  });

  it("the raised arm unread for a moment while the free arm is read: no reading, never the free arm's; past half a second, the free arm", () => {
    const hidden = { hidden: [KP.left_elbow, KP.left_wrist] };
    const frames = [frame(0, oneArmUp()), frame(100, oneArmUp(), hidden), frame(300, oneArmUp(), hidden), frame(400, oneArmUp()), frame(500, oneArmUp(), hidden), frame(1100, oneArmUp(), hidden)];
    const lean = measure(frames).map((m) => read(m, "higher upper arm lean").flat);
    expect(lean[0]).toBeCloseTo(180, 6);
    expect([lean[1], lean[2]]).toEqual([null, null]);
    expect(lean[3]).toBeCloseTo(180, 6);
    expect(lean[4]).toBeNull();
    // Unread for 0.7 s since it was last read: the free arm, out at level.
    expect(lean[5]).toBeCloseTo(90, 6);
  });

  it("both arms overhead holding one bar, 2 degrees apart, the higher one unread for a moment: the other arm at once, never a moment unread (round one, L1)", () => {
    const bothUp = oneArmUp();
    // The right arm at 178 from hanging, its elbow and wrist straight up from its shoulder (0, -0.5, 0.1) but 2 degrees back.
    bothUp[KP.right_elbow] = [-0.0098, -0.7798, 0.1];
    bothUp[KP.right_wrist] = [-0.0185, -1.0297, 0.1];
    const lean = measure([frame(0, bothUp), frame(100, bothUp, { hidden: [KP.left_elbow, KP.left_wrist] })]).map((m) => read(m, "higher upper arm lean").flat);
    expect(lean[0]).toBeCloseTo(180, 6);
    expect(lean[1]).toBeCloseTo(178, 1);
  });

  /** Both arms up, then the right one let down to hanging while the left stays overhead. */
  const upBoth = (): P[] => {
    const body = oneArmUp();
    body[KP.right_elbow] = [0, -0.78, 0.1];
    body[KP.right_wrist] = [0, -1.03, 0.1];
    return body;
  };
  const rightDown = (): P[] => {
    const body = oneArmUp();
    body[KP.right_elbow] = [0, -0.22, 0.1];
    body[KP.right_wrist] = [0, 0.03, 0.1];
    return body;
  };
  const leftGone = { hidden: [KP.left_elbow, KP.left_wrist] };

  it("an arm unread and found again overhead as the other has just come down: the arm that came down, no second raise (54p, a halo)", () => {
    const frames = [frame(0, upBoth()), frame(100, upBoth(), leftGone), frame(300, rightDown(), leftGone), frame(700, rightDown(), leftGone), frame(800, rightDown()), frame(900, rightDown()), frame(2400, rightDown())];
    const lean = measure(frames).map((m) => read(m, "higher upper arm lean").flat);
    expect(lean[3]).toBeCloseTo(0, 6);
    expect([lean[4], lean[5]].map((x) => Math.round(x ?? -1))).toEqual([0, 0]);
    // Still up a second and a half after it was found: a raise of its own.
    expect(lean[6]).toBeCloseTo(180, 6);
  });

  it("but the higher arm where the other had not come down, or where it was never in view before (a far arm seen side on)", () => {
    const stillDown = [frame(0, rightDown()), frame(100, rightDown(), leftGone), frame(800, rightDown(), leftGone), frame(900, rightDown())];
    expect(measure(stillDown).map((m) => Math.round(read(m, "higher upper arm lean").flat ?? -1))).toEqual([180, -1, 0, 180]);
    const firstSeen = [frame(0, upBoth(), leftGone), frame(300, rightDown(), leftGone), frame(400, rightDown())];
    expect(measure(firstSeen).map((m) => Math.round(read(m, "higher upper arm lean").flat ?? -1))).toEqual([180, 0, 180]);
  });

  it("both arms read, the raised one lowered below the free arm: the free arm, at once", () => {
    const lowered = oneArmUp();
    lowered[KP.left_elbow] = [0, -0.22, -0.1];
    lowered[KP.left_wrist] = [0.02, 0.04, -0.1];
    const lean = measure([frame(0, oneArmUp()), frame(100, lowered)]).map((m) => read(m, "higher upper arm lean").flat);
    expect(lean[1]).toBeCloseTo(90, 6);
  });
});

describe("both forearms and both elbows (54m-i): each read from its sides, and each side its own measure", () => {
  // Side on, the left arm curled, its forearm level in front of the body, and the right hanging.
  const curledSide = (): P[] => {
    const body = standingSide();
    body[KP.left_wrist] = [-0.25, -0.25 + 0.3, -0.1];
    return body;
  };

  it("both arms on the picture: the middle of the two, and each side's own", () => {
    const m = once(curledSide());
    const left = read(m, "left forearm lean").flat ?? Number.NaN;
    const right = read(m, "right forearm lean").flat ?? Number.NaN;
    expect(read(m, "forearms lean").flat).toBeCloseTo((left + right) / 2, 6);
    const le = read(m, "left elbow").flat ?? Number.NaN;
    const re = read(m, "right elbow").flat ?? Number.NaN;
    expect(read(m, "both elbows").flat).toBeCloseTo((le + re) / 2, 6);
  });

  it("one measure of both sides names its sides' own, and any other measure is itself", () => {
    expect([sideOf("forearms lean", "left"), sideOf("forearms lean", "right"), sideOf("both elbows", "left"), sideOf("upper arms lean", "right"), sideOf("trunk lean", "left")]).toEqual([
      "left forearm lean",
      "right forearm lean",
      "left elbow",
      "right upper arm lean",
      "trunk lean",
    ]);
  });
});

describe("both hips as one angle (54f): the hips the picture shows, flat and in 3D from the same hips", () => {
  // Seated side on, the right thigh lowered 30 degrees below level, its shin carried with it: the left hip 90, the right 120.
  const oneRaised = (): P[] => {
    const body = seated();
    const [dx, dy] = [0.42 - 0.42 * Math.cos(Math.PI / 6), 0.42 * Math.sin(Math.PI / 6)];
    for (const i of [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index]) {
      const [x, y, z] = body[i] ?? [0, 0, 0];
      body[i] = [x + dx, y + dy, z];
    }
    return body;
  };

  it("both hips on the picture: the middle of the two", () => {
    const m = once(oneRaised());
    expect(read(m, "left hip").flat).toBeCloseTo(90, 6);
    expect(read(m, "right hip").flat).toBeCloseTo(120, 6);
    expect(read(m, "both hips").flat).toBeCloseTo(105, 6);
    expect(read(m, "both hips").world).toBeCloseTo(105, 6);
  });

  it("one hip hidden: the other alone, flat and in 3D", () => {
    const m = once(oneRaised(), { hidden: [KP.right_knee] });
    expect(read(m, "right hip").flat).toBeNull();
    expect(read(m, "both hips").flat).toBeCloseTo(90, 6);
    expect(read(m, "both hips").world).toBeCloseTo(90, 6);
  });

  it("neither seen: nothing", () => {
    const m = once(oneRaised(), { hidden: [KP.left_knee, KP.right_knee] });
    expect(read(m, "both hips")).toEqual({ flat: null, world: null, shown: null, off: null });
  });
});

describe("the same body, seen differently, measures the same", () => {
  const base = once(seated());
  // But a place on the picture itself (54h, the hips'), which is where the picture has them and nothing of the body: only how
  // far it moves while the phone stands still means anything.
  const same = (other: MeasuredBody, which: "flat" | "world" | "both"): void => {
    for (const { name } of MEASURE_LIST.filter((m) => !/ (up the picture|over the middle)$/.test(m.name))) {
      const a = read(base, name);
      const b = read(other, name);
      // Within a ten-thousandth of a degree (or of a length): an angle near 0 or 180 is where
      // the rounding of the turned points shows most.
      const near = (x: number | null, y: number | null): boolean => (x === null) === (y === null) && (x === null || y === null || Math.abs(x - y) < 1e-4);
      if (which !== "world") expect([name, "flat", near(a.flat, b.flat)]).toEqual([name, "flat", true]);
      if (which !== "flat") expect([name, "3D", near(a.world, b.world)]).toEqual([name, "3D", true]);
    }
  };

  it("a wide picture and a tall one", () => {
    same(once(seated(), { aspect: 16 / 9 }), "both");
  });

  it("nearer the phone and further from it", () => {
    same(once(seated(), { size: 0.2 }), "both");
    same(once(seated(), { size: 0.8, at: [0.3, 0.6] }), "both");
  });

  it("a child: every length 0.6 times", () => {
    const child = once(seated().map((p) => [p[0] * 0.6, p[1] * 0.6, p[2] * 0.6]));
    same(child, "both");
    expect(child.leg).toBeCloseTo(0.84 * 0.6, 9);
  });

  it("the phone turned 20° in its own plane, with down turned the same", () => {
    const turned = seated().map((p) => rotateInPicture(p, 20));
    const down = rotateInPicture([0, 1, 0], 20);
    same(once(turned, { down }), "both");
  });

  it("the phone tipped back 30°: the 3D readings are the same; flat, a height is shown at cos 30° at most", () => {
    const tipped = seated().map((p) => pitch(p, 30));
    const down = pitch([0, 1, 0], 30);
    const m = once(tipped, { down });
    same(m, "world");
    const hips = read(m, "hips height");
    expect(hips.shown).toBeLessThanOrEqual(Math.cos(Math.PI / 6) + 1e-9);
    expect(hips.shown).toBeGreaterThan(0.5);
    expect(read(once(seated()), "hips height").shown).toBeGreaterThan(0.94);
  });
});

describe("what decides nothing", () => {
  it("a refused wrist takes every measure of it, and nothing else", () => {
    const m = once(seated(), { hidden: [KP.left_wrist] });
    const of = ["left elbow", "left forearm lean", "left wrist height", "hands apart", "elbows, left against right", "forearms, left against right", "wrist heights, left against right"];
    for (const { name } of MEASURE_LIST) {
      const r = read(m, name);
      if (of.includes(name)) expect([name, r.flat, r.world]).toEqual([name, null, null]);
    }
    expect(read(m, "left knee").flat).toBeCloseTo(90, 6);
    expect(read(m, "right elbow").world).toBeCloseTo(90, 6);
  });

  it("with no foot ever seen there is no floor, so no height; the rest is read", () => {
    const feet = [KP.left_heel, KP.right_heel, KP.left_foot_index, KP.right_foot_index];
    const m = once(seated(), { hidden: feet });
    expect(read(m, "hips height")).toEqual({ flat: null, world: null, shown: null, off: null });
    expect(read(m, "left knee").flat).toBeCloseTo(90, 6);
    expect(read(m, "hands apart").world).toBeCloseTo(0.4, 6);
  });

  it("without down, no lean and no height; the joints are read", () => {
    const m = once(seated(), { down: null });
    expect(read(m, "trunk lean")).toEqual({ flat: null, world: null, shown: null, off: null });
    expect(read(m, "hips height")).toEqual({ flat: null, world: null, shown: null, off: null });
    expect(read(m, "left knee").world).toBeCloseTo(90, 6);
  });

  it("a flat reading is never given without its 3D one", () => {
    for (const m of [once(seated()), once(lyingHeadToCamera()), once(seated(), { hidden: [KP.left_wrist, KP.right_knee] })]) {
      for (const r of m.readings.values()) if (r.flat !== null) expect(r.world).not.toBeNull();
    }
  });
});

describe("the floor stays where the feet stood", () => {
  const far = [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index];
  /** Standing side on, the far leg hidden; from 1 s the near thigh is raised 45° forward with
   *  the shin hanging from it, so the foot leaves the floor. */
  const knee = 0.42 * Math.SQRT1_2;
  const liftedLeft = (): P[] => {
    const body = standingSide();
    body[KP.left_knee] = [-knee, knee, -0.1];
    body[KP.left_ankle] = [-knee, knee + 0.42, -0.1];
    body[KP.left_heel] = [-knee + 0.06, knee + 0.48, -0.1];
    body[KP.left_foot_index] = [-knee - 0.13, knee + 0.48, -0.1];
    return body;
  };
  const oneLeg = Array.from({ length: 91 }, (_, n) => {
    const t = Math.round((n * 1000) / 30);
    return frame(t, t >= 1000 ? liftedLeft() : standingSide(), { hidden: far });
  });

  it("one foot lifted while the other is hidden: the hips stay at standing height, the lifted ankle rises", () => {
    const run = measure(oneLeg);
    const first = run[0];
    const last = run[run.length - 1];
    if (first === undefined || last === undefined) throw new Error("no frames");
    for (const which of ["flat", "world"] as const) {
      expect([which, read(last, "hips height")[which]]).toEqual([which, expect.closeTo(read(first, "hips height")[which] ?? Number.NaN, 6)]);
      expect([which, read(last, "left ankle height")[which]]).toEqual([which, expect.closeTo((0.9 - knee - 0.42) / 0.84, 6)]);
    }
  });

  /** Standing, both feet seen; the whole body rises 30 cm on the picture from 1 s, for `seconds`. */
  const rise = (seconds: number): SteadyBody[] =>
    Array.from({ length: 121 }, (_, n) => {
      const t = Math.round((n * 1000) / 30);
      const up = t >= 1000 && t < 1000 + seconds * 1000 ? 0.3 : 0;
      return frame(t, standingSide(), { at: [0.6, 0.9 - up] });
    });

  it("a jump true to gravity: half a second in the air leaves the floor where it was", () => {
    // In the air 0.5 s, so 0.31 m at the top (g t² / 8); the feet never stand still up there.
    const top = (9.81 * 0.5 ** 2) / 8;
    const run = measure(
      Array.from({ length: 121 }, (_, n) => {
        const t = Math.round((n * 1000) / 30);
        const u = (t - 1000) / 500;
        return frame(t, standingSide(), { at: [0.6, 0.9 - (u > 0 && u < 1 ? top * 4 * u * (1 - u) : 0)] });
      }),
    );
    const atTop = run.find((m) => m.t >= 1250);
    if (atTop === undefined) throw new Error("no frame");
    const up = top * 4 * ((atTop.t - 1000) / 500) * (1 - (atTop.t - 1000) / 500);
    expect(read(atTop, "hips height").flat).toBeCloseTo((0.9 + up) / 0.84, 6);
    expect(read(atTop, "hips height").world).toBeCloseTo((0.9 + up) / 0.84, 6);
  });

  // Round one's re-check: the floor moves at once to feet that stand still 0.3 s with straight knees, and a long leg's
  // jump keeps its feet within a foot lifted (a twentieth of the leg) of one height longest: 0.27 s with a 1.2 m leg.
  it.each([0.84, 1.0, 1.2])("a jump of 10 to 60 cm with a %s m leg, seen 60 times a second: the floor stays where the feet stood, in every picture", (leg) => {
    const k = leg / 0.84;
    const body = standingSide().map((p): P => [p[0] * k, p[1] * k, p[2] * k]);
    for (const metres of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
      const flight = 2 * Math.sqrt((2 * metres) / 9.81);
      for (const phase of [0, 4, 8, 12]) {
        const up = (t: number): number => {
          const u = (t - 1000 - phase) / (flight * 1000);
          return u > 0 && u < 1 ? metres * 4 * u * (1 - u) : 0;
        };
        const run = measure(Array.from({ length: 150 }, (_, n) => frame(Math.round((n * 1000) / 60), body, { at: [0.6, 0.7 - up(Math.round((n * 1000) / 60))] })));
        for (const m of run.filter((x) => x.t >= 1000)) {
          const hips = (0.9 * k + up(m.t)) / leg;
          expect([metres, phase, m.t, read(m, "hips height").flat]).toEqual([metres, phase, m.t, expect.closeTo(hips, 6)]);
          expect([metres, phase, m.t, read(m, "hips height").world]).toEqual([metres, phase, m.t, expect.closeTo(hips, 6)]);
        }
      }
    }
  });

  it("both feet seen higher for longer than a jump: the floor moves up to them", () => {
    const run = measure(rise(3));
    const later = run.find((m) => m.t >= 2200);
    if (later === undefined) throw new Error("no frame");
    expect(read(later, "hips height").flat).toBeCloseTo(0.9 / 0.84, 6);
    expect(read(later, "hips height").world).toBeCloseTo(0.9 / 0.84, 6);
  });

  it("a clock that goes back forgets the floor and the lengths", () => {
    // The same body 10 cm higher on the picture after the clock goes back: a floor kept from
    // before would put the hips 10 cm higher above it.
    const floor = new BodyMeasures();
    floor.next(frame(5000, standingSide()));
    const back = floor.next(frame(1000, standingSide(), { at: [0.6, 0.8] }));
    expect(read(back, "hips height").flat).toBeCloseTo(0.9 / 0.84, 6);
    expect(read(back, "hips height").world).toBeCloseTo(0.9 / 0.84, 6);
    // A child's body after it: lengths kept from before would be the middle of both.
    const lengths = new BodyMeasures();
    lengths.next(frame(5000, standingSide()));
    const child = lengths.next(frame(1000, standingSide().map((p): P => [p[0] * 0.6, p[1] * 0.6, p[2] * 0.6])));
    expect(child.leg).toBeCloseTo(0.84 * 0.6, 9);
    expect(child.trunk).toBeCloseTo(0.5 * 0.6, 9);
  });

  it("no height while no foot is in view; no foot seen for longer than 3 s forgets the floor", () => {
    const feet = [KP.left_heel, KP.right_heel, KP.left_foot_index, KP.right_foot_index];
    const after = (gap: number): number | null => {
      const m = new BodyMeasures();
      m.next(frame(0, standingSide(), { hidden: far }));
      expect(read(m.next(frame(gap / 2, standingSide(), { hidden: feet })), "hips height").flat).toBeNull();
      return read(m.next(frame(gap, liftedLeft(), { hidden: far })), "hips height").flat;
    };
    // The near foot comes back lifted: within 3 s the floor is where it stood; after, the lifted
    // foot is all there is to stand on.
    expect(after(2900)).toBeCloseTo(0.9 / 0.84, 6);
    expect(after(3100)).toBeCloseTo((0.9 - (0.9 - knee - 0.48)) / 0.84, 6);
  });

  // 52a-ii-b-i: near the floor the model's foot points wander. On a man's own video with the phone on the floor, his
  // heel and toes slid 4 to 5 cm down the picture together on the way down and up of each squat, and a floor taken at
  // once from the lowest of them lay up to 8 cm under his feet while he stood.
  /** Standing side on, the far leg hidden; for `slide` (ms from 1 s) the near heel and toes drawn `cm` lower on the
   *  picture, their 3D points and the hips where they were. */
  const sliding = (cm: number, slide: number): SteadyBody[] =>
    Array.from({ length: 121 }, (_, n) => {
      const t = Math.round((n * 1000) / 30);
      const on = t >= 1000 && t < 1000 + slide;
      return frame(t, standingSide(), { hidden: far, raise: on ? { points: [KP.left_heel, KP.left_foot_index], metres: -cm / 100 } : { points: [], metres: 0 } });
    });

  it("the foot points sliding 6 cm down the picture for 0.3 s, the body where it was: the floor stays, the hips at standing height", () => {
    for (const m of measure(sliding(6, 300))) {
      expect([m.t, read(m, "hips height").flat]).toEqual([m.t, expect.closeTo(0.9 / 0.84, 6)]);
    }
  });

  it("the foot points standing still 6 cm lower, the legs straight, for 0.3 s or more: a step, and the floor moves to them then", () => {
    const run = measure(sliding(6, 2900));
    const before = run.filter((m) => m.t < 1000 + MEASURE_LIMITS.floorStill);
    const after = run.filter((m) => m.t >= 1000 + MEASURE_LIMITS.floorStill + 40);
    expect(after.length).toBeGreaterThan(20);
    for (const m of before) expect([m.t, read(m, "hips height").flat]).toEqual([m.t, expect.closeTo(0.9 / 0.84, 6)]);
    for (const m of after) expect([m.t, read(m, "hips height").flat]).toEqual([m.t, expect.closeTo(0.96 / 0.84, 6)]);
  });

  it("a step down, or nearer the phone: the whole body 10 cm lower on the picture, its legs as they were: the floor follows at once", () => {
    const run = measure(
      Array.from({ length: 91 }, (_, n) => {
        const t = Math.round((n * 1000) / 30);
        return frame(t, standingSide(), { hidden: far, at: [0.6, t < 1000 ? 0.9 : 1.0] });
      }),
    );
    for (const m of run) {
      expect([m.t, read(m, "hips height").flat]).toEqual([m.t, expect.closeTo(0.9 / 0.84, 6)]);
      expect([m.t, read(m, "hips height").world]).toEqual([m.t, expect.closeTo(0.9 / 0.84, 6)]);
    }
  });
});

describe("the body's own leg and trunk do not change while it is followed (52a-ii-b-i)", () => {
  /** The side-on body with its far (right) thigh read 0.30 m long in 3D and the knee bent, as the model read a man's
   *  far leg at the bottom of a squat seen from the side (0.28 m against 0.41 standing). */
  const farLegShort = (): P[] => {
    const body = standingSide();
    body[KP.right_knee] = [-0.3, 0, 0.1];
    body[KP.right_ankle] = [-0.3, 0.42, 0.1];
    body[KP.right_heel] = [-0.24, 0.48, 0.1];
    body[KP.right_foot_index] = [-0.43, 0.48, 0.1];
    return body;
  };

  it("standing straight 2 s, then the far leg read short and bent for 4 s: the leg stays the body's own, 0.84 m", () => {
    const run = measure(
      Array.from({ length: 181 }, (_, n) => {
        const t = Math.round((n * 1000) / 30);
        return frame(t, t < 2000 ? standingSide() : farLegShort());
      }),
    );
    for (const m of run) expect([m.t, m.leg]).toEqual([m.t, expect.closeTo(0.84, 9)]);
  });

  it("a body never seen with a straight knee takes the middle of every reading of its leg", () => {
    expect(once(seated()).leg).toBeCloseTo(0.84, 9);
  });

  it("alone, the measures keep the one before's leg and trunk for a body new within 3 s: the lock tells them a new person begins (52d-i)", () => {
    // An adult seen for a second, then nobody for 1.9 s, then a child: the middle is still the adult's, until the child's
    // readings are the most. In every run of the engine the lock (`OnePerson`) comes first and marks a body that came all
    // at once as a new person (`fresh`), and the measures start afresh with it (below; onePerson.test.ts on real videos).
    const m = new BodyMeasures();
    for (let n = 0; n <= 30; n++) m.next(frame(Math.round((n * 1000) / 30), standingSide()));
    m.next(frame(2000, standingSide(), { hidden: Array.from({ length: 33 }, (_, i) => i) }));
    const child = m.next(frame(2900, standingSide().map((p): P => [p[0] * 0.6, p[1] * 0.6, p[2] * 0.6])));
    expect(child.leg).toBeCloseTo(0.84, 9);
    expect(child.trunk).toBeCloseTo(0.5, 9);
  });

  it("a new person (fresh) is measured afresh at once: a child after an adult has the child's own leg and trunk", () => {
    const m = new BodyMeasures();
    for (let n = 0; n <= 30; n++) m.next(frame(Math.round((n * 1000) / 30), standingSide()));
    const fresh = { ...frame(1100, standingSide().map((p): P => [p[0] * 0.6, p[1] * 0.6, p[2] * 0.6])), fresh: true };
    const child = m.next(fresh);
    expect(child.leg).toBeCloseTo(0.84 * 0.6, 9);
    expect(child.trunk).toBeCloseTo(0.5 * 0.6, 9);
    expect(child.fresh).toBe(true);
  });

  it("a body unseen for longer than 3 s is taken afresh: a child after an adult has the child's own leg and trunk", () => {
    const m = new BodyMeasures();
    m.next(frame(0, standingSide()));
    m.next(frame(1500, standingSide(), { hidden: Array.from({ length: 33 }, (_, i) => i) }));
    const child = m.next(frame(3100, standingSide().map((p): P => [p[0] * 0.6, p[1] * 0.6, p[2] * 0.6])));
    expect(child.leg).toBeCloseTo(0.84 * 0.6, 9);
    expect(child.trunk).toBeCloseTo(0.5 * 0.6, 9);
  });
});

// 54h, the calf raise: a heel's lift over its own toes, a hip over its own foot's toes and the hips' place on the picture
// itself, none of them over the floor. A heel hanging off a step lies under its toes and reads below 0; the floor, which
// follows the lowest heel or toes, would have moved with it.
describe("the heels' lift and the hips over the toes (54h): each read against the same foot's toes, never the floor", () => {
  const LEG = 0.84;
  /** The side-on standing body up on its toes: the heels `heel` metres up, everything above the feet `body` metres up
   *  (about three quarters of the heel's rise, the ankle being nearer the toes), the toes where they stood. */
  const raised = (heel: number, body: number): P[] => {
    const b = standingSide();
    const toes = new Set<number>([KP.left_foot_index, KP.right_foot_index]);
    const heels = new Set<number>([KP.left_heel, KP.right_heel]);
    return b.map((p, i): P => (toes.has(i) ? p : heels.has(i) ? [p[0], p[1] - heel, p[2]] : [p[0], p[1] - body, p[2]]));
  };
  const flat = (m: MeasuredBody, name: MeasureName): number => read(m, name).flat ?? Number.NaN;

  it("standing flat the heel lies level with its toes; 8 cm up on the toes, 8 cm over them, on the picture and in 3D", () => {
    const down = once(standingSide());
    const up = once(raised(0.08, 0.06));
    for (const name of ["left heel lift", "right heel lift", "heels lift"] as const) {
      expect([name, flat(down, name)]).toEqual([name, expect.closeTo(0, 6)]);
      expect([name, flat(up, name), read(up, name).world]).toEqual([name, expect.closeTo(0.08 / LEG, 6), expect.closeTo(0.08 / LEG, 6)]);
    }
  });

  it("a heel hanging off a step, under its toes, reads below 0", () => {
    expect(flat(once(raised(-0.04, 0)), "heels lift")).toBeCloseTo(-0.04 / LEG, 6);
  });

  it("the hips over the toes and the hips up the picture both rise as far as the body is carried up", () => {
    const down = once(standingSide());
    const up = once(raised(0.08, 0.06));
    expect(flat(up, "hips over toes") - flat(down, "hips over toes")).toBeCloseTo(0.06 / LEG, 6);
    expect(flat(up, "hips up the picture") - flat(down, "hips up the picture")).toBeCloseTo(0.06 / LEG, 6);
  });

  it("the hips up the picture is the picture's own place: the same body drawn lower on the picture reads lower, where the hips over the toes does not move", () => {
    const here = once(standingSide());
    const lower = once(standingSide(), { at: [0.6, 0.95] });
    expect(flat(here, "hips up the picture") - flat(lower, "hips up the picture")).toBeCloseTo(0.05 / LEG, 6);
    expect(flat(here, "hips over toes") - flat(lower, "hips over toes")).toBeCloseTo(0, 6);
  });

  it("the shoulders up the picture (54u) is its own place too, and the shoulders over the hands is not: the same body drawn lower on the picture", () => {
    const here = once(standingSide());
    const lower = once(standingSide(), { at: [0.6, 0.95] });
    expect(flat(here, "shoulders up the picture") - flat(lower, "shoulders up the picture")).toBeCloseTo(0.05 / LEG, 6);
    expect(flat(here, "shoulders over hands")).toBeCloseTo(flat(lower, "shoulders over hands"), 6);
  });

  it("the hips over the middle (54q-i) moves as the hips up the picture does, and a leg read 4% shorter moves it by no more than 4% of its way from the middle", () => {
    const [here, lower] = [once(standingSide()), once(standingSide(), { at: [0.6, 0.95] })];
    const moved = (name: MeasureName): number => flat(here, name) - flat(lower, name);
    expect(moved("hips over the middle")).toBeCloseTo(moved("hips up the picture"), 6);
    const wobble = (name: MeasureName): number => Math.abs(flat(here, name) / 0.96 - flat(here, name));
    expect(wobble("hips over the middle")).toBeLessThan(wobble("hips up the picture") / 2);
  });

  it("a hand up the picture (54q-ii) is its own place too, in trunks, and read whether or not the picture and the 3D points agree on the arm", () => {
    const here = once(standingSide());
    const lower = once(standingSide(), { at: [0.6, 0.95] });
    const hand = (m: typeof here): number => flat(m, "left hand up the picture");
    // The same move, in trunks where the shoulders' is in legs.
    expect((hand(here) - hand(lower)) * (here.trunk ?? 0)).toBeCloseTo((flat(here, "shoulders up the picture") - flat(lower, "shoulders up the picture")) * (here.leg ?? 0), 6);
    expect(read(here, "left hand up the picture").off).toBe(0);
  });

  it("a heel drawn higher than its 3D place (the phone above it, the heel further away) reads higher on the picture, the 3D reading not", () => {
    const m = once(standingSide(), { raise: { points: [KP.left_heel, KP.right_heel], metres: 0.03 } });
    expect(flat(m, "heels lift")).toBeCloseTo(0.03 / LEG, 6);
    expect(read(m, "heels lift").world).toBeCloseTo(0, 6);
  });

  it("they are a foot's own measures (FOOT_MEASURES), read in legs, and set none of the engine's own limits", () => {
    expect([...FOOT_MEASURES].sort()).toEqual(["heels lift", "hips over toes", "hips up the picture", "left heel lift", "left hip over toes", "right heel lift", "right hip over toes"]);
    for (const name of FOOT_MEASURES) expect([name, MEASURE_LIST.find((m) => m.name === name)?.unit, BODY_MEASURES.some((m) => m.name === name)]).toEqual([name, "legs", false]);
  });
});
