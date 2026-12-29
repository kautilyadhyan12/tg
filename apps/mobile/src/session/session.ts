import {
  ACCOUNT_BLOCKED,
  SIGNED_IN_ELSEWHERE,
  applePhoneStartResponseSchema,
  googlePhoneStartResponseSchema,
  phoneKeptSessionSchema,
  PHONE_SIGN_OUTS_OWED_MAX,
  phoneSignOutOwedSchema,
  phoneRefreshResponseSchema,
  sendCodeResponseSchema,
  verifyCodePhoneResponseSchema,
  type AuthUser,
  type CheckinPhoneDayKey,
  type PhoneKeptSession,
  type SendCodeResponse,
  type VerifyCodePhoneResponse,
} from "@app/shared";
import { call, post, type Answer, type Request, type Server, type Shape } from "./calls";
import type { AskApple } from "./apple";
import type { AskGoogle } from "./google";

/** The phone's own key store (Android's Keystore, the iPhone's Keychain), or a test's stand-in. */
export interface KeyStore {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  clear: () => Promise<void>;
}

/** This install of the app, as its own folder marks it (`thisInstall.ts`), or a test's stand-in. */
export interface ThisInstall {
  /** True until `mark` is made: what the key store holds may have been left by an earlier install. */
  isNew: () => Promise<boolean>;
  /** Made last, once nothing an earlier install left remains: an app closed, or a key store failing, before that finds
   *  this install still new at its next open (41k-iii). One that cannot be made is tried again later. */
  mark: () => Promise<void>;
}

/** Android's, which deletes the key store with the app. */
export const MARKED_INSTALL: ThisInstall = { isNew: () => Promise.resolve(false), mark: () => Promise.resolve() };

export type SessionState =
  | { kind: "starting" }
  /** `note`: why the sign-in screen is showing, when the person did not just open the app. */
  | { kind: "out"; note: string | null }
  | { kind: "in"; user: AuthUser };

export const SIGNED_OUT_NOTES = {
  own: "You’re signed out.",
  elsewhere: SIGNED_IN_ELSEWHERE.message,
  ended: "Your session ended. Sign in again.",
} as const;

/** A refresh with no answer is tried again, soon and then less soon. The server answers the
 *  same token again for as long as the one that replaced it was never used (spec Part 3
 *  §10.5), so a reply lost here costs nothing, today or the next time the app is opened. */
export const REFRESH_RETRY_AFTER_MS = [2_000, 5_000, 10_000] as const;
const REFRESH_WAIT_MS = 8_000;
/** The access token lasts 15 minutes; a new one is asked for when the app is opened past this. */
const REFRESH_DUE_MS = 10 * 60 * 1000;

const anything = { safeParse: (raw: unknown) => ({ success: true as const, data: raw }) };

/** Sign in with Google: the server's answer, or Google's box closed by the person or broken. */
export type GoogleSignIn = Answer<VerifyCodePhoneResponse> | { kind: "closed" } | { kind: "failed" };
/** Sign in with Apple (41k-i): the server's answer, or Apple's box closed by the person or broken. */
export type AppleSignIn = GoogleSignIn;

