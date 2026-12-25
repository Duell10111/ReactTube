import assert from "node:assert/strict";
import test from "node:test";

import {de} from "../src/localization/de.ts";
import {en} from "../src/localization/en.ts";
import {pickVlcFormats} from "../src/utils/VlcPlayback.ts";
import {
  absolutizeHlsMaster,
  availableQualityTiers,
  fitsVideoQuality,
  fixedVideoHeight,
  hlsMasterDataUri,
  parseVideoQuality,
  pickQualityTier,
  pinHlsMasterToQuality,
  pinRemoteHlsMaster,
  selectedVideoQualityOption,
  streamQualityTier,
  videoQualityLabel,
  videoQualityOptions,
  videoQualityOptionsFor,
} from "../src/utils/VideoQuality.ts";

const MASTER = [
  "#EXTM3U",
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Deutsch",URI="audio-de.m3u8"',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",NAME="English",URI="subs-en.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080,AUDIO="a"',
  "video-1080.m3u8",
  '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1280x720,AUDIO="a"',
  "video-720.m3u8",
  '#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=640x360,AUDIO="a"',
  "video-360.m3u8",
  '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=200000,RESOLUTION=640x360,URI="iframes.m3u8"',
].join("\n");

test("stored quality falls back to automatic", () => {
  assert.equal(parseVideoQuality({}), "auto");
  assert.equal(parseVideoQuality({videoQuality: "auto"}), "auto");
  assert.equal(parseVideoQuality({videoQuality: 1080}), 1080);
  // A tier that is no longer offered must not pin anything.
  assert.equal(parseVideoQuality({videoQuality: 999}), "auto");
  assert.equal(fixedVideoHeight({}), undefined);
  assert.equal(fixedVideoHeight({videoQuality: 720}), 720);
});

test("uses YouTube's quality tier instead of the raw height", () => {
  assert.equal(streamQualityTier(1920, 1080), 1080);
  // Portrait shorts and letterboxed films keep their YouTube label.
  assert.equal(streamQualityTier(1080, 1920), 1080);
  assert.equal(streamQualityTier(3840, 1608), 2160);
  assert.equal(streamQualityTier(undefined, 720), 720);
  assert.equal(streamQualityTier(undefined, undefined), 0);
});

test("picks the wanted tier, else the next lower, else the lowest", () => {
  assert.equal(pickQualityTier([360, 720, 1080], 1080), 1080);
  assert.equal(pickQualityTier([360, 720, 1080], 1440), 1080);
  assert.equal(pickQualityTier([360, 720, 1080], 480), 360);
  assert.equal(pickQualityTier([720, 1080], 480), 720);
  assert.equal(pickQualityTier([], 1080), undefined);
});

test("reduces an HLS master to one tier and keeps renditions", () => {
  const pinned = pinHlsMasterToQuality(MASTER, 1080);
  assert.equal(pinned.tier, 1080);
  assert.equal(pinned.variants, 1);
  assert.match(pinned.master, /video-1080\.m3u8/);
  assert.doesNotMatch(pinned.master, /video-720\.m3u8/);
  assert.doesNotMatch(pinned.master, /video-360\.m3u8/);
  assert.match(pinned.master, /audio-de\.m3u8/);
  assert.match(pinned.master, /subs-en\.m3u8/);
  assert.match(pinned.master, /iframes\.m3u8/);
});

test("pins to the next lower tier when the video lacks the wanted one", () => {
  const pinned = pinHlsMasterToQuality(MASTER, 480);
  assert.equal(pinned.tier, 360);
  assert.match(pinned.master, /video-360\.m3u8/);
  assert.doesNotMatch(pinned.master, /video-720\.m3u8/);
});

test("leaves a master without resolutions unchanged", () => {
  const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\na.m3u8";
  const pinned = pinHlsMasterToQuality(master, 1080);
  // Every variant has tier 0, which is not a pickable tier.
  assert.equal(pinned.tier, undefined);
  assert.equal(pinned.master, master);
});

test("makes relative URIs absolute for a data: master", () => {
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,URI="audio.m3u8"',
    "#EXT-X-STREAM-INF:RESOLUTION=1920x1080",
    "sub/video.m3u8",
    "#EXT-X-STREAM-INF:RESOLUTION=1280x720",
    "https://cdn.example/other.m3u8",
  ].join("\n");
  const result = absolutizeHlsMaster(
    master,
    "https://manifest.example/api/master.m3u8?x=1",
  );
  assert.match(result, /URI="https:\/\/manifest\.example\/api\/audio\.m3u8"/);
  assert.match(result, /^https:\/\/manifest\.example\/api\/sub\/video\.m3u8$/m);
  assert.match(result, /^https:\/\/cdn\.example\/other\.m3u8$/m);
});

