import Svg, { Defs, Ellipse, LinearGradient, Stop } from "react-native-svg";
import { boardLook, medal } from "./colours";
import { WREATH_BOX, WREATH_LEAVES } from "./laurel";

/** The leaves from the foot up, one side then the other, as they turn gold. */
const FROM_THE_FOOT = WREATH_LEAVES.map((leaf, at) => ({ leaf, turn: (at % 8) * 2 + Math.floor(at / 8) }));

/** The app's gold laurel wreath (44c): round the leader on a podium, and round a challenge's coin, where its first `lit`
 *  leaves are gold and the rest outlined. */
export function Wreath({ size, lit = WREATH_LEAVES.length }: { size: number; lit?: number }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${String(WREATH_BOX)} ${String(WREATH_BOX)}`}>
      <Defs>
        <LinearGradient id="wreathLeaf" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={medal.goldLight} />
          <Stop offset="0.5" stopColor={medal.gold} />
          <Stop offset="1" stopColor={medal.goldDeep} />
        </LinearGradient>
      </Defs>
      {FROM_THE_FOOT.map(({ leaf, turn }) => {
        const on = turn < lit;
        return (
          <Ellipse
            key={turn}
            cx={leaf.x}
            cy={leaf.y}
            rx={3}
            ry={7}
            transform={`rotate(${leaf.turn.toFixed(1)} ${leaf.x.toFixed(1)} ${leaf.y.toFixed(1)})`}
            fill={on ? "url(#wreathLeaf)" : boardLook.leafEmpty}
            stroke={on ? medal.leafEdge : boardLook.leafEmptyLine}
            strokeWidth={0.6}
          />
        );
      })}
    </Svg>
  );
}
