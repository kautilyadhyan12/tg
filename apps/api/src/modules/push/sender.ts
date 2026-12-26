// WHAT EVERY NOTIFICATION SENDER TAKES (ROADMAP Stage 5 items 18b-i and 41j-ii; spec Part 6 §6). Android's notifications
// go through Firebase and an iPhone's through Apple, each kind of phone in runs of its own (41k-iii), so one service slow
// or down never holds up, or crowds out, the other's.
import type { PushPlatform } from "@app/shared";

/** `unasked`: the service is resting or the address is not its own (`restingSender`), or the server has no key for it. As with `failed`, nothing was
 *  told and the notification stays owed; but nobody was asked, so it counts against no address. */
export type PushResult = "sent" | "gone" | "failed" | "unasked";

/** The two kinds of phone, each told by its own runs. */
export const PHONE_KINDS = ["android", "iphone"] as const;
export type PhoneKind = (typeof PHONE_KINDS)[number];

export interface PushMessage {
  token: string;
  /** Which service gave the address, and so the only one that can reach it. */
  platform: PushPlatform;
  /** The person it is for: Android draws it only while they are the one signed in there; an iPhone's app checks it when
   *  open or tapped. */
  userId: string;
  title: string;
  body: string;
  /** One notification per tag on the phone: the next one with the same tag replaces it. */
  tag: string;
  channelId: string;
  data: Record<string, string>;
}

export interface PushSender {
  send(message: PushMessage): Promise<PushResult>;
  /** True while the service is not being asked: a run then leaves what is still worth telling where it is. */
  resting?(): boolean;
}

/** An address the run reads: where to send, through whom, the sign-in it was given under, and how many times running its
 *  service did not take a notification for it. */
export interface PushAddress {
  token: string;
  platform: PushPlatform;
  familyId: string;
  failedTries: number;
}

const kindOf = (platform: PushPlatform): PhoneKind => (platform === "android" ? "android" : "iphone");

/** This many sends running that the service did not take, and it rests. */
export const REST_AFTER = 5;
const REST_MOST_MINUTES = 8;

/** A service that has not taken `REST_AFTER` sends running is not asked for a minute, then two, four, at most eight: a
 *  service that does not answer costs its run one wait, never one for each person (the two passes, H3). One notification
 *  taken, or one address called gone, starts the count again.
 *
 *  Only ever handed its own kind's addresses: somebody who signs in on the other kind of phone while a run is on is left
 *  to that kind's run, or a service that knows nothing of the address would call it gone (the re-check, N1). */
export function restingSender(sender: PushSender, now: () => Date, phones: PhoneKind): PushSender & { resting(): boolean } {
  let failures = 0;
  let rests = 0;
  let until = Number.NEGATIVE_INFINITY;
  const resting = () => now().getTime() < until;
  return {
    resting,
    async send(message) {
      if (kindOf(message.platform) !== phones || resting()) return "unasked";
      const result = await sender.send(message);
      if (result === "failed") {
        failures += 1;
        // Those sent before the rest began end after it has: they neither lengthen it nor begin another.
        if (failures >= REST_AFTER && !resting()) {
          until = now().getTime() + Math.min(2 ** rests, REST_MOST_MINUTES) * 60_000;
          rests += 1;
          failures = 0;
        }
      } else if (result !== "unasked") {
        failures = 0;
        rests = 0;
      }
      return result;
    },
  };
}

/** For a kind of phone the server has no key for: nobody is asked, and what grows too old to tell is still taken off. */
export const NO_KEY_SENDER: PushSender = { send: () => Promise.resolve("unasked"), resting: () => true };
