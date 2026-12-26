// The iPhone's own code that keeps a folder out of the person's backups (`modules/apple-health/ios/BackupMark.swift`,
// ROADMAP Stage 5 40f). In a file of its own so the screens' tests can stand in for it.
import { requireOptionalNativeModule } from "expo";

interface BackupNative {
  keepOutOfBackup?: (uri: string) => boolean;
}

/** Marks the folder, and says whether it is marked now, read back from the disk; false on a copy of the app without it. */
export const keepOutOfBackup = (uri: string): boolean => requireOptionalNativeModule<BackupNative>("AppleHealth")?.keepOutOfBackup?.(uri) === true;
