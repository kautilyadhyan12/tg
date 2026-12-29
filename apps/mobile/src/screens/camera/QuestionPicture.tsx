import type { PhoneLibraryEntry } from "@app/shared";
import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path } from "react-native-svg";
import { BODY_RULES, BODY_SIZES } from "../../camera/skeleton";
import { bodyShapes, cornersPath, stillPlace, type At, type BodyShapes } from "../../camera/stillBody";
import { colours, stillFade } from "../../look/colours";
import type { Floor, Wall } from "../../look/PictureGround";

export type Tracked = NonNullable<PhoneLibraryEntry["tracked"]>;

/** How far a picture narrower than its band melts into the page at its sides: a share of its width, so on a wide screen (an
 *  opened folding phone, 53m-i's walk) its edge never reads as a column's; never under the look's 18. */
const SOFT_SHARE = 0.14;
const SOFT_LEAST = 18;

/** The body as it lies on the band: its shapes, its points as sent, where a point of the picture lies, and how tall the picture is drawn. */
export interface PictureBody {
  readonly body: BodyShapes;
  readonly points: NonNullable<Tracked["points"]>;
  readonly at: (p: At) => At;
  readonly drawn: number;
}

/** The camera question's picture (53m-i; Kd's drawing `docs/design/phone/pages/camera-question.webp`): the exercise's own frame
 *  edge to edge from the top of the phone, the body whole in the room between the phone's clock and the question's words, dimmed
 *  a little; the camera's own lines, rings and green corners drawn on it by the phone, as the camera draws them; darkening into
 *  the page under the words. A picture sent with no points (its lines read wrong on the laptop) is shown with none.
 *  The form report shows the same picture (65i-c): `calm`, the lines and rings alone, with no corners and no gold dots, as drawn; `room`,
 *  its own wall and floor run on to the band's edges, in place of the page's black, since its band is too short for a tall picture to
 *  fill; `over`, what it lays on the body, told where the body lies. `uri` null: the picture has not come yet, and its room stands
 *  alone, with no lines of a body nobody sees (21o). */
