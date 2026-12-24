import type { PhoneLibraryEntry } from "@app/shared";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path } from "react-native-svg";
import { BODY_RULES, BODY_SIZES } from "../../camera/skeleton";
import { bodyShapes, cornersPath, stillPlace } from "../../camera/stillBody";
import { colours, stillFade } from "../../look/colours";

export type Tracked = NonNullable<PhoneLibraryEntry["tracked"]>;

/** How far a picture narrower than its band melts into the page at its sides: a share of its width, so on a wide screen (an
 *  opened folding phone, 53m-i's walk) its edge never reads as a column's; never under the look's 18. */
const SOFT_SHARE = 0.14;
const SOFT_LEAST = 18;

/** The camera question's picture (53m-i; Kd's drawing `docs/design/phone/pages/camera-question.webp`): the exercise's own frame
 *  edge to edge from the top of the phone, the body whole in the room between the phone's clock and the question's words, dimmed
 *  a little; the camera's own lines, rings and green corners drawn on it by the phone, as the camera draws them; darkening into
 *  the page under the words. A picture sent with no points (its lines read wrong on the laptop) is shown with none. */
export function QuestionPicture({ uri, tracked, width, height, clearTop, clearFoot }: { uri: string; tracked: Tracked; width: number; height: number; clearTop: number; clearFoot: number }) {
  const points = tracked.points;
  const inPicture = points === null ? null : bodyShapes(points, BODY_RULES, ([x, y]) => [x * tracked.width, y * tracked.height]);
  const nose = points?.[BODY_RULES.nose] ?? null;
  const place = stillPlace({ width, height, clearTop, clearFoot }, tracked, inPicture?.box ?? null, nose === null ? null : nose[0] * tracked.width);
  const body = points === null ? null : bodyShapes(points, BODY_RULES, ([x, y]) => [place.left + x * place.width, place.top + y * place.height]);
  const narrow = place.width < width - 1;
  const soft = Math.round(Math.max(SOFT_LEAST, place.width * SOFT_SHARE));
  return (
    <View testID="camera-ask-picture" style={[styles.band, { width, height }]}>
      {/* Told its exact size and place: an Image laid out by its four edges alone keeps its own size on Android. */}
      <Image source={{ uri }} style={{ position: "absolute", left: place.left, top: place.top, width: place.width, height: place.height }} accessible={false} />
      {place.top > 0.5 ? (
        <View testID="camera-ask-top" style={[styles.across, { top: place.top, height: soft, experimental_backgroundImage: `linear-gradient(to bottom, ${colours.page}, ${colours.cameraShadeClear})` }]} />
      ) : null}
      {place.top + place.height < height - 0.5 ? (
        <View testID="camera-ask-foot" style={[styles.across, { top: place.top + place.height - soft, height: soft, experimental_backgroundImage: `linear-gradient(to top, ${colours.page}, ${colours.cameraShadeClear})` }]} />
      ) : null}
      {narrow ? (
        <>
          <View testID="camera-ask-side" style={[styles.side, { left: place.left, width: soft, experimental_backgroundImage: `linear-gradient(to right, ${colours.page}, ${colours.cameraShadeClear})` }]} />
          <View testID="camera-ask-side" style={[styles.side, { left: place.left + place.width - soft, width: soft, experimental_backgroundImage: `linear-gradient(to left, ${colours.page}, ${colours.cameraShadeClear})` }]} />
        </>
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      {body === null ? null : (
        <Svg testID="camera-ask-body" width={width} height={height} style={StyleSheet.absoluteFill}>
          {body.box === null ? null : (
            <G testID="camera-ask-corners" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <Path d={cornersPath(body.box, BODY_SIZES.arm, BODY_SIZES.turn)} stroke={colours.trackBoxEdge} strokeWidth={BODY_SIZES.edge} />
              <Path d={cornersPath(body.box, BODY_SIZES.arm, BODY_SIZES.turn)} stroke={colours.trackBox} strokeWidth={BODY_SIZES.corner} />
            </G>
          )}
          {(
            [
              [colours.bodyHalo, BODY_SIZES.halo],
              [colours.bodyGlow, BODY_SIZES.glow],
              [colours.bodyLine, BODY_SIZES.line],
            ] as const
          ).map(([colour, wide]) => (
            <G key={wide} stroke={colour} strokeWidth={wide} strokeLinecap="round">
              {body.lines.map(([x1, y1, x2, y2], i) => (
                <Line key={`line ${String(i)}`} x1={x1} y1={y1} x2={x2} y2={y2} />
              ))}
            </G>
          ))}
          {body.joints.map(([x, y], i) => (
            <G key={`joint ${String(i)}`}>
              <Circle cx={x} cy={y} r={BODY_SIZES.ring} fill={colours.bodyJoint} stroke={colours.bodyLine} strokeWidth={BODY_SIZES.ringLine} />
              <Circle cx={x} cy={y} r={BODY_SIZES.dot} fill={colours.gold} />
            </G>
          ))}
        </Svg>
      )}
      <View style={[StyleSheet.absoluteFill, styles.fade]} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { overflow: "hidden", backgroundColor: colours.page },
  side: { position: "absolute", top: 0, bottom: 0 },
  across: { position: "absolute", left: 0, right: 0 },
  dim: { backgroundColor: colours.stillDim },
  fade: { experimental_backgroundImage: stillFade },
});
