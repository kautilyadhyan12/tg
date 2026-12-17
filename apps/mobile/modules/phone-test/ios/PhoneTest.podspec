# The phone test's iPhone half (ROADMAP Stage 5 41a), linked by Expo from apps/mobile/modules as the Android half is.
# It is the iPhone check's pose trial: Google's pose library reads one clip in Apple's simulator
# (.github/workflows/iphone.yml), and since 41h Kd's proof videos, the laptop's own pictures of each (PoseVideos.swift). As on Android, the app people install holds none of it: only a build made with
# KWAZO_POSE_TRIAL=1 at `pod install` takes the library and the trial's code; any other build gets an empty piece.
trial = ENV['KWAZO_POSE_TRIAL'] == '1'

Pod::Spec.new do |s|
  s.name           = 'PhoneTest'
  s.version        = '1.0.0'
  s.summary        = 'The phone test, iPhone half: the pose trial of the iPhone check.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'KWAZO'
  s.homepage       = 'https://getkwazo.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  if trial
    # Google's pose library for iPhone, the Android half's own version (tasks-vision 1.0.0), pinned.
    # apps/mobile/test/iphoneCheck.test.ts holds the two equal.
    s.dependency 'MediaPipeTasksVision', '1.0.0'
    s.pod_target_xcconfig = {
      'DEFINES_MODULE' => 'YES',
      'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) KWAZO_POSE_TRIAL',
    }
  end
end
