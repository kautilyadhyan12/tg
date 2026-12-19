import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import {
  INVITATION_WORDS,
  ORG_TYPES_PHRASE,
  checkinPassResponseSchema,
  checkinPhoneKeyResponseSchema,
  gymAttendanceHistoryResponseSchema,
  myInvitationsResponseSchema,
  myOrgsResponseSchema,
  orgWords,
  type MyInvitationsResponse,
  type MyOrgsResponse,
} from "@app/shared";
import { Across } from "../look/Across";
import { Button } from "../look/Button";
import { Badge, Card, Pill } from "../look/Card";
import { colours } from "../look/colours";
import { Icon } from "../look/Icon";
import { Page } from "../look/Page";
import { Txt } from "../look/Txt";
import { useTapAsked } from "../notifications/Notifications";
import { weekOfDay } from "../notifications/phone";
import { useSession } from "../session/SessionProvider";
import { InvitationList, PlaceHead, invitationsPath } from "./Invitation";
import { usePlaces } from "./places";
import { placesHeading } from "./placesHeading";
import { ClassesPage, type ClassesPlace } from "./gym/Classes";
import { DaysYouCame } from "./gym/DaysYouCame";
import { ChallengesPage, type ChallengesPlace } from "./gym/Challenges";
import { EventsPage, type EventsPlace } from "./gym/Events";
import { InboxPage, type InboxPlace } from "./gym/Inbox";
import { InviteFriendPage, InviteLine, type InvitePlace } from "./gym/InviteFriend";
import { inboxButtonLabel, inboxButtonSay } from "./gym/inboxView";
import { LeaderboardPage, type LeaderboardPlace } from "./gym/Leaderboard";
import { MembershipPage, type MembershipPlace } from "./gym/Membership";
import { BuyPage, useSellsInApp, type BuyPlace } from "./gym/Buy";
import { PersonalTrainingPage, type PtPlace } from "./gym/PersonalTraining";
import { OWN_PASS_AFTER_MS, PASS_PATH, PassSheet } from "./gym/Pass";
import { UpdatesPage, type UpdatesPlace } from "./gym/Updates";
import { WaiverAsk, WaiverPage, type WaiverPlace } from "./gym/Waiver";
import { AgreementAsk, AgreementPage, type AgreementPlace } from "./gym/Agreement";
import { AGREEMENTS_ASK_TITLE, AGREEMENT_ASK_TITLE, agreementAskLine, agreementsAskLine } from "./gym/agreementView";
import { makePhonePass, phoneDay } from "./gym/phonePass";
import { NO_ANSWER } from "./SignIn";
import { useProState } from "./pro/ProState";

// The Gym tab (docs/design/phone/pages/Gym and GymNone): the places the person joined, each with
// Show my pass, its waiver to sign where it asks for one, its Inbox, its Updates, its Classes, its Events, its Personal training, My membership, Buy where it sells
// something in the app (20g), Invite a friend where it
// has switched Refer a friend on, and the days they came there, a place that removed them, and every invitation still open for their address. It reads again when the
// tab is opened or the app comes back, at most every 30 seconds. With the internet it also asks for
// this sign-in's keys for passes with no signal, today's and tomorrow's, whenever the phone lacks
// tomorrow's; with none, Show my pass stands alone where the places could not be read, or are more
// than two seconds away (a phone opened with no signal tries for a minute before it says so), for the
// pass works anywhere the person belongs, unless the last places read held none (ROADMAP Stage 5
// item 15c).

export const GYM_READ_AGAIN_MS = 30_000;
export const PHONE_KEY_PATH = `${PASS_PATH}/phone-key`;

type Read<T> = { kind: "ok"; data: T } | { kind: "failed" };