test("caps single-format sources at the pinned tier", () => {
  assert.equal(fitsVideoQuality({width: 1920, height: 1080}, undefined), true);
  assert.equal(fitsVideoQuality({width: 1920, height: 1080}, 1080), true);
  assert.equal(fitsVideoQuality({width: 3840, height: 2160}, 1080), false);
  assert.equal(fitsVideoQuality({width: 1080, height: 1920}, 1080), true);

  const formats = [
    {
      itag: 1,
      mime_type: 'video/mp4; codecs="avc1.640028"',
      has_video: true,
      has_audio: false,
      width: 1920,
      height: 1080,
      url: "https://v/1080",
    },
    {
      itag: 2,
      mime_type: 'video/mp4; codecs="avc1.4d401f"',
      has_video: true,
      has_audio: false,
      width: 1280,
      height: 720,
      url: "https://v/720",
    },
  ];
  assert.equal(pickVlcFormats(formats)?.video.itag, 1);
  assert.equal(pickVlcFormats(formats, {fixedQuality: 720})?.video.itag, 2);
});

test("every quality option has a label in both locales", () => {
  for (const quality of videoQualityOptions) {
    const {key} = videoQualityLabel(quality);
    assert.ok(en[key], key);
    assert.ok(de[key], key);
  }
  assert.deepEqual(videoQualityLabel("auto", {short: true}), {
    key: "settings.videoQuality.autoShort",
  });
  assert.ok(en["settings.videoQuality.autoShort"]);
  assert.ok(de["settings.videoQuality.autoShort"]);
  assert.deepEqual(videoQualityLabel(2160), {
    key: "settings.videoQuality.uhd",
    values: {height: 2160},
  });
  assert.ok(en["settings.videoQuality.hint"]);
  assert.ok(de["settings.videoQuality.hint"]);
});

test("collects the tiers a video offers from its formats", () => {
  const tiers = availableQualityTiers([
    {has_video: true, width: 1920, height: 1080},
    {has_video: true, width: 1920, height: 1080},
    {has_video: true, width: 1280, height: 720},
    {has_video: true, width: 256, height: 144},
    {has_video: false, width: 0, height: 0},
    {has_video: true},
  ]);
  assert.deepEqual(tiers, [1080, 720, 144]);
});

test("the player menu offers only the tiers the video has", () => {
  assert.deepEqual(videoQualityOptionsFor([1080, 720, 144]), [
    "auto",
    1080,
    720,
  ]);
  // Unknown tiers, or none that is a menu option: the full list stays.
  assert.deepEqual(videoQualityOptionsFor(undefined), videoQualityOptions);
  assert.deepEqual(videoQualityOptionsFor([]), videoQualityOptions);
  assert.deepEqual(videoQualityOptionsFor([4320, 144]), videoQualityOptions);
});

test("marks the tier that plays when the saved one is missing", () => {
  const options = videoQualityOptionsFor([1080, 720, 360]);
  assert.equal(selectedVideoQualityOption(2160, options), 1080);
  assert.equal(selectedVideoQualityOption(480, options), 360);
  assert.equal(selectedVideoQualityOption(720, options), 720);
  assert.equal(selectedVideoQualityOption("auto", options), "auto");
  assert.equal(selectedVideoQualityOption(2160, videoQualityOptions), 2160);
});

test("hlsMasterDataUri keeps commas out of the base64 payload media3 splits", () => {
  const master = `${MASTER}\n#EXT-X-MEDIA:TYPE=SUBTITLES,NAME="Français, Übersetzt"`;
  const base64 = hlsMasterDataUri(master, "base64");
  const prefix = "data:application/vnd.apple.mpegurl;base64,";
  assert.ok(base64.startsWith(prefix));
  const payload = base64.slice(prefix.length);
  // media3 decodes the URI and needs exactly one "," between header and data.
  assert.equal(decodeURIComponent(payload).includes(","), false);
  assert.equal(Buffer.from(payload, "base64").toString("utf8"), master);

  const percent = hlsMasterDataUri(master);
  assert.equal(
    decodeURIComponent(percent.slice(percent.indexOf(",") + 1)),
    master,
  );
});

test("pinRemoteHlsMaster returns the master in the requested encoding", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response(MASTER));
  const url = "https://manifest.googlevideo.com/api/manifest/hls_variant/x";

  const base64 = await pinRemoteHlsMaster(url, 480, "base64");
  const prefix = "data:application/vnd.apple.mpegurl;base64,";
  assert.ok(base64.uri.startsWith(prefix));

  const percent = await pinRemoteHlsMaster(url, 480, "percent");
  assert.equal(percent.tier, base64.tier);
  assert.equal(
    decodeURIComponent(percent.uri.slice(percent.uri.indexOf(",") + 1)),
    Buffer.from(base64.uri.slice(prefix.length), "base64").toString("utf8"),
  );
});
