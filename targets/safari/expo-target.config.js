/* eslint-env node */

/**
 * Safari web extension that forwards YouTube pages to the app. iOS only lets
 * the owner of youtube.com claim its links, so this is the way to open links
 * that end up in Safari in ReactTube.
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "safari",
  name: "SafariLink",
  displayName: "ReactTube",
  bundleIdentifier: ".safari",
  deploymentTarget: "16.4",
};
