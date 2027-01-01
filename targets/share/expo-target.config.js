/* eslint-env node */

/**
 * Share-sheet entry that hands YouTube links to the app. It needs no App Group:
 * the link travels in the `reacttube://` URL, so the extension also works in
 * builds signed with a free Apple Account.
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "share",
  name: "ShareLink",
  displayName: "ReactTube",
  bundleIdentifier: ".share",
  deploymentTarget: "16.4",
  entitlements: {
    // Explicitly empty, otherwise the plugin copies the app's groups.
    "com.apple.security.application-groups": [],
  },
};
