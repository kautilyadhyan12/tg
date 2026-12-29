# The camera screen turned with the iPhone (ROADMAP Stage 5 53q-i), linked by Expo from apps/mobile/modules as the Android half is.
Pod::Spec.new do |s|
  s.name           = 'ScreenTurn'
  s.version        = '1.0.0'
  s.summary        = 'Which way up the app is shown while the camera screen is on, iPhone half.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'KWAZO'
  s.homepage       = 'https://getkwazo.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreMotion', 'UIKit'
  s.source_files   = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
