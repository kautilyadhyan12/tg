// The video check (ROADMAP 54j; scripts/videoCheck.ts), every class of case made up here from nothing: a still room, a
// jump to another take, a caption that changes, the same picture repeated, a fade, a camera that slides, zooms, turns or
// shakes, a plain wall, feet outside the picture, a person filling the picture. Kd's real videos are judged in videoCheckVideos.test.ts.
import type { MovementFrame, VideoCheckRow, VideoCheckSignals } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { FAULTS, VIDEO_CHECK_LIMITS as L, judgeVideo, roundSignals, verdictLine, type VideoVerdict } from "../scripts/videoCheck.js";
import { ASPECT, SIZE, feed, numbers, standing } from "./helpers/body.js";

const FPS = 30;
type Row = [number, number | null, number | null, number | null, number, number, number | null, number | null, number | null, number | null, number | null, number | null, number | null, number | null];

interface Made {
  readonly signals: VideoCheckSignals;
  readonly frames: MovementFrame[];
}

/** `seconds` of a still phone on a standing body: the room changes a little each frame, as a real one does (light, the
 *  picture's own grain), and does not move. From the first second on each row says how the room moved over the second
 *  before it (no move) and how much it changed since. `edit` changes any frame's row or body. */
function video(seconds: number, edit?: (i: number, row: Row, t: number) => void, body?: Parameters<typeof feed>[2]): Made {
  const grain = numbers(3);
  const fed = feed(seconds, FPS, body);
  const rows: VideoCheckRow[] = fed.map((f, i) => {
    const change = i === 0 ? null : 0.0008 + grain() * 0.0008;
    const since = i < FPS ? null : 0.05 + grain() * 0.03;
    const moved = i >= FPS;
    const patches = i === 0 ? null : grain() * 0.05;
    const row: Row = [f.t, change, i === 0 ? null : 0.002, change, 0.5, 0.2, moved ? 0 : null, moved ? 0 : null, moved ? 1 : null, moved ? 0 : null, moved ? 200 : null, since, since, patches];
    edit?.(i, row, f.t / 1000);
    return row;
  });
  const frames = fed.map((f): MovementFrame => ({ t: f.t, aspect: ASPECT, down: null, people: f.person === null ? [] : [f.person] }));
  return { signals: { label: "made", picture: { width: 1080, height: 1920 }, fps: FPS, frames: rows }, frames };
}

/** The standing body laid on the picture at another size (picture heights a metre): nearer the phone, or zoomed. */
const shake = numbers(11);
const standingAt = (world: readonly (readonly number[])[], size: number): ReturnType<typeof standing> => standing(world, shake, size);

const judged = (m: Made): VideoVerdict => judgeVideo(roundSignals(m.signals), m.frames);
/** The made video's last frame, in seconds: 8 s at 30 frames a second ends at 7.97 s. */
const END = (feed(8, FPS).at(-1)?.t ?? 0) / 1000;
const kinds = (v: VideoVerdict): string[] => v.findings.map((f) => f.kind);
const faults = (v: VideoVerdict): string[] => kinds(v).filter((k) => FAULTS.some((f) => f === k));
/** The frame at a time, on this video's clock. */
const frameAt = (seconds: number): number => Math.round(seconds * FPS);
/** A body laid this far across the picture (picture widths) from the frame at `seconds` on: the same place filmed again,
 *  the person somewhere else. 0.3 of a 9:16 picture is 0.375 m at the person. */
const jumpsAt =
  (seconds: number, across = 0.3): Parameters<typeof feed>[2] =>
  (t, world, lay) => {
    const p = lay(world);
    return t < (frameAt(seconds) * 1000) / FPS - 1 ? p : { ...p, points: p.points.map((q) => [q[0] + across, q[1], q[2], q[3], q[4]]) };
  };

