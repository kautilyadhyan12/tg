// The phone's own notifications (ROADMAP Stage 5 items 18b-i, 18b-ii-a, 18b-ii-b, 20h and 41j-ii): the one file that knows the
// package. On Android the app draws each of ours itself, only for the person signed in (`drawn.ts`); each has one
// identifier a gym's Inbox, class or comments, so the next replaces it. On an iPhone Apple draws them, and the app checks
// whom each was sent to when it is open or tapped. In the app, one is shown unless that gym's Inbox (or, for comments, its
// Updates) is already open.
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import {
  GYM_COMMENTS_CHANNEL,
  GYM_MESSAGES_CHANNEL,
  GYM_PAYMENTS_CHANNEL,
  GYM_PLACES_CHANNEL,
  TRAINING_PROGRESS_CHANNEL,
  TRAINING_REMINDERS_CHANNEL,
  gymCommentPushDataSchema,
  gymMessagePushDataSchema,
  gymPaymentPushDataSchema,
  gymPlacePushDataSchema,
  iphonePushToSchema,
  trainingNudgePushDataSchema,
  trainingReminderPushDataSchema,
  type GymPlacePushData,
  type PhoneAppExtra,
  type PushPlatform,
} from "@app/shared";

export type NotificationsAllowed = "yes" | "ask" | "no";

/** The gym whose Inbox is open, if any: its new message is already on the screen. */
let inboxOpen: string | null = null;
export function setInboxOpen(gymId: string | null): void {
  inboxOpen = gymId;
}

/** The gym whose Updates is open, if any: its new comments are already a page away. */
let updatesOpen: string | null = null;
export function setUpdatesOpen(gymId: string | null): void {
  updatesOpen = gymId;
}

/** Which gym's Inbox a notification is for, or null for anything that is not ours. */
export function gymOfNotification(data: unknown): string | null {
  const parsed = gymMessagePushDataSchema.safeParse(data);
  return parsed.success ? parsed.data.gymId : null;
}

/** What a tapped notification asks the app to open: a gym's Inbox, a class or an event of a gym, or the
 *  comments of a post on a gym's Updates. */
export type Tapped =
  | { kind: "inbox"; gymId: string }
  | ({ kind: "place" } & Omit<GymPlacePushData, "kind">)
  | { kind: "comment"; gymId: string; postId: string }
  /** Payment received (20h): a tap opens that place's My membership, where its receipt is; for a line bought, its Buy on
   *  that purchase, where Show my pass is. */
  | { kind: "payment"; gymId: string; paymentId: string; bought: boolean }
  | { kind: "training"; open: "workout" | "food" }
  | { kind: "progress"; open: "running" | "achievements" | "dashboard" };

/** A tap that opens a place's page on the Gym tab; or, when the app starts again after Android closed it behind Square's
 *  payment page, that place's My membership (20f), or its Buy where a line was being bought, to end that page (20g). */
export type GymTapped = Exclude<Tapped, { kind: "training" } | { kind: "progress" } | { kind: "payment" }> | { kind: "membership"; gymId: string } | { kind: "buy"; gymId: string; purchaseId: string };

/** What a notification of ours asks to open, or null for anything else. */
export function tappedOf(data: unknown): Tapped | null {
  const inbox = gymMessagePushDataSchema.safeParse(data);
  if (inbox.success) return { kind: "inbox", gymId: inbox.data.gymId };
  const comment = gymCommentPushDataSchema.safeParse(data);
  if (comment.success) return { kind: "comment", gymId: comment.data.gymId, postId: comment.data.postId };
  const payment = gymPaymentPushDataSchema.safeParse(data);
  if (payment.success) return { kind: "payment", gymId: payment.data.gymId, paymentId: payment.data.paymentId, bought: payment.data.what === "bought" };
  const training = trainingReminderPushDataSchema.safeParse(data);
  if (training.success) return { kind: "training", open: training.data.open };
  const progress = trainingNudgePushDataSchema.safeParse(data);
  if (progress.success) return { kind: "progress", open: progress.data.open };
  const place = gymPlacePushDataSchema.safeParse(data);
  if (!place.success) return null;
  const { gymId, what, id, day } = place.data;
  return { kind: "place", gymId, what, id, day };
}

const dayNumber = (day: string): number | null => {
  const ms = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : null;
};

/** Which of the Classes page's weeks holds `day` now (0 starts today on the gym's clock), worked out
 *  when the notification is tapped, however long it waited in the tray. 0 when it cannot be read. */
export function weekOfDay(day: string, zone: string, nowMs: number): number {
  let today: string;
  try {
    today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(nowMs);
  } catch {
    return 0;
  }
  const on = dayNumber(day);
  const from = dayNumber(today);
  if (on === null || from === null) return 0;
  return Math.min(7, Math.max(0, Math.floor((on - from) / 7)));
}

