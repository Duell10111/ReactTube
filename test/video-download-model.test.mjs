import assert from "node:assert/strict";
import test from "node:test";

import {
  OFFLINE_BASE_PLACEHOLDER,
  availableDownloadQualities,
  chooseDownloadAudio,
  chooseDownloadFormats,
  chooseDownloadSubtitles,
  downloadErrorCode,
  estimateDownloadBytes,
  jobStateAfterError,
  nextDownloadJob,
  offlineManifestFiles,
  offlineSubtitleTrackList,
  parseOfflineManifest,
  rememberedDownloadQuality,
  renderOfflineMaster,
  renderOfflineMediaPlaylist,
  renderOfflineSubtitlePlaylist,
  resolveOfflinePlaylist,
  restoredJobState,
  resumeOffset,
  videoDownloadStatus,
} from "../src/downloader/videoDownloadModel.ts";

const indexed = {
  init_range: {start: 0, end: 740},
  index_range: {start: 741, end: 2000},
};

function video(itag, codec, width, height, extra = {}) {
  return {
    itag,
    mime_type: `video/mp4; codecs="${codec}"`,
    bitrate: height * 1000,
    width,
    height,
    fps: 30,
    content_length: height * 100_000,
    has_audio: false,
    has_video: true,
    ...indexed,
    ...extra,
  };
}

function audio(itag, extra = {}) {
  return {
    itag,
    mime_type: 'audio/mp4; codecs="mp4a.40.2"',
    bitrate: 130_000,
    content_length: 10_000_000,
    has_audio: true,
    has_video: false,
    ...indexed,
    ...extra,
  };
}

const FORMATS = [
  video(137, "avc1.640028", 1920, 1080),
  video(299, "avc1.64002a", 1920, 1080, {fps: 60, bitrate: 1}),
  video(136, "avc1.4d401f", 1280, 720),
  video(134, "avc1.4d401e", 640, 360),
  video(400, "av01.0.12M.08", 2560, 1440),
  video(401, "av01.0.12M.08", 3840, 2160),
  video(399, "av01.0.08M.08", 1920, 1080),
  video(248, "vp9", 1920, 1080, {mime_type: 'video/webm; codecs="vp9"'}),
  audio(140, {is_original: true}),
  audio(141, {is_drc: true, bitrate: 999_000}),
  audio(251, {mime_type: 'audio/webm; codecs="opus"', bitrate: 160_000}),
];

test("offers avc1 up to 1080p and AV1 above it only on capable devices", () => {
  assert.deepEqual(
    availableDownloadQualities(FORMATS, {av1: false}).map(o => o.tier),
    [1080, 720, 360],
  );
  const withAv1 = availableDownloadQualities(FORMATS, {av1: true});
  assert.deepEqual(
    withAv1.map(o => [o.tier, o.codec]),
    [
      [2160, "av01"],
      [1440, "av01"],
      [1080, "avc1"],
      [720, "avc1"],
      [360, "avc1"],
    ],
  );
  // Video plus the chosen audio track.
  assert.equal(withAv1[2].bytes, 1080 * 100_000 + 10_000_000);
});

test("prefers the higher frame rate within a tier", () => {
  const selection = chooseDownloadFormats(FORMATS, 1080, {av1: false});
  assert.equal(selection.kind, "hls");
  assert.equal(selection.video.itag, 299);
  assert.equal(selection.audio.itag, 140);
});

test("falls back to the next lower tier, then to the lowest one", () => {
  assert.equal(
    chooseDownloadFormats(FORMATS, 2160, {av1: false}).video.itag,
    299,
  );
  assert.equal(chooseDownloadFormats(FORMATS, 480, {av1: false}).tier, 360);
  assert.equal(chooseDownloadFormats(FORMATS, 144, {av1: false}).tier, 360);
});

test("portrait videos use the short side as their tier", () => {
  const shorts = [video(137, "avc1.640028", 1080, 1920), audio(140)];
  assert.equal(chooseDownloadFormats(shorts, 1080, {av1: false}).tier, 1080);
});

test("skips DRC audio and prefers the original language", () => {
  const dubbed = [
    audio(140, {is_dubbed: true, bitrate: 200_000}),
    audio(139, {is_original: true, bitrate: 50_000}),
    audio(141, {is_drc: true}),
  ];
  assert.equal(chooseDownloadAudio(dubbed).itag, 139);
});

