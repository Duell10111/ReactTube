/**
 * Self-built HLS manifest from the adaptive formats — plan phase 2c.
 *
 * YouTube's own manifest (phase 2a) gives AVPlayer at most avc1 in 1080p,
 * with muxed audio and no language choice. The adaptive formats carry both —
 * 2160p in av01 and separate audio tracks — but need a written-out segment
 * list: AVPlayer does not resolve a `sidx` index itself, unlike ExoPlayer with
 * DASH. The fork generates the list (`YouTube.js/src/utils/HlsManifest.ts`);
 * it is stored here.
 *
 * **How it reaches the player (spike 2.0, measured):** AVPlayer refuses to
 * load an HLS master over `file://` — the attempt ends in
 * `AVFoundationErrorDomain -11800 / OSStatus -16913`
 * (`assetProperty_MediaPlaybackValidation`) without any error reaching the
 * player. The same files served over `http://` load fine; verified with
 * AVFoundation on the Mac.
 *
 * Only **the master** is affected, though. Passed as a `data:` URI it is
 * accepted — and may reference the media playlists from there via absolute
 * `file://` URIs. So the large playlists stay files in the cache, and the
 * master (about 4 KB) goes into the player's source directly as a `data:`
 * URI. The app therefore needs **no local server**; phase 3 stays reserved
 * for SABR.
 *
 * **This needs a patch** (`patches/react-native-video+6.19.2.patch`):
 * `react-native-video` sorts sources by scheme into "network", "asset" and
 * "everything else", and `data:` fell into the third group. There it looks up
 * the URI as a bundle resource and ends up with an empty path —
 * `AVFoundationErrorDomain -11828 "Cannot Open"`. The patch adds `data` to the
 * asset detection, so the URI reaches `AVURLAsset` unchanged. Two lines,
 * `lib/Video.js` and `src/Video.tsx`.
 *
 * Android needs the same patch on the native side: `Source.kt` dropped every
 * scheme it did not know ("cannot find identifier"), and ExoPlayer infers the
 * HLS type from the file extension a `data:` URI does not have. The patch
 * accepts `data` and maps an HLS MIME type to `CONTENT_TYPE_HLS`; media3's
 * `DefaultDataSource` reads the URI itself.
 *
 * **Client requirement:** byte-range delivery is capped after about 0.37 MB
 * (HTTP 403) for most InnerTube clients. As measured, `VISIONOS` is served
 * completely, `IOS`, `TV_SIMPLY` and `ANDROID_VR` are not — see
 * `YouTube.js/docs/byte-range-cap.md`. Since December 2026 some sessions are
 * capped for `VISIONOS` too, so the caller checks the source first
 * (`shouldAvoidDirectFiles` in `PlaybackSource.ts`).
 *
 * Subtitle tracks are added as WebVTT renditions (verified with AVFoundation
 * on the Mac: every rendition shows up in the legible group with its `NAME`).
 */
import {Directory, File, Paths} from "expo-file-system";
import {Platform} from "react-native";

import Logger from "@/utils/Logger";
import {
  addSubtitlesToMasterPlaylist,
  buildSubtitleMediaPlaylist,
  HlsSubtitleRendition,
  SubtitleTrack,
} from "@/utils/Subtitles";
import {
  absolutizeHlsMaster,
  hlsMasterDataUri,
  pinHlsMasterToQuality,
} from "@/utils/VideoQuality";
import {YT} from "@/utils/Youtube";
import {
  googlevideoHostHealth,
  preferReachableGooglevideoUrl,
} from "@/utils/network/googlevideoFailover";
import {
  googlevideoHost,
  hlsManifestNetworkUrls,
  hlsPlaylistUrls,
  isCompleteMediaPlaylist,
  rewriteGooglevideoUrls,
} from "@/utils/network/googlevideoHosts";

const LOGGER = Logger.extend("PLAYBACK");

