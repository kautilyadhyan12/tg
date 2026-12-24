import { useEffect, useState, type ReactNode } from "react";
import { Image, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import type { NutritionTargetsResponse } from "@app/shared";
import { colours, plateGlow } from "../../look/colours";
import { pictures, type PictureName } from "../../look/pictures";
import { usePageSize } from "../../look/Sides";
import { TODAY, todayShape } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { Shown } from "../../look/Waiting";
import { cannotCountWords, StepsSheet, useSteps } from "../../watch/StepsBox";
import { stepsToday, type StepsToday } from "../../watch/stepsSync";
import { SmallPlate } from "../food/MacroPlate";
import type { EatenToday } from "./useEatenToday";
import type { Read } from "./useRead";
import type { Today } from "./useToday";
import { count, eatenOfWords, hoursWords, NOT_KNOWN, SHORT_WORDS } from "./words";

// The Dashboard's Today (43h, Kd's pick of 2026-12-22, layout 1): Food's own plate with what was eaten, and beside it his
// pictures with the time trained, the calories burned and the steps. On the page itself, no box. Every number is one
// another page shows too, read the same way there.

/** Today's steps as the Steps box on the Running page counts them, read again as it does each time the page is what the
 *  person sees (`showing`), and at the turn of the day. */
export function useStepsToday(now: Date, showing: boolean, dayTurned: number): { today: StepsToday; again: () => void } {
  const { steps, view } = useSteps();
  useEffect(() => {
    if (showing) void steps?.read(false);
  }, [showing, steps]);
  useEffect(() => {
    if (dayTurned > 0) void steps?.read(true);
  }, [dayTurned, steps]);
  return { today: stepsToday(view, now, Platform.OS === "ios"), again: () => void steps?.read(true) };
}

/** What stands where the steps would, where the person can put it right: the word to press, the line under it, and both
 *  as a screen reader says them. */
const ASK = {
  off: { word: "Set up", line: "steps", say: "Set up steps" },
  blocked: { word: "Allow", line: "steps", say: "Allow steps" },
  update: { word: "Update", line: "to count steps", say: "Update to count steps" },
  notFound: { word: "Check", line: "no steps found", say: "Check steps, none found" },
} as const satisfies Record<Extract<StepsToday, { kind: "ask" }>["why"], { word: string; line: string; say: string }>;

export function TodayNumbers({ today, waiting, eaten, targets, steps, onFood }: { today: Today; waiting: number; eaten: EatenToday; targets: Read<NutritionTargetsResponse>; steps: StepsToday; onFood: () => void }) {
  const { totals, sumsFailed } = today;
  const sums = totals?.sums ?? null;
  const { fontScale } = useWindowDimensions();
  const shape = todayShape(usePageSize().width, fontScale);
  const [sheet, setSheet] = useState<"setup" | "ask" | null>(null);
  const ask = steps.kind === "ask" ? ASK[steps.why] : null;
  const picture = { width: shape.picture };
  return (
    <View style={styles.today}>
      <View style={styles.between}>
        <Txt kind="h3">Today</Txt>
        {waiting === 0 ? null : <Txt kind="small">{`${count(waiting)} waiting to send`}</Txt>}
      </View>
      <View style={shape.under ? styles.under : styles.beside} testID="today-numbers">
        <Eaten eaten={eaten} targets={targets} alone={shape.under} onPress={onFood} />
        <View style={shape.under ? styles.ruleAcross : [styles.rule, { marginHorizontal: shape.beside }]} />
        <View style={shape.under ? undefined : styles.rows}>
          <Row picture="hourstrained" size={picture} gap={shape.gap} what="Time trained" value={sums === null ? null : hoursWords(sums.durationMs)} failed={sumsFailed} line="trained" />
          <Row
            picture="caloriesburned"
            size={picture}
            gap={shape.gap}
            what="Calories burned"
            value={sums === null ? null : sums.kcal === null ? NOT_KNOWN : count(sums.kcal)}
            failed={sumsFailed}
            line="kcal burned"
            {...(sums !== null && sums.kcal === null ? { say: "Calories burned, not measured" } : {})}
            ruled
          />
          {ask !== null && steps.kind === "ask" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ask.say}
              onPress={() => {
                setSheet(steps.why === "off" ? "setup" : "ask");
              }}
              style={({ pressed }) => (pressed ? styles.pressed : null)}
            >
              <RowBody picture="stepsshoe" size={picture} gap={shape.gap} faint ruled>
                <Txt kind="big" colour="orange" style={styles.number}>
                  {ask.word}
                </Txt>
                <Txt kind="small" style={styles.line}>
                  {ask.line}
                </Txt>
              </RowBody>
            </Pressable>
          ) : steps.kind === "none" ? (
            <RowBody picture="stepsshoe" size={picture} gap={shape.gap} faint ruled>
              <Txt kind="small" style={styles.line}>
                {cannotCountWords()}
              </Txt>
            </RowBody>
          ) : (
            <Row picture="stepsshoe" size={picture} gap={shape.gap} what="Steps" value={steps.kind === "count" ? count(steps.steps) : null} failed={steps.kind === "failed"} line={steps.kind === "count" && steps.steps === 1 ? "step" : "steps"} ruled />
          )}
        </View>
      </View>
      <StepsSheet
        open={sheet !== null}
        startAt={sheet ?? "setup"}
        onClose={() => {
          setSheet(null);
        }}
      />
    </View>
  );
}

