/**
 * Turns a stored video download into a source for the native player and into
 * the metadata the video screen shows (docs/plans/VIDEO_DOWNLOADS_PLAN.md,
 * phase 3).
 *
 * **iOS** serves everything from the loopback media server: AVPlayer refuses
 * HLS segments over `file://` (`CoreMediaErrorDomain -12881`, measured in the
 * spike), so the two media files are registered with `registerFile`, which
 * reads the requested byte ranges from disk.
 *
 * **Android** needs no server: media3's `DefaultDataSource` reads `file://`
 * with byte ranges. The master goes to the player as a base64 `data:` URI,
 * like the generated manifest, and references the media playlists as files.
 */
import {Directory, File, Paths} from "expo-file-system";
import {Platform} from "react-native";

import MediaServer from "../../modules/media-server";

import {findVideo} from "@/downloader/DownloadDatabaseOperations";
import type {Video} from "@/downloader/schema";
import {
  offlineManifestFiles,
  offlineSubtitleTrackList,
  parseOfflineManifest,
  renderOfflineMaster,
  resolveOfflinePlaylist,
  type OfflineManifest,
} from "@/downloader/videoDownloadModel";
import type {YTChapter, YTVideoInfo} from "@/extraction/Types";
import {
  getAbsoluteVideoURL,
  videoDir,
} from "@/hooks/downloader/useDownloadProcessor";
import Logger from "@/utils/Logger";
import {acquireMediaServer} from "@/utils/MediaServerLease";
import {hlsMasterDataUri} from "@/utils/VideoQuality";

const LOGGER = Logger.extend("OFFLINE");

const HLS_TYPE = "application/vnd.apple.mpegurl";

export interface OfflineVideo {
  row: Video;
  manifest: OfflineManifest;
}

export interface OfflineSource {
  uri: string;
  dispose: () => void;
}

let generation = 0;

/**
 * The stored download of a video, if it is a complete video download.
 * `broken` means the row exists but files are missing or unreadable.
 */
export async function findOfflineVideo(
  videoId: string,
): Promise<{video?: OfflineVideo; broken: boolean}> {
  const row = await findVideo(videoId);
  if (row?.kind !== "video" || !row.fileUrl) return {broken: false};
  const manifest = parseOfflineManifest(row.manifestJson);
  if (!manifest) return {broken: true};
  const directory = new Directory(videoDir, videoId);
  const missing = offlineManifestFiles(manifest).filter(
    file => !new File(directory, file).exists,
  );
  if (missing.length > 0) {
    LOGGER.warn(`Download of ${videoId} misses ${missing.join(", ")}`);
    return {broken: true};
  }
  return {video: {row, manifest}, broken: false};
}

/** Whether this build can play offline HLS at all. */
export function canPlayOfflineHls() {
  if (Platform.OS === "android") return true;
  return !!MediaServer?.registerFile;
}

/**
 * Prepares the player source. Call `dispose` when the video is left: it frees
 * the server registration (iOS) or the resolved playlists (Android).
 */
