export interface AndroidReading {
  label: string;
  pictures: string;
  size: number;
}
export const ANDROID_RUN: string;
export const FPS: number;
export const LABEL: RegExp;
export const HAND_OVER: string;
export const MOST_BYTES: number;
export function androidReadings(folder?: string): AndroidReading[];
export function partOf(videos: readonly AndroidReading[], part: number, parts: number): AndroidReading[];
export function picturesSum(folder: string): string;
export function pictureOrVideo(bytes: Uint8Array): string | null;
export function keptRefusals(folder: string): string[];
export function read(options: { part: number; parts: number; videos: string; documents: string; pid: number | null; out: string; python: string; decoder?: string; work?: string }): Promise<boolean>;
