import {
  parseSpotifyEmbed,
  SpotifyEmbedError,
  spotifyEmbedUrl,
} from "./sources/spotifyEmbed";
import type {ImportedPlaylist} from "./types";

/**
 * Loads a public Spotify playlist through its embed page. Unofficial: the
 * page may change or disappear at any time, which surfaces as a
 * `SpotifyEmbedError` so the UI can point to CSV and text instead.
 */
export async function fetchSpotifyPlaylist(
  playlistId: string,
  signal?: AbortSignal,
): Promise<ImportedPlaylist> {
  const response = await fetch(spotifyEmbedUrl(playlistId), {
    signal,
    headers: {
      // The embed page is server-rendered for browsers; a generic mobile
      // browser identification gets the same markup as tested.
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Accept-Language": "en",
    },
  });
  if (response.status === 404) {
    throw new SpotifyEmbedError("notFound", "The playlist does not exist");
  }
  if (!response.ok) {
    throw new SpotifyEmbedError(
      "unavailable",
      `The embed page answered with status ${response.status}`,
    );
  }
  return parseSpotifyEmbed(await response.text(), playlistId);
}
