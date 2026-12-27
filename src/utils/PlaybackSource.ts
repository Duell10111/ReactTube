/**
 * Resolves streaming data through a client chain — plan phases 1.4/1.8.
 *
 * The app used to fetch its streams from exactly one client (`TV` for the TV
 * UI, `IOS` for HLS). Both are brittle: `TV` has answered `UNPLAYABLE` for
 * every video for a while, and individual clients fail without warning. Here a
 * measured order is tried instead until a client delivers playable formats —
 * the same approach as SmartTube's `VideoInfoService#firstPlayable`.
 *
 * The order comes from `YouTube.js/docs/playback-matrix.md`
 * (`npm run matrix` in the fork refreshes it).
 */
import {PlaybackAccessError} from "@/utils/AutomaticPlayback";
import Logger from "@/utils/Logger";
import {
  PLAYBACK_CLIENTS_DEFAULT,
  PLAYBACK_CLIENTS_FULL_BYTE_RANGE,
  PLAYBACK_CLIENTS_PREFER_HLS,
  PLAYBACK_CLIENTS_SIGNED_IN,
  resolveFullFileInfo,
  resolvePlaybackInfo,
  sabrPlaybackClients,
} from "@/utils/PlaybackResolver";
import {parsePlayerResolution} from "@/utils/PlayerResolution";
import {Innertube, YT, YTNodes} from "@/utils/Youtube";
import {isFileCapped} from "@/utils/network/googlevideoFailover";
import {poTokenForClient, poTokenMinter} from "@/utils/potoken/PoTokenProvider";
import {
  isMembersOnlyFailure,
  needsSignedInPlayback,
} from "@/utils/signedInPlayback";
import {hasPlaybackTracking} from "@/utils/watchHistory";

const LOGGER = Logger.extend("PLAYBACK");

/**
 * Which delivery form playback aims for.
 *
 * - `generated`: the app's own manifest from the adaptive formats (plan phase
 *   2c) — 2160p in av01 and separate audio tracks; needs an uncapped client.
 * - `youtube-hls`: YouTube's own manifest (phase 2a) — reliable, but on
 *   AVPlayer only avc1 up to 1080p with muxed audio.
 * - `progressive`: the old single-file URL path. Breaks off after a few
 *   seconds on capped clients and only remains for comparison.
 * - `sabr`: segments via `server_abr_streaming_url` (phase 6). Independent of
 *   individual clients' byte-range behaviour; the segments are served to
 *   AVPlayer by the local media server (phase 6.5). `WEB` joins the chain
 *   only where a PoToken can be minted (phase 5).
 */
export type PlaybackMode = "generated" | "youtube-hls" | "progressive" | "sabr";

export interface StreamingSource {
  info: YT.VideoInfo;
  client: string;
  /** `fallback` when no client met the primary condition. */
  satisfied: "primary" | "fallback";
  /** Whether the source carries a YouTube HLS manifest. */
  hasHlsManifest: boolean;
  /**
   * Whether the app's own manifest can be built from this source: a client for
   * complete files **and** indexed mp4 formats. Whether this session really
   * gets complete files is checked by {@link shouldAvoidDirectFiles}.
   */
  canGenerateHls: boolean;
  /**
   * Whether the source carries both SABR inputs and comes from a client the
   * SABR endpoint serves. It does not guarantee that the stream starts.
   */
  canUseSabr: boolean;
  /**
   * The streams came through the signed-in session — a private or
   * age-restricted video. Only the app's own manifest can play it (no YouTube
   * HLS, no SABR).
   */
  authenticated?: boolean;
  /**
   * Response with title, channel and captions, when `info` comes from a client
   * that leaves them out (`TV_DOWNGRADED`).
   */
  details?: YT.VideoInfo;
}

/**
 * The two inputs SABR cannot start without — both come from the same
 * `/player` response. If that response is missing, so are they; which is why
 * SABR does nothing against `LOGIN_REQUIRED` (plan §0c).
 */
function hasSabrInputs(info: YT.VideoInfo): boolean {
  const ustreamer = (info as any).player_config?.media_common_config
    ?.media_ustreamer_request_config?.video_playback_ustreamer_config;

  return !!info.streaming_data?.server_abr_streaming_url && !!ustreamer;
}

