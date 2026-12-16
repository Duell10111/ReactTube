Pod::Spec.new do |s|
  s.name           = 'AirPlayRoute'
  s.version        = '1.0.0'
  s.summary        = 'AirPlay route picker and route state for the phone players'
  s.description    = 'Wraps AVRoutePickerView and reports the active AirPlay route and connected external displays.'
  s.author         = 'Konstantin Späth'
  s.homepage       = 'https://docs.expo.dev/modules/'
  # Built for tvOS too, so the shared Podfile links on both targets. The
  # Apple TV is a receiver, not a sender: the JavaScript side never uses the
  # module there, and the Swift code compiles to inert stubs on tvOS.
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