/** The plate, and under it the calories eaten of the day's number; pressed, today's meals on Food. A meal not in the number:
 *  "–", the plate empty and why, never a smaller number than was eaten. */
function Eaten({ eaten, targets, alone, onPress }: { eaten: EatenToday; targets: Read<NutritionTargetsResponse>; alone: boolean; onPress: () => void }) {
  const sums = eaten.kind === "ok" ? eaten.sums : null;
  const goal = targets.kind === "ok" ? targets.data.targets : null;
  const short = eaten.kind === "short" ? SHORT_WORDS[eaten.why] : null;
  const value = short !== null ? NOT_KNOWN : sums === null ? null : count(sums.kcal);
  const line = short !== null ? short : targets.kind === "loading" ? null : eatenOfWords(goal?.kcal ?? null);
  const say =
    eaten.kind === "loading"
      ? "Calories eaten, loading"
      : eaten.kind === "failed"
        ? "Calories eaten, couldn’t load"
        : sums === null
          ? `Calories eaten, not known. ${short ?? ""}`
          : `${count(sums.kcal)} ${line ?? "kcal eaten"}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say} accessibilityHint="Opens today’s meals" onPress={onPress} style={({ pressed }) => [alone ? styles.plateAlone : styles.plate, pressed ? styles.pressed : null]}>
      <View>
        <View style={styles.glow} />
        <SmallPlate goal={goal} eaten={sums} />
      </View>
      <Shown kind="big" style={styles.eaten} width={64} value={value} failed={eaten.kind === "failed"} />
      <Shown kind="small" {...(short === null ? {} : { colour: "orange" as const })} style={[styles.line, styles.centre]} width={110} value={line} />
    </Pressable>
  );
}

interface RowProps {
  picture: PictureName;
  size: { width: number };
  gap: number;
  /** A fine line over it: every row but the first. */
  ruled?: boolean;
}

/** His picture, the number, and one short line under it. */
function Row({ what, value, failed, line, say, ...row }: RowProps & { what: string; value: string | null; failed: boolean; line: string; say?: string }) {
  return (
    <View accessible accessibilityLabel={say ?? (value !== null ? `${value} ${line}` : `${what}, ${failed ? "couldn’t load" : "loading"}`)}>
      <RowBody {...row}>
        <Shown kind="big" style={styles.number} width={56} value={value} failed={failed} />
        <Txt kind="small" style={styles.line}>
          {line}
        </Txt>
      </RowBody>
    </View>
  );
}

function RowBody({ picture, size, gap, ruled = false, faint = false, children }: RowProps & { faint?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.row, ruled ? styles.ruled : null, { gap }]}>
      <View style={[styles.picture, size, faint ? styles.faint : null]}>
        <Image source={pictures[picture]} resizeMode="contain" style={styles.fill} accessible={false} />
      </View>
      <View style={styles.words}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  today: { gap: 9 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  // As drawn on his phone; on a wider page the plate and the rows share the room that is left.
  beside: { flexDirection: "row", alignItems: "center", paddingTop: 4 },
  plate: { flexBasis: TODAY.plate, flexGrow: 1, flexShrink: 0, alignItems: "center" },
  rows: { flexBasis: TODAY.rows, flexGrow: 1, flexShrink: 1 },
  rule: { width: 1, alignSelf: "stretch", marginVertical: 4, backgroundColor: colours.lineStrong },
  under: { paddingTop: 4, gap: 10 },
  plateAlone: { alignItems: "center" },
  ruleAcross: { height: 1, backgroundColor: colours.lineStrong },
  // Under the plate and into the number below it.
  glow: { position: "absolute", top: -14, bottom: -46, left: -18, right: -18, experimental_backgroundImage: plateGlow },
  eaten: { fontSize: 24, marginTop: 8 },
  centre: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingVertical: 4 },
  ruled: { borderTopWidth: 1, borderTopColor: colours.lineStrong },
  picture: { height: 46 },
  fill: { width: "100%", height: "100%" },
  faint: { opacity: 0.4 },
  words: { flex: 1, minWidth: 0 },
  number: { fontSize: 19 },
  line: { fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.7 },
});
