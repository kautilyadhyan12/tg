import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import {
  GYM_CAN_SEE,
  GYM_NEVER_SEES,
  GYM_SEES_IF_YOU_ALLOW,
  INVITATION_WORDS,
  WAIVER_AGREE_LABEL,
  WAIVER_GUARDIAN_AGREE_LABEL,
  WAIVER_GUARDIAN_LINE,
  WAIVER_GUARDIAN_NAME_LABEL,
  WAIVER_NAME_MAX_CHARS,
  acceptInvitationResponseSchema,
  cleanSignedName,
  declineInvitationResponseSchema,
  myInvitationsResponseSchema,
  notMeInvitationResponseSchema,
  orgWords,
  waiverReadyToSign,
  yourPlanWords,
  type MyInvitation,
  type WaiverToRead,
} from "@app/shared";
import { Button } from "../look/Button";
import { Badge, Card, Pill } from "../look/Card";
import { colours } from "../look/colours";
import { CoverPage } from "../look/CoverPage";
import { Envelope } from "../look/Envelope";
import { Icon, type IconName } from "../look/Icon";
import { Clipboard, Paper, PaperRule, SignLine } from "../look/Paper";
import { pictures } from "../look/pictures";
import { ResultBand } from "../look/ResultBand";
import { Tick } from "../look/Tick";
import { fonts, Txt, WHOLE_LETTERS } from "../look/Txt";
import { useSession } from "../session/SessionProvider";
import { PlaceCircle } from "./gym/PlaceCircle";
import { NO_ANSWER } from "./SignIn";

// Invitations (spec Part 3 §10.2): each an envelope from its business with a card standing out of it (44a, Kd's drawing),
// and a page over the tab to review one, the letter out of its envelope: who invited the person, what the place can see,
// its waiver on a clipboard, with Join held at the bottom.
// Nothing is sent until the person presses; Join waits for the waiver's name and tick, and the
// server checks everything again. Under 18 the person's parent or guardian signs the waiver,
// typing their own name (14e-ii-b).

export type Answered = "joined" | "declined" | "not_me";

export const invitationsPath = "/v1/orgs/invitations";
const answerPath = (id: string, what: "accept" | "decline" | "not-me") =>
  `${invitationsPath}/${encodeURIComponent(id)}/${what}`;

/** The line under Join while the waiver waits for its name and tick. */
export const joinNotReady = (minor: boolean): string =>
  minor ? "Your parent or guardian enters their full name and ticks the box to join." : "Enter your full name and tick the box to join.";

/** "Gym · Pune", "Yoga studio". */
export const placeLine = (orgType: unknown, city: string | null) =>
  city === null ? orgWords(orgType).itToMembersCap : `${orgWords(orgType).itToMembersCap} · ${city}`;

/** What the person has answered on this phone, by invitation. */
export interface InvitationAnswers {
  of: (id: string) => Answered | undefined;
  put: (id: string, kind: Answered) => void;
}

/** `read` is the newest finished read of the invitations, numbered as reads start, and `started` how
 *  many have started: an answer stands until a read that started after it has come back, which says
 *  what is true now (the gym may have invited the person again since). A read already on its way
 *  when the person answered never undoes the answer. */
export function useInvitationAnswers(read: number, started: () => number): InvitationAnswers {
  const [answers, setAnswers] = useState<Readonly<Record<string, { kind: Answered; after: number }>>>({});
  return {
    of: (id) => {
      const one = answers[id];
      return one !== undefined && read <= one.after ? one.kind : undefined;
    },
    put: (id, kind) => {
      setAnswers((before) => ({ ...before, [id]: { kind, after: started() } }));
    },
  };
}

/** Each invitation in its own envelope; View invitation opens it to review. `onAnswered` once the server has answered.
 *  `answers`: the page's own (`useInvitationAnswers`), where it shows them elsewhere too.
 *  `listed` false: the envelopes are not drawn, and the page opens for the invitation `asked` names, a new object each time
 *  it is asked (the Gym tab's list of places, 44a). */