export async function prepareOfflineSource(
  {row, manifest}: OfflineVideo,
  subtitleName?: (track: OfflineManifest["subtitles"][number]) => string,
): Promise<OfflineSource> {
  const directory = new Directory(videoDir, row.id);
  if (manifest.kind === "progressive") {
    return {
      uri: new File(directory, manifest.video.file).uri,
      dispose: () => {},
    };
  }

  const playlistFiles = [
    manifest.video.playlist,
    manifest.audio?.playlist,
    ...manifest.subtitles.map(track => track.playlist),
  ].filter((file): file is string => !!file);
  const mediaFiles = [
    manifest.video.file,
    manifest.audio?.file,
    ...manifest.subtitles.map(track => track.file),
  ].filter((file): file is string => !!file);
  const token = `${row.id.replace(/[^a-zA-Z0-9_-]/g, "_")}-${++generation}`;

  if (Platform.OS !== "android") {
    const server = MediaServer;
    if (!server?.registerFile) {
      throw new Error("This build cannot serve downloaded files");
    }
    const lease = await acquireMediaServer();
    const root = `/download/${token}`;
    const base = `http://127.0.0.1:${lease.port}${root}`;
    for (const file of mediaFiles) {
      server.registerFile(
        `${root}/${file}`,
        new File(directory, file).uri,
        contentTypeFor(file),
      );
    }
    for (const file of playlistFiles) {
      server.registerText(
        `${root}/${file}`,
        resolveOfflinePlaylist(await new File(directory, file).text(), base),
        HLS_TYPE,
      );
    }
    server.registerText(
      `${root}/master.m3u8`,
      renderOfflineMaster(manifest, file => `${base}/${file}`, subtitleName),
      HLS_TYPE,
    );
    LOGGER.info(`Offline playback of ${row.id} from ${base}`);
    return {
      uri: `${base}/master.m3u8`,
      dispose: () => {
        server.unregisterPrefix?.(root);
        lease.release().catch(() => {});
      },
    };
  }

  // Android: resolved copies of the playlists in the cache, the segments
  // straight from the download directory.
  const base = directory.uri.replace(/\/$/, "");
  const cache = new Directory(Paths.cache, "offline-hls", token);
  cache.create({intermediates: true, idempotent: true});
  const uriByFile = new Map<string, string>();
  for (const file of playlistFiles) {
    const target = new File(cache, file.replace(/\//g, "_"));
    target.create({overwrite: true});
    target.write(
      resolveOfflinePlaylist(await new File(directory, file).text(), base),
    );
    uriByFile.set(file, target.uri);
  }
  const master = renderOfflineMaster(
    manifest,
    file => uriByFile.get(file) ?? `${base}/${file}`,
    subtitleName,
  );
  LOGGER.info(`Offline playback of ${row.id} from ${base}`);
  return {
    uri: hlsMasterDataUri(master, "base64"),
    dispose: () => {
      try {
        if (cache.exists) cache.delete();
      } catch {
        // A leftover cache directory is harmless.
      }
    },
  };
}

function contentTypeFor(file: string) {
  if (file.endsWith(".m4a")) return "audio/mp4";
  if (file.endsWith(".vtt")) return "text/vtt";
  return "video/mp4";
}

/** The video screen's metadata from the database, without any request. */
export function offlineVideoInfo({row, manifest}: OfflineVideo): YTVideoInfo {
  const durationSeconds = row.duration ? row.duration / 1000 : undefined;
  const coverUrl = row.coverUrl
    ? row.coverUrl.startsWith("http")
      ? row.coverUrl
      : getAbsoluteVideoURL(row.coverUrl)
    : "";
  const thumbnail = {
    url: coverUrl,
    width: manifest.video.width ?? 0,
    height: manifest.video.height ?? 0,
  };
  return {
    originalData: {} as YTVideoInfo["originalData"],
    id: row.id,
    title: row.name ?? "",
    description: row.description ?? undefined,
    short_views: "",
    thumbnailImage: thumbnail,
    author: row.author
      ? {id: row.channelId ?? "", name: row.author}
      : undefined,
    channel_id: row.channelId ?? undefined,
    durationSeconds,
    chapters: parseChapters(row.chaptersJson, thumbnail),
    // The overlay reads these from disk, so subtitles work offline too.
    subtitles: offlineSubtitleTrackList(
      manifest,
      file => new File(new Directory(videoDir, row.id), file).uri,
    ),
    frameSize:
      manifest.video.width && manifest.video.height
        ? {width: manifest.video.width, height: manifest.video.height}
        : undefined,
    quality_tiers: [manifest.tier],
  };
}

function parseChapters(
  json: string | null,
  thumbnail: YTChapter["thumbnailImage"],
): YTChapter[] | undefined {
  if (!json) return undefined;
  try {
    const chapters = JSON.parse(json) as {
      title: string;
      startDuration: number;
      endDuration: number;
    }[];
    return chapters.map(chapter => ({
      originalData: {} as YTChapter["originalData"],
      title: chapter.title,
      startDuration: chapter.startDuration,
      endDuration: chapter.endDuration,
      thumbnailImage: thumbnail,
    }));
  } catch {
    return undefined;
  }
}
