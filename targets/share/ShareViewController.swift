import UIKit
import UniformTypeIdentifiers

/// Forwards a shared link or text to the app as `reacttube://open?url=…` and
/// closes right away. `src/navigation/deepLinks.ts` finds the YouTube address in
/// it and reports links the app cannot open.
final class ShareViewController: UIViewController {
  private var handled = false

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !handled else { return }
    handled = true

    Task { @MainActor in
      if let shared = await sharedText(), let link = appLink(for: shared) {
        openApp(link)
      }
      extensionContext?.completeRequest(returningItems: nil)
    }
  }

  /// Prefers a real URL; apps that share plain text put the link inside it.
  private func sharedText() async -> String? {
    let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? []
    let providers = items.flatMap { $0.attachments ?? [] }

    for type in [UTType.url, UTType.plainText] {
      for provider in providers where provider.hasItemConformingToTypeIdentifier(type.identifier) {
        let item = try? await provider.loadItem(forTypeIdentifier: type.identifier)
        if let url = item as? URL {
          return url.absoluteString
        }
        if let text = item as? String {
          return text
        }
      }
    }
    return nil
  }

  private func appLink(for shared: String) -> URL? {
    var components = URLComponents()
    components.scheme = "reacttube"
    components.host = "open"
    components.queryItems = [URLQueryItem(name: "url", value: shared)]
    // URLComponents leaves "+" as it is, but the receiver reads it as a space.
    components.percentEncodedQuery = components.percentEncodedQuery?
      .replacingOccurrences(of: "+", with: "%2B")
    return components.url
  }

  /// `NSExtensionContext.open` does not work in share extensions. The responder
  /// chain ends at the hosting application object, which can open the URL.
  private func openApp(_ url: URL) {
    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        return
      }
      responder = current.next
    }
  }
}
