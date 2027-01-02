import type { ReactNode } from "react";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, pictureFadeLight, pictureFadeUnderCard, pictureFadeUnderWords, pictureShadeUnderWords, sizes } from "./colours";
import { pictures, wholeTops, type PictureName, type WholeTopName } from "./pictures";
import { columnSide, PICTURE_TOP_MOST, pictureTopHeight, pictureTopSplit, underClock, wholeTopFit } from "./sizing";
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
   *  with a shade behind the words at its foot on the left only, so the rest of its foot shows (31j). "card": its words lie at
   *  its top and a card over its foot (the Gym tab, 44a). */
  fade?: "words" | "light" | "lightWords" | "card" | undefined;
  /** The title in the size a page inside the Gym tab has (44a). */
  big?: boolean;
}

interface PictureTopProps extends TopWords {
  /** The column the words line up with on a wide screen: a page's, unless what lies under the picture is a form's. */
  column?: number;
  /** Null: which picture it is waits on what the page is reading, and until then the band is the page's own dark. */
  picture: PictureName | null;
  /** Its height for the phone's width: 0.6 is a band, 0.9 nearly a square. */
  tall: number;
  /** A band shorter than the picture, for the width, that keeps the picture's top: the page's words come
   *  up under a figure at the top of the picture (Running, Kd 2026-11-11). Without it the foot is kept. */
  band?: number;
  /** A picture much taller than its band: how far down it the band looks, 0 its top and 1 its foot. Without it the middle is
   *  kept (the Leaderboard's climber was her legs alone; as drawn, 44c, her face and her hands on the rope). */
  look?: number;
}

/** A page's own picture: edge to edge from the top of the phone, running into the page under it.
 *  Never a box of its own. The page's first words lie over it. On a wide screen it takes part of the
 *  screen's height and keeps its foot, where its figures and words are. */
export function PictureTop({ picture, tall, band, look, above, eyebrow, title, foot, footLines = false, fade = "words", big = false, column }: PictureTopProps) {
  const { width, height } = usePageSize();
  const bandHeight = pictureTopHeight(width, height, band ?? tall);
  // On a wide screen where the band would show too little of it, the picture stands whole at the band's right (21h-iii-a).
  const split = pictureTopSplit(width, height, tall, band ?? tall);
  // Drawn at its whole height for the width and slid up behind the band.
  const own = look === undefined || picture === null ? null : Image.resolveAssetSource(pictures[picture]);
  const whole = own === null || own.width <= 0 ? 0 : Math.round((width * own.height) / own.width);
  const at = look === undefined || whole <= bandHeight ? null : { top: -Math.round((whole - bandHeight) * look), height: whole };
  return (
    <View style={[{ height: bandHeight }, split === null ? null : styles.splitGround]}>
      {/* The picture alone is cut to the band; the words and the button on it never are. */}
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        {picture === null ? null : split === null ? (
          <Image testID="picture-top-photo" source={pictures[picture]} resizeMode="cover" style={[styles.photo, at ?? [band === undefined ? styles.keepFoot : styles.keepTop, { height: Math.round(width * tall) }], { left: 0, width }]} accessible={false} />
        ) : (
          <WholeAtRight source={pictures[picture]} width={split} height={bandHeight} ground={colours.page} />
        )}
      </View>
      <Over above={above} eyebrow={eyebrow} title={title} foot={foot} footLines={footLines} fade={fade} big={big} {...(column === undefined ? {} : { column })} />
    </View>
  );
}

/** How far a whole picture's sides melt into the colour round it. */
const SOFT_SIDE = 18;

/** A page's own picture shown whole on every phone, never cut (31j): its own shape for the phone's width, but never more
 *  than its share of the screen; where that leaves room at its sides (an opened folding phone, a short phone), the picture's
 *  own ground colour fills it and the picture's sides melt into it, so it still runs edge to edge. `clear`: it starts under
 *  the phone's clock and battery, its ground colour behind them, for a picture with a face at its very top. */
