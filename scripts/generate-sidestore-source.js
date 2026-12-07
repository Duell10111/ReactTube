/* eslint-env node */
// Generates a SideStore/AltStore source (apps.json) for the unsigned iOS IPA
// attached to a GitHub release. The file is published as a release asset, so
// users can add https://github.com/<repo>/releases/latest/download/apps.json.
const assert = require("assert").strict;
const {execFileSync} = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {readPlist} = require("./verify-apple-build");

const IPA_NAME = "reacttube-ios-no-siri.ipa";
const ICON_PATH = "assets/images/ios_icon.png";
const DESCRIPTION =
  "Ad-free YouTube and YouTube Music client with downloads, local playlists " +
  "and background playback.";

/**
 * Builds the source object from the packaged app's Info.plist. Version, build
 * and minimum OS are read from the IPA because SideStore rejects an install
 * whose bundle does not match the advertised version.
 */
function buildSidestoreSource({info, size, tag, repo, date, bundleIdentifier}) {
  assert.ok(tag, "Release tag is required");
  assert.match(
    repo ?? "",
    /^[^/\s]+\/[^/\s]+$/,
    "Repository must be owner/name",
  );
  assert.ok(Number.isInteger(size) && size > 0, "IPA size must be positive");
  for (const key of [
    "CFBundleIdentifier",
    "CFBundleShortVersionString",
    "CFBundleVersion",
    "MinimumOSVersion",
  ]) {
    assert.ok(info[key], `Info.plist is missing ${key}`);
  }
  if (bundleIdentifier) {
    assert.equal(
      info.CFBundleIdentifier,
      bundleIdentifier,
      "Bundle identifier",
    );
  }

  const github = `https://github.com/${repo}`;
  const iconURL = `https://raw.githubusercontent.com/${repo}/${tag}/${ICON_PATH}`;
  // SideStore compares declared privacy permissions with the app's usage
  // descriptions, so mirror every NS*UsageDescription key of the bundle.
  const privacy = Object.fromEntries(
    Object.keys(info)
      .filter(key => /^NS\w+UsageDescription$/.test(key))
      .sort()
      .map(key => [key, info[key]]),
  );

  return {
    name: "ReactTube",
    identifier: `${info.CFBundleIdentifier}.source`,
    subtitle: DESCRIPTION,
    description: DESCRIPTION,
    iconURL,
    website: github,
    apps: [
      {
        name: info.CFBundleDisplayName ?? "ReactTube",
        bundleIdentifier: info.CFBundleIdentifier,
        developerName: repo.split("/")[0],
        subtitle: DESCRIPTION,
        localizedDescription: DESCRIPTION,
        iconURL,
        category: "entertainment",
        versions: [
          {
            version: info.CFBundleShortVersionString,
            buildVersion: String(info.CFBundleVersion),
            date: date.toISOString(),
            localizedDescription: `Release notes: ${github}/releases/tag/${tag}`,
            downloadURL: `${github}/releases/download/${tag}/${IPA_NAME}`,
            size,
            minOSVersion: info.MinimumOSVersion,
          },
        ],
        // The unsigned no-Siri IPA carries no entitlements.
        appPermissions: {entitlements: [], privacy},
      },
    ],
    news: [],
  };
}

function readIpaInfo(ipa) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "reacttube-source-"));
  try {
    execFileSync("unzip", ["-q", path.resolve(ipa), "Payload/*", "-d", temp]);
    const payload = path.join(temp, "Payload");
    const apps = fs.readdirSync(payload).filter(name => name.endsWith(".app"));
    assert.equal(apps.length, 1, "IPA contains exactly one main app");
    return readPlist(path.join(payload, apps[0], "Info.plist"));
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
}

if (require.main === module) {
  const {parseArgs} = require("util");
  const {values} = parseArgs({
    options: {
      ipa: {type: "string"},
      tag: {type: "string"},
      repo: {type: "string", default: process.env.GITHUB_REPOSITORY},
      config: {type: "string"},
      output: {type: "string", default: "apps.json"},
    },
  });
  assert.ok(values.ipa, "Pass --ipa");
  assert.equal(path.basename(values.ipa), IPA_NAME, "Unexpected IPA name");
  const config = values.config
    ? JSON.parse(fs.readFileSync(values.config, "utf8")).expo
    : undefined;
  const source = buildSidestoreSource({
    info: readIpaInfo(values.ipa),
    size: fs.statSync(values.ipa).size,
    tag: values.tag,
    repo: values.repo,
    date: new Date(),
    bundleIdentifier: config?.ios?.bundleIdentifier,
  });
  fs.writeFileSync(values.output, `${JSON.stringify(source, null, 2)}\n`);
  process.stdout.write(
    `SideStore source written to ${values.output} for ${source.apps[0].versions[0].version}\n`,
  );
}

module.exports = {buildSidestoreSource, readIpaInfo, IPA_NAME};
