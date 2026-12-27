/**
 * Pure logic for video downloads (docs/plans/VIDEO_DOWNLOADS_PLAN.md):
 * format choice, size estimates, the offline HLS playlists and the download
 * queue transitions. Free of native modules so it runs in the Node tests.
 *
 * A downloaded video is stored as the two adaptive files YouTube serves
 * (`video.mp4`, `audio.m4a`) plus HLS media playlists that address their
 * segments by byte range. Nothing is muxed on the device: the player gets an
 * HLS presentation, the same way it plays the generated manifest online.
 */
import {
  addSubtitlesToMasterPlaylist,
  type HlsSubtitleRendition,
  type SubtitleTrackList,
} from "../utils/Subtitles.ts";
import {streamQualityTier} from "../utils/VideoQuality.ts";

/** The structural part of youtubei.js' `Format` the download needs. */
export interface DownloadFormatLike {
  itag: number;
  mime_type: string;
  bitrate: number;
  width?: number;
  height?: number;
  fps?: number;
  content_length?: number;
  approx_duration_ms?: number;
  init_range?: {start: number; end: number};
  index_range?: {start: number; end: number};
  has_audio: boolean;
  has_video: boolean;
  is_drc?: boolean;
  is_vb?: boolean;
  is_original?: boolean;
  is_dubbed?: boolean;
  is_auto_dubbed?: boolean;
  is_descriptive?: boolean;
  is_secondary?: boolean;
  language?: string | null;
  audio_track?: {display_name?: string};
  audio_channels?: number;
}

export type DownloadVideoCodec = "avc1" | "av01";

export interface DownloadOptions {
  /** The device decodes AV1 in hardware, so 1440p/2160p may be offered. */
  av1: boolean;
}

/** Highest tier YouTube serves in avc1; AV1 only adds the tiers above it. */
export const AVC1_MAX_TIER = 1080;

/** Quality the sheet preselects (plan §8: 1080p). */
export const DEFAULT_DOWNLOAD_QUALITY = 1080;

/** The muxed 360p MP4 every older client knows; the last resort. */
export const MUXED_FALLBACK_ITAG = 18;

/** Codec family of a format, e.g. `avc1` for `video/mp4; codecs="avc1.4d401f"`. */
export function formatCodecs(mimeType: string): string | undefined {
  return mimeType.match(/codecs="([^"]+)"/)?.[1];
}

function codecFamily(format: DownloadFormatLike) {
  return formatCodecs(format.mime_type)?.split(".")[0] ?? "";
}

/** Quality tier as YouTube labels it (the short side for portrait videos). */
export function downloadTier(format: DownloadFormatLike) {
  return streamQualityTier(format.width, format.height);
}

function hasByteIndex(format: DownloadFormatLike) {
  return (
    !!format.init_range &&
    !!format.index_range &&
    !!format.content_length &&
    format.content_length > 0
  );
}

/**
 * Adaptive video formats a download may use: fragmented MP4 with a `sidx`
 * index (needed for the byte-range playlists), avc1 up to 1080p and, on AV1
 * capable devices, av01 above it.
 */
export function downloadVideoCandidates(
  formats: readonly DownloadFormatLike[],
  options: DownloadOptions,
) {
  return formats.filter(format => {
    if (!format.has_video || format.has_audio) return false;
    if (!format.mime_type.startsWith("video/mp4") || !hasByteIndex(format)) {
      return false;
    }
    const tier = downloadTier(format);
    if (tier <= 0) return false;
    const family = codecFamily(format);
    if (family === "avc1") return tier <= AVC1_MAX_TIER;
    return family === "av01" && options.av1 && tier > AVC1_MAX_TIER;
  });
}

function isOriginalAudio(format: DownloadFormatLike) {
  if (format.is_original) return true;
  return (
    !format.is_dubbed &&
    !format.is_auto_dubbed &&
    !format.is_descriptive &&
    !format.is_secondary
  );
}

/**
 * The audio track of a download: AAC in MP4 with a `sidx` index, without
 * DRC or voice boost, in the original language when the video has several.
 * Further audio tracks are out of scope for the first stage (plan §8).
 */
export function chooseDownloadAudio(
  formats: readonly DownloadFormatLike[],
): DownloadFormatLike | undefined {
  const candidates = formats.filter(
    format =>
      format.has_audio &&
      !format.has_video &&
      format.mime_type.startsWith("audio/mp4") &&
      // MP4 also carries Dolby and IAMF tracks, with a higher bitrate.
      codecFamily(format) === "mp4a" &&
      hasByteIndex(format) &&
      !format.is_drc &&
      !format.is_vb,
  );
  // Stereo first: a surround track is three times the size.
  const surround = (format: DownloadFormatLike) =>
    Number((format.audio_channels ?? 2) > 2);
  const best = (list: DownloadFormatLike[]) =>
    [...list].sort(
      (a, b) => surround(a) - surround(b) || b.bitrate - a.bitrate,
    )[0];
  return best(candidates.filter(isOriginalAudio)) ?? best(candidates);
}

