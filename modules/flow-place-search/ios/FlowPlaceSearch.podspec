Pod::Spec.new do |s|
  s.name           = 'FlowPlaceSearch'
  s.version        = '1.0.0'
  s.summary        = 'Apple Maps place search for Flow'
  s.description    = 'Searches Apple Maps (MapKit) for places, on the phone.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.frameworks = 'MapKit'
  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