interface SessionOptions {
  server: Server;
  store: KeyStore;
  /** Where a Sign out the server has not heard yet is kept: a key of its own, so a sign-in made since
   *  never writes over it. In memory when none is given. */
  owedStore?: KeyStore;
  /** Google's own box; without one, Google's sign-in is broken on this phone. */
  google?: AskGoogle;
  /** Apple's own box (41k-i); without one, Apple's sign-in is broken on this phone. */
  apple?: AskApple;
  /** Whether this install of the app has been marked as opened (41k-i): an iPhone keeps the key store after the app is
   *  deleted, so a sign-in found before then was left by an earlier install. Always marked when not given. */
  install?: ThisInstall;
  /** The phone's own key (12f), sent with each sign-in and refresh; null when it has none. None when not given. */
  deviceKey?: () => Promise<string | null>;
  onChange: (state: SessionState) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export interface Session {
  state: () => SessionState;
  /** Reads the key store: signed in at once if it holds a sign-in, internet or none. */
  start: () => Promise<void>;
  /** `robotToken`: the robot check's answer, only once the server has asked for it. */
  sendCode: (email: string, robotToken?: string) => Promise<Answer<SendCodeResponse>>;
  verifyCode: (email: string, code: string) => Promise<Answer<VerifyCodePhoneResponse>>;
  /** The server's one-time word, Google's box with it, then Google's answer to the server. */
  signInWithGoogle: () => Promise<GoogleSignIn>;
  /** The server's one-time word, Apple's box with it, then Apple's answer to the server (an iPhone's alone). */
  signInWithApple: () => Promise<AppleSignIn>;
  /** One at a time: a second call while one is away waits for the same one. */
  refresh: () => Promise<void>;
  refreshIfDue: () => Promise<void>;
  signOut: () => Promise<void>;
  /** The account was deleted from this phone: signed out with `note`, nothing of the person kept.
   *  The server ended every sign-in itself, so no Sign out is owed. */
  accountDeleted: (note: string) => Promise<void>;
  /** Tells the server a Sign out it has not heard yet, if there is one (opening, coming back). */
  tellOwedSignOut: () => Promise<void>;
  /** In memory only, for the requests a signed-in screen makes. */
  accessToken: () => string | null;
  /** A request as the person signed in now. A token the server no longer takes is refreshed
   *  once and the request sent again; with no token and no answer to the refresh, `no_answer`. */
  signedIn: <T>(request: Omit<Request, "token">, shape: Shape<T>) => Promise<Answer<T>>;
  /** The version of "Before you start" this phone knows the person ticked, or null. */
  signUpNote: () => string | null;
  /** Kept with the sign-in, once the server has said the person ticked that version. */
  keepSignUpNote: (version: string) => Promise<void>;
  /** The name the server now holds for this person, kept with the sign-in and shown at once. */
  keepName: (displayName: string) => Promise<void>;
  /** The address and name the server holds after Change email, kept with the sign-in and shown at once. */
  keepEmail: (email: string, displayName: string) => Promise<void>;
  /** The units the server now holds for this person, kept with the sign-in and shown at once.
   *  `chosen`: the answer to a save from this phone, so they count as chosen from now on. */
  keepUnits: (units: string, chosen?: boolean) => Promise<void>;
  /** Units have been chosen on this phone: a setup in front of the tabs keeps them. */
  unitsChosen: () => boolean;
  /** Whether the server has said this person finished setup, as this phone last heard it. */
  setupDone: () => boolean;
  keepSetupDone: (done: boolean) => Promise<void>;
  /** This sign-in's keys for passes with no signal, none until the server has given them. */
  passKeys: () => readonly CheckinPhoneDayKey[];
  /** The sign-in was made in this run of the app, not read from the key store at opening (14d's look). */
  signedInHere: () => boolean;
  /** Which sign-in this is: a new number at each sign-in and sign-out, never at a refresh. */
  signInNumber: () => number;
  /** Kept with the sign-in they were asked for (`signIn`), so keys that come back after a sign-out
   *  or another sign-in are dropped, and signing out takes them away. */
  keepPassKeys: (keys: readonly CheckinPhoneDayKey[], signIn: number) => Promise<void>;
  /** Whether the last places the server answered held one the person belongs to; null before any. */
  belongs: () => boolean | null;
  /** A number for a read as it begins, larger for each: `keepBelongs` is told which read its answer came from. */
  readNumber: () => number;
  /** Keeps what a read of the places said, unless a read begun after it has already said (21o's review, L3: the Dashboard's
   *  slow answer undid a business just joined). `from`: that read's own number; none, a read begun now. */
  keepBelongs: (belongs: boolean, from?: number) => Promise<void>;
  /** Told before anybody is signed out, by their own Sign out, the server, or a deleted account, while the
   *  person is still the one signed in: a run going on is finished and kept for them (37o). Returns the undo. */
  beforeLeaving: (listener: LeavingListener) => () => void;
}

/** Why the person is leaving: `deleted` when the account is gone, and nothing of theirs is kept. */
export type LeavingListener = (userId: string, why: "out" | "deleted") => Promise<void>;

export function createSession({
  server,
  store,
  owedStore = memoryKeyStore(),
  google = () => Promise.resolve({ kind: "failed" }),
  apple = () => Promise.resolve({ kind: "failed" }),
  install = MARKED_INSTALL,
  deviceKey = () => Promise.resolve(null),
  onChange,
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: SessionOptions): Session {
  let state: SessionState = { kind: "starting" };
  let kept: PhoneKeptSession | null = null;
  let access: { token: string; at: number } | null = null;
  /** The refresh that is away, and whose sign-in it is for: one at a time for each. */
  let refreshing: { run: Promise<void>; of: PhoneKeptSession } | null = null;
  let signIns = 0;
  let here = false;
  // How many reads have been numbered, and the number of the one whose answer `belongs` came from.
  let reads = 0;
  let belongsFrom = 0;
  /** This install is not marked yet: what the key store holds may be an earlier one's. */
  let unmarked = false;
  const leaving = new Set<LeavingListener>();

  /** Each listener in turn; one that fails never stops the sign-out. */
  const tellLeaving = async (userId: string | undefined, why: "out" | "deleted") => {
    if (userId === undefined) return;
    for (const listener of [...leaving]) {
      try {
        await listener(userId, why);
      } catch {
        // The sign-out goes on.
      }
    }
  };

  const show = (next: SessionState) => {
    state = next;
    onChange(next);
  };

  /** A key store that fails once is asked once more: one bad read must not show Get started. */
  const twice = async <T>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch {
      return await ask();
    }
  };

  /** What the key store holds; undefined when it could not be read. */
  const readStore = async (): Promise<string | null | undefined> => {
    try {
      return await twice(store.read);
    } catch {
      return undefined;
    }
  };

  const keptIn = (written: string | null | undefined): PhoneKeptSession | null => {
    if (written === null || written === undefined) return null;
    try {
      const parsed = phoneKeptSessionSchema.safeParse(JSON.parse(written));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  };

  /** Only once the key store holds nothing an earlier install left. */
  const markInstall = async () => {
    if (!unmarked) return;
    await install.mark();
    unmarked = await install.isNew();
  };

  /** Writes this sign-in to the key store. If it was left while the write was away (Sign out, or
   *  another person), the store is put back to what the phone holds now: a late write never undoes
   *  a sign-out. */
  const writeKept = async (mine: PhoneKeptSession) => {
    const written = await twice(async () => {
      if (kept !== mine) return false;
      await store.write(JSON.stringify(mine));
      return true;
      // Not written: signed in for as long as the app stays open. The key store still holds the token
      // before this one, which the server takes again until this one is used.
    }).catch(() => false);
    const held = kept;
    if (held === mine) {
      // This install's own sign-in is all the key store holds now.
      if (written) await markInstall();
      return;
    }
    try {
      await (held === null ? store.clear() : store.write(JSON.stringify(held)));
    } catch {
      if (held === null) await store.write("").catch(() => undefined);
    }
  };

  const keep = async (next: PhoneKeptSession, accessToken: string) => {
    kept = next;
    access = { token: accessToken, at: now() };
    await writeKept(next);
  };

  /** Memory first, so nothing of the last person is shown; then the key store, which must not keep them. */
  const forget = async () => {
    signIns += 1;
    here = false;
    kept = null;
    access = null;
    try {
      await store.clear();
    } catch {
      await store.write("").catch(() => undefined);
    }
  };

  /** The Sign outs the server has not heard yet, oldest first. */
  const readOwed = async (): Promise<string[]> => {
    try {
      const written = await owedStore.read();
      if (written === null || written === "") return [];
      const parsed = phoneSignOutOwedSchema.safeParse(JSON.parse(written));
      return parsed.success ? parsed.data.signOutOwed : [];
    } catch {
      return [];
    }
  };

  // One change to the owed list at a time, so two never write over each other.
  let owedTurn: Promise<unknown> = Promise.resolve();
  const changeOwed = (change: (owed: string[]) => string[]): Promise<void> => {
    const next = owedTurn.then(async () => {
      const owed = change(await readOwed()).slice(-PHONE_SIGN_OUTS_OWED_MAX);
      if (owed.length === 0) await owedStore.clear().catch(() => owedStore.write("").catch(() => undefined));
      else await owedStore.write(JSON.stringify({ signOutOwed: owed })).catch(() => undefined);
    });
    owedTurn = next.catch(() => undefined);
    return next;
  };

  /** Tells the server a Sign out. Any answer of the server's own (ended, or already ended) settles
   *  it; no answer leaves it owed. A sign-in made since then is never touched. */
  const tellSignOut = async (refreshToken: string) => {
    const answer = await post(server, "/v1/auth/logout", { refreshToken }, anything);
    // Only the server's own answer settles it: no answer, or its own failure (5xx), leaves it owed.
    if (answer.kind === "no_answer" || (answer.kind === "refused" && answer.status >= 500)) return;
    await changeOwed((owed) => owed.filter((one) => one !== refreshToken));
  };

  // Its own key: told whoever is signed in now, since it can only ever end the sign-in it names.
  const tellOwedSignOut = async () => {
    for (const owed of await readOwed()) await tellSignOut(owed);
  };

  /** The phone's own key, as a body carries it: a phone signed in before it kept one is learned on its refresh. */
  const withKey = async <T extends object>(body: T): Promise<T | (T & { deviceKey: string })> => {
    const key = await deviceKey();
    return key === null ? body : { ...body, deviceKey: key };
  };

  const refreshOnce = async (mine: PhoneKeptSession): Promise<"done" | "no_answer"> => {
    const answer = await post(
      server,
      "/v1/auth/refresh",
      await withKey({ refreshToken: mine.refreshToken }),
      phoneRefreshResponseSchema,
      REFRESH_WAIT_MS,
    );
    // Signed out, or signed in again, while it was away: the answer is nobody's.
    if (kept !== mine) return "done";
    if (answer.kind === "no_answer") return "no_answer";
    if (answer.kind === "ok") {
      // `mine` is read now, after the reply, so a tick kept while this was away comes with it.
      await keep({ ...mine, refreshToken: answer.data.tokens.refreshToken }, answer.data.tokens.accessToken);
    } else if (answer.status === 401) {
      await tellLeaving(mine.user.id, "out");
      // Signed out, or signed in again, while the listeners were told: the answer is nobody's now.
      if (kept !== mine) return "done";
      await forget();
      show({
        kind: "out",
        // A person KWAZO has blocked reads the server's own words, with the reason (Stage 2 item 14e).
        note:
          answer.error === SIGNED_IN_ELSEWHERE.error
            ? SIGNED_OUT_NOTES.elsewhere
            : answer.error === ACCOUNT_BLOCKED && answer.message !== ""
              ? answer.message
              : SIGNED_OUT_NOTES.ended,
      });
    }
    return "done";
  };

  const refresh = (): Promise<void> => {
    const mine = kept;
    if (mine === null) return Promise.resolve();
    // The last person's refresh, still away, is not this person's.
    if (refreshing !== null && refreshing.of === mine) return refreshing.run;
    const run = (async () => {
      for (const pause of [0, ...REFRESH_RETRY_AFTER_MS]) {
        if (pause > 0) await wait(pause);
        if (kept !== mine || (await refreshOnce(mine)) === "done") return;
      }
    })().finally(() => {
      if (refreshing?.run === run) refreshing = null;
    });
    refreshing = { run, of: mine };
    return run;
  };

  /** Read afresh after each wait: a sign-out or another person may have come in between. */
  const whoNow = () => kept?.user.id ?? null;

  const sendAs = <T>(request: Omit<Request, "token">, shape: Shape<T>, token: string) =>
    call(server, { ...request, token }, shape);

  return {
    state: () => state,
    accessToken: () => access?.token ?? null,
    refresh,
    refreshIfDue: () => (access !== null && now() - access.at < REFRESH_DUE_MS ? Promise.resolve() : refresh()),

    start: async () => {
      const written = await readStore();
      const left = keptIn(written);
      kept = left;
      unmarked = await install.isNew();
      if (unmarked) {
        // Left by an earlier install of the app on this iPhone, whose key store Apple kept: never shown. Its sign-in is
        // owed to the server, which ends it and sends this phone none of its notifications (41k-i). The mark comes last
        // (41k-iii): while the key store cannot be read or emptied, or the Sign out cannot be kept as owed, this install
        // stays new and its next open does this again.
        kept = null;
        if (left !== null) await changeOwed((owed) => [...owed.filter((one) => one !== left.refreshToken), left.refreshToken]);
        const owed = left === null || (await readOwed()).includes(left.refreshToken);
        if (written !== undefined && owed) {
          await forget();
          const after = await readStore();
          if (after === null || after === "") await markInstall();
        }
      }
      show(kept === null ? { kind: "out", note: null } : { kind: "in", user: kept.user });
      await tellOwedSignOut();
      await refresh();
    },

    sendCode: (email, robotToken) =>
      post(server, "/v1/auth/code/send", robotToken === undefined ? { email } : { email, robotToken }, sendCodeResponseSchema),

    verifyCode: async (email, code) => {
      // Whoever signed out here with no signal is ended on the server first, so their notifications
      // never reach the person signing in now.
      await tellOwedSignOut();
      const answer = await post(
        server,
        "/v1/auth/code/verify",
        await withKey({ email, code, client: "phone" }),
        verifyCodePhoneResponseSchema,
      );
      if (answer.kind === "ok") {
        const { user, tokens } = answer.data;
        signIns += 1;
        here = true;
        await keep({ refreshToken: tokens.refreshToken, user }, tokens.accessToken);
        show({ kind: "in", user });
      }
      return answer;
    },

    signInWithGoogle: async () => {
      const start = await post(server, "/v1/auth/google/phone/start", {}, googlePhoneStartResponseSchema);
      if (start.kind !== "ok") return start;
      const asked = await google(start.data.clientId, start.data.nonce);
      if (asked.kind !== "token") return asked;
      await tellOwedSignOut();
      const answer = await post(server, "/v1/auth/google/phone", await withKey({ idToken: asked.idToken }), verifyCodePhoneResponseSchema);
      if (answer.kind === "ok") {
        const { user, tokens } = answer.data;
        signIns += 1;
        here = true;
        await keep({ refreshToken: tokens.refreshToken, user }, tokens.accessToken);
        show({ kind: "in", user });
      }
      return answer;
    },

    signInWithApple: async () => {
      const start = await post(server, "/v1/auth/apple/phone/start", {}, applePhoneStartResponseSchema);
      if (start.kind !== "ok") return start;
      const asked = await apple(start.data.nonce);
      if (asked.kind !== "token") return asked;
      await tellOwedSignOut();
      // The name only the first time Apple hands it over: the server gives it to a new account and to nothing else.
      const body = {
        identityToken: asked.identityToken,
        ...(asked.authorizationCode === null ? {} : { authorizationCode: asked.authorizationCode }),
        ...(asked.givenName === null ? {} : { givenName: asked.givenName }),
        ...(asked.familyName === null ? {} : { familyName: asked.familyName }),
      };
      const answer = await post(server, "/v1/auth/apple/phone", await withKey(body), verifyCodePhoneResponseSchema);
      if (answer.kind === "ok") {
        const { user, tokens } = answer.data;
        signIns += 1;
        here = true;
        await keep({ refreshToken: tokens.refreshToken, user }, tokens.accessToken);
        show({ kind: "in", user });
      }
      return answer;
    },

    signedIn: async (request, shape) => {
      const mine = kept;
      if (mine === null) return { kind: "no_answer" };
      if (access === null) await refresh();
      const first = access;
      // A refresh gives the same person a new kept object; a sign-out or another person does not.
      if (first === null || whoNow() !== mine.user.id) return { kind: "no_answer" };
      const answer = await sendAs(request, shape, first.token);
      if (answer.kind !== "refused" || answer.status !== 401) return answer;
      // Its fifteen minutes ran out while the app was open: one refresh, then once more.
      if (access === first) access = null;
      await refresh();
      const next = access;
      // Never sent again as whoever is signed in now, unless it is the same person.
      if (next === null || whoNow() !== mine.user.id) return { kind: "no_answer" };
      return sendAs(request, shape, next.token);
    },

    signUpNote: () => kept?.signUpNote ?? null,

    keepSignUpNote: async (version) => {
      // The same object, so a refresh that is away still knows it as this person's.
      const mine = kept;
      if (mine === null) return;
      mine.signUpNote = version;
      await writeKept(mine);
    },

    setupDone: () => kept?.setupDone === true,
    unitsChosen: () => kept?.unitsChosen === true,

    keepSetupDone: async (done) => {
      const mine = kept;
      if (mine === null || (mine.setupDone === true) === done) return;
      mine.setupDone = done;
      await writeKept(mine);
    },

    passKeys: () => kept?.passKeys ?? [],

    signedInHere: () => here,
    signInNumber: () => signIns,

    keepPassKeys: async (keys, signIn) => {
      const mine = kept;
      if (mine === null || signIn !== signIns) return;
      mine.passKeys = keys.slice(0, 2);
      await writeKept(mine);
    },

    belongs: () => kept?.belongs ?? null,

    readNumber: () => {
      reads += 1;
      return reads;
    },

    keepBelongs: async (belongs, from) => {
      reads += 1;
      const read = from ?? reads;
      if (read < belongsFrom) return;
      belongsFrom = read;
      const mine = kept;
      if (mine === null || mine.belongs === belongs) return;
      mine.belongs = belongs;
      await writeKept(mine);
    },

    keepName: async (displayName) => {
      const mine = kept;
      if (mine === null || mine.user.displayName === displayName) return;
      mine.user = { ...mine.user, displayName };
      show({ kind: "in", user: mine.user });
      await writeKept(mine);
    },

    keepEmail: async (email, displayName) => {
      const mine = kept;
      if (mine === null || (mine.user.email === email && mine.user.displayName === displayName)) return;
      mine.user = { ...mine.user, email, displayName };
      show({ kind: "in", user: mine.user });
      await writeKept(mine);
    },

    keepUnits: async (units, chosen = false) => {
      const mine = kept;
      if (mine === null || (mine.user.units === units && (!chosen || mine.unitsChosen === true))) return;
      if (chosen) mine.unitsChosen = true;
      mine.user = { ...mine.user, units };
      show({ kind: "in", user: mine.user });
      await writeKept(mine);
    },

    signOut: async () => {
      await tellLeaving(kept?.user.id, "out");
      const mine = kept;
      await forget();
      show({ kind: "out", note: SIGNED_OUT_NOTES.own });
      if (mine === null) return;
      // Kept as owed until the server hears it: until then the sign-in, and its notifications, stay open there.
      await changeOwed((owed) => [...owed.filter((one) => one !== mine.refreshToken), mine.refreshToken]).catch(() => undefined);
      await tellSignOut(mine.refreshToken);
    },

    accountDeleted: async (note) => {
      await tellLeaving(kept?.user.id, "deleted");
      await forget();
      show({ kind: "out", note });
    },

    tellOwedSignOut,

    beforeLeaving: (listener) => {
      leaving.add(listener);
      return () => {
        leaving.delete(listener);
      };
    },
  };
}

/** A key store held in memory: a test's, or the owed sign-out where the phone gives no key of its own. */
export function memoryKeyStore(): KeyStore {
  let value: string | null = null;
  return {
    read: () => Promise.resolve(value),
    write: (next) => {
      value = next;
      return Promise.resolve();
    },
    clear: () => {
      value = null;
      return Promise.resolve();
    },
  };
}
