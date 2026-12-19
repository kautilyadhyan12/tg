import type { ReactNode } from "react";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, pictureFadeLight, pictureFadeUnderWords, pictureShadeUnderWords, sizes } from "./colours";
import { pictures, wholeTops, type PictureName, type WholeTopName } from "./pictures";
import { columnSide, pictureTopHeight, pictureTopWidth, wholeTopFit } from "./sizing";
import { FadesAtTop, OnPicture } from "./TopStrip";
import { Txt } from "./Txt";
import { usePageSize } from "./Sides";

interface TopWords {
  /** Over its top, under the phone's clock: who the page greets. */
  above?: ReactNode;
  eyebrow?: string | undefined;
  title?: string | undefined;
  /** At its foot, under the title's place: the page's one thing to do. */
  foot?: ReactNode;
  /** The foot is several lines, each its own `FadesAtTop` inside an `OnPicture`, so each fades as itself nears the clock
   *  (My Workout's name, its summary and Add your weight; 21j's round one, L1). Without it the foot fades as one. */
  footLines?: boolean;
  /** "light": darkened only at its very foot and top, for a picture whose own light is the point; "lightWords": the same,
   *  with a shade behind the words at its foot on the left only, so the rest of its foot shows (31j). */
  fade?: "words" | "light" | "lightWords" | undefined;
}

interface PictureTopProps extends TopWords {
  picture: PictureName;
  /** Its height for the phone's width: 0.6 is a band, 0.9 nearly a square. */
  tall: number;
  /** A band shorter than the picture, for the width, that keeps the picture's top: the page's words come
   *  up under a figure at the top of the picture (Running, Kd 2026-11-11). Without it the foot is kept. */
  band?: number;
}

/** A page's own picture: edge to edge from the top of the phone, running into the page under it.
 *  Never a box of its own. The page's first words lie over it. On a wide screen it takes part of the
 *  screen's height and keeps its foot, where its figures and words are. */
export function PictureTop({ picture, tall, band, above, eyebrow, title, foot, footLines = false, fade = "words" }: PictureTopProps) {
  const { width, height } = usePageSize();
  const drawn = pictureTopWidth(width, height, tall, band ?? tall);
  const side = Math.round((width - drawn) / 2);
  const full = Math.round(drawn * tall);
  return (
    <View style={{ height: pictureTopHeight(drawn, height, band ?? tall) }}>
      {/* The picture alone is cut to the band; the words and the button on it never are. */}
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        {/* Drawn narrower than a wide screen, its sides are its own picture, blurred, so it still runs edge to edge. */}
        {side < 1 ? null : <BlurredSides source={pictures[picture]} width={width} height={pictureTopHeight(drawn, height, band ?? tall)} />}
        <Image testID="picture-top-photo" source={pictures[picture]} resizeMode="cover" style={[styles.photo, band === undefined ? styles.keepFoot : styles.keepTop, { height: full, left: side, width: drawn }]} accessible={false} />
        {side < 1 ? null : <Seams side={side} />}
      </View>
      <Over above={above} eyebrow={eyebrow} title={title} foot={foot} footLines={footLines} fade={fade} />
    </View>
  );
}

/** How far a whole picture's sides melt into the colour round it. */
const SOFT_SIDE = 18;

/** A page's own picture shown whole on every phone, never cut (31j): its own shape for the phone's width, but never more
 *  than its share of the screen; where that leaves room at its sides (an opened folding phone, a short phone), the picture's
 *  own ground colour fills it and the picture's sides melt into it, so it still runs edge to edge. */
export function WholePictureTop({ picture, above, eyebrow, title, foot, footLines = false, fade = "words", most }: TopWords & { picture: WholeTopName; most?: number }) {
  const { width, height } = usePageSize();
  const shape = wholeTops[picture];
  const fit = wholeTopFit(width, height, shape, most);
  const clear = `${shape.ground}00`;
  const banner = "sides" in shape && fit.side > SOFT_SIDE;
  return (
    <View testID="whole-top" style={[styles.clip, { height: fit.height, backgroundColor: shape.ground }]}>
      {/* Told its exact size and place: an Image laid out by its four edges alone keeps its own size on Android. */}
      {/* A painting to its edges, on a screen so much wider than it that its sides would show, fills the width as a banner,
          its middle in view (21h-iii-a); a few points short of the width, it stays whole (31j). */}
      {banner ? (
        <Image testID="whole-top-picture" source={pictures[picture]} resizeMode="cover" style={[styles.whole, { left: 0, width, height: fit.height }]} accessible={false} />
      ) : (
        <Image testID="whole-top-picture" source={pictures[picture]} resizeMode="contain" style={[styles.whole, { left: fit.side, width: width - fit.side * 2, height: fit.height }]} accessible={false} />
      )}
      {fit.side < 1 || banner ? null : (
        <>
          <View testID="whole-top-side" style={[styles.side, { left: fit.side, experimental_backgroundImage: `linear-gradient(to right, ${shape.ground}, ${clear})` }]} />
          <View testID="whole-top-side" style={[styles.side, { right: fit.side, experimental_backgroundImage: `linear-gradient(to left, ${shape.ground}, ${clear})` }]} />
        </>
      )}
      <Over above={above} eyebrow={eyebrow} title={title} foot={foot} footLines={footLines} fade={fade} />
    </View>
  );
}

