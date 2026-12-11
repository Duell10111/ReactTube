/** What a pasted link or text refers to. */
export type SourceInput =
  | {kind: "spotify"; playlistId: string}
  | {kind: "amazon"; playlistId: string}
  | {kind: "text"; text: string};

const SPOTIFY_URI = /^spotify:(?:user:[^:\s]+:)?playlist:([A-Za-z0-9]{10,})$/;
// open.spotify.com/playlist/{id}, optionally behind a locale prefix such as
// /intl-de/ or as /embed/playlist/{id}.
const SPOTIFY_URL =
  /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(?:user\/[^/]+\/)?playlist\/([A-Za-z0-9]{10,})/i;
const AMAZON_URL =
  /^https?:\/\/music\.amazon\.[a-z.]+\/(?:user-playlists|playlists)\/([A-Za-z0-9_-]+)/i;

/**
 * Recognises a Spotify or Amazon Music playlist link. Anything else is treated
 * as text (a track list or CSV content).
 */
export function parseSourceInput(input: string): SourceInput {
  const trimmed = input.trim();
  // A share message may contain text around the link.
  const candidate =
    trimmed.match(/(?:https?:\/\/\S+|spotify:\S+)/)?.[0] ?? trimmed;
  const isSingleLink = trimmed.split(/\s+/).length <= 8;

  if (isSingleLink) {
    const spotify =
      candidate.match(SPOTIFY_URI)?.[1] ?? candidate.match(SPOTIFY_URL)?.[1];
    if (spotify) {
      return {kind: "spotify", playlistId: spotify};
    }
    const amazon = candidate.match(AMAZON_URL)?.[1];
    if (amazon) {
      return {kind: "amazon", playlistId: amazon};
    }
  }
  return {kind: "text", text: input};
}

/** True when the text looks like a supported playlist link. */
export function looksLikePlaylistLink(input: string) {
  return parseSourceInput(input).kind !== "text";
}