export function InvitationList({
  invitations,
  listed = true,
  asked = null,
  label,
  answers,
  onAnswered,
}: {
  invitations: MyInvitation[];
  listed?: boolean;
  asked?: { invitation: MyInvitation } | null;
  label?: string;
  answers?: InvitationAnswers;
  onAnswered: (id: string, kind: Answered) => void;
}) {
  // The invitation as it was opened: the page stays open, with what happened, after the list has moved on.
  const [open, setOpen] = useState<MyInvitation | null>(null);
  useEffect(() => {
    if (asked !== null) setOpen(asked.invitation);
  }, [asked]);
  const own = useInvitationAnswers(0, () => 0);
  const { of: answered, put } = answers ?? own;
  const found = open ?? undefined;
  // Opened again after an answer, the page starts from that answer, never from the first read.
  const answer = found === undefined ? undefined : answered(found.id);
  const shown =
    found === undefined
      ? null
      : answer === undefined
        ? found
        : { ...found, state: "declined" as const, notMe: answer === "not_me" || found.notMe };
  return (
    <>
      {!listed ? null : (
        <View style={styles.cards}>
          {label === undefined || invitations.length === 0 ? null : (
            <Txt kind="eyebrow" style={styles.label}>
              {label}
            </Txt>
          )}
          {invitations.map((invitation) => (
            <View key={invitation.id} style={styles.invite}>
              <Envelope testID={`invitation-${invitation.id}`}>
                <View style={styles.card}>
                  <View style={styles.grow}>
                    <Txt kind="printed">Invitation</Txt>
                    <Txt kind="paperStrong" style={styles.name}>
                      {invitation.gym.name}
                    </Txt>
                    <Txt kind="paperSmall">{placeLine(invitation.gym.orgType, invitation.gym.city)}</Txt>
                    <StateTag invitation={invitation} answered={answered(invitation.id)} />
                  </View>
                  <PlaceCircle gymId={invitation.gym.id} name={invitation.gym.name} logoId={invitation.gym.logoId} size={50} />
                </View>
              </Envelope>
              {answered(invitation.id) === "joined" ? null : (
                <Button
                  label="View invitation"
                  say={`View invitation from ${invitation.gym.name}`}
                  kind="plain"
                  wide
                  style={styles.view}
                  onPress={() => {
                    setOpen(invitation);
                  }}
                />
              )}
            </View>
          ))}
        </View>
      )}
      {shown === null ? null : (
        <InvitationReview
          key={shown.id}
          invitation={shown}
          onClose={() => {
            setOpen(null);
          }}
          onAnswered={(kind) => {
            put(shown.id, kind);
            onAnswered(shown.id, kind);
          }}
        />
      )}
    </>
  );
}

/** Where the invitation stands, printed on its card. */
function StateTag({ invitation, answered }: { invitation: MyInvitation; answered: Answered | undefined }) {
  const [word, look] =
    answered === "joined" ? (["Joined", "joined"] as const) : answered !== undefined || invitation.state === "declined" ? (["Declined", "declined"] as const) : (["Invited", "invited"] as const);
  return (
    <View style={[styles.tag, styles[look]]}>
      <Txt colour={look === "declined" ? "inkSoft" : look === "joined" ? "text" : "onStrip"} style={styles.tagWord}>
        {word}
      </Txt>
    </View>
  );
}

