// EVERY TEST'S APP STILL HAS THE OLD PASSWORD SIGN-IN (Kd, 2026-12-04;
// rulings/2026-12-04-old-password-sign-in.md). The real server's has none: `buildApp` opens its
// doors only when told `oldPasswordSignIn`, which `src/index.ts` never is. About 280 test files
// make their people with them (register, then login, an address not yet proved), so this file,
// run by vitest before each test file (vitest.config.ts, `setupFiles`), makes every test's
// `buildApp` pass it. Moving the tests off them is a later job. A test that needs the app exactly
// as the real server builds it takes the real `buildApp` with `vi.importActual`
// (test/oldPasswordSignIn.closed.test.ts).
import { vi } from "vitest";

vi.mock("../src/app.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/app.js")>();
  const buildApp: typeof real.buildApp = (config, overrides, serves) =>
    real.buildApp(config, { oldPasswordSignIn: true, ...overrides }, serves);
  return { ...real, buildApp };
});
