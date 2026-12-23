// The laurel wreath's leaves and the torch, drawn once for every screen that shows them: Achievements' level and its lanes
// (35c-iii), and the camera screen's lane (53p).

/** The wreath's sixteen leaves in a box 78 by 78: eight up each side, each turned along the ring. */
export const WREATH_BOX = 78;
export const WREATH_LEAVES: readonly { readonly x: number; readonly y: number; readonly turn: number }[] = [-1, 1].flatMap((side) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = ((105 + i * 19) * Math.PI) / 180;
    return { x: 39 - side * 33 * Math.cos(a), y: 39 + 33 * Math.sin(a), turn: side * (i * 19 + 15) };
  }),
);

/** The torch in a box 18 by 24: the light round it, the flame, its pale heart. */
export const TORCH_BOX = { width: 18, height: 24 } as const;
export const TORCH = {
  light: "M9 0 C11.5 5 17 7.5 17 14 C17 19.5 13.5 24 9 24 C4.5 24 1 19.5 1 14 C1 10 4 7.5 5 4.5 C6 7.5 7.5 8.5 8 9.5 C9.5 6.5 8.8 3.5 9 0Z",
  flame: "M9 1 C11 6 16 8 16 14 C16 19 13 23 9 23 C5 23 2 19 2 14 C2 10 5 8 6 5 C7 8 8 9 8.5 10 C10 7 9 4 9 1Z",
  heart: "M9 11 C10 13 12 14 12 17 C12 19 10.5 21 9 21 C7.5 21 6 19 6 17 C6 15 8 14 9 11Z",
} as const;
