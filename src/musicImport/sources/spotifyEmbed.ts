import type {ImportedPlaylist, ImportedTrack} from "../types.ts";

/**
 * The public embed page lists at most this many tracks; a longer playlist is
 * cut off without any marker (checked on 10.12.2026).
 */
export const SPOTIFY_EMBED_TRACK_LIMIT = 100;

export type SpotifyEmbedErrorCode = "notFound" | "unavailable" | "format";

export class SpotifyEmbedError extends Error {
  readonly code: SpotifyEmbedErrorCode;

  constructor(code: SpotifyEmbedErrorCode, message: string) {
    super(message);
    this.name = "SpotifyEmbedError";
    this.code = code;
  }
}

export function spotifyEmbedUrl(playlistId: string) {
  return `https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}`;
}

interface EmbedTrack {
  uri?: unknown;
  title?: unknown;
  subtitle?: unknown;
  duration?: unknown;
  isExplicit?: unknown;
  entityType?: unknown;
}

function readNextData(html: string): any {
  const match = html.match(
    /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!match) {
    throw new SpotifyEmbedError("format", "The embed page has no data block");
  }
  try {
    return JSON.parse(match[1]);
  } catch {
    throw new SpotifyEmbedError("format", "The embed data is no valid JSON");
  }
}

/** "Artist A,\u00a0Artist B" → ["Artist A", "Artist B"]. */
export function splitSpotifyArtists(subtitle: string) {
  return subtitle
    .split(",")
    .map(artist => artist.replace(/\u00a0/g, " ").trim())
    .filter(Boolean);
}

function toTrack(item: EmbedTrack): ImportedTrack | undefined {
  if (typeof item.title !== "string" || !item.title.trim()) {
    return undefined;
  }
  // Podcast episodes can be part of a playlist; they have no music match.
  if (item.entityType !== undefined && item.entityType !== "track") {
    return undefined;
  }
  return {
    title: item.title.trim(),
    artists:
      typeof item.subtitle === "string"
        ? splitSpotifyArtists(item.subtitle)
        : [],
    durationMs:
      typeof item.duration === "number" && item.duration > 0
        ? item.duration
        : undefined,
    explicit:
      typeof item.isExplicit === "boolean" ? item.isExplicit : undefined,
    sourceUri: typeof item.uri === "string" ? item.uri : undefined,
  };
}

/**
 * Reads the playlist from the HTML of `open.spotify.com/embed/playlist/{id}`.
 * Fetching happens elsewhere so this stays testable without network.
 */
export function parseSpotifyEmbed(
  html: string,
  playlistId: string,
): ImportedPlaylist {
  const data = readNextData(html);
  const pageProps = data?.props?.pageProps;
  if (pageProps?.status === 404) {
    throw new SpotifyEmbedError("notFound", "The playlist does not exist");
  }
  const entity = pageProps?.state?.data?.entity;
  if (!entity) {
    // Private playlists and regional blocks render without an entity.
    throw new SpotifyEmbedError(
      pageProps?.state ? "unavailable" : "format",
      "The embed page holds no playlist",
    );
  }
  if (!Array.isArray(entity.trackList)) {
    throw new SpotifyEmbedError("format", "The playlist has no track list");
  }
  const rawCount = entity.trackList.length;
  const tracks = (entity.trackList as EmbedTrack[])
    .map(toTrack)
    .filter((track): track is ImportedTrack => !!track);
  const name =
    (typeof entity.name === "string" && entity.name.trim()) ||
    (typeof entity.title === "string" && entity.title.trim()) ||
    "Spotify";

  return {
    name,
    source: "spotify",
    sourceRef: playlistId,
    tracks,
    truncated: rawCount >= SPOTIFY_EMBED_TRACK_LIMIT,
  };
}
