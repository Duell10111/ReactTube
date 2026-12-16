import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {
  getPlaylist,
  getPlaylistVideos,
  removeVideosIntoPlaylist,
} from "@/downloader/DownloadDatabaseOperations";
import {appendTracksToLocalPlaylist} from "@/downloader/PlaylistImportDatabase";
import {parseObservedArray} from "@/extraction/ArrayExtraction";
import {getMusicPlaylistDetails} from "@/hooks/music/useMusicPlaylistDetails";
import {notifyPlaylistChanged} from "@/hooks/playlist/playlistChangeEvents";
import useYTServerPlaylistManager from "@/hooks/playlist/useYTServerPlaylistManager";
import {
  chunk,
  YOUTUBE_CHUNK_SIZE,
  type LocalPlaylistTrack,
  type YouTubePlaylistWriter,
} from "@/musicImport/saveImportedPlaylist";
import type {ImportTargetKind} from "@/musicImport/types";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("MUSIC_IMPORT");

type ServerManager = ReturnType<typeof useYTServerPlaylistManager>;
type YoutubeTV = ReturnType<typeof useYoutubeTVContext>;
type Youtube = ReturnType<typeof useYoutubeContext>;

/** Pages read at most while collecting a YouTube playlist (100 per page). */
const MAX_PLAYLIST_PAGES = 60;

/** The playlist target is gone or cannot be read with this session. */
export class ImportTargetMissingError extends Error {
  constructor(playlistId: string, cause?: unknown) {
    super(`Playlist ${playlistId} is not available`);
    this.name = "ImportTargetMissingError";
    this.cause = cause;
  }
}

/**
 * Finds the id of a playlist that was just created when the create response
 * did not contain it: the newest library playlist with that name.
 */
async function findCreatedPlaylistId(youtubeTV: YoutubeTV, name: string) {
  const feed = await youtubeTV?.tv.getPlaylists();
  if (!feed?.contents) {
    return undefined;
  }
  const match = parseObservedArray(feed.contents).find(
    item => item.type === "playlist" && item.title === name,
  );
  return match?.id.replace(/^VL/, "");
}

export function createYouTubeWriter(
  server: ServerManager,
  youtubeTV: YoutubeTV,
): YouTubePlaylistWriter {
  return {
    create: async (name, videoIds) => {
      const id =
        (await server.createPlaylist(name, videoIds)) ??
        (await findCreatedPlaylistId(youtubeTV, name));
      if (!id) {
        throw new Error("The created playlist could not be found");
      }
      return id;
    },
    add: (playlistId, videoIds) =>
      server.saveVideoToPlaylist(videoIds, playlistId),
  };
}

/** Video ids currently in the target playlist, in order. */
export async function loadTargetVideoIds(
  kind: ImportTargetKind,
  playlistId: string,
  youtube: Youtube,
  youtubeTV: YoutubeTV,
): Promise<string[]> {
  if (kind === "local") {
    if (!(await getPlaylist(playlistId))) {
      throw new ImportTargetMissingError(playlistId);
    }
    return (await getPlaylistVideos(playlistId)).map(video => video.id);
  }

  let playlist;
  try {
    playlist = await getMusicPlaylistDetails(playlistId, youtube, youtubeTV);
  } catch (error) {
    throw new ImportTargetMissingError(playlistId, error);
  }
  for (let page = 0; page < MAX_PLAYLIST_PAGES; page++) {
    const before = playlist.items.length;
    try {
      await playlist.loadMore();
    } catch (error) {
      // youtubei.js throws when there is no further page.
      LOGGER.debug("No further playlist page: ", error);
      break;
    }
    if (playlist.items.length === before) {
      break;
    }
  }
  return playlist.items
    .filter(item => item.type === "video")
    .map(item => item.id);
}

export async function removeFromTarget(
  kind: ImportTargetKind,
  playlistId: string,
  videoIds: string[],
  server: ServerManager,
) {
  if (videoIds.length === 0) {
    return;
  }
  if (kind === "local") {
    await removeVideosIntoPlaylist(playlistId, videoIds);
    notifyPlaylistChanged(playlistId);
    return;
  }
  for (const part of chunk(videoIds, YOUTUBE_CHUNK_SIZE)) {
    await server.removeVideoFromPlaylist(part, playlistId);
  }
}

export async function appendToTarget(
  kind: ImportTargetKind,
  playlistId: string,
  tracks: LocalPlaylistTrack[],
  server: ServerManager,
) {
  if (tracks.length === 0) {
    return;
  }
  if (kind === "local") {
    await appendTracksToLocalPlaylist(playlistId, tracks);
    notifyPlaylistChanged(playlistId);
    return;
  }
  for (const part of chunk(tracks, YOUTUBE_CHUNK_SIZE)) {
    await server.saveVideoToPlaylist(
      part.map(track => track.videoId),
      playlistId,
    );
  }
}
