/* eslint-env node */
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import test from "node:test";
import {fileURLToPath, URL} from "node:url";

const require = createRequire(import.meta.url);
const plist = require("@expo/plist").default;
const {
  buildSidestoreSource,
} = require("../scripts/generate-sidestore-source.js");
const root = fileURLToPath(new URL("..", import.meta.url));

const info = {
  CFBundleIdentifier: "com.duell10111.reacttube",
  CFBundleDisplayName: "ReactTube",
  CFBundleShortVersionString: "0.6.0",
  CFBundleVersion: "42",
  MinimumOSVersion: "15.1",
  NSMicrophoneUsageDescription: "Voice search",
  NSCameraUsageDescription: "QR login",
  UIBackgroundModes: ["audio"],
};

function source(overrides = {}) {
  return buildSidestoreSource({
    info,
    size: 1234,
    tag: "v0.6.0",
    repo: "Duell10111/ReactTube",
    date: new Date("2026-12-07T10:00:00Z"),
    bundleIdentifier: "com.duell10111.reacttube",
    ...overrides,
  });
}

test("SideStore source advertises the tagged phone IPA with its bundle metadata", () => {
  const result = source();
  const [app] = result.apps;
  const [version] = app.versions;
  assert.equal(result.identifier, "com.duell10111.reacttube.source");
  assert.equal(app.bundleIdentifier, "com.duell10111.reacttube");
  assert.deepEqual(version, {
    version: "0.6.0",
    buildVersion: "42",
    date: "2026-12-07T10:00:00.000Z",
    localizedDescription:
      "Release notes: https://github.com/Duell10111/ReactTube/releases/tag/v0.6.0",
    downloadURL:
      "https://github.com/Duell10111/ReactTube/releases/download/v0.6.0/reacttube-ios-no-siri.ipa",
    size: 1234,
    minOSVersion: "15.1",
  });
  // Icons are pinned to the tag so later asset changes do not alter old sources.
  assert.equal(
    app.iconURL,
    "https://raw.githubusercontent.com/Duell10111/ReactTube/v0.6.0/assets/images/ios_icon.png",
  );
  assert.deepEqual(app.appPermissions, {
    entitlements: [],
    privacy: {
      NSCameraUsageDescription: "QR login",
      NSMicrophoneUsageDescription: "Voice search",
    },
  });
});

test("SideStore source rejects mismatched or incomplete release data", () => {
  assert.throws(
    () => source({bundleIdentifier: "com.other.app"}),
    /Bundle identifier/,
  );
  assert.throws(() => source({tag: ""}), /Release tag/);
  assert.throws(() => source({repo: "ReactTube"}), /owner\/name/);
  assert.throws(() => source({size: 0}), /size/);
  const {MinimumOSVersion: _, ...withoutMinimum} = info;
  assert.throws(() => source({info: withoutMinimum}), /MinimumOSVersion/);
});

test("SideStore CLI reads version and size from the packaged IPA", t => {
  const directory = mkdtempSync(path.join(tmpdir(), "reacttube-source-test-"));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const app = path.join(directory, "Payload/reacttube.app");
  mkdirSync(app, {recursive: true});
  writeFileSync(path.join(app, "Info.plist"), plist.build(info));
  const ipa = path.join(directory, "reacttube-ios-no-siri.ipa");
  execFileSync("zip", ["-qr", ipa, "Payload"], {cwd: directory});
  const output = path.join(directory, "apps.json");
  execFileSync(process.execPath, [
    path.join(root, "scripts/generate-sidestore-source.js"),
    "--ipa",
    ipa,
    "--tag",
    "v0.6.0",
    "--repo",
    "Duell10111/ReactTube",
    "--config",
    path.join(root, "app.json"),
    "--output",
    output,
  ]);
  const [version] = JSON.parse(readFileSync(output, "utf8")).apps[0].versions;
  assert.equal(version.version, "0.6.0");
  assert.equal(version.size, statSync(ipa).size);
});
