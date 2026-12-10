// Expo bridge for AirPlay: the system route picker as a view, plus the state
// of the current audio/video route and of connected external displays.
//
// The players decide everything else in JavaScript; this module only reports
// what UIKit and AVFoundation know.

import AVFoundation
import AVKit
import ExpoModulesCore
import UIKit

public class AirPlayRouteModule: Module {
  private var observers: [NSObjectProtocol] = []
  #if os(iOS)
  private var routeDetector: AVRouteDetector?
  #endif

  public func definition() -> ModuleDefinition {
    Name("AirPlayRoute")

    Events("onRouteChange")

    // UIScreen must be read on the main thread.
    AsyncFunction("getRouteState") { () -> [String: Any] in
      self.routeState()
    }.runOnQueue(.main)

    OnStartObserving {
      DispatchQueue.main.async { self.startObserving() }
    }

    OnStopObserving {
      DispatchQueue.main.async { self.stopObserving() }
    }

    OnDestroy {
      DispatchQueue.main.async { self.stopObserving() }
    }

    View(AirPlayRouteButtonView.self) {
      Prop("tintColor") { (view, color: UIColor?) in
        view.setTint(color)
      }

      Prop("activeTintColor") { (view, color: UIColor?) in
        view.setActiveTint(color)
      }

      Prop("prioritizesVideoDevices") { (view, prioritizes: Bool?) in
        view.setPrioritizesVideoDevices(prioritizes ?? false)
      }
    }
  }

  // MARK: - State

  private func routeState() -> [String: Any] {
    let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
    let airPlay = outputs.first { $0.portType == .airPlay }
    var state: [String: Any] = [
      "airPlayActive": airPlay != nil,
      // Mirroring shows up as a second screen. The API is deprecated in favor
      // of scenes, but the app declares no external display scene, so a
      // mirrored display never becomes a scene of its own.
      "externalDisplayConnected": UIScreen.screens.count > 1,
      "screenCaptured": UIScreen.main.isCaptured,
      "routesDetected": routesDetected(),
    ]
    if let name = airPlay?.portName {
      state["routeName"] = name
    }
    return state
  }

  private func routesDetected() -> Bool {
    #if os(iOS)
    return routeDetector?.multipleRoutesDetected ?? false
    #else
    return false
    #endif
  }

  private func emitState() {
    sendEvent("onRouteChange", routeState())
  }

  // MARK: - Observation

  private func startObserving() {
    guard observers.isEmpty else { return }

    #if os(iOS)
    // Route detection costs power; it only runs while JavaScript listens.
    let detector = AVRouteDetector()
    detector.isRouteDetectionEnabled = true
    routeDetector = detector
    #endif

    let center = NotificationCenter.default
    var names: [Notification.Name] = [
      AVAudioSession.routeChangeNotification,
      UIScreen.didConnectNotification,
      UIScreen.didDisconnectNotification,
      UIScreen.capturedDidChangeNotification,
    ]
    #if os(iOS)
    names.append(.AVRouteDetectorMultipleRoutesDetectedDidChange)
    #endif

    observers = names.map { name in
      center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        self?.emitState()
      }
    }
    emitState()
  }

  private func stopObserving() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
    #if os(iOS)
    routeDetector?.isRouteDetectionEnabled = false
    routeDetector = nil
    #endif
  }
}

/// The system AirPlay button. It opens the route picker on tap and carries the
/// system's own localized accessibility label.
class AirPlayRouteButtonView: ExpoView {
  #if os(iOS)
  private let picker = AVRoutePickerView()
  #endif

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    #if os(iOS)
    picker.frame = bounds
    picker.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    picker.backgroundColor = .clear
    addSubview(picker)
    #endif
  }

  func setTint(_ color: UIColor?) {
    #if os(iOS)
    picker.tintColor = color ?? .white
    #endif
  }

  func setActiveTint(_ color: UIColor?) {
    #if os(iOS)
    picker.activeTintColor = color ?? .systemBlue
    #endif
  }

  func setPrioritizesVideoDevices(_ prioritizes: Bool) {
    #if os(iOS)
    picker.prioritizesVideoDevices = prioritizes
    #endif
  }
}