export function GymScreen() {
  const { session, state } = useSession();
  const userId = state.kind === "in" ? state.user.id : null;
  const [ownKeys, setOwnKeys] = useState(() => session.passKeys());
  // One ask at a time; a refusal that this is not a phone's sign-in ends the asking.
  const keyAsking = useRef(false);
  const keyRefused = useRef(false);
  // The places have been waited for long enough to offer the pass without them.
  const [placesSlow, setPlacesSlow] = useState(false);
  const { setKinds, unreadOf: placeUnread, startRead, placesRead, inboxSaid } = usePlaces();
  const { tapAsked, tapOpened } = useTapAsked();
  const [mine, setMine] = useState<Read<MyOrgsResponse> | null>(null);
  const [invites, setInvites] = useState<Read<MyInvitationsResponse> | null>(null);
  /** The newest finished read of the invitations, numbered as reads start: an answer on the phone stands
   *  until a read that started after it has come back. */
  const [invitesRead, setInvitesRead] = useState(0);
  const invitesStarted = useRef(0);
  const [checking, setChecking] = useState(false);
  // "Check for an invitation" was pressed and found none: the sentence says what to do.
  const [checked, setChecked] = useState(false);
  const lastRead = useRef(0);
  const live = useRef(true);
  // The kind of place whose Show my pass was pressed, or null with the pass closed. The pass is the
  // person's, the same at every place; the kind says only who scans it.
  const [passOrgType, setPassOrgType] = useState<string | null>(null);
  // Counted up when each place's days are to be read again: with the places, and when the pass closes,
  // as a scan at the desk while it was open made a visit.
  const [visitsRead, setVisitsRead] = useState(0);
  // The place whose Classes page is open over the tab, or null.
  const [classesAt, setClassesAt] = useState<ClassesPlace | null>(null);
  // The place whose Events page is open over the tab, or null.
  const [eventsAt, setEventsAt] = useState<EventsPlace | null>(null);
  // The place whose Leaderboard page is open over the tab, or null.
  const [boardAt, setBoardAt] = useState<LeaderboardPlace | null>(null);
  // The place whose Challenges page is open over the tab, or null.
  const [challengesAt, setChallengesAt] = useState<ChallengesPlace | null>(null);
  // The place whose Personal training page is open over the tab, or null.
  const [ptAt, setPtAt] = useState<PtPlace | null>(null);
  const [membershipAt, setMembershipAt] = useState<MembershipPlace | null>(null);
  // The place whose Buy page is open over the tab, or null (20g).
  const [buyAt, setBuyAt] = useState<BuyPlace | null>(null);
  // The place whose Updates page is open over the tab, or null.
  const [updatesAt, setUpdatesAt] = useState<UpdatesPlace | null>(null);
  // The place whose Inbox is open over the tab, or null.
  const [inboxAt, setInboxAt] = useState<InboxPlace | null>(null);
  // The place whose Invite a friend is open over the tab, or null.
  const [inviteAt, setInviteAt] = useState<InvitePlace | null>(null);
  // The place whose Waiver page is open over the tab, or null.
  const [waiverAt, setWaiverAt] = useState<WaiverPlace | null>(null);
  // The membership whose agreement page is open over the tab, or null (20c).
  const [agreementAt, setAgreementAt] = useState<AgreementPlace | null>(null);
  // Counts the agreement page's closings: Classes and Personal training read again each time (20c).
  const [agreementClosed, setAgreementClosed] = useState(0);

  const fetchPass = useCallback(() => session.signedIn({ method: "GET", path: PASS_PATH }, checkinPassResponseSchema), [session]);
  const makeOwnPass = useMemo(
    () => (ownKeys.length === 0 || userId === null ? null : (nowMs: number) => makePhonePass(ownKeys, userId, nowMs)),
    [ownKeys, userId],
  );

  const readPhoneKeys = useCallback(async () => {
    const tomorrow = phoneDay(Date.now()) + 1;
    if (keyAsking.current || keyRefused.current || session.passKeys().some((held) => held.day === tomorrow)) return;
    keyAsking.current = true;
    const signIn = session.signInNumber();
    const answer = await session.signedIn({ method: "GET", path: PHONE_KEY_PATH }, checkinPhoneKeyResponseSchema);
    keyAsking.current = false;
    if (answer.kind === "ok") {
      await session.keepPassKeys(answer.data.keys, signIn);
      if (live.current) setOwnKeys(session.passKeys());
    } else if (answer.kind === "refused" && answer.status === 403) {
      // Not a phone's sign-in: the same answer every time. Anything else is asked again with the next read.
      keyRefused.current = true;
    }
  }, [session]);

  const fetchVisits = useCallback((path: string) => session.signedIn({ method: "GET", path }, gymAttendanceHistoryResponseSchema), [session]);
  // Joining a business that pays gives everything KWAZO Pro has: the person's plan is read again at once (21e-iii's
  // review, H1), never left to the next opening of the app.
  const { again: proAgain } = useProState();

  const readMine = useCallback(async () => {
    const number = startRead();
    const answer = await session.signedIn({ method: "GET", path: "/v1/orgs/mine" }, myOrgsResponseSchema);
    if (!live.current) return;
    setMine(answer.kind === "ok" ? answer : { kind: "failed" });
    if (answer.kind === "ok") {
      const kinds = answer.data.orgs.filter((org) => org.isMember).map((org) => org.orgType);
      setKinds(kinds);
      // Each place's count of new messages, kept where it can lose no newer one an Inbox said.
      placesRead(number, answer.data.orgs);
      await session.keepBelongs(kinds.length > 0);
    }
  }, [session, setKinds, startRead, placesRead]);

  const readInvites = useCallback(async () => {
    invitesStarted.current += 1;
    const number = invitesStarted.current;
    const answer = await session.signedIn({ method: "GET", path: invitationsPath }, myInvitationsResponseSchema);
    if (!live.current) return;
    setInvites(answer.kind === "ok" ? answer : { kind: "failed" });
    if (answer.kind === "ok") setInvitesRead((newest) => Math.max(newest, number));
  }, [session]);

  const readAll = useCallback(
    async (always: boolean) => {
      const now = Date.now();
      if (!always && now - lastRead.current < GYM_READ_AGAIN_MS) return;
      lastRead.current = now;
      setVisitsRead((n) => n + 1);
      await Promise.all([readMine(), readInvites(), readPhoneKeys()]);
    },
    [readMine, readInvites, readPhoneKeys],
  );

  useEffect(() => {
    live.current = true;
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void readAll(false);
    });
    return () => {
      live.current = false;
      back.remove();
    };
  }, [readAll]);

  useEffect(() => {
    const wait = setTimeout(() => {
      setPlacesSlow(true);
    }, OWN_PASS_AFTER_MS);
    return () => {
      clearTimeout(wait);
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      void readAll(false);
    }, [readAll]),
  );

  const checkAgain = async () => {
    setChecking(true);
    await readAll(true);
    if (live.current) {
      setChecking(false);
      setChecked(true);
    }
  };

  const joined = mine?.kind === "ok" ? mine.data.orgs.filter((org) => org.isMember) : [];
  // Read again with the places: Buy shows where a place sells something in the app now (20g).
  const sellsInApp = useSellsInApp(
    joined.map((org) => org.id),
    mine,
  );
  // Sign agreement on Classes and Personal training, where the business stops bookings until it is signed: opens the
  // one membership to sign, or My membership where there are several (the stop holds until all are signed); null where
  // there is none, and they read the server's own words.
  const signAgreementAt = (gymId: string | null): (() => void) | null => {
    const org = gymId === null ? undefined : joined.find((one) => one.id === gymId);
    const first = org?.agreementsToSign[0];
    if (org === undefined || first === undefined) return null;
    if (org.agreementsToSign.length > 1) {
      return () => {
        setMembershipAt({ id: org.id, name: org.name });
      };
    }
    return () => {
      setAgreementAt({ id: org.id, name: org.name, membershipId: first.membershipId, membershipName: first.name });
    };
  };
  const unreadOf = (org: { id: string; newMessages: number }) => placeUnread(org.id) ?? org.newMessages;
  const removed = mine?.kind === "ok" ? mine.data.formerOrgs : [];
  // A place the person has joined is listed once, as theirs, never again as an invitation.
  const open =
    invites?.kind === "ok" && invites.data.addressProved
      ? invites.data.invitations.filter((invitation) => !joined.some((org) => org.id === invitation.gym.id))
      : [];
  const nothing = mine?.kind === "ok" && invites?.kind === "ok" && invites.data.addressProved && joined.length === 0 && open.length === 0;

  // A tapped notification's gym: its Inbox, the class or event it is about, or the post's comments on its Updates, opens once the places
  // are read, and only if it is one of this person's own.
  // A read that failed keeps the ask for the next read, which the tab makes on coming back.
  const asked = tapAsked === null || mine?.kind !== "ok" ? null : (joined.find((org) => org.id === tapAsked.gymId) ?? false);
  useEffect(() => {
    if (asked === null || tapAsked === null) return;
    if (asked !== false) {
      const at = { id: asked.id, name: asked.name, clockFormat: asked.clockFormat };
      if (tapAsked.kind === "membership") setMembershipAt({ id: asked.id, name: asked.name });
      else if (tapAsked.kind === "buy") setBuyAt({ id: asked.id, name: asked.name, resume: tapAsked.purchaseId });
      else if (tapAsked.kind === "inbox") setInboxAt({ id: asked.id, name: asked.name, orgType: asked.orgType, latestCheer: asked.latestCheer, latestNudge: asked.latestNudge });
      else if (tapAsked.kind === "comment") setUpdatesAt({ ...at, postId: tapAsked.postId });
      else if (tapAsked.what === "class") setClassesAt({ ...at, week: weekOfDay(tapAsked.day, asked.timezone, Date.now()), sessionId: tapAsked.id });
      else setEventsAt({ ...at, eventId: tapAsked.id });
    }
    tapOpened();
  }, [asked, tapAsked, tapOpened]);

  return (
    <Page>
      <Txt kind="h1">{placesHeading(joined.map((org) => org.orgType))}</Txt>

      {/* First, so it stays where it was when the failure comes in under it. */}
      {makeOwnPass !== null && ownKeys.some((held) => held.day === phoneDay(Date.now())) && session.belongs() !== false && (mine?.kind === "failed" || (mine === null && placesSlow)) ? (
        <Button label="Show my pass" icon="qr" wide onPress={() => { setPassOrgType("unknown"); }} />
      ) : null}

      {mine === null || invites === null ? null : mine.kind === "failed" && invites.kind === "failed" ? (
        <Card style={styles.box}>
          <Txt colour="badText">{NO_ANSWER}</Txt>
          <Button label="Try again" kind="soft" small busy={checking} onPress={() => void checkAgain()} />
        </Card>
      ) : null}

      {mine?.kind === "failed" && invites?.kind === "ok" ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Couldn’t load your places.
          </Txt>
          <Button label="Try again" kind="link" busy={checking} onPress={() => void checkAgain()} />
        </View>
      ) : null}

      {joined.map((org) => (
        // A gym's card and the days you came there, side by side on a tablet (21h-iii-a).
        <Across key={org.id} least={440} most={2}>
          <Card style={styles.box}>
            <PlaceHead name={org.name} orgType={org.orgType} city={org.city}>
              <Pill label="Member" tone="good" icon="check" />
            </PlaceHead>
            {org.waiver === "to_sign" ? (
              <WaiverAsk
                gymId={org.id}
                gymName={org.name}
                onOpen={() => {
                  setWaiverAt({ id: org.id, name: org.name, orgType: org.orgType, city: org.city });
                }}
              />
            ) : null}
            {org.agreementsToSign.length === 1 && org.agreementsToSign[0] !== undefined ? (
              <AgreementAsk
                testId={`agreement-ask-${org.agreementsToSign[0].membershipId}`}
                title={AGREEMENT_ASK_TITLE}
                line={agreementAskLine(org.name, org.agreementsToSign[0].name)}
                onOpen={() => {
                  const one = org.agreementsToSign[0];
                  if (one !== undefined) setAgreementAt({ id: org.id, name: org.name, membershipId: one.membershipId, membershipName: one.name });
                }}
              />
            ) : org.agreementsToSign.length > 1 ? (
              <AgreementAsk
                testId={`agreements-ask-${org.id}`}
                title={AGREEMENTS_ASK_TITLE}
                line={agreementsAskLine(
                  org.name,
                  org.agreementsToSign.map((a) => a.name),
                )}
                onOpen={() => {
                  setMembershipAt({ id: org.id, name: org.name });
                }}
              />
            ) : null}
            <Txt kind="small">
              {org.orgType === "personal_trainer" ? "Show your pass to your trainer when you arrive." : "Show your pass at the front desk when you arrive."}
            </Txt>
            <Button label="Show my pass" icon="qr" wide onPress={() => { setPassOrgType(org.orgType); }} />
            <View style={styles.links}>
              <Button
                label={inboxButtonLabel(unreadOf(org))}
                kind="link"
                icon="mail"
                say={inboxButtonSay(org.name, unreadOf(org))}
                onPress={() => {
                  setInboxAt({ id: org.id, name: org.name, orgType: org.orgType, latestCheer: org.latestCheer, latestNudge: org.latestNudge });
                }}
              />
              <Button
                label="Updates"
                kind="link"
                icon="megaphone"
                say={`Updates at ${org.name}`}
                onPress={() => {
                  setUpdatesAt({ id: org.id, name: org.name, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="Classes"
                kind="link"
                icon="calendar"
                say={`Classes at ${org.name}`}
                onPress={() => {
                  setClassesAt({ id: org.id, name: org.name, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="Events"
                kind="link"
                icon="star"
                say={`Events at ${org.name}`}
                onPress={() => {
                  setEventsAt({ id: org.id, name: org.name, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="Leaderboard"
                kind="link"
                icon="trophy"
                say={`Leaderboard at ${org.name}`}
                onPress={() => {
                  setBoardAt({ id: org.id, name: org.name, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="Challenges"
                kind="link"
                icon="flag"
                say={`Challenges at ${org.name}`}
                onPress={() => {
                  setChallengesAt({ id: org.id, name: org.name, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="Personal training"
                kind="link"
                icon="dumbbell"
                say={`Personal training at ${org.name}`}
                onPress={() => {
                  setPtAt({ id: org.id, name: org.name, orgType: org.orgType, clockFormat: org.clockFormat });
                }}
              />
              <Button
                label="My membership"
                kind="link"
                icon="folder"
                say={`My membership at ${org.name}`}
                onPress={() => {
                  setMembershipAt({ id: org.id, name: org.name });
                }}
              />
              {sellsInApp.has(org.id) ? (
                <Button
                  label="Buy"
                  kind="link"
                  icon="bag"
                  say={`Buy a membership or pack at ${org.name}`}
                  onPress={() => {
                    setBuyAt({ id: org.id, name: org.name });
                  }}
                />
              ) : null}
              {org.waiver === "signed" ? (
                <Button
                  label="Waiver"
                  kind="link"
                  icon="book"
                  say={`Waiver at ${org.name}`}
                  onPress={() => {
                    setWaiverAt({ id: org.id, name: org.name, orgType: org.orgType, city: org.city });
                  }}
                />
              ) : null}
            </View>
            <InviteLine
              key={org.id}
              gymId={org.id}
              gymName={org.name}
              read={visitsRead}
              onOpen={(first) => {
                setInviteAt({ id: org.id, name: org.name, first });
              }}
            />
          </Card>
          <DaysYouCame gymId={org.id} read={visitsRead} fetchVisits={fetchVisits} />
        </Across>
      ))}
      <PassSheet
        open={passOrgType !== null}
        trainer={passOrgType === "personal_trainer"}
        onClose={() => {
          setPassOrgType(null);
          setVisitsRead((n) => n + 1);
        }}
        fetchPass={fetchPass}
        makeOwnPass={makeOwnPass}
      />
      <EventsPage
        place={eventsAt}
        onClose={() => {
          setEventsAt(null);
        }}
      />
      <LeaderboardPage
        place={boardAt}
        onClose={() => {
          setBoardAt(null);
        }}
      />
      <ChallengesPage
        place={challengesAt}
        onClose={() => {
          setChallengesAt(null);
        }}
      />
      <ClassesPage
        place={classesAt}
        onSignAgreement={signAgreementAt(classesAt?.id ?? null)}
        readAgain={agreementClosed}
        onClose={() => {
          setClassesAt(null);
        }}
      />
      <PersonalTrainingPage
        place={ptAt}
        onSignAgreement={signAgreementAt(ptAt?.id ?? null)}
        readAgain={agreementClosed}
        onClose={() => {
          setPtAt(null);
        }}
      />
      <MembershipPage
        place={membershipAt}
        onBuy={
          membershipAt !== null && sellsInApp.has(membershipAt.id)
            ? () => {
                const at = membershipAt;
                setMembershipAt(null);
                setBuyAt({ id: at.id, name: at.name });
              }
            : null
        }
        onClose={() => {
          setMembershipAt(null);
          // An agreement signed there is what the card says when it closes, and what Classes or Personal training
          // under it say, where its Sign agreement opened it (20c).
          setAgreementClosed((n) => n + 1);
          void readMine();
        }}
      />
      <BuyPage
        place={buyAt}
        onMembership={(at) => {
          setBuyAt(null);
          setMembershipAt({ id: at.id, name: at.name });
        }}
        onPass={(at) => {
          setBuyAt(null);
          setPassOrgType(joined.find((org) => org.id === at.id)?.orgType ?? "unknown");
        }}
        onClose={() => {
          setBuyAt(null);
          void readMine();
        }}
      />
      <InboxPage
        place={inboxAt}
        onClose={() => {
          setInboxAt(null);
        }}
        onUnread={inboxSaid}
        onAddCard={(at) => {
          // A card request's Add card (20l): My membership at the place whose inbox it is, on Add card.
          setInboxAt(null);
          setMembershipAt({ id: at.id, name: at.name, addCard: true });
        }}
      />
      <UpdatesPage
        place={updatesAt}
        onClose={() => {
          setUpdatesAt(null);
        }}
      />
      <WaiverPage
        place={waiverAt}
        onSigned={(gymId) => {
          setMine((now) =>
            now?.kind === "ok"
              ? { kind: "ok", data: { ...now.data, orgs: now.data.orgs.map((one) => (one.id === gymId ? { ...one, waiver: "signed" as const } : one)) } }
              : now,
          );
        }}
        onClose={() => {
          setWaiverAt(null);
          // A signature made, or a waiver changed meanwhile, is what the card says when it closes.
          void readMine();
        }}
      />
      {/* Last, so that it opens over Classes or Personal training when their Sign agreement is pressed. */}
      <AgreementPage
        place={agreementAt}
        onSigned={(gymId, membershipId) => {
          setMine((now) =>
            now?.kind === "ok"
              ? {
                  kind: "ok",
                  data: {
                    ...now.data,
                    orgs: now.data.orgs.map((one) => (one.id === gymId ? { ...one, agreementsToSign: one.agreementsToSign.filter((a) => a.membershipId !== membershipId) } : one)),
                  },
                }
              : now,
          );
        }}
        onClose={() => {
          setAgreementAt(null);
          setAgreementClosed((n) => n + 1);
          // A signature made, or details or words changed meanwhile, is what the card says when it closes.
          void readMine();
        }}
      />
      <InviteFriendPage
        place={inviteAt}
        onClose={() => {
          setInviteAt(null);
          // What the page last read (switched off, a new gift) is what the card says when it closes.
          setVisitsRead((n) => n + 1);
        }}
      />

      {removed.map((org) => (
        <Card key={org.id} style={styles.box}>
          <View style={styles.row}>
            <Badge icon="building" tone="plain" />
            <View style={styles.grow}>
              <Txt kind="h3" numberOfLines={1}>
                {org.name}
              </Txt>
              <Txt kind="small">
                You’re no longer a {orgWords(org.orgType).person} of {org.name}
              </Txt>
            </View>
          </View>
        </Card>
      ))}

      {invites?.kind === "ok" && !invites.data.addressProved ? (
        <Card style={styles.box}>
          <Txt colour="text">{INVITATION_WORDS.address_not_proved(invites.data.address)}</Txt>
          <Button label="Sign in again" wide onPress={() => void session.signOut()} />
        </Card>
      ) : null}

      {mine?.kind === "ok" && invites?.kind === "failed" ? (
        <View style={styles.row}>
          <Txt kind="small" style={styles.grow}>
            Couldn’t load your invitations.
          </Txt>
          <Button label="Try again" kind="link" busy={checking} onPress={() => void checkAgain()} />
        </View>
      ) : null}

      {/* Kept even when the list empties, so a page opened from it stays open with what happened. */}
      <InvitationList
        label="Invitations"
        invitations={open}
        read={invitesRead}
        started={() => invitesStarted.current}
        onAnswered={(_, kind) => {
          // The page says what happened; the places above read again under it.
          if (kind === "joined") {
            void readMine();
            proAgain();
          }
        }}
      />

      {nothing ? (
        <Card style={styles.none}>
          <Badge icon="building" />
          <Txt kind="h3">You haven’t joined a {ORG_TYPES_PHRASE} yet.</Txt>
          <Txt>A {ORG_TYPES_PHRASE} invites the email address it has for you, and the invitation shows up here.</Txt>
          <View style={styles.address}>
            <Icon name="mail" size={16} colour="textSoft" />
            <Txt colour="text" style={styles.grow} numberOfLines={1}>
              {invites.data.address}
            </Txt>
            <Txt kind="tiny">your address</Txt>
          </View>
          <Button label="Check for an invitation" kind="plain" wide busy={checking} onPress={() => void checkAgain()} />
          {checking || !checked ? null : (
            <Txt kind="small">{INVITATION_WORDS.no_invitation(invites.data.address)}</Txt>
          )}
        </Card>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, gap: 12 },
  none: { padding: 18, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  // Inbox, Updates, Classes, Events, Leaderboard, Personal training and My membership side by side, one under the other where they do not fit.
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 24 },
  address: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.fieldLine,
    backgroundColor: colours.field,
  },
});