/** One notification for each gym's Inbox, each class or event, and each gym's comments: the next
 *  replaces it, as the server's tag does when Android draws it. */
export function identifierOf(tapped: Tapped): string {
  if (tapped.kind === "inbox") return `inbox:${tapped.gymId}`;
  if (tapped.kind === "comment") return `comments:${tapped.gymId}`;
  if (tapped.kind === "training") return "training-reminder";
  if (tapped.kind === "progress") return "training-progress";
  // Each payment its own: a second never replaces the first.
  if (tapped.kind === "payment") return `payment:${tapped.paymentId}`;
  return `place:${tapped.id}`;
}

export const channelOf = (tapped: Tapped): string =>
  tapped.kind === "inbox"
    ? GYM_MESSAGES_CHANNEL.id
    : tapped.kind === "comment"
      ? GYM_COMMENTS_CHANNEL.id
      : tapped.kind === "training"
        ? TRAINING_REMINDERS_CHANNEL.id
        : tapped.kind === "progress"
          ? TRAINING_PROGRESS_CHANNEL.id
          : tapped.kind === "payment"
            ? GYM_PAYMENTS_CHANNEL.id
            : GYM_PLACES_CHANNEL.id;

/** Whether a notification is for the person signed in here. One Apple drew on an iPhone says whom it was sent to (`to`);
 *  one the app drew on Android was checked before it was drawn, and carries none. */
export function forThisPerson(data: unknown, signedIn: string | null): boolean {
  const sent = iphonePushToSchema.safeParse(data);
  return !sent.success || sent.data.to === signedIn;
}

/** When the tabs open, for the person signed in: the channel the phone's settings name, and what shows in the app. Safe
 *  to repeat. */