/**
 * Indexed mp4 formats are the prerequisite for the app's own generator: only
 * mp4 carries a `sidx` box (VP9 lives in WebM and indexes via cues), and
 * without `index_range` there is no segment list.
 */
function hasIndexedMp4Formats(info: YT.VideoInfo): boolean {
  const formats = info.streaming_data?.adaptive_formats ?? [];

  const usable = (has_video: boolean) =>
    formats.some(
      f =>
        f.has_video === has_video &&
        f.mime_type.includes("mp4") &&
        !!f.index_range &&
        !!f.init_range &&
        (f.url || f.signature_cipher),
    );

  return usable(true) && usable(false);
}

/**
 * Fetches the streaming data through the client chain.
 *
 * @param youtube - **Anonymous** instance. A signed-in session answers
 *   requests for non-TV clients with HTTP 400 because it sends its
 *   credentials along.
 * @param target - Video id or navigation endpoint.
 * @param options.mode - Which delivery form to aim for. The first pass only
 *   accepts clients that can serve it; only if none does, the second pass
 *   falls back to anything playable.
 * @param options.signedInYoutube - The signed-in TV instance. When the
 *   anonymous chain fails because the video is private, age-restricted or
 *   members-only, it is asked through {@link resolveSignedInSource}.
 */
export async function resolveStreamingSource(
  youtube: Innertube,
  target: string | YTNodes.NavigationEndpoint,
  options?: {
    mode?: PlaybackMode;
    signedInYoutube?: Innertube;
    signal?: AbortSignal;
    throwOnAccessDenied?: boolean;
  },
): Promise<StreamingSource | undefined> {
  const mode = options?.mode ?? "generated";
  const sabrClients = sabrPlaybackClients(poTokenMinter.isSupported);
  const videoId =
    typeof target === "string"
      ? target
      : (target.payload?.videoId as string | undefined);

  let signedInOnly = false;
  let membersOnly = false;
  let accessDenied = false;

  const resolved = await resolvePlaybackInfo(youtube, target, {
    signal: options?.signal,
    profile: mode,
    onFailure: attempts => {
      signedInOnly = needsSignedInPlayback(attempts);
      membersOnly = isMembersOnlyFailure(attempts);
      accessDenied =
        attempts.length > 0 &&
        attempts.every(attempt => attempt.status === "LOGIN_REQUIRED");
    },
    poTokenFor: videoId ? poTokenForClient(videoId) : undefined,
    clients:
      mode === "sabr"
        ? sabrClients
        : mode === "generated"
          ? PLAYBACK_CLIENTS_FULL_BYTE_RANGE
          : mode === "youtube-hls"
            ? PLAYBACK_CLIENTS_PREFER_HLS
            : PLAYBACK_CLIENTS_DEFAULT,
    accept:
      mode === "sabr"
        ? info =>
            info.playability_status?.status === "OK" && hasSabrInputs(info)
        : mode === "generated"
          ? info =>
              info.playability_status?.status === "OK" &&
              hasIndexedMp4Formats(info)
          : mode === "youtube-hls"
            ? info =>
                info.playability_status?.status === "OK" &&
                !!info.streaming_data?.hls_manifest_url
            : info =>
                info.playability_status?.status === "OK" &&
                !!info.streaming_data &&
                [
                  ...(info.streaming_data.formats ?? []),
                  ...(info.streaming_data.adaptive_formats ?? []),
                ].some(
                  format =>
                    format.has_video &&
                    (format.url || format.signature_cipher || format.cipher),
                ),
    // If the app's own generator fails on the source, YouTube's manifest is
    // the next best stage — so the whole HLS chain stands by as a reserve. The
    // same holds for SABR: if no SABR client delivers, the phase 2 path stays.
    clientsFallback:
      mode === "generated" || mode === "sabr"
        ? PLAYBACK_CLIENTS_PREFER_HLS
        : undefined,
    // Second pass: any client with usable formats.
    acceptFallback: info =>
      info.playability_status?.status === "OK" &&
      !!info.streaming_data &&
      [
        ...(info.streaming_data.formats ?? []),
        ...(info.streaming_data.adaptive_formats ?? []),
      ].some(f => f.has_video && (f.url || f.signature_cipher)),
  });

  if (!resolved) {
    if (options?.signal?.aborted) return undefined;
    if (signedInOnly && options?.signedInYoutube?.session.logged_in) {
      const authenticated = await resolveSignedInSource(
        options.signedInYoutube,
        target,
        options.signal,
      );
      if (authenticated || options.signal?.aborted) return authenticated;
    }
    if (options?.throwOnAccessDenied && (signedInOnly || accessDenied)) {
      throw new PlaybackAccessError(
        membersOnly
          ? "Video is restricted to channel members"
          : "No account access to this video",
        {membersOnly},
      );
    }
    return undefined;
  }

  const hasHlsManifest = !!resolved.info.streaming_data?.hls_manifest_url;
  const canGenerateHls =
    PLAYBACK_CLIENTS_FULL_BYTE_RANGE.some(
      client => client === resolved.client,
    ) && hasIndexedMp4Formats(resolved.info);
  const canUseSabr =
    sabrClients.some(client => client === resolved.client) &&
    hasSabrInputs(resolved.info);

  const form = canGenerateHls
    ? "own HLS possible"
    : hasHlsManifest
      ? "YT-HLS"
      : "progressive (stops early on capped clients)";

  LOGGER.info(
    `Streams from ${resolved.client}${resolved.satisfied === "fallback" ? " (fallback)" : ""} · ` +
      `${form} · ${resolved.attempts} attempt(s)`,
  );

  if (mode !== "progressive" && !canGenerateHls && !hasHlsManifest) {
    LOGGER.warn(
      "Neither own nor YouTube HLS possible — playback will stop after a few " +
        "seconds. See YouTube.js/docs/byte-range-cap.md",
    );
  }

  if (mode === "sabr" && !canUseSabr) {
    LOGGER.info(
      `SABR not possible via ${resolved.client} — missing ` +
        `${
          hasSabrInputs(resolved.info)
            ? "a client the SABR endpoint serves"
            : "server_abr_streaming_url or the ustreamer config"
        }. Staying on the phase 2 path.`,
    );
  }

  return {
    info: resolved.info,
    client: resolved.client,
    satisfied: resolved.satisfied,
    hasHlsManifest,
    canGenerateHls,
    canUseSabr,
  };
}