function InvitationReview({
  invitation,
  onClose,
  onAnswered,
}: {
  invitation: MyInvitation;
  onClose: () => void;
  onAnswered: (kind: Answered) => void;
}) {
  const { session } = useSession();
  const { gym } = invitation;
  const words = orgWords(gym.orgType);
  const [busy, setBusy] = useState<"join" | "decline" | "not_me" | null>(null);
  const [problem, setProblem] = useState("");
  const [state, setState] = useState(invitation.state);
  const [notMe, setNotMe] = useState(invitation.notMe);
  // After Not me only what was said is left; a member who pressed it by mistake opens the rest again.
  const [mistake, setMistake] = useState(false);
  const [joined, setJoined] = useState<{ name: string; featuresOn: boolean } | null>(null);
  // The gym can change its waiver while this is open: the last one read is what is signed.
  const [waiver, setWaiver] = useState<WaiverToRead | null>(invitation.waiver);
  // Under 18, a parent or guardian signs it; read again with the waiver when the server says otherwise.
  const [minor, setMinor] = useState(invitation.minor);
  const [signedName, setSignedName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const collapsed = notMe && !mistake;
  const plan = invitation.yourPlan !== null && invitation.canTakeMembers ? yourPlanWords(gym.name, invitation.yourPlan) : null;
  const waiverReady = waiver === null || waiverReadyToSign(signedName, agreed);
  // "A parent or guardian signs" is said once: over the parent's box once it shows, at the foot until then.
  const said = minor && waiver !== null && problem === WAIVER_GUARDIAN_LINE ? "" : problem;
  const canJoin = invitation.canTakeMembers && !collapsed;

  const join = async () => {
    setBusy("join");
    setProblem("");
    const body = waiver === null ? {} : { waiver: { id: waiver.id, name: cleanSignedName(signedName), signer: minor ? ("guardian" as const) : ("person" as const) } };
    const answer = await session.signedIn({ method: "POST", path: answerPath(invitation.id, "accept"), body }, acceptInvitationResponseSchema);
    if (answer.kind === "ok") {
      setJoined({ name: answer.data.gym.name, featuresOn: answer.data.featuresOn !== false });
      onAnswered("joined");
    } else {
      setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
      // The gym wrote or changed its waiver after this was read: its new words are shown to agree to. Or who signs
      // changed (a date of birth changed, or an 18th birthday came): the name was the wrong person's, so it goes too.
      const resign = answer.kind === "refused" && (answer.error === "guardian_needed" || answer.error === "person_signs");
      if (answer.kind === "refused" && (answer.error === "waiver_needed" || answer.error === "waiver_changed" || resign)) {
        setAgreed(false);
        if (resign) setSignedName("");
        const fresh = await session.signedIn({ method: "GET", path: invitationsPath }, myInvitationsResponseSchema);
        const now = fresh.kind === "ok" ? fresh.data.invitations.find((other) => other.id === invitation.id) : undefined;
        if (fresh.kind === "ok") setWaiver(now?.waiver ?? null);
        if (now !== undefined) setMinor(now.minor);
        else if (resign) setMinor(answer.error === "guardian_needed");
      }
    }
    setBusy(null);
  };

  const decline = async (kind: "decline" | "not_me") => {
    setBusy(kind);
    setProblem("");
    const answer =
      kind === "decline"
        ? await session.signedIn({ method: "POST", path: answerPath(invitation.id, "decline") }, declineInvitationResponseSchema)
        : await session.signedIn({ method: "POST", path: answerPath(invitation.id, "not-me") }, notMeInvitationResponseSchema);
    if (answer.kind === "ok") {
      setState("declined");
      if (kind === "not_me") {
        setNotMe(true);
        setMistake(false);
      }
      onAnswered(kind === "decline" ? "declined" : "not_me");
    } else {
      setProblem(answer.kind === "refused" ? answer.message : NO_ANSWER);
    }
    setBusy(null);
  };

  if (joined !== null) {
    return (
      <CoverPage open titleAtStart title="Invitation" onClose={onClose} foot={<Button label="Done" wide onPress={onClose} />}>
        <View style={styles.done}>
          <View style={styles.donePicture}>
            <Image source={pictures.highfive} resizeMode="cover" style={styles.doneWhole} accessible={false} />
          </View>
          <ResultBand
            title={`You’re a ${words.person} of ${joined.name}.`}
            line={joined.featuresOn ? `Your ${words.itToMembers}'s features are on.` : `Your ${words.itToMembers}'s features aren't on right now.`}
          />
        </View>
      </CoverPage>
    );
  }

  const foot = (
    <>
      {said === "" ? null : <Txt colour="badText">{said}</Txt>}
      {canJoin ? (
        <>
          <Button
            label={`Join ${gym.name}`}
            wide
            greyOff
            busy={busy === "join"}
            disabled={busy !== null || !waiverReady}
            onPress={() => void join()}
          />
          {waiverReady ? null : (
            <Txt kind="small" style={styles.centre}>
              {joinNotReady(minor)}
            </Txt>
          )}
        </>
      ) : null}
      {state === "pending" ? (
        <Button
          label="Decline"
          kind="quiet"
          style={styles.middle}
          busy={busy === "decline"}
          disabled={busy !== null}
          onPress={() => void decline("decline")}
        />
      ) : null}
    </>
  );

  return (
    <CoverPage open titleAtStart title="Invitation" onClose={onClose} foot={foot}>
      <Paper testID="invitation-letter" style={styles.letter}>
        <PlaceCircle gymId={gym.id} name={gym.name} logoId={gym.logoId} size={64} />
        <Txt kind="paperStrong" style={styles.letterName}>
          {gym.name}
        </Txt>
        <Txt kind="paperSmall" style={styles.centre}>
          {placeLine(gym.orgType, gym.city)}
        </Txt>
        <View style={styles.letterRule}>
          <PaperRule thin />
        </View>
        <Txt kind="paperStrong" style={styles.centre}>
          {state === "declined" && notMe
            ? INVITATION_WORDS.said_not_me(gym.name)
            : state === "declined"
              ? invitation.canTakeMembers
                ? "You declined this invitation. You can still join."
                : "You declined this invitation."
              : `${gym.name} invited you to join as a ${words.person}.`}
        </Txt>
      </Paper>

      {collapsed ? (
        invitation.canTakeMembers ? (
          <Button
            label={`Join ${gym.name} anyway`}
            kind="link"
            style={styles.middle}
            onPress={() => {
              setMistake(true);
            }}
          />
        ) : null
      ) : (
        <>
          {invitation.canTakeMembers ? null : (
            <View style={styles.note}>
              <Icon name="warn" size={18} colour="gold" />
              <Txt colour="text" style={styles.grow}>
                {INVITATION_WORDS.gym_not_taking_members(gym.name, gym.orgType)}
              </Txt>
            </View>
          )}

          {plan === null ? null : (
            <View testID="your-plan" style={styles.part}>
              <Txt kind="eyebrow">Your plan</Txt>
              <Txt colour="text">{plan.lead}</Txt>
              <Txt kind="small">{plan.cancel}</Txt>
            </View>
          )}

          <WhatTheySee gymName={gym.name} person={words.person} />

          {invitation.canTakeMembers && waiver !== null ? (
            <View style={styles.part}>
              <Txt kind="eyebrow">Waiver</Txt>
              <Clipboard testID="invitation-waiver">
                <Txt kind="printed" colour="ink">
                  Waiver
                </Txt>
                <Txt kind="paperSmall">Written by {gym.name}</Txt>
                <Txt kind="paper">{waiver.text}</Txt>
                <PaperRule thin />
                {minor ? (
                  <Txt kind="paperSmall" colour="inkOrange">
                    {WAIVER_GUARDIAN_LINE}
                  </Txt>
                ) : null}
                {/* The phone's own saved name is the member's, never the parent's: it is not offered for the parent's. */}
                <SignLine
                  label={minor ? WAIVER_GUARDIAN_NAME_LABEL : "Full name"}
                  value={signedName}
                  onChange={setSignedName}
                  fills={minor ? "off" : "name"}
                  maxLength={WAIVER_NAME_MAX_CHARS}
                />
                <Tick
                  onPaper
                  label={minor ? WAIVER_GUARDIAN_AGREE_LABEL : WAIVER_AGREE_LABEL}
                  ticked={agreed}
                  disabled={busy !== null}
                  onPress={() => {
                    setAgreed((now) => !now);
                  }}
                />
              </Clipboard>
            </View>
          ) : null}
        </>
      )}

      {/* The gym typed a wrong address. Nothing here says whom it meant. */}
      {notMe ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="This invitation isn’t for me"
          accessibilityState={{ disabled: busy !== null, busy: busy === "not_me" }}
          disabled={busy !== null}
          onPress={() => void decline("not_me")}
          style={styles.small}
        >
          <Txt kind="small" style={styles.underline}>
            This invitation isn’t for me
          </Txt>
        </Pressable>
      )}
    </CoverPage>
  );
}

