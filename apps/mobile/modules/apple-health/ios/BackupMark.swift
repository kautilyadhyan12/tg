import Foundation

// The folder an iPhone keeps a person's Apple Health files in is kept out of their backups (ROADMAP Stage 5 40f): Apple's
// rule is that health information is never stored in iCloud, and an iPhone's iCloud backup takes the app's documents folder
// whole, but for what carries this mark. A marked folder's own files are left out with it, those written later too. No Expo
// and no HealthKit here: the Mac's check marks a folder with this very code and reads the mark back (check/ios/main.swift).

enum BackupMark {
  /// Marks the folder at a file address, and says whether it is marked now, read back from the disk.
  static func keepOut(_ address: String) -> Bool {
    guard var folder = URL(string: address), folder.isFileURL else { return false }
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    do {
      try folder.setResourceValues(values)
    } catch {
      return false
    }
    return isOut(folder.path)
  }

  /// Read with an address made afresh: one that was written through keeps the values it was given.
  static func isOut(_ path: String) -> Bool {
    let folder = URL(fileURLWithPath: path)
    return (try? folder.resourceValues(forKeys: [.isExcludedFromBackupKey]))?.isExcludedFromBackup == true
  }
}