const ROOT_DIRECTORY = "generated-hls";

/** After this time the segment URLs have expired anyway. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const generatedDirectories = new Map<string, Directory>();
let generation = 0;

/** Release only the files owned by this prepared source. */
export function releaseGeneratedHls(uri: string) {
  const directory = generatedDirectories.get(uri);
  generatedDirectories.delete(uri);
  if (directory?.exists) directory.delete();
}

export interface GeneratedHlsOptions {
  signal?: AbortSignal;
  /**
   * Also offer AV1 variants.
   *
   * Without AV1 the ladder ends at 1080p — YouTube offers no more in avc1.
   * AV1 adds 1440p and 2160p, but only Apple TV 4K (3rd gen) decodes them in
   * hardware. Without a decoder the player stays in the loading state
   * **without** reporting an error — the ladder then does not kick in. So it
   * is a deliberate choice, not a default.
   */
  allowAv1?: boolean;
  /** Highest offered video height in pixels. */
  maxHeight?: number;
  /**
   * Pinned quality tier (e.g. 1080). The master then only lists that tier, or
   * the next lower one the video has, so the player cannot switch down.
   */
  fixedQuality?: number;
  /**
   * Subtitle tracks to offer as HLS renditions, so the native player lists
   * them in its own subtitle menu. `label` names them in that menu.
   */
  subtitles?: {
    tracks: SubtitleTrack[];
    label: (track: SubtitleTrack) => string;
  };
}

function rootDirectory() {
  return new Directory(Paths.cache, ROOT_DIRECTORY);
}

/**
 * Removes old manifests.
 *
 * The segment URLs in a manifest expire; a leftover directory is just
 * ballast in the cache.
 */
function pruneOldManifests(keep: string) {
  try {
    const root = rootDirectory();

    if (!root.exists) {
      return;
    }

    const now = Date.now();

    for (const entry of root.list()) {
      if (!(entry instanceof Directory) || entry.name === keep) {
        continue;
      }

      // The timestamp is part of the directory name (`<videoId>-<ms>`)
      // because expo-file-system exposes no modification time for directories.
      const created = Number(entry.name.split("-").pop());

      if (!Number.isFinite(created) || now - created > MAX_AGE_MS) {
        entry.delete();
      }
    }
  } catch (error) {
    LOGGER.debug(`Aufräumen alter Manifeste fehlgeschlagen: ${String(error)}`);
  }
}

/**
 * Replaces the file names in the master with absolute `file://` URIs.
 *
 * Needed because the master, as a `data:` URI, has no base a relative name
 * could resolve against.
 */
function withAbsoluteReferences(
  master: string,
  uriByName: Map<string, string>,
): string {
  return master
    .split("\n")
    .map(line => {
      if (line.startsWith("#EXT-X-MEDIA")) {
        return line.replace(/URI="([^"]+)"/, (match, name) => {
          const uri = uriByName.get(name);
          return uri ? `URI="${uri}"` : match;
        });
      }

      // The line after an EXT-X-STREAM-INF is the bare file name.
      return uriByName.get(line) ?? line;
    })
    .join("\n");
}

/**
 * Builds the manifest, stores the media playlists in the cache and wraps the
 * master as a `data:` URI.
 *
 * @returns Source for the player, or `undefined` if the formats do not allow
 *   building one (SABR-only, no mp4, no index). The caller then falls back to
 *   YouTube's own manifest.
 */
