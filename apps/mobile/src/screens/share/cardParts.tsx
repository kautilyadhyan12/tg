// The pieces every share card is drawn with (ROADMAP Stage 5 39a and 39b; Kd's ninth drawing, `reviews/39-drawing/cards9.html`):
// its size, its kinds, its words with their dark edge, and KWAZO's mark. Every size is in the drawing's own points times `k`, so the
// card on the Share page and the 1080 by 1920 picture shared are one drawing. The words never grow with the phone's text
// size, which would move them off the layout Kd accepted (so plain Text, not the look's Txt, which grows).
import type { ReactNode } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import Svg, { ClipPath, Defs, G, Mask, Path, Polyline } from "react-native-svg";
import { colours } from "../../look/colours";

/** The card's own size, in the drawing's points; shared at three times it. */
export const CARD = { w: 360, h: 640 } as const;
export const PICTURE = { w: 1080, h: 1920 } as const;

/** Your photo, and a see-through Sticker, for a run and a workout alike. The drawing's Poster is not made (Kd, 2026-12-06:
 *  *"the poster thing in middle not needed other two is suffiecient"*), nor a workout's card of every exercise (Kd,
 *  2026-12-07). */
export type CardKind = "photo" | "sticker";
/** A picture made from a card: the card itself, or, for an Instagram story from Your photo (39d), the photo as the card
 *  draws it (whole, over its own blur, with its dark corners) and no words: the card's words go over it as a sticker. */
export type PictureKind = CardKind | "backdrop";
/** The cards to swipe, in the drawing's order. */
export const CARD_KINDS_SHOWN: readonly CardKind[] = ["photo", "sticker"];

/** A card's words, each letter with a dark edge so white reads on a white sky as on a dark gym (Kd's fourth drawing). The
 *  drawing's second, wider glow is left out: a phone draws one shadow a word, and two copies drew a grey box behind each
 *  number on Kd's phone (39a's walk). */
export function Words({ k, style, lines, gap = 0, children }: { k: number; style: StyleProp<TextStyle>; lines?: number; gap?: number; children: ReactNode }) {
  const edge: TextStyle = { textShadowColor: colours.cardWordEdge, textShadowOffset: { width: 0, height: k }, textShadowRadius: 3 * k };
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={[style, edge, gap === 0 ? null : { marginTop: gap }]}>
      {children}
    </Text>
  );
}

// KWAZO's mark as the drawing's `kwazo-wordmark.svg` draws it: cream letters leaning, the Z orange, the O a rounded box
// with its slot. Drawn twice, the first a step lower and dark, so it reads on a bright photo as the drawing's shadow.
const MARK_BOX = { x: -34, y: -36, w: 653, h: 172 } as const;

/** A box `w` by `h` at `x`, `y`, its corners rounded by `r`, as a path. */
function box(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `M${String(x)} ${String(y)}h${String(w)}v${String(h)}h${String(-w)}Z`;
  const a = `A${String(r)} ${String(r)} 0 0 1`;
  return `M${String(x + r)} ${String(y)}H${String(x + w - r)}${a} ${String(x + w)} ${String(y + r)}V${String(y + h - r)}${a} ${String(x + w - r)} ${String(y + h)}H${String(x + r)}${a} ${String(x)} ${String(y + h - r)}V${String(y + r)}${a} ${String(x + r)} ${String(y)}Z`;
}

function MarkShapes({ cream, orange, id }: { cream: string; orange: string; id: string }) {
  return (
    <G transform="skewX(-12)">
      <G clipPath={`url(#${id}c)`}>
        <Path d="M0.0,0.0 L30.0,0.0 L30.0,100.0 L0.0,100.0 Z" fill={cream} />
        <Path d="M28.3,84.9 L106.3,-3.1 L81.7,-24.9 L3.7,63.1 Z" fill={cream} />
        <Path d="M29.9,52.3 L83.9,126.3 L112.1,105.7 L58.1,31.7 Z" fill={cream} />
        <Path d="M263.3,120.3 L315.3,-5.7 L284.7,-18.3 L232.7,107.7 Z" fill={cream} />
        <Path d="M280.7,-5.7 L332.7,120.3 L363.3,107.7 L311.3,-18.3 Z" fill={cream} />
        <Path d="M275.0,61.0 L325.0,61.0 L329.0,76.0 L271.0,76.0 Z" fill={cream} />
        <Polyline points="124,-18 153,112 182,48 211,112 240,-18" fill="none" stroke={cream} strokeWidth={30} strokeLinejoin="miter" strokeMiterlimit={6} />
      </G>
      <Path d={box(468, 0, 96, 100, 30)} fill={cream} mask={`url(#${id}m)`} />
      <G clipPath={`url(#${id}c)`} fill={orange}>
        <Path d="M366.0,0.0 L456.0,0.0 L456.0,26.0 L366.0,26.0 Z" />
        <Path d="M362.0,74.0 L452.0,74.0 L452.0,100.0 L362.0,100.0 Z" />
        <Path d="M416.0,25.0 L456.0,25.0 L428.0,54.0 L388.0,54.0 Z" />
        <Path d="M406.0,46.0 L446.0,46.0 L418.0,75.0 L378.0,75.0 Z" />
      </G>
    </G>
  );
}

export function KwazoMark({ height, style }: { height: number; style: object }) {
  const width = (height * MARK_BOX.w) / MARK_BOX.h;
  return (
    <Svg width={width} height={height} viewBox={`${String(MARK_BOX.x)} ${String(MARK_BOX.y)} ${String(MARK_BOX.w)} ${String(MARK_BOX.h)}`} style={style} accessibilityLabel="KWAZO">
      <Defs>
        {["mark", "edge"].map((id) => (
          <G key={id}>
            <ClipPath id={`${id}c`}>
              <Path d={box(-200, 0, 1400, 100, 0)} />
            </ClipPath>
            <Mask id={`${id}m`} maskUnits="userSpaceOnUse">
              <Path d={box(-200, -200, 1400, 500, 0)} fill={colours.cardMaskKeep} />
              <Path d={box(498, 30, 36, 40, 8)} fill={colours.cardTop} />
            </Mask>
          </G>
        ))}
      </Defs>
      <G transform="translate(0 8)">
        <MarkShapes cream={colours.cardMarkEdge} orange={colours.cardMarkEdge} id="edge" />
      </G>
      <MarkShapes cream={colours.markCream} orange={colours.orange} id="mark" />
    </Svg>
  );
}