test("uses the muxed itag 18 when no adaptive pair is usable", () => {
  const muxed = {
    itag: 18,
    mime_type: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
    bitrate: 500_000,
    width: 640,
    height: 360,
    approx_duration_ms: 80_000,
    has_audio: true,
    has_video: true,
  };
  const selection = chooseDownloadFormats(
    [muxed, video(137, "avc1", 1920, 1080, {init_range: undefined})],
    1080,
    {av1: false},
  );
  assert.equal(selection.kind, "progressive");
  assert.equal(selection.video.itag, 18);
  // No content length: estimated from bitrate and duration.
  assert.equal(estimateDownloadBytes(selection), 5_000_000);
  assert.equal(chooseDownloadFormats([], 1080, {av1: false}), undefined);
});

test("renders a byte-range media playlist with a base placeholder", () => {
  const playlist = renderOfflineMediaPlaylist(
    "video.mp4",
    {start: 0, end: 740},
    [
      {offset: 2001, length: 500, duration: 5.005},
      {offset: 2501, length: 400, duration: 4.2},
    ],
  );
  const base = `${OFFLINE_BASE_PLACEHOLDER}/video.mp4`;
  assert.match(playlist, /#EXT-X-TARGETDURATION:6\n/);
  assert.ok(playlist.includes(`#EXT-X-MAP:URI="${base}",BYTERANGE="741@0"`));
  assert.ok(
    playlist.includes(`#EXTINF:5.00500,\n#EXT-X-BYTERANGE:500@2001\n${base}`),
  );
  assert.ok(playlist.endsWith("#EXT-X-ENDLIST\n"));
  assert.throws(() => renderOfflineMediaPlaylist("a", {start: 0, end: 1}, []));

  const resolved = resolveOfflinePlaylist(playlist, "http://127.0.0.1:9/dl/x/");
  assert.ok(!resolved.includes(OFFLINE_BASE_PLACEHOLDER));
  assert.ok(resolved.includes('URI="http://127.0.0.1:9/dl/x/video.mp4"'));
});

const MANIFEST = {
  version: 1,
  kind: "hls",
  tier: 1080,
  video: {
    file: "video.mp4",
    playlist: "video.m3u8",
    itag: 299,
    codecs: "avc1.64002a",
    bitrate: 4_000_000,
    bytes: 1,
    width: 1920,
    height: 1080,
    fps: 60,
  },
  audio: {
    file: "audio.m4a",
    playlist: "audio.m3u8",
    itag: 140,
    codecs: "mp4a.40.2",
    bitrate: 130_000,
    bytes: 1,
    language: "en",
  },
  subtitles: [
    {
      file: "subtitles/en.vtt",
      playlist: "subtitles/en.m3u8",
      languageCode: "en",
      name: "English",
    },
  ],
};

test("renders one variant with its audio and subtitle renditions", () => {
  const master = renderOfflineMaster(MANIFEST, file => `http://h/${file}`);
  assert.ok(
    master.includes(
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="en",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="http://h/audio.m3u8"',
    ),
  );
  assert.ok(
    master.includes(
      '#EXT-X-STREAM-INF:BANDWIDTH=4130000,CODECS="avc1.64002a,mp4a.40.2",RESOLUTION=1920x1080,FRAME-RATE=60,AUDIO="audio",SUBTITLES="subs"\nhttp://h/video.m3u8',
    ),
  );
  assert.ok(master.includes('URI="http://h/subtitles/en.m3u8"'));
  assert.equal(master.match(/#EXT-X-STREAM-INF/g).length, 1);
});

test("subtitle playlists point at the stored WebVTT file", () => {
  const playlist = renderOfflineSubtitlePlaylist("subtitles/en.vtt", 99.2);
  assert.ok(playlist.includes("#EXTINF:100,"));
  assert.ok(playlist.includes(`${OFFLINE_BASE_PLACEHOLDER}/subtitles/en.vtt`));
});

test("parses only complete manifests", () => {
  assert.deepEqual(parseOfflineManifest(JSON.stringify(MANIFEST)), MANIFEST);
  assert.equal(parseOfflineManifest(undefined), undefined);
  assert.equal(parseOfflineManifest("{"), undefined);
  assert.equal(
    parseOfflineManifest(JSON.stringify({...MANIFEST, audio: undefined})),
    undefined,
  );
  assert.deepEqual(offlineManifestFiles(MANIFEST), [
    "video.mp4",
    "video.m3u8",
    "audio.m4a",
    "audio.m3u8",
    "subtitles/en.vtt",
    "subtitles/en.m3u8",
  ]);
});

test("runs one queued job at a time, oldest first", () => {
  const jobs = [
    {videoId: "b", state: "queued", attempts: 0, createdAt: 2},
    {videoId: "a", state: "queued", attempts: 0, createdAt: 1},
    {videoId: "c", state: "paused", attempts: 0, createdAt: 0},
  ];
  assert.equal(nextDownloadJob(jobs).videoId, "a");
  assert.equal(
    nextDownloadJob([...jobs, {videoId: "d", state: "running", createdAt: 3}]),
    undefined,
  );
  assert.equal(restoredJobState("running"), "queued");
  assert.equal(restoredJobState("paused"), "paused");
});

test("retries a failed job up to the limit", () => {
  assert.deepEqual(jobStateAfterError(0, 3), {state: "queued", attempts: 1});
  assert.deepEqual(jobStateAfterError(2, 3), {state: "failed", attempts: 3});
});

test("continues a partial file only when its size is plausible", () => {
  assert.equal(resumeOffset(5, 10), 5);
  assert.equal(resumeOffset(0, 10), 0);
  assert.equal(resumeOffset(11, 10), 0);
  assert.equal(resumeOffset(Number.NaN, 10), 0);
});

test("stores the original subtitle track and the UI language, no translations", () => {
  const tracks = [
    {languageCode: "en", autoGenerated: true},
    {languageCode: "en", autoGenerated: false},
    {languageCode: "de-DE", autoGenerated: true},
    {languageCode: "de", autoGenerated: false, translation: {}},
    {languageCode: "fr", autoGenerated: false},
  ];
  assert.deepEqual(chooseDownloadSubtitles(tracks, ["de", "en"]), [
    tracks[1],
    tracks[2],
  ]);
  assert.deepEqual(chooseDownloadSubtitles([], ["de"]), []);
});

test("derives the download button state from queue and library", () => {
  assert.equal(videoDownloadStatus(undefined, undefined), "none");
  assert.equal(videoDownloadStatus({state: "running"}, undefined), "running");
  assert.equal(
    videoDownloadStatus(undefined, {kind: "video", fileUrl: "x/audio.m4a"}),
    "downloaded",
  );
  // A music download of the same video is not a video download.
  assert.equal(
    videoDownloadStatus(undefined, {kind: "audio", fileUrl: "x/audio.mp4"}),
    "none",
  );
  assert.equal(
    videoDownloadStatus({state: "paused"}, {kind: "video", fileUrl: "x"}),
    "paused",
  );
});

test("reads the error code and the remembered quality", () => {
  assert.equal(downloadErrorCode("notEnoughSpace: needs 5"), "notEnoughSpace");
  assert.equal(downloadErrorCode("HTTP 500"), "failed");
  assert.equal(downloadErrorCode(null), "failed");
  assert.equal(rememberedDownloadQuality(720), 720);
  assert.equal(rememberedDownloadQuality("ask"), undefined);
  assert.equal(rememberedDownloadQuality(undefined), undefined);
});

test("offlineSubtitleTrackList offers the stored files to the overlay", () => {
  const manifest = {
    version: 1,
    kind: "hls",
    tier: 720,
    video: {file: "video.mp4", playlist: "video.m3u8"},
    subtitles: [
      {
        file: "subtitles/0-en.vtt",
        playlist: "subtitles/0-en.m3u8",
        languageCode: "en",
        name: "English (auto-generated)",
        autoGenerated: true,
      },
      {
        file: "subtitles/1-de.vtt",
        playlist: "subtitles/1-de.m3u8",
        languageCode: "de",
        name: "Deutsch",
      },
    ],
  };
  const list = offlineSubtitleTrackList(
    manifest,
    file => `file:///dl/abc/${file}`,
  );
  assert.deepEqual(list, {
    tracks: [
      {
        id: "offline-0-en",
        languageCode: "en",
        name: "English (auto-generated)",
        autoGenerated: true,
        translatable: false,
        baseUrl: "file:///dl/abc/subtitles/0-en.vtt",
      },
      {
        id: "offline-1-de",
        languageCode: "de",
        name: "Deutsch",
        autoGenerated: false,
        translatable: false,
        baseUrl: "file:///dl/abc/subtitles/1-de.vtt",
      },
    ],
    translationLanguages: [],
  });
  assert.equal(
    offlineSubtitleTrackList({...manifest, subtitles: []}, file => file),
    undefined,
  );
});

test("downloads take stereo AAC over larger Dolby, IAMF and surround tracks", () => {
  const picked = chooseDownloadAudio([
    audio(773, {
      mime_type: 'audio/mp4; codecs="iamf.001.001.Opus"',
      bitrate: 391_768,
    }),
    audio(328, {mime_type: 'audio/mp4; codecs="ec-3"', bitrate: 385_163}),
    audio(258, {bitrate: 389_708, audio_channels: 6}),
    audio(140, {audio_channels: 2}),
  ]);
  assert.equal(picked.itag, 140);
});
