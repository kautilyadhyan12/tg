// THE WORKER'S NOTIFICATION SENDERS, made from its settings (ROADMAP Stage 5 41j-ii; one a kind of phone since 41k-iii):
// Firebase's for Android when its key file is set, Apple's for an iPhone when its three are. Each file is read and checked
// here, once, at boot: a missing or wrong one stops the worker.
import type { AppConfig } from "../../config.js";
import { createApnsSender, readAppleKey } from "./apns.adapter.js";
import { createFcmSender, readServiceAccount } from "./fcm.adapter.js";
import { restingSender, type PhoneKind, type PushSender } from "./sender.js";

export interface PushSenders {
  /** Null where the server has no key for that kind of phone: the worker says so at boot. */
  senders: Record<PhoneKind, PushSender | null>;
  /** Ends the connections to Apple (the worker stopping). */
  close: () => void;
}

export function pushSendersFrom(
  config: Pick<AppConfig, "FIREBASE_SERVICE_ACCOUNT_FILE" | "APNS_KEY_FILE" | "APNS_KEY_ID" | "APNS_TEAM_ID" | "APNS_TOPIC">,
  deps: { now: () => Date; appleServices?: { ios: string; "ios-sandbox": string }; appleTimeoutMs?: number },
): PushSenders {
  const android =
    config.FIREBASE_SERVICE_ACCOUNT_FILE === undefined ? null : createFcmSender({ account: readServiceAccount(config.FIREBASE_SERVICE_ACCOUNT_FILE), now: deps.now });
  const apple =
    config.APNS_KEY_FILE === undefined || config.APNS_KEY_ID === undefined || config.APNS_TEAM_ID === undefined
      ? null
      : createApnsSender({
          key: readAppleKey({ path: config.APNS_KEY_FILE, keyId: config.APNS_KEY_ID, teamId: config.APNS_TEAM_ID }),
          topic: config.APNS_TOPIC,
          now: deps.now,
          ...(deps.appleServices === undefined ? {} : { services: deps.appleServices }),
          ...(deps.appleTimeoutMs === undefined ? {} : { timeoutMs: deps.appleTimeoutMs }),
        });
  return {
    senders: {
      android: android === null ? null : restingSender(android, deps.now, "android"),
      iphone: apple === null ? null : restingSender(apple, deps.now, "iphone"),
    },
    close: () => apple?.close(),
  };
}
