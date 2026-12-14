// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 item 40c): the scale's own app saves each
// weighing there; each time KWAZO opens (at most every few minutes) and each time Body is shown, the weighings of the last
// 30 days not sent yet are read and sent, and the server keeps each once (`sameWeighing` there: one weighing saved by two
// apps, or logged in KWAZO too, is kept once). They are weigh-ins on Body like any other, each saying the app it came from.
//
// Set up is the person's, never the phone's: Android lets the APP read Health Connect, and the scale's weighings are
// whoever's account its app is. So each person sets it up themselves (one Set up for runs, steps and weight,
// `healthLink.ts`), and somebody else who signs in on the same phone is sent none of them until they set it up. Their own
// file keeps the weighings already sent (`weight-<id>.json`), so none is sent twice.
// A weighing's id is worked out from the person and Health Connect's own id: sent again, from this phone or another, the
// server keeps one.
import * as Crypto from "expo-crypto";
import {
  WEIGH_INS_BACK_DAYS,
  WEIGH_INS_SEND_MOST,
  WEIGHT_DONE_MOST,
  appNameOf,
  phoneWeighInsSchema,
  weighInFromAppSchema,
  weighInInRange,
  weighInsFromAppResponseSchema,
  weightFileSchema,
  type PhoneWeighIns,
  type WeighInFromApp,
  type WeightFile,
} from "@app/shared";
import type { Answer, Shape } from "../session/calls";
import type { Session } from "../session/session";
import type { TextStore } from "../screens/food/outbox";
import { READ_WEIGHT, type HealthLink } from "./healthLink";
import type { HealthNative } from "./healthNative";

export { READ_WEIGHT };

/** How the phone stands with weight for this person: it cannot ("none": no Health Connect or Apple Health); Health Connect
 *  is to be installed or updated ("update"); not set up ("off"); set up, and this person has not allowed weight
 *  themselves ("ask": never asked, or Android allows the app only through somebody else's yes on this phone); set up, and
 *  Android does not let KWAZO read it ("blocked": the switch left off in Android's box, or turned off since); set up and
 *  allowed ("on"). "loading" until the person's files are read. */
export type WeightPhase = "loading" | "none" | "update" | "off" | "ask" | "blocked" | "on";

export interface WeightView {
  phase: WeightPhase;
  /** Bumped each time weigh-ins were added: Body reads its list again. */
  added: number;
  /** Another account has set up Health Connect in this app on this phone: its weighings may be theirs, said before Set up. */
  othersHere: boolean;
  /** The phone could not say whether weight may be read (Health Connect or Apple Health did not answer): said as that, with
   *  Try again, never as not allowed (41f-ii's re-check). */
  unsure: boolean;
}

/** What sending some weighings came to: the server has answered each ("sent", with how many it added), or nothing could
 *  go now ("later"). */
export type WeighInsSent = { kind: "sent"; added: number } | { kind: "later" };
export type WeighInsSender = (weighIns: WeighInFromApp[]) => Promise<WeighInsSent>;

/** Coming back to the app reads again at most this often. */
export const LOOK_AGAIN_MS = 5 * 60_000;
/** Body shown reads again at most this often: somebody who has just stepped off the scale opens Body to see it. */
export const BODY_LOOK_AGAIN_MS = 60_000;
const DAY_MS = 86_400_000;
/** A weighing sent is remembered this long past its time: Health Connect lets the app read 30 days back, no further. */
const REMEMBER_MS = (WEIGH_INS_BACK_DAYS + 10) * DAY_MS;
/** The latest time JavaScript can name: a time past it is no time at all. */
const LAST_TIME_MS = 8_640_000_000_000_000;
const EMPTY_FILE: WeightFile = { version: 1, done: [], last: null };

/** The weighing's id: from the person and Health Connect's own id, as a UUID (RFC 9562's version 8, made by its own
 *  rule), the same on every phone and every look. */
