import { useState } from "react";
import { StyleSheet, useWindowDimensions, View, type StyleProp, type TextStyle } from "react-native";
import type { ColourName } from "./colours";
import { MORE_WIDE, cutToLines, type LaidLine, type LineRule } from "./cutLines";
import { MOST_TEXT_GROWTH } from "./sizing";
import { fonts, Txt } from "./Txt";

/** Words that may be long: the first lines with More, the whole of them with Less, opened in their place (a message, 44c; a
 *  post, 44d). The phone lays the words out once whole to learn where its lines end and how wide each is, at this width and
 *  this text size. */
export function LongWords({ body, rule, colour, style }: { body: string; rule: LineRule; colour?: ColourName; style?: StyleProp<TextStyle> }) {
  const [lines, setLines] = useState<readonly LaidLine[] | null>(null);
  const [box, setBox] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const textScale = Math.min(MOST_TEXT_GROWTH, Math.max(1, useWindowDimensions().fontScale));
  const cut = lines === null || box === null ? null : cutToLines(lines, box, MORE_WIDE * textScale, rule);
  const short = cut !== null && !open;
  return (
    <View
      onLayout={(event) => {
        setBox(event.nativeEvent.layout.width);
      }}
    >
      <Txt
        kind="body"
        {...(colour === undefined ? {} : { colour })}
        style={style}
        {...(cut === null
          ? {
              onTextLayout: (event) => {
                setLines(event.nativeEvent.lines.map(({ text, width }) => ({ text, width })));
              },
            }
          : {
              // Anywhere on the words, not only the small word at their end.
              onPress: () => {
                setOpen((was) => !was);
              },
            })}
      >
        {short ? `${cut}… ` : cut === null ? body : `${body} `}
        {cut === null ? null : (
          <Txt colour="orange" style={[style, styles.more]}>
            {short ? "More" : "Less"}
          </Txt>
        )}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  more: { fontFamily: fonts.semibold },
});