const seen = [
  { title: "Can see", icon: "check", ink: "goodText", lines: GYM_CAN_SEE },
  { title: "Only if you allow it", icon: null, ink: "gold", lines: GYM_SEES_IF_YOU_ALLOW },
  { title: "Never", icon: "x", ink: "textSoft", lines: GYM_NEVER_SEES },
] as const;

/** A round half filled: seen only where the person allows it. */
const HalfRound = () => (
  <View style={styles.half}>
    <View style={styles.halfFilled} />
  </View>
);

/** What the business can see, under the letter (44a, as drawn): the three lists on the page, with no box round them. */
function WhatTheySee({ gymName, person }: { gymName: string; person: string }) {
  return (
    <View style={styles.part}>
      <Txt kind="eyebrow">What {gymName} can see</Txt>
      <Txt kind="small">While you’re a {person}.</Txt>
      {seen.map(({ title, icon, ink, lines }) => (
        <View key={title} style={styles.seen}>
          <Txt colour={ink} style={styles.seenTitle}>
            {title}
          </Txt>
          {lines.map((line) => (
            <View key={line} style={styles.seenLine}>
              <View style={styles.seenMark}>{icon === null ? <HalfRound /> : <Icon name={icon} size={14} colour={ink} />}</View>
              <Txt colour="text" style={styles.grow}>
                {line}
              </Txt>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** "What {gym} can see" in a box, on Settings: the browser's own three lists, from @app/shared, each under its own label. */
export function CanSee({ gymName, person }: { gymName: string; person: string }) {
  return (
    <Card style={styles.panel}>
      <View style={styles.row}>
        <Badge icon="shield" />
        <View style={styles.grow}>
          <Txt kind="h3">What {gymName} can see</Txt>
          <Txt kind="small">While you’re a {person}.</Txt>
        </View>
      </View>
      <Group tone="good" title="Can see" icon="check" lines={GYM_CAN_SEE} />
      <Group tone="gold" title="Only if you allow it" icon="sliders" lines={GYM_SEES_IF_YOU_ALLOW} />
      <Group tone="plain" title="Never" icon="x" lines={GYM_NEVER_SEES} />
    </Card>
  );
}

/** The high-five picture's own shape, so it is shown whole. */
const HIGHFIVE = { width: 900, height: 418 } as const;

const groupTones = {
  good: { ink: "goodText", fill: "goodFill" },
  gold: { ink: "gold", fill: "goldFill" },
  plain: { ink: "textFaint", fill: "fill" },
} as const;

function Group({ tone, title, icon, lines }: { tone: keyof typeof groupTones; title: string; icon: IconName; lines: readonly string[] }) {
  const t = groupTones[tone];
  return (
    <View style={styles.group}>
      <Pill label={title} tone={tone} />
      {lines.map((line) => (
        <View key={line} style={styles.line}>
          <View style={[styles.tile, { backgroundColor: colours[t.fill] }]}>
            <Icon name={icon} size={14} colour={t.ink} />
          </View>
          <Txt style={styles.grow}>{line}</Txt>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 16 },
  group: { gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: colours.line },
  tile: { width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  cards: { gap: 14 },
  label: { marginTop: 8 },
  invite: { gap: 12 },
  view: { alignSelf: "center", width: "100%" },
  card: { flexDirection: "row", gap: 12 },
  name: { fontSize: 17, ...WHOLE_LETTERS, marginTop: 2 },
  tag: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 11 },
  tagWord: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 15 },
  invited: { backgroundColor: colours.orange },
  declined: { backgroundColor: colours.inkRuleThin },
  joined: { backgroundColor: colours.inkGood },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  small: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  underline: { textDecorationLine: "underline" },
  centre: { textAlign: "center" },
  middle: { alignSelf: "center" },
  grow: { flex: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  letter: { alignItems: "center", marginHorizontal: -2, marginTop: 6, paddingTop: 22, transform: [{ rotate: "-0.6deg" }] },
  letterName: { fontSize: 20, ...WHOLE_LETTERS, marginTop: 10, textAlign: "center" },
  letterRule: { alignSelf: "stretch", marginVertical: 14 },
  part: { gap: 8 },
  seen: { gap: 8, marginTop: 6 },
  seenTitle: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  seenLine: { flexDirection: "row", gap: 11 },
  seenMark: { width: 16, paddingTop: 3, alignItems: "center" },
  half: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.5, borderColor: colours.gold, overflow: "hidden" },
  halfFilled: { width: "50%", height: "100%", backgroundColor: colours.gold },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colours.goldLine,
    backgroundColor: colours.goldFill,
  },
  done: { gap: 14 },
  donePicture: { width: "100%", aspectRatio: HIGHFIVE.width / HIGHFIVE.height, borderRadius: 18, overflow: "hidden" },
  doneWhole: { width: "100%", height: "100%" },
});