export async function buildGeneratedHls(
  info: YT.VideoInfo,
  videoId: string,
  options?: GeneratedHlsOptions,
): Promise<string | undefined> {
  const started = Date.now();
  if (options?.signal?.aborted) return undefined;
  let directory: Directory | undefined;

  try {
    const manifest = await info.toHLS({
      manifest_options: {
        mode: "byterange",
        // avc1 always forms the base ladder; AV1 only adds the heights avc1
        // does not reach.
        codec_preference: options?.allowAv1 ? ["avc1", "av01"] : ["avc1"],
        max_height: options?.maxHeight,
      },
    });
    if (options?.signal?.aborted) return undefined;

    // A fresh directory per call: the previous round's segment URLs are bound
    // to an expired session and must not live on.
    const name = `${videoId.replace(/[^a-zA-Z0-9_-]/g, "_")}-${++generation}-${started}`;
    directory = new Directory(rootDirectory(), name);
    const outputDirectory = directory;

    directory.create({intermediates: true, idempotent: true});

    const uriByName = new Map<string, string>();

    for (const playlist of manifest.playlists) {
      const file = new File(directory, playlist.name);
      file.create({overwrite: true});
      // Loading the segment indexes went through the session fetch, which
      // probed the edge node; an unreachable one is replaced by its fallback
      // here, because AVPlayer fetches these URLs itself.
      file.writeSync(
        rewriteGooglevideoUrls(playlist.content, preferReachableGooglevideoUrl),
      );
      uriByName.set(playlist.name, file.uri);
    }

    const renditions: HlsSubtitleRendition[] = [];
    const duration = info.basic_info.duration ?? 0;
    if (duration > 0) {
      options?.subtitles?.tracks.forEach((track, index) => {
        const file = new File(outputDirectory, `subtitles-${index}.m3u8`);
        file.create({overwrite: true});
        file.writeSync(buildSubtitleMediaPlaylist(track, duration));
        renditions.push({
          name: options.subtitles?.label(track) ?? track.name,
          languageCode: track.languageCode,
          uri: file.uri,
        });
      });
    }

    const fullMaster = addSubtitlesToMasterPlaylist(
      withAbsoluteReferences(manifest.master, uriByName),
      renditions,
    );
    const master = options?.fixedQuality
      ? pinHlsMasterToQuality(fullMaster, options.fixedQuality).master
      : fullMaster;

    // Percent-encoded for AVFoundation, base64 for media3, which rejects
    // encoded commas (see `hlsMasterDataUri`).
    const source = hlsMasterDataUri(
      master,
      Platform.OS === "android" ? "base64" : "percent",
    );
    if (options?.signal) generatedDirectories.set(source, directory);

    pruneOldManifests(name);

    const variants = master
      .split("\n")
      .filter(line => line.startsWith("#EXT-X-STREAM-INF"));
    const top = variants
      .map(line => parseInt(line.match(/RESOLUTION=\d+x(\d+)/)?.[1] ?? "0", 10))
      .sort((a, b) => b - a)[0];
    const codecs = [
      ...new Set(
        variants.map(line => line.match(/CODECS="([^.,"]+)/)?.[1] ?? "?"),
      ),
    ];

    LOGGER.info(
      `Eigenes HLS gebaut: ${variants.length} Varianten bis ${top}p ` +
        `(${codecs.join(", ")}) · ${manifest.playlists.length} Playlists · ` +
        `${renditions.length} subtitle tracks · ` +
        `Master ${source.length} Zeichen · ${Date.now() - started} ms`,
    );

    return source;
  } catch (error: any) {
    try {
      if (directory?.exists) directory.delete();
    } catch {
      // An incomplete cache directory can be pruned on a later preparation.
    }
    LOGGER.warn(
      `Eigenes HLS nicht möglich (${String(
        error?.message ?? error,
      )}) — es bleibt bei YouTubes Manifest.`,
    );
    return undefined;
  }
}

/**
 * YouTube's own HLS with its segments moved off an unreachable edge node.
 *
 * AVPlayer loads YouTube's playlists itself, and their segment URLs name the
 * node YouTube assigned (`hls_chunk_host`). When the probe finds that node's
 * network unreachable, the media playlists are loaded here, their segment
 * URLs moved to the fallback node (see `googlevideoHosts.ts`) and stored like
 * the app's own manifest: `file://` playlists behind a `data:` master.
 *
 * @returns `undefined` when the node is reachable, the manifest is live (its
 *   playlists change with every reload) or anything fails; the caller then
 *   keeps YouTube's URL.
 */