export async function weighInId(userId: string, healthId: string): Promise<string> {
  const bytes = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(`kwazo-health-connect-weight:${userId}:${healthId}`)));
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The weighings read that are to be sent, oldest first: not sent already, of a weight a person may be, at a time that is
 *  a time. One whose weight cannot be the person's is never sent (the server would not keep it either). */
export function toSend(read: PhoneWeighIns, done: ReadonlySet<string>): PhoneWeighIns {
  return read
    .filter(([id, atMs, kg]) => !done.has(id) && Number.isFinite(atMs) && Math.abs(atMs) <= LAST_TIME_MS && weighInInRange(kg))
    .sort((a, b) => a[1] - b[1]);
}

export interface WeighIns {
  /** Reads the person's file and where weight stands, then their weighings. */
  start: () => Promise<void>;
  view: () => WeightView;
  subscribe: (listener: () => void) => () => void;
  /** Set up, from Body: Android's one box for runs, steps and weight (`HealthLink.setUp`); then, weight allowed, the last
   *  30 days of weighings come in. "blocked": set up, with weight left off; "refused": nothing allowed. */
  connect: () => Promise<"on" | "blocked" | "refused">;
  /** Allow, on Body: Android's box for Weight alone, where the person is set up and weight is not allowed. */
  allow: () => Promise<"on" | "refused">;
  /** Reads the weighings and sends those not sent: `force`, or at most every `gapMs`. */
  read: (force: boolean, gapMs?: number) => Promise<void>;
  /** Where weight stands again, as the person comes back from Health Connect or Google Play. */
  recheck: () => Promise<void>;
  stop: () => void;
}