describe("the worst thing: a video with another take or a moving camera passes as clean", () => {
  it("one frame where the whole room changes is a jump to another take, at that frame's time, and the clean part ends before it", () => {
    const v = judged(
      video(8, (i, row) => {
        if (i === frameAt(5)) {
          row[1] = row[3] = 0.06;
          row[13] = 1;
        }
        // a second of another room after it: the change since a second before is high, and is the take's, not a fade
        if (i >= frameAt(5) && i < frameAt(6)) row[11] = 1.1;
      }),
    );
    expect(kinds(v)).toEqual(["take"]);
    expect(v.findings[0]?.from).toBeCloseTo(5, 2);
    expect(v.clean?.[0]).toBe(0);
    expect(v.clean?.[1]).toBeCloseTo(5 - 1 / FPS, 2);
  });

  it("two pictures of another take, two frames apart, are one finding from the first to the second", () => {
    const v = judged(
      video(10, (i, row) => {
        // hip_thrust_smith_1: 93% of the room's patches changed at each.
        if (i === frameAt(8.27) || i === frameAt(8.33)) {
          row[1] = row[3] = 0.063;
          row[13] = 0.93;
        }
      }),
    );
    expect(kinds(v)).toEqual(["take"]);
    expect([v.findings[0]?.from, v.findings[0]?.to]).toEqual([expect.closeTo(8.27, 1), expect.closeTo(8.33, 1)]);
  });

  it("the same place filmed again (a few of the room's patches change, the person jumps in that frame) is another take", () => {
    // l_sit_bars_2 at 3.13 s: 0.0115 where 0.0013 is usual, a fifth of the room's patches, the body 40 cm in one frame.
    const v = judged(
      video(
        6,
        (i, row) => {
          if (i > 0) row[1] = row[3] = 0.0013;
          if (i === frameAt(3.13)) {
            row[1] = row[3] = 0.0115;
            row[13] = 0.2;
          }
        },
        jumpsAt(3.13),
      ),
    );
    expect(kinds(v)).toEqual(["take"]);
    expect(v.findings[0]?.from).toBeCloseTo(3.13, 1);
  });

  it("a person filling the picture, no room left to read, is another take when the whole picture changes at once and the body jumps", () => {
    const v = judged(
      video(
        8,
        (i, row) => {
          row[1] = row[13] = null;
          if (i === frameAt(5)) row[3] = 0.08;
        },
        jumpsAt(5),
      ),
    );
    expect(kinds(v)).toEqual(["take"]);
  });

  it("a room that becomes another over a second, while the camera stands still, is a fade", () => {
    const v = judged(
      video(9, (i, row) => {
        if (i >= frameAt(3.5) && i <= frameAt(4.8)) {
          row[1] = row[3] = 0.012;
          row[11] = 0.6;
        }
      }),
    );
    expect(kinds(v)).toEqual(["fade"]);
    expect(v.clean?.[1] ?? 0).toBeGreaterThan(4.8);
  });

  it("a camera that slides, zooms or turns past a still phone's limits moves, and the clean part is outside it", () => {
    // Twice each limit in a second.
    const cases: [string, (row: Row) => void][] = [
      ["slides", (row) => (row[6] = SIZE * L.cameraMetres * 2)],
      ["zooms", (row) => (row[8] = 1 + L.cameraZoom * 2)],
      ["turns", (row) => (row[9] = L.cameraTurn * 2)],
    ];
    for (const [what, move] of cases) {
      const v = judged(
        video(8, (_, row, t) => {
          if (t >= 2 && t <= 4) move(row);
        }),
      );
      expect(kinds(v), what).toEqual(["camera"]);
      expect(v.findings[0]?.what, what).toContain(what);
      expect(v.clean?.[0] ?? 0, what).toBeGreaterThan(4);
    }
  });
});

