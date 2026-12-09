import { env } from "node:process";

/** A path the iPhone check hands a test (.github/workflows/iphone.yml), or undefined on the laptop and elsewhere. */
export function setting(name: string): string | undefined {
  const value: unknown = env[name];
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** True inside the iPhone check itself (GitHub names the workflow running): there a judging half may never be skipped. */
export const insideTheIphoneCheck = setting("GITHUB_WORKFLOW") === "iPhone";
