import { useState, type ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { BADGES, TIER_NAMES, type Badge, type BadgeTier, type MonthBadge } from "@app/shared";
import { Button } from "../../look/Button";
import { colours, medal, orangeGradient, sizes, stageColours } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { medalPicture } from "../../look/medals";
import { Rise } from "../../look/Motion";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";
import {
  amountWords,
  BADGE_WORDS,
  earnedDay,
  FREEZE_ABOUT,
  freezeWords,
  greyMedalsOf,
  medalOf,
  monthOf,
  monthToGo,
  monthWords,
  share,
  toGoWords,
  type BadgeMoment,
  type ShownBadge,
} from "./achievementsRules";

// What a badge's box holds (45b, Kd's drawings of 2026-12-23): its stages in a row with the days they were earned, how far
// the next one is, and the Month Badge's months; and the box shown once when a badge is reached.

const count = (n: number) => n.toLocaleString("en-US");

/** A stage's medal: in its metal once the server says it is earned, grey until then. */
export function MedalImage({ code, earned, width }: { code: string; earned: boolean; width: number }) {
  const names = earned ? [medalOf(code)] : greyMedalsOf(code);
  const picture = names.map((name) => medalPicture(name)).find((one) => one !== null);
  if (picture === undefined) return null;
  return <Image source={picture} resizeMode="contain" resizeMethod="resize" accessible={false} style={{ width, height: (width * 7) / 6 }} />;
}

export function StageWord({ tier, small = false }: { tier: BadgeTier; small?: boolean }) {
  return (
    <Txt kind={small ? "tiny" : "small"} style={[styles.stageWord, { color: stageColours[tier] }]}>
      {TIER_NAMES[tier]}
    </Txt>
  );
}

/** Beside the badge's name: "Silver", "Silver · ×3" for the months. */
export function StageTag({ b }: { b: ShownBadge }) {
  if (b.held === null) return null;
  return (
    <View style={styles.tag}>
      <Txt kind="small" style={[styles.stageWord, { color: stageColours[b.held.tier] }]}>
        {`${TIER_NAMES[b.held.tier]}${b.key === "month_badge" && b.count > 0 ? ` · ×${count(b.count)}` : ""}`}
      </Txt>
    </View>
  );
}

export function BadgeBox({ b, months, freezes, now }: { b: ShownBadge; months: MonthBadge; freezes: number; now: Date }) {
  const words = BADGE_WORDS[b.key];
  const one = b.stages.length === 1 ? b.stages[0] : undefined;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.box}>
      {one !== undefined ? (
        <View style={styles.panel}>
          <Txt kind="strong">{one.earnedAt === null ? "Not earned yet" : `Earned ${earnedDay(one.earnedAt, now)}`}</Txt>
          <Txt kind="small">{words.about}</Txt>
          {one.earnedAt === null ? <Txt kind="small" colour="orange" style={styles.semibold}>{`+${count(one.xp)} XP when earned`}</Txt> : null}
        </View>
      ) : b.key === "month_badge" ? (
        <>
          <Txt kind="small">{words.about}</Txt>
          <Months b={b} m={months} />
        </>
      ) : (
        <>
          <Txt kind="small">{words.about}</Txt>
          <Stages b={b} now={now} />
          <Far
            big={count(b.next === null ? b.count : b.next.current)}
            of={b.next !== null ? `of ${amountWords(b.key, b.next.target)}` : b.key === "week_streak" ? `${words.unit[b.count === 1 ? 0 : 1]} in a row now` : words.unit[b.count === 1 ? 0 : 1]}
            xp={b.next === null ? null : `+${count(b.next.xp)} XP at ${TIER_NAMES[b.next.tier]}`}
            share={share(b)}
            line={toGoWords(b)}
          />
          {b.key === "week_streak" ? (
            <View style={[styles.panel, styles.freeze]}>
              <Icon name="flame" size={22} colour="orange" filled />
              <View style={styles.grow}>
                <Txt kind="strong">{freezeWords(freezes)}</Txt>
                <Txt kind="small">{FREEZE_ABOUT}</Txt>
              </View>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

/** The stages side by side on one line, lit as far as the person has come; an arrow marks the stage they are at. */
function Stages({ b, now }: { b: ShownBadge; now: Date }) {
  const all = b.stages.length;
  const at = b.held === null ? -1 : b.stages.indexOf(b.held);
  return (
    <View style={styles.stages}>
      {/* From the middle of the first medal to the middle of the last. */}
      <View style={styles.track}>
        <View style={styles.trackEnd} />
        {at > 0 ? <View style={[styles.trackLit, { flex: at }]} /> : null}
        <View style={[styles.trackOff, { flex: all - 1 - Math.max(at, 0) }]} />
        <View style={styles.trackEnd} />
      </View>
      {b.stages.map((s, i) => (
        <Stage key={s.code} b={b} s={s} here={i === at} now={now} />
      ))}
    </View>
  );
}

function Stage({ b, s, here, now }: { b: ShownBadge; s: Badge; here: boolean; now: Date }) {
  const line = s.earnedAt === null ? amountWords(b.key, s.target) : earnedDay(s.earnedAt, now);
  return (
    <View style={styles.stage} accessible accessibilityLabel={`${TIER_NAMES[s.tier]}, ${s.earnedAt === null ? `at ${line}` : `earned ${line}`}${here ? ", you are here" : ""}`}>
      <View style={styles.arrow}>
        {here ? (
          <Svg width={12} height={7} viewBox="0 0 12 7">
            <Path d="M0 0 H12 L6 7 Z" fill={colours.orange} />
          </Svg>
        ) : null}
      </View>
      <MedalImage code={s.code} earned={s.earnedAt !== null} width={56} />
      {s.earnedAt === null ? (
        <Txt kind="small" style={styles.stageWord}>
          {TIER_NAMES[s.tier]}
        </Txt>
      ) : (
        <StageWord tier={s.tier} />
      )}
      <Txt kind="tiny" colour="textSoft" style={styles.centre}>
        {line}
      </Txt>
    </View>
  );
}

/** "23 of 50 workouts", what the next stage gives, the bar and what is left. */
function Far({ big, of, xp, share: way, line }: { big: string; of: string; xp: string | null; share: number; line: string | null }) {
  return (
    <View style={styles.panel}>
      <View style={styles.farTop}>
        <Txt colour="text" style={styles.farWords}>
          <Txt style={styles.farBig}>{big}</Txt>
          {` ${of}`}
        </Txt>
        {xp === null ? null : (
          <Txt kind="small" colour="orange" style={styles.semibold}>
            {xp}
          </Txt>
        )}
      </View>
      <View style={styles.bar} testID="badge-bar">
        {way > 0 ? <View style={[styles.barLit, { flex: way }]} /> : null}
        <View style={{ flex: 1 - way }} />
      </View>
      {line === null ? null : <Txt kind="small">{line}</Txt>}
    </View>
  );
}

/** The months shown before Show all. */
const MONTHS_SHOWN = 6;

function Months({ b, m }: { b: ShownBadge; m: MonthBadge }) {
  const [all, setAll] = useState(false);
  const shown = all ? m.earned : m.earned.slice(0, MONTHS_SHOWN);
  return (
    <>
      <Far
        big={count(m.now.days)}
        of={monthOf(m)}
        xp={b.next === null ? null : `+${count(b.next.xp)} XP at ${amountWords("month_badge", b.next.target)}`}
        share={Math.min(m.now.days / m.needed, 1)}
        line={monthToGo(m)}
      />
      {shown.length === 0 ? null : (
        <View style={[styles.panel, styles.months]}>
          {shown.map((one, i) => (
            <View key={one.month} style={[styles.month, i === 0 ? null : styles.divided]}>
              <Txt kind="strong" style={styles.grow}>
                {monthWords(one.month)}
              </Txt>
              <Icon name="check" size={16} colour="gold" />
              <Txt kind="small" colour="gold" style={styles.semibold}>{`${count(one.days)} days`}</Txt>
            </View>
          ))}
          {shown.length < m.earned.length ? (
            <Button
              label={`Show all ${count(m.earned.length)}`}
              kind="link"
              small
              onPress={() => {
                setAll(true);
              }}
            />
          ) : null}
        </View>
      )}
    </>
  );
}

/** The other badges drawn beside the one shown large. */
const OTHERS_SHOWN = 4;

/** The moment a badge is reached, shown once: its medal before, the new one, what the person did and the XP. */
export function MomentBox({ m, onDone }: { m: BadgeMoment; onDone: () => void }) {
  const { stage, from, others } = m;
  const beside = others.slice(0, others.length > OTHERS_SHOWN ? OTHERS_SHOWN - 1 : OTHERS_SHOWN);
  return (
    <>
      <View pointerEvents="none" style={styles.glow}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="momentGlow" cx="50%" cy="45%" r="60%">
              <Stop offset="0" stopColor={stageColours[stage.tier]} stopOpacity={0.32} />
              <Stop offset="1" stopColor={stageColours[stage.tier]} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#momentGlow)" />
        </Svg>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.moment}>
        <Txt kind="eyebrow" colour="orange">
          {momentTitle(m)}
        </Txt>
        <View style={styles.medals}>
          {from === null ? null : (
            <>
              <View style={styles.was}>
                <MedalImage code={from} earned width={72} />
              </View>
              <Icon name="go" size={26} colour="textSoft" />
            </>
          )}
          <Rise delay={200}>
            <MedalImage code={stage.code} earned width={132} />
          </Rise>
        </View>
        <Txt kind="h2" style={styles.centre}>
          {`${stage.name} · `}
          <Txt kind="h2" style={{ color: stageColours[stage.tier] }}>
            {TIER_NAMES[stage.tier]}
          </Txt>
        </Txt>
        <Txt colour="text" style={styles.centre}>
          {BADGE_WORDS[stage.badge].did(m.target)}
        </Txt>
        <Txt kind="strong" colour="orange">{`+${count(m.xp)} XP`}</Txt>
        {beside.length === 0 ? null : (
          <View style={styles.others} testID="moment-others">
            {beside.map((o) => (
              <Other key={o.code} name={BADGES[o.badge].name} word={<StageWord tier={o.tier} small />}>
                <MedalImage code={o.code} earned width={44} />
              </Other>
            ))}
            {others.length > beside.length ? (
              <View style={[styles.other, styles.rest]}>
                <Txt kind="strong">{`+${count(others.length - beside.length)}`}</Txt>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
      <Button label="Done" wide onPress={onDone} />
    </>
  );
}

export const momentTitle = (m: Pick<BadgeMoment, "from">): string => (m.from === null ? "New badge" : "Badge upgraded");

function Other({ name, word, children }: { name: string; word: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.other}>
      {children}
      <Txt kind="tiny" colour="text" style={styles.centre}>
        {name}
      </Txt>
      {word}
    </View>
  );
}

/** A medal on its shelf, with its words under it. */
export function ShelfMedal({ b, line, said, onPress }: { b: ShownBadge; line: string; said: string; onPress: () => void }) {
  const first = b.stages[0];
  if (first === undefined) return null;
  const { held } = b;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={said} onPress={onPress} style={({ pressed }) => [styles.medal, pressed ? styles.pressed : null]}>
      <View style={styles.art}>
        {held === null ? null : (
          <Svg width={130} height={130} style={styles.shelfGlow}>
            <Defs>
              <RadialGradient id="earnedGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={medal.gold} stopOpacity={0.34} />
                <Stop offset="0.6" stopColor={medal.gold} stopOpacity={0.08} />
                <Stop offset="1" stopColor={medal.gold} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={130} height={130} fill="url(#earnedGlow)" />
          </Svg>
        )}
        <MedalImage code={(held ?? first).code} earned={held !== null} width={100} />
        {b.key === "month_badge" && held !== null && b.count > 0 ? (
          <View style={styles.times}>
            <Txt kind="tiny" colour="text" style={styles.semibold}>{`×${count(b.count)}`}</Txt>
          </View>
        ) : null}
      </View>
      <Txt kind="small" colour={held === null ? "textSoft" : "text"} style={styles.name}>
        {b.name}
      </Txt>
      {held === null ? null : <StageWord tier={held.tier} small />}
      <Txt kind="tiny" colour="textSoft" style={styles.centre}>
        {line}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  centre: { textAlign: "center" },
  semibold: { fontFamily: fonts.semibold },
  stageWord: { fontFamily: fonts.bold, textAlign: "center" },
  scroll: { flexShrink: 1, flexGrow: 0 },
  box: { gap: 14 },
  tag: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: sizes.round, backgroundColor: colours.track },
  panel: { padding: 14, gap: 8, borderRadius: 18, borderWidth: 1, borderColor: colours.line, backgroundColor: colours.glass },
  stages: { flexDirection: "row" },
  // Through the clasps, behind the medals.
  track: { position: "absolute", left: 0, right: 0, top: 36, height: 2, flexDirection: "row" },
  trackEnd: { flex: 0.5 },
  trackOff: { backgroundColor: colours.lineStrong },
  trackLit: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  stage: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: 2 },
  arrow: { height: 12 },
  farTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 10 },
  farWords: { flexShrink: 1, ...WHOLE_LETTERS },
  farBig: { fontFamily: fonts.carved, fontSize: 26, ...WHOLE_LETTERS, color: colours.orange },
  bar: { flexDirection: "row", height: 8, borderRadius: sizes.round, backgroundColor: colours.track, overflow: "hidden" },
  barLit: { borderRadius: sizes.round, backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  freeze: { flexDirection: "row", alignItems: "center", gap: 12 },
  months: { paddingVertical: 4, gap: 0 },
  month: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  divided: { borderTopWidth: 1, borderTopColor: colours.line },
  glow: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  moment: { alignItems: "center", gap: 8, paddingTop: 8, paddingBottom: 4 },
  medals: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14 },
  was: { opacity: 0.6 },
  others: { flexDirection: "row", alignSelf: "stretch", marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: colours.lineStrong },
  other: { flex: 1, alignItems: "center", gap: 1, paddingHorizontal: 2 },
  rest: { justifyContent: "center" },
  medal: { alignItems: "center", paddingBottom: 18, gap: 1 },
  pressed: { opacity: 0.75 },
  art: { height: 118, width: "100%", alignItems: "center", justifyContent: "flex-end" },
  shelfGlow: { position: "absolute", top: 0 },
  times: { position: "absolute", right: "8%", bottom: 16, paddingHorizontal: 7, paddingVertical: 2, borderRadius: sizes.round, borderWidth: 1.5, borderColor: colours.text, backgroundColor: colours.page },
  name: { textAlign: "center", fontFamily: fonts.bold, marginTop: 16, paddingHorizontal: 2 },
});