export function WholePictureTop({ picture, above, eyebrow, title, foot, footLines = false, fade = "words", most, clear: startsClear = false }: TopWords & { picture: WholeTopName; most?: number; clear?: boolean }) {
  const { width, height } = usePageSize();
  const strip = useSafeAreaInsets().top;
  const down = startsClear ? underClock(strip) : 0;
  const shape = wholeTops[picture];
  // The room under the clock is part of the picture's share of the screen, never added to it.
  const fit = wholeTopFit(width, height, shape, (most ?? PICTURE_TOP_MOST) - down / height);
  const clear = `${shape.ground}00`;
  // A painting to its edges, on a screen so much wider than it that its sides would show, stands whole at the band's right,
  // the page's colour running into it from the left under the words (21h-iii-a); a few points short of the width it stays in
  // the middle (31j).
  const atRight = "atRight" in shape && fit.side > SOFT_SIDE;
  return (
    <View testID="whole-top" style={[styles.clip, { height: fit.height + down, backgroundColor: shape.ground }]}>
      {atRight ? (
        <WholeAtRight source={pictures[picture]} width={width - fit.side * 2} height={fit.height} top={down} ground={shape.ground} testID="whole-top-picture" />
      ) : (
        // Told its exact size and place: an Image laid out by its four edges alone keeps its own size on Android.
        <Image testID="whole-top-picture" source={pictures[picture]} resizeMode="contain" style={[styles.whole, { top: down, left: fit.side, width: width - fit.side * 2, height: fit.height }]} accessible={false} />
      )}
      {fit.side < 1 || atRight ? null : (
        <>
          <View testID="whole-top-side" style={[styles.side, { left: fit.side, experimental_backgroundImage: `linear-gradient(to right, ${shape.ground}, ${clear})` }]} />
          <View testID="whole-top-side" style={[styles.side, { right: fit.side, experimental_backgroundImage: `linear-gradient(to left, ${shape.ground}, ${clear})` }]} />
        </>
      )}
      <Over above={above} eyebrow={eyebrow} title={title} foot={foot} footLines={footLines} fade={fade} />
    </View>
  );
}

/** A picture standing whole at the right of a wide screen's band (21h-iii-a): never cut and never a box, the page's colour
 *  (`ground`) running into it from the left, where the page's words lie. */
function WholeAtRight({ source, width, height, ground, top = 0, testID = "picture-top-photo" }: { source: ImageSourcePropType; width: number; height: number; ground: string; top?: number; testID?: string }) {
  const blend = Math.round(Math.min(width * BLEND_SHARE, BLEND_MOST));
  return (
    <>
      {/* Told its exact size and place: an Image laid out by its four edges alone keeps its own size on Android. */}
      <Image testID={testID} source={source} resizeMode="cover" style={[styles.atRight, { top, width, height }]} accessible={false} />
      <View testID="picture-top-blend" style={[styles.blend, { right: width - blend, width: blend, experimental_backgroundImage: `linear-gradient(to right, ${ground}, ${ground}00)` }]} />
    </>
  );
}

/** How much of a picture standing at the right melts into the page's colour on its left. */
const BLEND_SHARE = 0.35;
const BLEND_MOST = 220;

/** The fade over a top picture, and the words and the button that lie on it: on a page that scrolls, they fade as they
 *  near the phone's clock (`FadesAtTop`, 21j). */
function Over({ above, eyebrow, title, foot, footLines, fade, big = false, column }: TopWords & { column?: number }) {
  const insets = useSafeAreaInsets();
  const side = columnSide(usePageSize().width, column);
  return (
    <>
      <View style={[StyleSheet.absoluteFill, fade === "words" || fade === undefined ? styles.fade : fade === "card" ? styles.fadeCard : styles.fadeLight]} />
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
              {title === undefined ? null : <Txt kind={big ? "h1" : "h2"}>{title}</Txt>}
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
  atRight: { position: "absolute", right: 0 },
  blend: { position: "absolute", top: 0, bottom: 0 },
  splitGround: { backgroundColor: colours.page },
  keepFoot: { bottom: 0 },
  keepTop: { top: 0 },
  whole: { position: "absolute" },
  side: { position: "absolute", top: 0, bottom: 0, width: SOFT_SIDE },
  fade: { experimental_backgroundImage: pictureFadeUnderWords },
  fadeLight: { experimental_backgroundImage: pictureFadeLight },
  fadeCard: { experimental_backgroundImage: pictureFadeUnderCard },
  shadeWords: { experimental_backgroundImage: pictureShadeUnderWords },
  above: { position: "absolute", left: sizes.edge, right: sizes.edge },
  words: { position: "absolute", left: sizes.edge, right: sizes.edge, bottom: 6, gap: 8 },
  titleLines: { gap: 8 },
});
