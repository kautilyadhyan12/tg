// The how-to clips built into a folder's copy (ROADMAP Stage 5 53k). A folder's copy is a development copy; in every other
// build `__DEV__` is false, so Metro leaves out the import and its clips with it: the store's app holds none of them.
export const loadTryClips = async (): Promise<Readonly<Record<string, readonly number[]>> | null> =>
  __DEV__ ? (await import("./voiceClipsTry")).TRY_CLIPS : null;
