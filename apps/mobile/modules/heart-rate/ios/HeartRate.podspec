# The heart strap on an iPhone (ROADMAP Stage 5 41e), linked by Expo from apps/mobile/modules as the Android half is.
Pod::Spec.new do |s|
  s.name           = 'HeartRate'
  s.version        = '1.0.0'
  s.summary        = 'The heart rate monitor the person picked, connected and read, iPhone half.'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'KWAZO'
  s.homepage       = 'https://getkwazo.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreBluetooth'
  s.source_files   = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
