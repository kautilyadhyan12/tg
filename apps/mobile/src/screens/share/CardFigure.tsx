// The muscles a workout worked, on a share card (ROADMAP Stage 5 39b; Kd: *"i like the muscle trained figures"*): the app's
// own body figure, front and back side by side, as Kd's eighth drawing draws it, cut to the figure's own edges so no hand is
// cut off (Kd: *"flwas in muscle train as hands are cuted"*). A main muscle is orange, one also worked a light orange, the
// rest a see-through white; a soft dark under the figure so it reads on a bright photo, as the drawing's shadow.
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { colours } from "../../look/colours";
import { figureName, type Sex, type Side } from "../../library/figure";
import { FIGURES } from "../../library/figures";
import type { CardLit } from "./workoutCard";

/** The figure's own edges in its drawing's pixels (the eighth drawing's box: x 183 to 839, y 71 to 1463). */
const BOX = { x: 183, y: 71, w: 656, h: 1392 } as const;
/** Each figure's size on the card, in the drawing's points, and the room between the two. */
export const FIGURE_CARD = { w: 57, h: 121, gap: 10 } as const;
/** How dark the dark under the figure is. */
const EDGE_OPACITY = 0.5;

export interface CardBody {
  sex: Sex;
  lit: CardLit;
}

function OneSide({ sex, side, lit, k }: { sex: Sex; side: Side; lit: CardLit; k: number }) {
  const parts = FIGURES[figureName(sex, side)];
  // A point of the card is this many of the drawing's pixels: the dark under it is one point lower and a point wider.
  const point = BOX.w / FIGURE_CARD.w;
  return (
    <Svg testID={`share-figure-${sex}-${side}`} width={FIGURE_CARD.w * k} height={FIGURE_CARD.h * k} viewBox={`${String(BOX.x)} ${String(BOX.y)} ${String(BOX.w)} ${String(BOX.h)}`}>
      {/* Drawn as one layer, so the shapes' overlaps are no darker than the rest. */}
      <G transform={`translate(0 ${String(point)})`} opacity={EDGE_OPACITY}>
        {parts.map((p, i) => (
          <Path key={`e${String(i)}`} d={p.d} fill={colours.cardTop} stroke={colours.cardTop} strokeWidth={point * 2} strokeLinejoin="round" />
        ))}
      </G>
      {parts.map((p, i) => {
        const how = p.m === "" ? undefined : lit.get(p.m);
        // A lit muscle says how it is lit, for the tests that hold the figure to the workout (round one, L1).
        return <Path key={i} d={p.d} {...(how === undefined ? {} : { testID: `muscle-${p.m}-${how}` })} fill={how === "main" ? colours.orange : how === "also" ? colours.cardFigureAlso : colours.cardFigureIdle} />;
      })}
    </Svg>
  );
}

/** Front and back, side by side, 8 points over the card's title. */
export function CardFigure({ body, k }: { body: CardBody; k: number }) {
  return (
    <View testID="share-figure" style={{ flexDirection: "row", gap: FIGURE_CARD.gap * k, marginBottom: 8 * k }}>
      <OneSide sex={body.sex} side="front" lit={body.lit} k={k} />
      <OneSide sex={body.sex} side="back" lit={body.lit} k={k} />
    </View>
  );
}