/** The smallest file of the response; the cap applies to all of them alike. */
function chooseProbeFormat(info: YT.VideoInfo) {
  return (info.streaming_data?.adaptive_formats ?? [])
    .filter(f => !f.has_video && f.mime_type.includes("mp4"))
    .sort((a, b) => (a.content_length ?? 0) - (b.content_length ?? 0))[0];
}

/**
 * Whether the direct files of this source stop after about a minute and
 * YouTube's own manifest should play instead. Without that manifest the
 * beginning is still better than nothing, so no check is made.
 */
export async function shouldAvoidDirectFiles(
  youtube: Innertube,
  streaming: StreamingSource,
): Promise<boolean> {
  if (streaming.authenticated || !streaming.hasHlsManifest) return false;
  const capped = await isFileCapped(
    chooseProbeFormat(streaming.info),
    youtube.session.player,
  );
  if (capped) {
    LOGGER.warn(
      `${streaming.client} only serves part of the files (HTTP 403) — using YouTube HLS`,
    );
  }
  return capped;
}

/**
 * Resolves a source whose files can be saved completely, or `undefined` when no
 * client serves them. Videos that need the signed-in session go through it.
 */
export async function resolveDownloadSource(
  youtube: Innertube,
  videoId: string,
  signedInYoutube?: Innertube,
): Promise<StreamingSource | undefined> {
  const full = await resolveFullFileInfo(youtube, videoId, {
    profile: "video-download",
    accept: info =>
      info.playability_status?.status === "OK" && hasIndexedMp4Formats(info),
    chooseFormat: chooseProbeFormat,
  });
  if (full) {
    if (!full.complete) return undefined;
    const {info, client} = full.source;
    const details = info.basic_info.title
      ? undefined
      : await resolvePlaybackInfo(youtube, videoId, {
          profile: "download-details",
          skipAuth: true,
          clients: PLAYBACK_CLIENTS_PREFER_HLS,
          accept: candidate => !!candidate.basic_info.title,
          acceptFallback: null,
        });
    return {
      info,
      details: details?.info,
      client,
      satisfied: "primary",
      hasHlsManifest: !!info.streaming_data?.hls_manifest_url,
      canGenerateHls: true,
      canUseSabr: false,
    };
  }

  const streaming = await resolveStreamingSource(youtube, videoId, {
    mode: "generated",
    signedInYoutube,
  });
  return streaming?.canGenerateHls ? streaming : undefined;
}

