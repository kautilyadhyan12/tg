export interface NeededByName {
  name: string;
  members?: string[];
  /** Only its members are reached by name: it may carry the name the deobfuscation file gives it. */
  renamable?: boolean;
  for: string;
}

export const NEEDED_BY_NAME: NeededByName[];

export interface ShrinkFacts {
  /** The classes the store file's dex files define, dotted. */
  classes: string[];
  /** Their methods and fields, each "class#name". */
  members: string[];
  /** Each 64-bit native library and the classes it names. */
  libraries: { name: string; names: string[] }[];
  /** The class names the app's manifest holds as values. */
  manifest: string[];
  /** The deobfuscation file inside the store file, or null when it holds none. */
  mapping: string | null;
  /** The shrinking tool's list of what it removed, or null when the build brought none. */
  usage: string | null;
  /** The resources Expo lists as the screens' own ("drawable/a"), or null when the build brought no list. */
  kept: string[] | null;
  /** Those of them in the phone file, each with its files and whether each is the shrinking's empty stand-in. */
  resources: { name: string; files: { path: string; standIn: boolean }[] }[];
}

export function keptResources(keepXml: string): string[] | null;
export function resourceFiles(dump: string): Map<string, string[]>;
export function standIn(bytes: Uint8Array): boolean;

export function readDex(bytes: Uint8Array): { classes: string[]; members: string[] } | null;
export function namedClasses(bytes: Uint8Array): string[];
export function manifestClasses(xmltree: string): string[];
export function renamedClasses(mapping: string): Map<string, string>;
export function removedClasses(usage: string): Set<string>;
export function shrinkFaults(facts: ShrinkFacts): string[];