export interface DownloadQualityOption {
  tier: number;
  codec: DownloadVideoCodec;
  /** Video plus audio, from the stream sizes YouTube reports. */
  bytes: number;
}

/**
 * The best video format per tier: highest frame rate first, then bitrate.
 * One entry per tier, highest first.
 */
function bestVideoPerTier(candidates: readonly DownloadFormatLike[]) {
  const byTier = new Map<number, DownloadFormatLike>();
  for (const format of candidates) {
    const tier = downloadTier(format);
    const current = byTier.get(tier);
    if (
      !current ||
      (format.fps ?? 0) > (current.fps ?? 0) ||
      ((format.fps ?? 0) === (current.fps ?? 0) &&
        format.bitrate > current.bitrate)
    ) {
      byTier.set(tier, format);
    }
  }
  return [...byTier.entries()].sort((a, b) => b[0] - a[0]);
}

/** Quality options for the download sheet, highest first. */
export function availableDownloadQualities(
  formats: readonly DownloadFormatLike[],
  options: DownloadOptions,
): DownloadQualityOption[] {
  const audio = chooseDownloadAudio(formats);
  if (!audio) return [];
  return bestVideoPerTier(downloadVideoCandidates(formats, options)).map(
    ([tier, video]) => ({
      tier,
      codec: codecFamily(video) === "av01" ? "av01" : "avc1",
      bytes: (video.content_length ?? 0) + (audio.content_length ?? 0),
    }),
  );
}

export type DownloadSelection =
  | {
      kind: "hls";
      tier: number;
      video: DownloadFormatLike;
      audio: DownloadFormatLike;
    }
  | {kind: "progressive"; tier: number; video: DownloadFormatLike};

/**
 * Picks the formats for a download of `quality` (a tier like 1080). Missing
 * tiers fall back to the next lower one, then to the lowest the video has.
 * Without adaptive formats the muxed itag 18 is used as a single file.
 */
export function chooseDownloadFormats(
  formats: readonly DownloadFormatLike[],
  quality: number,
  options: DownloadOptions,
): DownloadSelection | undefined {
  const audio = chooseDownloadAudio(formats);
  const tiers = bestVideoPerTier(downloadVideoCandidates(formats, options));
  if (audio && tiers.length > 0) {
    const [tier, video] =
      tiers.find(([candidate]) => candidate <= quality) ??
      tiers[tiers.length - 1];
    return {kind: "hls", tier, video, audio};
  }

  const muxed = formats.find(
    format =>
      format.itag === MUXED_FALLBACK_ITAG &&
      format.has_video &&
      format.has_audio &&
      format.mime_type.startsWith("video/mp4"),
  );
  return muxed
    ? {kind: "progressive", tier: downloadTier(muxed), video: muxed}
    : undefined;
}

/** Bytes the selection will occupy, for the free space check. */
export function estimateDownloadBytes(selection: DownloadSelection) {
  const size = (format: DownloadFormatLike) => {
    if (format.content_length && format.content_length > 0) {
      return format.content_length;
    }
    // Some responses leave out the size; the bitrate gives an estimate.
    return Math.round(
      ((format.bitrate ?? 0) * (format.approx_duration_ms ?? 0)) / 8000,
    );
  };
  return selection.kind === "hls"
    ? size(selection.video) + size(selection.audio)
    : size(selection.video);
}

// MARK: - Offline HLS

/**
 * Stands for the location the downloaded files are served from. It is only
 * known when the video plays: a loopback server URL on iOS, the download
 * directory on Android, and app container paths change between installs.
 */
export const OFFLINE_BASE_PLACEHOLDER = "__OFFLINE_BASE__";

export interface OfflineSegment {
  /** Absolute byte offset in the file. */
  offset: number;
  length: number;
  /** Seconds. */
  duration: number;
}

/**
 * A VOD media playlist that addresses the segments of one downloaded file by
 * byte range, like `toHLS({mode: "byterange"})` does for the remote file.
 */
export function renderOfflineMediaPlaylist(
  fileName: string,
  initRange: {start: number; end: number},
  segments: readonly OfflineSegment[],
) {
  if (segments.length === 0) {
    throw new Error(`No segments for ${fileName}`);
  }
  const uri = `${OFFLINE_BASE_PLACEHOLDER}/${fileName}`;
  const targetDuration = Math.ceil(
    Math.max(...segments.map(segment => segment.duration)),
  );
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    `#EXT-X-TARGETDURATION:${targetDuration}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    `#EXT-X-MAP:URI="${uri}",BYTERANGE="${initRange.end - initRange.start + 1}@${initRange.start}"`,
  ];
  for (const segment of segments) {
    lines.push(`#EXTINF:${segment.duration.toFixed(5)},`);
    lines.push(`#EXT-X-BYTERANGE:${segment.length}@${segment.offset}`);
    lines.push(uri);
  }
  lines.push("#EXT-X-ENDLIST");
  return `${lines.join("\n")}\n`;
}