/**
 * Fetches a video only the signed-in user may watch through `TV_DOWNGRADED`, the
 * only client that returns it (see `signedInPlayback.ts`). Also used for
 * age-restricted videos, which need the signed-in (primary) account, and for
 * members-only videos, which need an account holding the channel membership.
 *
 * The streams carry no YouTube HLS and no SABR URL, but their byte ranges are
 * uncapped, so the app's own manifest plays them in every playback mode.
 */
export async function resolveSignedInSource(
  signedInYoutube: Innertube,
  target: string | YTNodes.NavigationEndpoint,
  signal?: AbortSignal,
): Promise<StreamingSource | undefined> {
  const resolved = await resolvePlaybackInfo(signedInYoutube, target, {
    signal,
    profile: "signed-in",
    clients: PLAYBACK_CLIENTS_SIGNED_IN,
    // Credentials are the point here; `TV_DOWNGRADED` accepts the TV token.
    skipAuth: false,
    // It answers `/next` with HTTP 400 when signed in; the metadata comes from
    // elsewhere (`tv.getInfo` on TV, the player response on phones).
    playerOnly: true,
    accept: info =>
      info.playability_status?.status === "OK" && hasIndexedMp4Formats(info),
    acceptFallback: info =>
      info.playability_status?.status === "OK" &&
      [
        ...(info.streaming_data?.formats ?? []),
        ...(info.streaming_data?.adaptive_formats ?? []),
      ].some(f => f.has_video && (f.url || f.signature_cipher)),
  });

  if (!resolved) {
    LOGGER.warn(
      "Private/age-restricted/members-only video: the signed-in session got no streams either",
    );
    return undefined;
  }

  const canGenerateHls = hasIndexedMp4Formats(resolved.info);

  LOGGER.info(
    `Private/age-restricted/members-only video via signed-in ${resolved.client} · ` +
      `${canGenerateHls ? "own HLS possible" : "progressive only"}`,
  );

  return {
    info: resolved.info,
    client: resolved.client,
    satisfied: resolved.satisfied,
    hasHlsManifest: !!resolved.info.streaming_data?.hls_manifest_url,
    canGenerateHls,
    canUseSabr: false,
    authenticated: true,
  };
}

/**
 * Fetches a signed-in player response whose stats URLs record the video in the
 * account's watch history (see `watchHistory.ts`). `TV_DOWNGRADED` is the
 * client that accepts the TV token for `/player`; it answers `/next` with HTTP
 * 400, so only `/player` is requested.
 *
 * Resolves to `undefined` when nobody is signed in — anonymous pings land in no
 * history.
 */
export async function resolveWatchHistoryInfo(
  signedInYoutube: Innertube | undefined,
  target: string | YTNodes.NavigationEndpoint,
): Promise<YT.VideoInfo | undefined> {
  if (!signedInYoutube?.session.logged_in) return undefined;
  const resolved = await signedInYoutube.getPlayableInfo(target, {
    clients: PLAYBACK_CLIENTS_SIGNED_IN,
    skip_auth: false,
    player_only: true,
    accept: hasPlaybackTracking,
    accept_fallback: null,
  });
  return resolved.info;
}

/**
 * Derives from the app settings which path is taken.
 *
 * Legacy keys (plan phase 2.5): `localHlsEnabled` used to stand for a local
 * server that was never built and now carries the app's own generator.
 * `hlsEnabled: false` remains the emergency exit to the progressive path.
 */
export function playbackModeFromSettings(
  settings: Parameters<typeof parsePlayerResolution>[0],
): PlaybackMode {
  const type = parsePlayerResolution(settings).key;
  if (type === "sabr") return "sabr";
  if (type === "http") return "progressive";
  return type === "hlsLocal" || type === "hlsLocalAv1"
    ? "generated"
    : "youtube-hls";
}
