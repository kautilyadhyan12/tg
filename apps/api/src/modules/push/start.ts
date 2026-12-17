// THE WORKER'S NOTIFICATION SENDER, made from its settings (ROADMAP Stage 5 41j-ii): Firebase's for Android when its key
// file is set, Apple's for an iPhone when its three are, one sender for both. Each file is read and checked here, once,
// at boot: a missing or wrong one stops the worker.
import type { AppConfig } from "../../config.js";
import { createApnsSender, readAppleKey, type AppleSender } from "./apns.adapter.js";
import { createFcmSender, readServiceAccount } from "./fcm.adapter.js";
import { createPushRouter, type PushSender } from "./sender.js";

export interface PushSenders {
  /** Null: neither key is set, and no notification is sent at all. */
  sender: PushSender | null;
  /** Whether each platform can be told: the worker says so at boot. */
  android: boolean;
  /** Apple's, to close its connections when the worker stops. */
  apple: AppleSender | null;
}

export function pushSendersFrom(
  config: Pick<AppConfig, "FIREBASE_SERVICE_ACCOUNT_FILE" | "APNS_KEY_FILE" | "APNS_KEY_ID" | "APNS_TEAM_ID" | "APNS_TOPIC">,
  deps: { now: () => Date; appleServices?: { ios: string; "ios-sandbox": string } },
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
        });
  return { sender: android === null && apple === null ? null : createPushRouter({ android, apple }), android: android !== null, apple };
}