/** One WebVTT file as a single-segment subtitle playlist. */
export function renderOfflineSubtitlePlaylist(
  fileName: string,
  durationSeconds: number,
) {
  const duration = Math.max(1, Math.ceil(durationSeconds));
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    `#EXT-X-TARGETDURATION:${duration}`,
    `#EXTINF:${duration},`,
    `${OFFLINE_BASE_PLACEHOLDER}/${fileName}`,
    "#EXT-X-ENDLIST",
    "",
  ].join("\n");
}

/** Replaces the placeholder with the real location (no trailing slash). */
export function resolveOfflinePlaylist(content: string, base: string) {
  return content.split(OFFLINE_BASE_PLACEHOLDER).join(base.replace(/\/$/, ""));
}

/** The one audio rendition group of an offline master. */
const AUDIO_GROUP = "audio";

export interface OfflineManifestTrack {
  file: string;
  itag: number;
  codecs?: string;
  bitrate: number;
  bytes: number;
}

export interface OfflineManifest {
  version: 1;
  kind: "hls" | "progressive";
  tier: number;
  video: OfflineManifestTrack & {
    width?: number;
    height?: number;
    fps?: number;
    playlist?: string;
  };
  audio?: OfflineManifestTrack & {
    playlist: string;
    language?: string;
    name?: string;
  };
  subtitles: {
    file: string;
    playlist: string;
    languageCode: string;
    name: string;
    /** Missing in downloads made before it was recorded. */
    autoGenerated?: boolean;
  }[];
}

/**
 * The stored subtitles as the track list the app's own player overlay
 * offers. `uriFor` maps a stored file to its `file://` URI; the overlay reads
 * such tracks from disk instead of YouTube's timedtext endpoint.
 */
export function offlineSubtitleTrackList(
  manifest: OfflineManifest,
  uriFor: (file: string) => string,
): SubtitleTrackList | undefined {
  if (manifest.subtitles.length === 0) return undefined;
  return {
    tracks: manifest.subtitles.map((track, index) => ({
      id: `offline-${index}-${track.languageCode}`,
      languageCode: track.languageCode,
      name: track.name,
      autoGenerated: track.autoGenerated ?? false,
      translatable: false,
      baseUrl: uriFor(track.file),
    })),
    translationLanguages: [],
  };
}

export function parseOfflineManifest(
  json: string | null | undefined,
): OfflineManifest | undefined {
  if (!json) return undefined;
  try {
    const value = JSON.parse(json) as Partial<OfflineManifest>;
    if (
      value?.version !== 1 ||
      (value.kind !== "hls" && value.kind !== "progressive") ||
      typeof value.video?.file !== "string"
    ) {
      return undefined;
    }
    if (
      value.kind === "hls" &&
      (!value.video.playlist || !value.audio?.playlist)
    ) {
      return undefined;
    }
    return {...value, subtitles: value.subtitles ?? []} as OfflineManifest;
  } catch {
    return undefined;
  }
}

/** All files a manifest refers to, relative to the video's directory. */
export function offlineManifestFiles(manifest: OfflineManifest): string[] {
  return [
    manifest.video.file,
    manifest.video.playlist,
    manifest.audio?.file,
    manifest.audio?.playlist,
    ...manifest.subtitles.flatMap(track => [track.file, track.playlist]),
  ].filter((file): file is string => !!file);
}

/**
 * The master playlist: exactly one variant, one audio rendition and the
 * downloaded subtitles. `uriFor` maps a stored file name to the URI the player
 * loads it from.
 */