export function QuestionPicture({ uri, tracked, width, height, clearTop, clearFoot, calm = false, room, over }: { uri: string | null; tracked: Tracked; width: number; height: number; clearTop: number; clearFoot: number; calm?: boolean; room?: Room | null; over?: (on: PictureBody) => ReactNode }) {
  const points = uri === null ? null : tracked.points;
  const inPicture = points === null ? null : bodyShapes(points, BODY_RULES, ([x, y]) => [x * tracked.width, y * tracked.height]);
  const nose = points?.[BODY_RULES.nose] ?? null;
  const place = stillPlace({ width, height, clearTop, clearFoot }, tracked, inPicture?.box ?? null, nose === null ? null : nose[0] * tracked.width);
  const at = ([x, y]: At): At => [place.left + x * place.width, place.top + y * place.height];
  const body = points === null ? null : bodyShapes(points, BODY_RULES, at);
  const inRoom = room !== undefined && room !== null;
  const narrow = place.width < width - 1 && !inRoom;
  const soft = Math.round(Math.max(SOFT_LEAST, place.width * SOFT_SHARE));
  return (
    <View testID="camera-ask-picture" style={[styles.band, { width, height }]}>
      {inRoom ? <RoomRound room={room} top={place.top} line={place.top + (place.height * (room.floor?.at ?? tracked.height)) / tracked.height} /> : null}
      {/* Told its exact size and place: an Image laid out by its four edges alone keeps its own size on Android. */}
      {uri === null ? null : <Image source={{ uri }} style={{ position: "absolute", left: place.left, top: place.top, width: place.width, height: place.height }} accessible={false} />}
      {place.top > 0.5 && !inRoom ? (
        <View testID="camera-ask-top" style={[styles.across, { top: place.top, height: soft, experimental_backgroundImage: `linear-gradient(to bottom, ${colours.page}, ${colours.cameraShadeClear})` }]} />
      ) : null}
      {place.top + place.height < height - 0.5 && !inRoom ? (
        <View testID="camera-ask-foot" style={[styles.across, { top: place.top + place.height - soft, height: soft, experimental_backgroundImage: `linear-gradient(to top, ${colours.page}, ${colours.cameraShadeClear})` }]} />
      ) : null}
      {inRoom && place.width < width - 1 ? <RoomSides room={room} place={place} line={place.top + (place.height * (room.floor?.at ?? tracked.height)) / tracked.height} /> : null}
      {narrow ? (
        <>
          <View testID="camera-ask-side" style={[styles.side, { left: place.left, width: soft, experimental_backgroundImage: `linear-gradient(to right, ${colours.page}, ${colours.cameraShadeClear})` }]} />
          <View testID="camera-ask-side" style={[styles.side, { left: place.left + place.width - soft, width: soft, experimental_backgroundImage: `linear-gradient(to left, ${colours.page}, ${colours.cameraShadeClear})` }]} />
        </>
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      {body === null ? null : (
        <Svg testID="camera-ask-body" width={width} height={height} style={StyleSheet.absoluteFill}>
          {body.box === null || calm ? null : (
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
              {calm ? null : <Circle cx={x} cy={y} r={BODY_SIZES.dot} fill={colours.gold} />}
            </G>
          ))}
        </Svg>
      )}
      <View style={[StyleSheet.absoluteFill, styles.fade]} />
      {body === null || points === null ? null : over?.({ body, points, at, drawn: place.height })}
    </View>
  );
}

/** The room the picture's person stands in, as the Library's file says it (65a; `PictureGround` draws the same round a picture shown
 *  whole): the wall down each side to where the floor begins, `line` down the band, and the floor under it. */
export interface Room {
  readonly ground: string;
  readonly wall: Wall | null;
  readonly floor: Floor | null;
}

function RoomRound({ room, top, line }: { room: Room; top: number; line: number }) {
  const from = Math.max(0, top);
  // The wall's colours lie from the picture's own top: where that is over the band's, they start above it and are cut by it.
  const side = (stops: readonly string[], at: "left" | "right") => (
    <View style={[styles.wall, { [at]: 0, top, height: Math.max(0, line - top), experimental_backgroundImage: `linear-gradient(to bottom, ${stops.join(", ")})` }]} />
  );
  return (
    // The picture's own colours, read from the Library: the colours a screen takes from data.
    <View testID="picture-room" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: room.ground }]}>
      {room.wall === null ? null : (
        <>
          {side(room.wall.left, "left")}
          {side(room.wall.right, "right")}
        </>
      )}
      {room.floor === null && room.wall === null ? null : <View style={[styles.across, { top: Math.max(from, line), bottom: 0, backgroundColor: room.floor?.colour ?? room.wall?.left.at(-1) ?? room.ground }]} />}
    </View>
  );
}

/** The picture's sides melting into its room, the wall's colours over the floor line and the floor's under it: a frame of a film is never
 *  quite its wall's colour, and an edge down each side showed on Kd's phone. */
function RoomSides({ room, place, line }: { room: Room; place: { left: number; top: number; width: number; height: number }; line: number }) {
  const soft = Math.round(place.width * SOFT_SHARE);
  const foot = place.top + place.height;
  const middle = (stops: readonly string[] | undefined) => stops?.[Math.floor(stops.length / 2)] ?? room.ground;
  const strip = (side: "left" | "right", colour: string, top: number, bottom: number) =>
    bottom - top < 1 ? null : (
      <View
        style={[styles.across, { left: side === "left" ? place.left : place.left + place.width - soft, right: undefined, width: soft, top, height: bottom - top, experimental_backgroundImage: `linear-gradient(to ${side === "left" ? "right" : "left"}, ${colour}, ${colour}00)` }]}
      />
    );
  const floor = room.floor?.colour ?? room.wall?.left.at(-1) ?? room.ground;
  return (
    <View testID="picture-room-sides" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {strip("left", middle(room.wall?.left), place.top, Math.min(line, foot))}
      {strip("right", middle(room.wall?.right), place.top, Math.min(line, foot))}
      {strip("left", floor, line, foot)}
      {strip("right", floor, line, foot)}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { position: "absolute", width: "50%" },
  band: { overflow: "hidden", backgroundColor: colours.page },
  side: { position: "absolute", top: 0, bottom: 0 },
  across: { position: "absolute", left: 0, right: 0 },
  dim: { backgroundColor: colours.stillDim },
  fade: { experimental_backgroundImage: stillFade },
});
