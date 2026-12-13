# Apple Health on an iPhone (ROADMAP Stage 5 41f-i), linked by Expo from apps/mobile/modules: Health Connect's twin.
Pod::Spec.new do |s|
  s.name           = 'AppleHealth'
  s.version        = '1.0.0'
  s.summary        = 'The runs and gym workouts other apps saved in Apple Health, read only.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'KWAZO'
  s.homepage       = 'https://getkwazo.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'HealthKit', 'CoreLocation'
  s.source_files   = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
