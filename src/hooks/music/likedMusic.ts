import type {ElementData, Thumbnail} from "@/extraction/Types";

/** YouTube Music's auto playlist of the tracks the account liked. */
export const LIKED_MUSIC_PLAYLIST_ID = "LM";

/** Auto playlists that only exist for the signed-in account. */
const ACCOUNT_ONLY_PLAYLIST_IDS = new Set([
  LIKED_MUSIC_PLAYLIST_ID,
  "LL",
  "WL",
]);

/** Whether only a signed-in session can read the playlist; accepts "VL" ids. */
export function isAccountOnlyPlaylist(playlistId: string) {
  const id = playlistId.startsWith("VL") ? playlistId.slice(2) : playlistId;
  return ACCOUNT_ONLY_PLAYLIST_IDS.has(id);
}

/**
 * Library entry for Liked music.
 *
 * The TV playlist feed the library is read from does not list it, although
 * YouTube Music shows it first in every signed-in library.
 */
export function createLikedMusicEntry(
  title: string,
  thumbnailImage: Thumbnail,
): ElementData {
  return {
    // Marks the entry as app-made, like local playlists use "Local".
    originalNode: {type: "LikedMusic"} as ElementData["originalNode"],
    type: "playlist",
    id: LIKED_MUSIC_PLAYLIST_ID,
    title,
    thumbnailImage,
    music: true,
  };
}

/** Puts Liked music first unless a source already lists it. */
export function withLikedMusic<T extends {id: string}>(
  playlists: readonly T[],
  likedMusic: T,
): T[] {
  if (playlists.some(playlist => playlist.id === LIKED_MUSIC_PLAYLIST_ID)) {
    return [...playlists];
  }
  return [likedMusic, ...playlists];
}
