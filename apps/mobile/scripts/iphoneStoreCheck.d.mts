export const STORE_ID: string;
export const STORE_API: string;
export const STORE_WEB: string;

export interface IphoneFacts {
  app?: string;
  info: unknown;
  builtIn: unknown;
  profile: unknown;
  ownCode: boolean;
}

export interface IphoneExpected {
  version: string;
  asks: Record<string, string>;
  asksAbout: readonly string[];
}

export function iphoneStoreFaults(facts: IphoneFacts, expected: IphoneExpected): string[];
export function gather(ipa: string): IphoneFacts;
export function expectedFrom(config: unknown): IphoneExpected;
export function readExpected(env?: Readonly<Record<string, string | undefined>>): IphoneExpected;
