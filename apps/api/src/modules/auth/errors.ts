import { ACCOUNT_BLOCKED, accountBlockedWords, type BlockReason } from "@app/shared";

/** Typed auth failure: `code`+`statusCode` feed the central error mapper
 *  (R8.1); message is already client-safe. Its own file so the code service
 *  and the session service can both throw it without importing each other.
 *
 *  `retryAfterSeconds` rides on a 429 so a screen can show the SERVER's
 *  countdown rather than parse one out of the sentence — the mapper copies it
 *  into the body when it is set. */
export class AuthError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryAfterSeconds: number | undefined;
  constructor(statusCode: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** A person Kd has blocked (14e), at any way in. Said only once they have proved the address, the Google or Apple account or the
 *  password, or hold a sign-in the block ended: a stranger asking about an address is never told. */
export class AccountBlockedError extends AuthError {
  constructor(
    readonly reason: BlockReason,
    statusCode: 401 | 403 = 403,
  ) {
    super(statusCode, ACCOUNT_BLOCKED, accountBlockedWords(reason));
  }
}

/** A wrong guess at a LIVE code — counted against the code, and against the internet
 *  address it came from (sign-in's address ceiling counts nothing else). Answered
 *  exactly as any other wrong code. */
export class WrongGuessError extends AuthError {}
