# The camera screen's camera on an iPhone (ROADMAP Stage 5 41g), linked by Expo from apps/mobile/modules as the Android half
# is (53a): the selfie camera through Google's pose library, its iPhone release of Android's own version, in the app people
# install. Nothing of it is kept or sent: see PoseCameraView.swift.
require 'digest'
require 'fileutils'

# The pose model the phone runs, fetched at its pinned version and checked by its SHA-256 before a build may use it, as
# android/build.gradle fetches it. Never kept in git (.gitignore): a build has the internet, a workout does not.
# apps/mobile/test/iphonePoseCamera.test.ts holds the two equal, and equal to packages/movement/scripts/phoneRun.ts.
pose_model = {
  file: 'pose_landmarker_full.task',
  url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  bytes: 9398198,
  sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
}
model_folder = File.join(File.dirname(File.expand_path(__FILE__)), 'model')
whole_model = lambda do |path|
  File.file?(path) && File.size(path) == pose_model[:bytes] && Digest::SHA256.file(path).hexdigest == pose_model[:sha256]
end
kept_model = File.join(model_folder, pose_model[:file])
unless whole_model.call(kept_model)
  FileUtils.mkdir_p(model_folder)
  part = "#{kept_model}.part"
  fetched = system('curl', '-sSfL', '-o', part, pose_model[:url])
  unless fetched && whole_model.call(part)
    FileUtils.rm_f(part)
    raise "The pose model from #{pose_model[:url]} is not the pinned one (its size or SHA-256 differs), or could not be fetched."
  end
  File.rename(part, kept_model)
end

# KWAZO_POSE_TRIAL brings the camera's trial (a clip standing in for the camera, Trial/) into the iPhone check's build alone
# (apps/mobile/scripts/iphone-build.sh), as it brings the phone test's pose trial (modules/phone-test/ios).
trial = ENV['KWAZO_POSE_TRIAL'] == '1'

Pod::Spec.new do |s|
  s.name           = 'PoseCamera'
  s.version        = '1.0.0'
  s.summary        = 'The camera screen: the selfie camera read by the pose model, iPhone half.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'KWAZO'
  s.homepage       = 'https://getkwazo.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # Google's pose library for iPhone, Android's own version (tasks-vision 1.0.0), pinned.
  s.dependency 'MediaPipeTasksVision', '1.0.0'
  s.frameworks     = 'AVFoundation', 'CoreMedia', 'CoreMotion', 'CoreVideo', 'VideoToolbox'
  s.resources      = ['model/pose_landmarker_full.task']
  # The Swift, and the answer to Google's usage client (NoUsageReports.cpp, with plugins/mediapipeFetcher.js).
  s.source_files   = ['*.swift', '*.cpp']
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  if trial
    s.source_files = ['*.swift', '*.cpp', 'Trial/*.swift']
    s.pod_target_xcconfig = {
      'DEFINES_MODULE' => 'YES',
      'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) KWAZO_POSE_TRIAL',
    }
  end
end
