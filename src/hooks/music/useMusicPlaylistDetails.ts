import {useCallback, useEffect, useState} from "react";

import Logger from "../../utils/Logger";

import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {getPlaylistAsYTPlaylist, isLocalPlaylist} from "@/downloader/DBData";
import {ElementData, YTPlaylist} from "@/extraction/Types";
import {
  getElementDataFromYTMusicPlaylist,
  getElementDataFromYTTVPlaylist,
} from "@/extraction/YTElements";
import {isAccountOnlyPlaylist} from "@/hooks/music/likedMusic";
import usePlaylistManager from "@/hooks/playlist/usePlaylistManager";

const LOGGER = Logger.extend("PLAYLIST");

export default function usePlaylistDetails(playlistId: string) {
  const youtube = useYoutubeContext();
  const youtubeTV = useYoutubeTVContext();
  const [playlist, setPlaylist] = useState<MusicPlaylistDetails>();
  // Kept apart from the playlist object: it is a class instance that grows
  // and changes in place, which React would not see as a change.
  const [items, setItems] = useState<ElementData[]>([]);
  const [liked, setLiked] = useState<boolean>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();

  const {
    removeVideoFromPlaylist,
    addPlaylistToLibrary,
    removePlaylistFromLibrary,
  } = usePlaylistManager();

  const reload = useCallback(() => {
    setLoading(true);
    setError(undefined);
    if (!youtube && !isLocalPlaylist(playlistId)) {
      return;
    }

    getMusicPlaylistDetails(playlistId, youtube, youtubeTV)
      .then(parsedPlaylist => {
        setPlaylist(parsedPlaylist);
        setItems([...parsedPlaylist.items]);
        setLiked(parsedPlaylist.saved?.status);
      })
      .catch(loadError => {
        setError(loadError);
        LOGGER.warn(loadError);
      })
      .finally(() => setLoading(false));
  }, [playlistId, youtube, youtubeTV]);

  useEffect(() => {
    reload();
  }, [reload]);

  const fetchMore = useCallback(async () => {
    if (playlist) {
      await playlist.loadMore();
      setItems([...playlist.items]);
    } else {
      LOGGER.warn("No Playlist available for fetchMore!");
    }
  }, [playlist]);

  const togglePlaylistLike = async () => {
    console.log("Liked: ", liked);
    if (liked) {
      await removePlaylistFromLibrary(playlist?.saved?.saveID ?? playlistId);
    } else {
      await addPlaylistToLibrary(playlist?.saved?.saveID ?? playlistId);
    }
    setLiked(!liked);
  };

  const deleteItemFromPlaylist = async (item: ElementData) => {
    try {
      await removeVideoFromPlaylist([item.id], playlistId);
    } catch (removeError) {
      LOGGER.warn(removeError);
      return;
    }
    if (playlist) {
      // The next page continues the same playlist object, so it has to lose
      // the track as well.
      playlist.items = playlist.items.filter(entry => entry !== item);
    }
    setItems(current => current.filter(entry => entry !== item));
  };

  return {
    playlist,
    items,
    fetchMore,
    liked,
    togglePlaylistLike,
    deleteItemFromPlaylist,
    loading,
    error,
    reload,
  };
}

/** Music playlist page; a playlist read through the TV client has no subtitle. */
export type MusicPlaylistDetails = YTPlaylist & {subtitle?: string};

/**
 * Loads a playlist for the music screens.
 *
 * Only the TV session is signed in. The classic session reports the account's
 * private playlists as nonexistent, so those are read through the TV client
 * when one is given.
 */
export async function getMusicPlaylistDetails(
  playlistId: string,
  youtube: ReturnType<typeof useYoutubeContext>,
  youtubeTV?: ReturnType<typeof useYoutubeTVContext>,
): Promise<MusicPlaylistDetails> {
  if (isLocalPlaylist(playlistId)) {
    return getPlaylistAsYTPlaylist(playlistId);
  }
  // Account playlists such as Liked music come back from the signed-out
  // classic session as an empty page with a header, which the fallback below
  // cannot tell from a real empty playlist.
  if (isAccountOnlyPlaylist(playlistId) && youtubeTV?.session.logged_in) {
    const playlist = await youtubeTV.tv.getPlaylist(playlistId);
    return getElementDataFromYTTVPlaylist(playlist);
  }
  if (!youtube) {
    throw new Error("Innertube object is undefined!");
  }
  try {
    const playlist = await youtube.music.getPlaylist(playlistId);
    // A playlist the session may not see can also come back as a page
    // without header instead of an error.
    if (playlist.header || !youtubeTV?.session.logged_in) {
      return getElementDataFromYTMusicPlaylist(playlist);
    }
    throw new Error(`Playlist ${playlistId} returned without header`);
  } catch (classicError) {
    if (!youtubeTV?.session.logged_in) {
      throw classicError;
    }
    LOGGER.debug(
      `Playlist ${playlistId} not available to the classic session, trying the TV session`,
    );
    const playlist = await youtubeTV.tv.getPlaylist(playlistId);
    return getElementDataFromYTTVPlaylist(playlist);
  }
}
