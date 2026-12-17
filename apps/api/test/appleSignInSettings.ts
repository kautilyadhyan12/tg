// The four Sign in with Apple settings production refuses to start without (41k-i), for the tests that build a
// production setting list. Only read by the settings check here: no key file is opened.
export const APPLE_SIGN_IN_TEST_SETTINGS = {
  APPLE_SIGN_IN_KEY_FILE: "/srv/kwazo/keys/apple-sign-in.p8",
  APPLE_SIGN_IN_KEY_ID: "ABC123DEFG",
  APPLE_SIGN_IN_TEAM_ID: "TEAM123456",
  APPLE_SIGN_IN_TOKENS_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", // dummy test value, gitleaks:allow
} as const;
