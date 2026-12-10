# Instagram's story on an iPhone (ROADMAP Stage 5 41b-i), linked by Expo from apps/mobile/modules as the Android half is.
Pod::Spec.new do |s|
  s.name           = 'InstagramStory'
  s.version        = '1.0.0'
  s.summary        = 'A share card straight into an Instagram story, iPhone half.'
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
end
