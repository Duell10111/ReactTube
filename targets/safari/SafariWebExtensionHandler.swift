import Foundation

/// Required by the extension point. The content script opens the app through its
/// URL scheme and never sends native messages.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
  func beginRequest(with context: NSExtensionContext) {
    context.completeRequest(returningItems: nil)
  }
}