describe("what a still phone films is clean", () => {
  it("a still room, its light and grain changing a little each frame: no finding, and the whole video is clean", () => {
    const v = judged(video(8));
    expect(v.findings).toEqual([]);
    expect(v.clean).toEqual([0, END]);
    expect(verdictLine(v)).toBe("clean");
  });

  it("a video made from few pictures, each repeated (2.5 a second shown at 30): its new pictures are its usual change, and none is a take", () => {
    // Every twelfth frame a new picture (a change of 0.004), the eleven between it the same picture again (0.00005); at
    // 4 s a new picture changes 0.012, most of its patches with it. Counted as usual, the repeated frames would make
    // 0.012 five times the usual change: only leaving them out, as the maker's repeats, keeps it no take.
    const m = video(8, (i, row) => {
      if (i === 0) return;
      row[1] = row[3] = i % 12 === 0 ? 0.004 : 0.00005;
      if (i === frameAt(4)) {
        row[1] = row[3] = 0.012;
        row[13] = 0.9;
      }
    });
    expect(frameAt(4) % 12).toBe(0);
    expect(faults(judged(m))).toEqual([]);
    expect(faults(judgeVideo(roundSignals(m.signals), m.frames, { ...L, repeated: 0 }))).toEqual(["take"]);
  });

  it("a caption, a title or a screen recording's taskbar that appears changes the room at once, but only the patches it covers, and the body does not jump: no take", () => {
    // halo_kettlebell's caption at 2.60 s (32% of the patches), the taskbar in fresh_lunge_forward_plate at 15.00 s (14%).
    for (const patches of [0.32, 0.14]) {
      const v = judged(
        video(8, (i, row) => {
          if (i > 0) row[1] = row[3] = 0.0013;
          if (i === frameAt(4)) {
            row[1] = row[3] = 0.02;
            row[13] = patches;
          }
        }),
      );
      expect(faults(v), String(patches)).toEqual([]);
    }
  });

  it("a body that jumps in one frame while the room stays as it was is no take: the model losing the person, or a mirror", () => {
    const v = judged(video(8, undefined, jumpsAt(4)));
    expect(faults(v)).toEqual([]);
  });

  it("a person filling the picture whose picture changes at once, the body not jumping, is no take: a caption over a close-up", () => {
    const v = judged(
      video(8, (i, row) => {
        row[1] = row[13] = null;
        if (i === frameAt(5)) row[3] = 0.08;
      }),
    );
    expect(faults(v)).toEqual([]);
  });

  it("in a room that hardly changes, a change under five times the floor is no take, however many of its patches changed", () => {
    // The room changes 0.0005 a frame, so 0.009 is eighteen times its usual change: only the floor (0.002, five times
    // it 0.01) keeps it no take.
    const m = video(8, (i, row) => {
      if (i > 0) row[1] = row[3] = 0.0005;
      if (i === frameAt(4)) {
        row[1] = row[3] = L.takeTimes * L.takeFloor * 0.9;
        row[13] = 1;
      }
    });
    expect(faults(judged(m))).toEqual([]);
    expect(faults(judgeVideo(roundSignals(m.signals), m.frames, { ...L, takeFloor: 0 }))).toEqual(["take"]);
  });

  it("a phone that sways back and forth, going nowhere, does not move", () => {
    // Its place sways d·sin(πt) either side, a sway every two seconds: over each second it moves d·(sin πt − sin π(t−1)).
    const d = SIZE * L.cameraMetres * 0.4;
    const v = judged(
      video(8, (i, row, t) => {
        if (i >= FPS) row[6] = d * (Math.sin(Math.PI * t) - Math.sin(Math.PI * (t - 1)));
      }),
    );
    expect(faults(v)).toEqual([]);
  });

  it("a room that changes over a second while the camera moves is the camera, never also a fade", () => {
    const v = judged(
      video(8, (_, row, t) => {
        if (t >= 2 && t <= 4) {
          row[6] = SIZE * L.cameraMetres * 2;
          row[11] = 0.9;
        }
      }),
    );
    expect(kinds(v)).toEqual(["camera"]);
  });

  it("a person who steps toward the phone and back, as in a lunge, does not make the camera move", () => {
    const v = judged(video(8, undefined, (t, world, lay) => (Math.floor(t / 1000) % 2 === 1 ? standingAt(world, SIZE * 1.1) : lay(world))));
    expect(faults(v)).toEqual([]);
  });
});

describe("a camera that moves too slowly to see in any one second", () => {
  it("a drift under the limit each second, added up past it, is a moving camera, and the clean part is no longer than the drift allows", () => {
    const each = L.cameraMetres / 4; // a quarter of a second's limit, every second
    const v = judged(
      video(8, (i, row) => {
        if (i >= FPS) row[6] = SIZE * each;
      }),
    );
    expect(kinds(v)).toEqual(["camera"]);
    expect(v.findings[0]?.what).toContain("slowly, second by second");
    const steady = v.clean === null ? 0 : v.clean[1] - v.clean[0];
    expect(steady).toBeLessThanOrEqual(L.driftMetres / each + 1);
  });

  it("a person who grows in the picture, steadily, past what a step does, is a zoom or a walk to the phone", () => {
    const v = judged(video(8, undefined, (t, world) => standingAt(world, SIZE * (1 + 0.04 * (t / 1000)))));
    expect(faults(v)).toEqual(["camera"]);
    expect(v.findings.find((f) => f.kind === "camera")?.what).toMatch(/grows \d+% in the picture .* the camera zooms, or the person walks toward the phone/);
  });
});

describe("what is told, never a fault", () => {
  it("a plain wall the room's move cannot be read on is told; the video stays clean", () => {
    const v = judged(
      video(8, (_, row, t) => {
        if (t >= 2 && t < 4) row[6] = row[7] = row[8] = row[9] = row[10] = null;
      }),
    );
    expect(kinds(v)).toEqual(["unread"]);
    expect(v.clean).toEqual([0, END]);
  });

  it("feet outside the picture for a while are told with their times; a moment of it is not", () => {
    const below = (t: number, from: number, to: number) => (t >= from * 1000 && t <= to * 1000);
    const v = judged(
      video(8, undefined, (t, world, lay) => {
        const p = lay(world);
        if (!below(t, 2, 3.5) && !below(t, 6, 6.1)) return p;
        return { ...p, points: p.points.map((q, k) => (k >= 27 ? [q[0], 1.05, q[2], q[3], q[4]] : q)) };
      }),
    );
    expect(kinds(v)).toEqual(["feet"]);
    expect([v.findings[0]?.from, v.findings[0]?.to]).toEqual([expect.closeTo(2, 1), expect.closeTo(3.5, 1)]);
    expect(v.clean).toEqual([0, END]);
  });

  it("a check and body points of different lengths are refused: they were not read from one measuring", () => {
    const m = video(4);
    expect(() => judgeVideo(m.signals, m.frames.slice(1))).toThrow("not read from the same measuring");
  });
});