export async function buildReachableYoutubeHls(
  masterUrl: string,
  videoId: string,
  options?: {fixedQuality?: number; signal?: AbortSignal},
): Promise<{uri: string; tier?: number} | undefined> {
  const started = Date.now();
  const networks = hlsManifestNetworkUrls(masterUrl);
  if (!networks || options?.signal?.aborted) return undefined;
  if (await googlevideoHostHealth.probeNetwork(networks.primary)) {
    return undefined;
  }
  const from = googlevideoHost(networks.primary);
  if (
    !networks.fallback ||
    !(await googlevideoHostHealth.probeNetwork(networks.fallback))
  ) {
    LOGGER.warn(
      `YouTube HLS: edge node ${from} unreachable and no reachable fallback; keeping YouTube's URL`,
    );
    return undefined;
  }
  const to = googlevideoHost(networks.fallback);

  let directory: Directory | undefined;
  try {
    const signal = options?.signal;
    const response = await fetch(masterUrl, {signal});
    const text = response.ok ? await response.text() : "";
    if (!text.startsWith("#EXTM3U")) return undefined;

    let master = absolutizeHlsMaster(text, masterUrl);
    let tier: number | undefined;
    if (options?.fixedQuality) {
      const pinned = pinHlsMasterToQuality(master, options.fixedQuality);
      if (pinned.tier !== undefined && pinned.variants > 0) {
        master = pinned.master;
        tier = pinned.tier;
      }
    }

    const urls = hlsPlaylistUrls(master);
    const playlists = await Promise.all(
      urls.map(async url => {
        const playlist = await fetch(url, {signal});
        if (!playlist.ok) {
          throw new Error(`HTTP ${playlist.status} for a media playlist`);
        }
        return playlist.text();
      }),
    );
    if (signal?.aborted) return undefined;
    if (!playlists.every(isCompleteMediaPlaylist)) {
      LOGGER.info(
        "YouTube HLS is live; its playlists cannot be moved to the fallback node",
      );
      return undefined;
    }

    const name = `${videoId.replace(/[^a-zA-Z0-9_-]/g, "_")}-yt-${++generation}-${started}`;
    directory = new Directory(rootDirectory(), name);
    directory.create({intermediates: true, idempotent: true});

    const uriByUrl = new Map<string, string>();
    playlists.forEach((playlist, index) => {
      const file = new File(directory!, `youtube-${index}.m3u8`);
      file.create({overwrite: true});
      file.writeSync(
        rewriteGooglevideoUrls(playlist, preferReachableGooglevideoUrl),
      );
      uriByUrl.set(urls[index], file.uri);
    });

    const localMaster = master
      .split("\n")
      .map(line =>
        line.startsWith("#")
          ? line.replace(/URI="([^"]+)"/g, (match, url) =>
              uriByUrl.has(url) ? `URI="${uriByUrl.get(url)}"` : match,
            )
          : (uriByUrl.get(line.trim()) ?? line),
      )
      .join("\n");

    const source = hlsMasterDataUri(
      localMaster,
      Platform.OS === "android" ? "base64" : "percent",
    );
    if (signal) generatedDirectories.set(source, directory);
    pruneOldManifests(name);

    LOGGER.info(
      `YouTube HLS moved from ${from} to ${to}: ${playlists.length} playlists · ` +
        `${Date.now() - started} ms`,
    );
    return {uri: source, tier};
  } catch (error: any) {
    try {
      if (directory?.exists) directory.delete();
    } catch {
      // An incomplete cache directory can be pruned on a later preparation.
    }
    LOGGER.warn(
      `YouTube HLS could not be moved to the fallback node (${String(
        error?.message ?? error,
      )}); keeping YouTube's URL`,
    );
    return undefined;
  }
}