/** A picture's own sides on a screen wider than it is drawn (21h-iii-a): the same picture across the whole width, blurred and
 *  a little darkened, behind the picture itself, so the top still runs edge to edge and never shows as a box. */
function BlurredSides({ source, width, height }: { source: ImageSourcePropType; width: number; height: number }) {
  return (
    <>
      {/* Told its exact size: an Image laid out by its four edges alone keeps its own size on Android. */}
      <Image testID="picture-top-blur" source={source} resizeMode="cover" blurRadius={BLUR} style={[styles.blur, { width, height }]} accessible={false} />
      <View style={[StyleSheet.absoluteFill, styles.blurShade]} />
    </>
  );
}

/** The two seams where a picture meets its own blurred sides, softened so it never reads as a box. */
function Seams({ side }: { side: number }) {
  return (
    <>
      <View testID="picture-top-seam" style={[styles.seam, { left: side, experimental_backgroundImage: `linear-gradient(to right, ${colours.blurShade}, ${colours.clearShade})` }]} />
      <View testID="picture-top-seam" style={[styles.seam, { right: side, experimental_backgroundImage: `linear-gradient(to left, ${colours.blurShade}, ${colours.clearShade})` }]} />
    </>
  );
}

/** How soft a picture's blurred sides are, and how wide the softening at its seams. */
const BLUR = 28;
const SEAM = 56;

/** The fade over a top picture, and the words and the button that lie on it: on a page that scrolls, they fade as they
 *  near the phone's clock (`FadesAtTop`, 21j). */
function Over({ above, eyebrow, title, foot, footLines, fade }: TopWords) {
  const insets = useSafeAreaInsets();
  const side = columnSide(usePageSize().width);
  return (
    <>
      <View style={[StyleSheet.absoluteFill, fade === "words" || fade === undefined ? styles.fade : styles.fadeLight]} />
      {fade === "lightWords" ? <View style={[StyleSheet.absoluteFill, styles.shadeWords]} /> : null}
      {above === undefined ? null : (
        <FadesAtTop testID="picture-above" style={[styles.above, { top: insets.top + 12, left: side, right: side }]}>
          {above}
        </FadesAtTop>
      )}
      {eyebrow === undefined && title === undefined && foot === undefined ? null : (
        // The title and the foot each fade as themselves near the clock: a button under a title stays while the title goes.
        <OnPicture testID="picture-words" style={[styles.words, { left: side, right: side }]}>
          {eyebrow === undefined && title === undefined ? null : (
            <FadesAtTop testID="picture-title" style={styles.titleLines}>
              {eyebrow === undefined ? null : <Txt kind="eyebrow">{eyebrow}</Txt>}
              {title === undefined ? null : <Txt kind="h2">{title}</Txt>}
            </FadesAtTop>
          )}
          {foot === undefined ? null : footLines ? foot : <FadesAtTop testID="picture-foot">{foot}</FadesAtTop>}
        </OnPicture>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  // A picture has a size of its own, so it is told its shape for the width; "cover" then cuts it to
  // fit, and a band shorter than it shows its foot.
  photo: { position: "absolute" },
  blur: { position: "absolute", top: 0, left: 0 },
  seam: { position: "absolute", top: 0, bottom: 0, width: SEAM },
  blurShade: { backgroundColor: colours.blurShade },
  keepFoot: { bottom: 0 },
  keepTop: { top: 0 },
  whole: { position: "absolute", top: 0 },
  side: { position: "absolute", top: 0, bottom: 0, width: SOFT_SIDE },
  fade: { experimental_backgroundImage: pictureFadeUnderWords },
  fadeLight: { experimental_backgroundImage: pictureFadeLight },
  shadeWords: { experimental_backgroundImage: pictureShadeUnderWords },
  above: { position: "absolute", left: sizes.edge, right: sizes.edge },
  words: { position: "absolute", left: sizes.edge, right: sizes.edge, bottom: 6, gap: 8 },
  titleLines: { gap: 8 },
});