export function renderOfflineMaster(
  manifest: OfflineManifest,
  uriFor: (file: string) => string,
  subtitleName: (
    track: OfflineManifest["subtitles"][number],
  ) => string = track => track.name,
) {
  const {video, audio} = manifest;
  const videoPlaylist = video.playlist;
  if (manifest.kind !== "hls" || !audio || !videoPlaylist) {
    throw new Error("Only HLS downloads have a master playlist");
  }
  const quote = (value: string) => value.replace(/["\r\n]/g, "'");
  const audioAttributes = [
    "TYPE=AUDIO",
    `GROUP-ID="${AUDIO_GROUP}"`,
    `NAME="${quote(audio.name ?? audio.language ?? "Audio")}"`,
    ...(audio.language ? [`LANGUAGE="${quote(audio.language)}"`] : []),
    "DEFAULT=YES",
    "AUTOSELECT=YES",
    `URI="${uriFor(audio.playlist)}"`,
  ];
  const codecs = [video.codecs, audio.codecs].filter(Boolean).join(",");
  const variant = [
    `BANDWIDTH=${video.bitrate + audio.bitrate}`,
    ...(codecs ? [`CODECS="${codecs}"`] : []),
    ...(video.width && video.height
      ? [`RESOLUTION=${video.width}x${video.height}`]
      : []),
    ...(video.fps ? [`FRAME-RATE=${video.fps}`] : []),
    `AUDIO="${AUDIO_GROUP}"`,
  ];
  const master = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MEDIA:${audioAttributes.join(",")}`,
    `#EXT-X-STREAM-INF:${variant.join(",")}`,
    uriFor(videoPlaylist),
    "",
  ].join("\n");
  const renditions: HlsSubtitleRendition[] = manifest.subtitles.map(track => ({
    name: subtitleName(track),
    languageCode: track.languageCode,
    uri: uriFor(track.playlist),
  }));
  return addSubtitlesToMasterPlaylist(master, renditions);
}

// MARK: - Download queue

export type DownloadJobState =
  | "queued"
  | "running"
  | "paused"
  | "failed"
  | "done";

export interface DownloadJobLike {
  videoId: string;
  state: DownloadJobState;
  attempts: number;
  createdAt: number;
}

/** Automatic attempts per job before it waits for "Retry". */
export const MAX_DOWNLOAD_ATTEMPTS = 3;

/** The oldest queued job, or none while a job is running. */
export function nextDownloadJob<T extends DownloadJobLike>(
  jobs: readonly T[],
): T | undefined {
  if (jobs.some(job => job.state === "running")) return undefined;
  return jobs
    .filter(job => job.state === "queued")
    .sort((a, b) => a.createdAt - b.createdAt)[0];
}

/**
 * A job that was running when the app ended continues on its own; paused and
 * failed jobs wait for the user.
 */
export function restoredJobState(state: DownloadJobState): DownloadJobState {
  return state === "running" ? "queued" : state;
}

/** State after a failed attempt: retried automatically up to the limit. */
export function jobStateAfterError(
  attempts: number,
  maxAttempts = MAX_DOWNLOAD_ATTEMPTS,
): {state: DownloadJobState; attempts: number} {
  const next = attempts + 1;
  return {state: next >= maxAttempts ? "failed" : "queued", attempts: next};
}

/**
 * Byte offset to continue a file from. A partial file longer than expected
 * cannot be trusted and starts over.
 */
export function resumeOffset(existingBytes: number, totalBytes: number) {
  if (
    !Number.isFinite(existingBytes) ||
    existingBytes <= 0 ||
    existingBytes > totalBytes
  ) {
    return 0;
  }
  return existingBytes;
}

/** Subtitle languages to store: the original track and the UI language. */
export function chooseDownloadSubtitles<
  T extends {
    languageCode: string;
    autoGenerated: boolean;
    translation?: unknown;
  },
>(tracks: readonly T[], preferredLanguages: readonly (string | undefined)[]) {
  const plain = tracks.filter(track => !track.translation);
  const base = (code?: string) => code?.toLowerCase().split("-")[0];
  const chosen: T[] = [];
  const add = (track: T | undefined) => {
    if (track && !chosen.includes(track)) chosen.push(track);
  };
  // The original language: the first manual track, else the ASR track.
  add(plain.find(track => !track.autoGenerated) ?? plain[0]);
  for (const language of preferredLanguages) {
    const wanted = base(language);
    if (!wanted) continue;
    const matches = plain.filter(track => base(track.languageCode) === wanted);
    add(matches.find(track => !track.autoGenerated) ?? matches[0]);
  }
  return chosen;
}

// MARK: - Download state for the UI

export type VideoDownloadStatus =
  | "none"
  | "queued"
  | "running"
  | "paused"
  | "failed"
  | "downloaded";

/** What the video's download button shows, from the queue and the library. */
export function videoDownloadStatus(
  job: {state: DownloadJobState} | undefined,
  row: {kind: string; fileUrl: string | null} | undefined,
): VideoDownloadStatus {
  if (job && job.state !== "done") return job.state;
  return row?.kind === "video" && row.fileUrl ? "downloaded" : "none";
}

/** Error code stored in front of the message, see `VideoDownloadError`. */
export function downloadErrorCode(
  error: string | null | undefined,
): "notEnoughSpace" | "notDownloadable" | "failed" {
  const code = error?.split(":", 1)[0];
  return code === "notEnoughSpace" || code === "notDownloadable"
    ? code
    : "failed";
}

/**
 * The saved download quality: a tier to start at once, or `undefined` to ask
 * with the sheet.
 */
export function rememberedDownloadQuality(
  setting: number | "ask" | undefined,
): number | undefined {
  return typeof setting === "number" && setting > 0 ? setting : undefined;
}
