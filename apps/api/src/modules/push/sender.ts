// WHAT EVERY NOTIFICATION SENDER TAKES (ROADMAP Stage 5 items 18b-i and 41j-ii; spec Part 6 §6). The runs that tell
// phones hand each message to one sender, which gives it to Firebase for an Android phone and to Apple for an iPhone,
// by the platform its address was given with.
import type { PushPlatform } from "@app/shared";

export type PushResult = "sent" | "gone" | "failed";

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
}

/** An address the run reads: where to send, and through whom. */
export interface PushAddress {
  token: string;
  platform: PushPlatform;
}

/** One sender for every phone. A platform whose key the server lacks is "failed", as a service that did not answer is:
 *  the address is kept, and nothing is counted as told. */
export function createPushRouter(senders: { android: PushSender | null; apple: PushSender | null }): PushSender {
  return {
    send(message) {
      const sender = message.platform === "android" ? senders.android : senders.apple;
      return sender === null ? Promise.resolve("failed") : sender.send(message);
    },
  };
}