export function startNotifications(signedIn: string | null): void {
  Notifications.setNotificationHandler({
    handleNotification: (notification) => {
      const { data } = notification.request.content;
      const gymId = gymOfNotification(data);
      const tapped = tappedOf(data);
      const show = forThisPerson(data, signedIn) && (gymId === null || gymId !== inboxOpen) && !(tapped?.kind === "comment" && tapped.gymId === updatesOpen);
      return Promise.resolve({ shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false });
    },
  });
  for (const channel of [GYM_MESSAGES_CHANNEL, GYM_PLACES_CHANNEL, GYM_COMMENTS_CHANNEL, GYM_PAYMENTS_CHANNEL, TRAINING_REMINDERS_CHANNEL, TRAINING_PROGRESS_CHANNEL]) {
    void Notifications.setNotificationChannelAsync(channel.id, {
      name: channel.name,
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch(() => undefined);
  }
}

/** The app's channels the person turned off in the phone's own settings (each kind has its own). */
export async function channelsOff(ids: readonly string[]): Promise<string[]> {
  const off: string[] = [];
  for (const id of ids) {
    try {
      const channel = await Notifications.getNotificationChannelAsync(id);
      if (channel !== null && channel.importance === Notifications.AndroidImportance.NONE) off.push(id);
    } catch {
      // Not readable: nothing is said about it.
    }
  }
  return off;
}

export async function notificationsAllowed(): Promise<NotificationsAllowed> {
  try {
    const now = await Notifications.getPermissionsAsync();
    if (now.granted) return "yes";
    return now.canAskAgain ? "ask" : "no";
  } catch {
    return "no";
  }
}

/** Android's own question. */
export async function askNotifications(): Promise<boolean> {
  try {
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** A phone's notification address, and the service that gave it, as the server takes it. */
export interface PhoneAddress {
  token: string;
  platform: PushPlatform;
}

/** Which of Apple's services an iPhone's address is from: Apple's own for the store's app (App Store and TestFlight),
 *  its test service for a laptop's copy. That holds while a copy runs on the pretend iPhone or is signed for development
 *  (Apple's `aps-environment` "development"); a copy ever signed ad hoc or for a company's own iPhones gets Apple's OWN
 *  service's addresses, which the server would send to the test service, Apple would call BadDeviceToken, and the
 *  server would forget at every send: such a build must say `ios` here first. */
export const appleServiceOf = (extra: PhoneAppExtra | null): "ios" | "ios-sandbox" => (extra !== null && extra.copyName === undefined ? "ios" : "ios-sandbox");

/** What Firebase or Apple handed the app, as an address; null for anything else (a web token). */
function addressOf(token: Notifications.DevicePushToken, extra: PhoneAppExtra | null): PhoneAddress | null {
  if (typeof token.data !== "string") return null;
  if (token.type === "android") return { token: token.data, platform: "android" };
  if (token.type === "ios") return { token: token.data, platform: appleServiceOf(extra) };
  return null;
}

/** The address Firebase or Apple gave this phone, or null when it has none (a copy built without Firebase). */
export async function phoneAddress(extra: PhoneAppExtra | null): Promise<PhoneAddress | null> {
  try {
    return addressOf(await Notifications.getDevicePushTokenAsync(), extra);
  } catch {
    return null;
  }
}

/** Firebase or Apple gave the phone a new address. */
export function onNewAddress(extra: PhoneAppExtra | null, listener: (address: PhoneAddress) => void): () => void {
  const subscription = Notifications.addPushTokenListener((token) => {
    const address = addressOf(token, extra);
    if (address !== null) listener(address);
  });
  return () => {
    subscription.remove();
  };
}

// A tap is heard from the moment the app starts: one that opened the app arrives before the tabs
// are drawn, and is held until they are.
let heldTap: unknown = null;
const tapWatchers = new Set<(data: unknown) => void>();
Notifications.addNotificationResponseReceivedListener((response) => {
  const { data } = response.notification.request.content;
  if (tappedOf(data) === null) return;
  if (tapWatchers.size === 0) heldTap = data;
  for (const watcher of tapWatchers) watcher(data);
});

/** A tap on one of our notifications for the person signed in, including the one that opened the app. One an iPhone shows
 *  for somebody else (signed out with no signal, then another person signed in) opens the app and nothing in it. */
export function onTapped(signedIn: string | null, listener: (tapped: Tapped) => void): () => void {
  const watcher = (data: unknown) => {
    const tapped = tappedOf(data);
    if (tapped !== null && forThisPerson(data, signedIn)) listener(tapped);
  };
  tapWatchers.add(watcher);
  // The tap that opened the app, which Expo keeps for whoever asks.
  const last = Notifications.getLastNotificationResponse();
  const opened = last === null || tappedOf(last.notification.request.content.data) === null ? null : last.notification.request.content.data;
  if (opened !== null) Notifications.clearLastNotificationResponse();
  const held = opened ?? heldTap;
  heldTap = null;
  if (held !== null) watcher(held);
  return () => {
    tapWatchers.delete(watcher);
  };
}

/** Payment received (20h) for a place, arriving while the app is open or tapped: that place's My membership asks again
 *  about a payment it was still waiting on, and reads the place again. */
export function onPaymentNews(listener: (gymId: string) => void): () => void {
  const heard = (data: unknown) => {
    const parsed = gymPaymentPushDataSchema.safeParse(data);
    if (parsed.success) listener(parsed.data.gymId);
  };
  const arrived = Notifications.addNotificationReceivedListener((notification) => {
    heard(notification.request.content.data);
  });
  const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
    heard(response.notification.request.content.data);
  });
  return () => {
    arrived.remove();
    tapped.remove();
  };
}

/** Takes a gym's notification off the phone: its Inbox has been opened. */
export async function clearGym(gymId: string): Promise<void> {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    for (const one of shown) {
      if (gymOfNotification(one.request.content.data) === gymId) await Notifications.dismissNotificationAsync(one.request.identifier);
    }
  } catch {
    // Nothing to clear.
  }
}

/** Takes a gym's comments notification off the phone: its Updates has been opened. */
export async function clearComments(gymId: string): Promise<void> {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    for (const one of shown) {
      const tapped = tappedOf(one.request.content.data);
      if (tapped?.kind === "comment" && tapped.gymId === gymId) await Notifications.dismissNotificationAsync(one.request.identifier);
    }
  } catch {
    // Nothing to clear.
  }
}

/** Signed out: nothing of the person stays on the phone, none is shown while the app is open, and
 *  Firebase forgets the address, so a message on its way reaches nobody even when the server was not
 *  told; an iPhone tells Apple it takes none. Asked again at each opening and each return while signed out: with no
 *  signal it fails. */
export async function forgetNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: () => Promise.resolve({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
  });
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  await Notifications.unregisterForNotificationsAsync().catch(() => undefined);
}

const NOT_NOW_KEY = "notifications-not-now";
/** "Not now" is asked again after two weeks. */
export const ASK_AGAIN_MS = 14 * 24 * 60 * 60 * 1000;

export async function saidNotNowAt(): Promise<number | null> {
  try {
    const kept = await SecureStore.getItemAsync(NOT_NOW_KEY);
    const at = kept === null ? Number.NaN : Number(kept);
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

export async function keepNotNow(at: number): Promise<void> {
  await SecureStore.setItemAsync(NOT_NOW_KEY, String(at)).catch(() => undefined);
}
