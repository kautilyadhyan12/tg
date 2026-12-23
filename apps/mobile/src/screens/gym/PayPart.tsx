import { StyleSheet, View } from "react-native";
import { Button } from "../../look/Button";
import { ResultBand } from "../../look/ResultBand";
import { Txt } from "../../look/Txt";
import { CHECK_AGAIN, NOT_PAID_IN_APP, PAY, PAY_CHECK, paySay, splitSaid, type PayTarget, type PayTone } from "./payView";
import { PAY_AWAY, type PayInApp } from "./usePayInApp";

// Pay on My membership (ROADMAP Stage 5 item 20f; its look 44b): the button for what is due, and under it what Pay is doing
// or how it ended, said large in that same place.

/** Pay for a bill or fee that can be paid in the app now; nothing where it cannot. `wide`: the button under a membership's
 *  card, which says itself what it is doing; the small one is beside a fee. `keptOut`: on an iPhone, a bill Apple's rule keeps
 *  out of the app (41l-ii), which `NotPaidInApp` says under it instead. While Square has not said how the last payment of it
 *  ended, it waits: Check status asks again. */
export function PayButton({ target, pay, keptOut = false, wide = false }: { target: PayTarget | null; pay: PayInApp; keptOut?: boolean; wide?: boolean }) {
  if (target === null || !pay.inApp || keptOut) return null;
  const line = pay.busy?.key === target.key ? pay.busy.line : null;
  const unanswered = pay.busy === null && pay.said?.key === target.key && pay.said.said.again === true;
  const label = line !== null && wide && onButton(line) ? line : PAY;
  return (
    <Button
      label={label}
      {...(wide ? { wide: true, middle: true } : { compact: true })}
      say={paySay(target)}
      busy={line !== null && !wide}
      disabled={pay.busy !== null || unanswered}
      greyOff={unanswered}
      onPress={() => {
        pay.pay(target);
      }}
    />
  );
}

/** What Pay is doing is said on the wide button itself, but for the long line while Square's page is open. */
const onButton = (line: string): boolean => line !== PAY_AWAY;

/** Under a bill Pay would be beside, on an iPhone where Apple's rule keeps it out of the app (41l-ii): that it is not paid in
 *  the app, and nothing more. */
export function NotPaidInApp({ target, pay, keptOut, testID }: { target: PayTarget | null; pay: PayInApp; keptOut: boolean; testID: string }) {
  if (target === null || !pay.inApp || !keptOut) return null;
  return (
    <View testID={testID}>
      <Txt kind="small" colour="text">
        {NOT_PAID_IN_APP}
      </Txt>
    </View>
  );
}

/** What happened, in a band of its tone. `whole`: one sentence over Pay (Buy), nothing of it larger than the rest. */
export function SaidBand({ tone, line, testID, whole = false }: { tone: PayTone; line: string; testID?: string; whole?: boolean }) {
  const said = whole ? { title: null, line } : splitSaid(line);
  return <ResultBand {...(testID === undefined ? {} : { testID })} tone={tone} title={said.title} line={said.line} say={line} />;
}

/** Under a bill or fee: what Pay is doing, how it ended with Check status where Square had not said, or that the front desk is
 *  checking an earlier payment. `mine` says whether a Pay key is this bill's or fee's; `buttonSays`: the wide button over it is
 *  already saying what it does. */
export function PayLines({ mine, check, pay, testID, buttonSays = false }: { mine: (key: string) => boolean; check: boolean; pay: PayInApp; testID: string; buttonSays?: boolean }) {
  const busy = pay.busy !== null && mine(pay.busy.key) ? pay.busy.line : null;
  const said = busy === null && pay.said !== null && mine(pay.said.key) ? pay.said.said : null;
  return (
    <>
      {busy === null || (buttonSays && onButton(busy)) ? null : (
        <View testID={`${testID}-busy`}>
          <Txt kind="small" colour="text">
            {busy}
          </Txt>
        </View>
      )}
      {said === null ? null : (
        <View>
          <SaidBand testID={`${testID}-said`} tone={said.tone} line={said.line} />
          {said.again === true ? <Button label={CHECK_AGAIN} kind="link" small style={styles.again} onPress={pay.checkAgain} /> : null}
        </View>
      )}
      {check && said?.line !== PAY_CHECK && busy === null ? <SaidBand testID={`${testID}-check`} tone="warn" line={PAY_CHECK} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Under the band's words, not its mark.
  again: { marginLeft: 66 },
});
