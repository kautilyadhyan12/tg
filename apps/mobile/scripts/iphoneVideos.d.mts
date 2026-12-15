export interface AndroidReading {
  label: string;
  /** The SHA-256 of the raw pixels Android's phone test read, or null when the laptop never measured them. */
  pixels: string | null;
  size: number;
}
export const ANDROID_RUN: string;
export const LABEL: RegExp;
export const HAND_OVER: string;
export const MOST_BYTES: number;
export function androidReadings(folder?: string, pixelsFile?: string): AndroidReading[];
export function partOf(videos: readonly AndroidReading[], part: number, parts: number): AndroidReading[];
export function pictureOrVideo(bytes: Uint8Array): string | null;
export function keptRefusals(folder: string): string[];
export function read(options: { part: number; parts: number; videos: string; documents: string; pid: number | null; out: string; python: string; decoder?: string }): Promise<boolean>;