export function createWeighIns(opts: {
  userId: string;
  native: HealthNative | null;
  /** The person's own file on this phone (`weight-<id>.json`). */
  store: TextStore;
  send: WeighInsSender;
  now?: () => number;
  /** Whether this person set up Health Connect on this phone: one Set up for runs, steps and weight (`healthLink.ts`). */
  link: HealthLink;
  /** Whether another account has set up Health Connect in this app on this phone (`othersWatchedHere`). */
  othersHere?: () => boolean;
}): WeighIns {
  const { native, store, link } = opts;
  // Asked each time, never kept: the clock read is the one in force now.
  const now = opts.now ?? (() => Date.now());
  let file: WeightFile = EMPTY_FILE;
  let view: WeightView = { phase: "loading", added: 0, othersHere: false, unsure: false };
  /** The last look at what the phone allows could not be answered. */
  let unsure = false;
  let stopped = false;
  /** Body's own Set up or Allow is under way: it reads the weighings itself, so the link's word of it is not acted on
   *  twice. */
  let connecting = false;
  /** Started: only a change of set up after the start is acted on. */
  let ready = false;
  /** A read under way: a second asked meanwhile reads nothing. */
  let reading = false;
  let lastRead = Number.NEGATIVE_INFINITY;
  const listeners = new Set<() => void>();
  /** Whether the person left (signed out) while the phone was waiting on Health Connect, the file or the server. */
  const left = () => stopped;
  const change = (next: Partial<WeightView>) => {
    if (stopped) return;
    view = { ...view, ...next, unsure };
    for (const listener of listeners) listener();
  };
  const write = async () => {
    if (stopped) return;
    try {
      await store.write(JSON.stringify(file));
    } catch {
      // Held in memory: written again with the next send. A weighing not remembered is only sent again, and kept once.
    }
  };

  const phaseNow = async (): Promise<WeightPhase> => {
    unsure = false;
    if (native === null) return "none";
    const status = native.status();
    if (status === "none") return "none";
    if (status !== "available") return "update";
    const own = link.view();
    if (own.connected !== true) return "off";
    let granted: unknown;
    try {
      granted = await native.granted();
    } catch {
      // Health Connect did not answer: nothing is read, and nobody's answer is changed for a fault.
      unsure = true;
      return own.weightAsked ? "blocked" : "ask";
    }
    const appAllows = Array.isArray(granted) && granted.includes(READ_WEIGHT);
    // Android lets the APP read weight once anybody on this phone allowed it: only this person's own yes lets theirs in
    // (found on Kd's phone, 2026-12-04, for somebody never asked; round one H1, for somebody who said no).
    if (appAllows && own.weightAllowed) return "on";
    // Their yes, and Android no longer allows it: they switched it off in Health Connect, or somebody's Disconnect took it
    // back. Kept as their no, so that another account's yes afterwards is never taken as theirs (the re-check's L7).
    if (own.weightAllowed && Array.isArray(granted)) {
      await link.askedWeight(false);
      return "blocked";
    }
    // Asked, and Android does not allow it: they turned it off, in Android's box or in Health Connect since.
    if (own.weightAsked && !appAllows) return "blocked";
    return "ask";
  };

  /** Sends the weighings in turn, a hundred at a time, each settled one remembered; stops at the first that cannot go. */
  const sendAll = async (list: PhoneWeighIns, readAt: number): Promise<number> => {
    let added = 0;
    for (let i = 0; i < list.length; i += WEIGH_INS_SEND_MOST) {
      const part = list.slice(i, i + WEIGH_INS_SEND_MOST);
      const body: WeighInFromApp[] = [];
      for (const [healthId, atMs, kg, app, name] of part) {
        // One the server would refuse (a package name Android never writes, a year past 9999) is never sent: in a send of a
        // hundred it would have the other ninety-nine refused with it. It is remembered as answered, and never read again.
        const one = weighInFromAppSchema.safeParse({ id: await weighInId(opts.userId, healthId), measuredAt: new Date(atMs).toISOString(), weightKg: kg, app, appName: appNameOf(app, name) });
        if (one.success) body.push(one.data);
      }
      if (left()) return added;
      const answer = body.length === 0 ? ({ kind: "sent", added: 0 } as const) : await opts.send(body).catch((): WeighInsSent => ({ kind: "later" }));
      if (answer.kind === "later" || left()) return added;
      added += answer.added;
      const keep = readAt - REMEMBER_MS;
      const done = [...file.done, ...part.map(([id, atMs]): [string, number] => [id, atMs])].filter(([, atMs]) => atMs >= keep);
      file = { ...file, done: done.slice(-WEIGHT_DONE_MOST) };
      await write();
    }
    return added;
  };

  const read = async (force: boolean, gapMs = LOOK_AGAIN_MS): Promise<void> => {
    if (stopped || native === null || reading) return;
    if (!force && now() - lastRead < gapMs) return;
    reading = true;
    try {
      const phase = await phaseNow().catch((): WeightPhase => "none");
      if (phase !== view.phase) change({ phase });
      if (phase !== "on" || left()) return;
      const readAt = now();
      let raw: unknown;
      try {
        raw = await native.weighIns(readAt - WEIGH_INS_BACK_DAYS * DAY_MS, readAt);
      } catch {
        // Health Connect would not answer: tried again on the next look.
        return;
      }
      // Not allowed any more (taken back in Health Connect since the phase was read).
      if (raw === null) {
        change({ phase: await phaseNow().catch((): WeightPhase => "none") });
        return;
      }
      const parsed = phoneWeighInsSchema.safeParse(raw);
      if (!parsed.success || left()) return;
      lastRead = readAt;
      const added = await sendAll(toSend(parsed.data, new Set(file.done.map(([id]) => id))), readAt);
      file = { ...file, last: { at: readAt, added } };
      await write();
      if (added > 0) change({ added: view.added + 1 });
    } finally {
      reading = false;
    }
  };

  // Set up or disconnected from the Steps box, Runs from a watch or Settings: where weight stands now, and, set up, the
  // weighings are read.
  const unlink = link.subscribe(() => {
    if (connecting || stopped || !ready) return;
    void (async () => {
      change({ phase: await phaseNow().catch((): WeightPhase => "none") });
      await read(true);
    })();
  });

  return {
    start: async () => {
      try {
        const text = await store.read();
        const kept = text === null ? null : weightFileSchema.safeParse(JSON.parse(text));
        if (kept?.success === true) file = kept.data;
      } catch {
        // A file that cannot be read: each weighing in the window is sent again, and the server keeps each once.
      }
      let othersHere = false;
      try {
        othersHere = opts.othersHere?.() ?? false;
      } catch {
        // Never a reason to stop: Set up says nothing about other accounts.
      }
      await link.start();
      if (left()) return;
      ready = true;
      change({ phase: await phaseNow().catch((): WeightPhase => "none"), othersHere });
      await read(true);
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect: async () => {
      if (native === null || stopped) return "refused";
      connecting = true;
      const answer = await link.setUp().finally(() => {
        connecting = false;
      });
      const phase = await phaseNow().catch((): WeightPhase => "none");
      change({ phase });
      if (answer === "refused" || left()) return "refused";
      if (phase !== "on") return "blocked";
      await read(true);
      return "on";
    },
    allow: async () => {
      // A Disconnect waiting for KWAZO to close: Android would answer with what it is about to take back.
      if (native === null || stopped || link.needsRestart()) return "refused";
      // A copy of the app built before weight has no `askWeight`: nothing is allowed.
      const answered: unknown = await Promise.resolve()
        .then(() => native.askWeight())
        .catch((): string[] => []);
      const allowed = Array.isArray(answered) && answered.includes(READ_WEIGHT);
      // Their own answer, kept: this Allow reads the weighings itself, so the link's word of it is not acted on twice.
      connecting = true;
      await link.askedWeight(allowed).finally(() => {
        connecting = false;
      });
      const phase = await phaseNow().catch((): WeightPhase => "none");
      change({ phase });
      if (!allowed || phase !== "on" || left()) return "refused";
      await read(true);
      return "on";
    },
    read,
    recheck: async () => {
      change({ phase: await phaseNow().catch((): WeightPhase => "none") });
    },
    stop: () => {
      stopped = true;
      listeners.clear();
      unlink();
    },
  };
}

/** Any reply, read here and not by the call. */
const anyReply: Shape<unknown> = { safeParse: (raw) => ({ success: true, data: raw }) };

/** Nothing can go now: no connection, a sign-in being renewed or gone, too many at once, or the server failing. */
const notNow = (answer: Answer<unknown>): boolean =>
  answer.kind === "no_answer" || (answer.kind === "refused" && (answer.status === 401 || answer.status === 429 || answer.status === 408 || answer.status === 425 || answer.status >= 500));

/** Sends as `ownerId` only: asked while somebody else is signed in, nothing goes. A refusal the app cannot fix by sending
 *  again (its own fault) is taken as answered, so the same weighings are not sent at every look. */
export function weighInsSender(session: Session, ownerId: string): WeighInsSender {
  return async (weighIns) => {
    const state = session.state();
    if (state.kind !== "in" || state.user.id !== ownerId) return { kind: "later" };
    const answer = await session.signedIn({ method: "POST", path: "/v1/nutrition/body-measurements/from-app", body: { weighIns }, waitMs: 30_000 }, anyReply);
    if (answer.kind === "ok") {
      const reply = weighInsFromAppResponseSchema.safeParse(answer.data);
      // An answer the app cannot read: as if nothing went, tried again on the next look.
      if (!reply.success) return { kind: "later" };
      return { kind: "sent", added: reply.data.results.filter((r) => r.status === "added").length };
    }
    // 404: a server without this route (one not yet updated, or another folder's): sent again once it has it.
    if (notNow(answer) || answer.kind !== "refused" || answer.status === 404) return { kind: "later" };
    return { kind: "sent", added: 0 };
  };
}
