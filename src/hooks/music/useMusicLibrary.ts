import {useCallback, useEffect, useMemo, useRef} from "react";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import {defaultThumbnail, isLocalPlaylist} from "@/downloader/DBData";
import {createLikedMusicEntry, withLikedMusic} from "@/hooks/music/likedMusic";
import {addPlaylistChangeListener} from "@/hooks/playlist/playlistChangeEvents";
import {appendUniqueById} from "@/hooks/playlist/playlistMerge";
import usePlaylistManager from "@/hooks/playlist/usePlaylistManager";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("MUSIC_LIBRARY");

/**
 * Playlists shown in the music library.
 *
 * Signed in, these are the account's playlists. They are read through the
 * **TV client**: the OAuth2 device flow only signs in that session, so the
 * classic session (and with it the YouTube Music library endpoint) stays
 * signed out and would return nothing. Local playlists are always included.
 */
export default function useMusicLibrary() {
  const youtube = useYoutubeTVContext();
  const {loginData, loginSuccess} = useAccountContext();
  const {playlists, fetchPlaylists, fetchMorePlaylists} = usePlaylistManager();
  const {t} = useTranslation();
  const signedIn = loginData.accounts.length > 0;

  // `session.logged_in` is a plain property and does not re-render, so the
  // account state drives the refetch: the library may first be requested
  // before the stored account was signed in and then holds no account
  // playlists.
  useEffect(() => {
    fetchPlaylists().catch(reason =>
      LOGGER.warn("Fetching library playlists failed: ", reason),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youtube, signedIn, loginSuccess]);

  // A playlist the library does not list yet was just created (e.g. by the
  // playlist import); account playlists are not pushed, so load them again.
  // Local playlists arrive through their live query anyway.
  const knownIds = useRef(new Set<string>());
  knownIds.current = new Set(
    (playlists ?? []).map(playlist => playlist.id.replace(/^VL/, "")),
  );
  const fetchPlaylistsRef = useRef(fetchPlaylists);
  fetchPlaylistsRef.current = fetchPlaylists;
  useEffect(
    () =>
      addPlaylistChangeListener(playlistId => {
        const id = playlistId.replace(/^VL/, "");
        if (signedIn && !isLocalPlaylist(id) && !knownIds.current.has(id)) {
          fetchPlaylistsRef
            .current()
            .catch(reason =>
              LOGGER.warn("Refreshing library playlists failed: ", reason),
            );
        }
      }),
    [signedIn],
  );

  // `playlists` contains the local playlists (backed by a live database query,
  // so playlists created after mount stay visible to consumers such as the
  // Watch sync) followed by the account playlists when signed in. A playlist
  // exposed by more than one source is listed once. Signed in, Liked music
  // leads the list as in YouTube Music.
  const data = useMemo(() => {
    const unique = appendUniqueById([], playlists ?? []);
    return signedIn
      ? withLikedMusic(
          unique,
          createLikedMusicEntry(
            t("music.library.likedMusic"),
            defaultThumbnail,
          ),
        )
      : unique;
  }, [playlists, signedIn, t]);

  const fetchContinuation = useCallback(() => {
    // Local playlists arrive in full; only the account playlists are paged.
    // The server manager guards against overlapping pages and logs failures.
    if (signedIn) {
      fetchMorePlaylists();
    }
  }, [fetchMorePlaylists, signedIn]);

  return {
    data,
    fetchContinuation,
  };
}
