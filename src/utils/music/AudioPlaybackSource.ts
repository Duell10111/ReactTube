import type {AudioPlaybackSource} from "@/extraction/Types";
import {isByteRangeCapped} from "@/utils/ByteRangeCap";
import {buildReachableYoutubeHls} from "@/utils/GeneratedHls";
import Logger from "@/utils/Logger";
import {AUDIO_PLAYBACK_RESOLVER_PROFILE} from "@/utils/PlaybackClientProfiles";
import {resolvePlaybackInfo} from "@/utils/PlaybackResolver";
import {Innertube, Misc, YT, YTNodes} from "@/utils/Youtube";
import {getLoudnessDb} from "@/utils/music/LoudnessNormalization";
import {ensureReachableGooglevideoUrl} from "@/utils/network/googlevideoFailover";

export {audioSourceToMediaItem} from "./MediaItemAdapter";

const LOGGER = Logger.extend("MUSIC_SOURCE");

export interface ResolvedAudioStreamingSource {
  source: AudioPlaybackSource;
  /** Only missing for a local download. */
  info?: YT.VideoInfo;
}

interface ResolveAudioStreamingSourceOptions {
  localUrl?: string;
  /** Loudness stored with the local download. */
  localLoudnessDb?: number;
}

function hasFetchableUrl(format: Misc.Format): boolean {
  return !!(format.url || format.signature_cipher || format.cipher);
}

function isOriginalAudio(format: Misc.Format): boolean {
  return (
    format.is_original === true || format.audio_track?.audio_is_default === true
  );
}

/**
 * Prefers AAC/MP4 in the original language without DRC/voice boost. Every tier
 * stays a fallback so that differing older responses remain playable.
 */
export function choosePreferredAudioFormat(
  info: YT.VideoInfo,
): Misc.Format | undefined {
  const audioFormats = [
    ...(info.streaming_data?.formats ?? []),
    ...(info.streaming_data?.adaptive_formats ?? []),
  ].filter(
    format => format.has_audio && !format.has_video && hasFetchableUrl(format),
  );

  const normalVolume = (format: Misc.Format) => !format.is_drc && !format.is_vb;
  // AAC only: `TV_DOWNGRADED` also offers Dolby and IAMF tracks in MP4.
  const mp4 = (format: Misc.Format) =>
    format.mime_type.includes("audio/mp4") &&
    !/codecs="(?!mp4a)/.test(format.mime_type);

  // Stereo first: a surround track is three times the size.
  const surround = (format: Misc.Format) =>
    Number((format.audio_channels ?? 2) > 2);

  const preferenceTiers = [
    (format: Misc.Format) =>
      mp4(format) && isOriginalAudio(format) && normalVolume(format),
    (format: Misc.Format) => mp4(format) && normalVolume(format),
    (format: Misc.Format) => isOriginalAudio(format) && normalVolume(format),
    normalVolume,
    (format: Misc.Format) => mp4(format) && isOriginalAudio(format),
    mp4,
    () => true,
  ];

  for (const accepts of preferenceTiers) {
    const candidates = audioFormats
      .filter(accepts)
      .sort(
        (a, b) =>
          surround(a) - surround(b) || (b.bitrate ?? 0) - (a.bitrate ?? 0),
      );

    if (candidates.length > 0) {
      return candidates[0];
    }
  }

  return undefined;
}

function validExpiry(expires: Date | undefined): Date | undefined {
  return expires && Number.isFinite(expires.getTime()) ? expires : undefined;
}

/**
 * Resolves exactly one audio source RNTP can play. Local files win over network
 * sources; online, the audio file of the VISIONOS client is preferred. YouTube
 * HLS is used when YouTube only serves the beginning of that file or when no
 * audio file can be deciphered.
 */
export async function resolveAudioStreamingSource(
  youtube: Innertube | undefined,
  target: string | YTNodes.NavigationEndpoint,
  options?: ResolveAudioStreamingSourceOptions,
): Promise<ResolvedAudioStreamingSource | undefined> {
  if (options?.localUrl) {
    return {
      source: {
        kind: "local",
        url: options.localUrl,
        mimeType: "audio/mp4",
        loudnessDb: options.localLoudnessDb,
      },
    };
  }

  if (!youtube) {
    LOGGER.warn("Audio-Auflösung vor Initialisierung der YouTube-Session.");
    return undefined;
  }

  const resolved = await resolvePlaybackInfo(youtube, target, {
    ...AUDIO_PLAYBACK_RESOLVER_PROFILE,
    accept: info =>
      info.playability_status?.status === "OK" &&
      !!choosePreferredAudioFormat(info),
    acceptFallback: info =>
      info.playability_status?.status === "OK" &&
      (!!choosePreferredAudioFormat(info) ||
        !!info.streaming_data?.hls_manifest_url),
  });

  if (!resolved) {
    return undefined;
  }

  const expires = validExpiry(resolved.info.streaming_data?.expires);
  const format = choosePreferredAudioFormat(resolved.info);
  const hlsUrl = resolved.info.streaming_data?.hls_manifest_url;
  // Without a manifest the beginning of the file is still better than nothing.
  const avoidFile =
    !!hlsUrl && (await isByteRangeCapped(format, youtube.session.player));

  if (format && !avoidFile) {
    try {
      const deciphered = await format.decipher(youtube.session.player);
      const url = deciphered
        ? await ensureReachableGooglevideoUrl(deciphered)
        : deciphered;

      if (url) {
        LOGGER.info(
          `Audio von ${resolved.client} · itag ${format.itag} · ${format.mime_type}`,
        );
        return {
          info: resolved.info,
          source: {
            kind: "direct",
            url,
            mimeType: format.mime_type.split(";")[0],
            client: resolved.client,
            expires,
            formatItag: format.itag,
            loudnessDb: getLoudnessDb(resolved.info, format),
          },
        };
      }
    } catch (error: any) {
      LOGGER.warn(
        `Audio-Deciphering fehlgeschlagen (itag ${format.itag}): ${String(
          error?.message ?? error,
        )}`,
      );
    }
  }

  if (hlsUrl) {
    LOGGER.info(`Audio-Fallback über YouTube-HLS von ${resolved.client}`);
    // RNTP hands non-HTTP sources straight to AVFoundation / media3, so the
    // moved manifest (a `data:` master with `file://` playlists) plays there
    // as it does in the video player.
    const moved = await buildReachableYoutubeHls(
      hlsUrl,
      resolved.info.basic_info.id ?? "audio",
    );
    return {
      info: resolved.info,
      source: {
        kind: "youtube-hls",
        url: moved?.uri ?? hlsUrl,
        mimeType: "application/x-mpegURL",
        client: resolved.client,
        expires,
        loudnessDb: getLoudnessDb(resolved.info, undefined),
      },
    };
  }

  LOGGER.warn(`${resolved.client} lieferte keine nutzbare Audioquelle.`);
  return undefined;
}
