export const STORE_ID: string;
export const STORE_API: string;
export const STORE_WEB: string;
export const NEWEST_IOS_TOOLS: number;
export const SCENE_MANIFEST: {
  UIApplicationSupportsMultipleScenes: false;
  UISceneConfigurations: { UIWindowSceneSessionRoleApplication: { UISceneConfigurationName: string; UISceneDelegateClassName: string }[] };
};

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
  /** The build number Expo says it built, when the check is of a build Expo named. */
  buildNumber?: string;
}

export function iphoneStoreFaults(facts: IphoneFacts, expected: IphoneExpected): string[];
export function gather(ipa: string): IphoneFacts;
export function sha256Of(file: string): string;
export function clearChecked(folder: string): void;
export function markChecked(folder: string, build: string, number: string, ipa: string): void;
export function readyToSend(builds: string): { build: string; number: string };
export function expectedFrom(config: unknown): IphoneExpected;
export function readExpected(env?: Readonly<Record<string, string | undefined>>): IphoneExpected;
