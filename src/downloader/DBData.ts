import * as Asset from "expo-asset";
import {Duration} from "luxon";
import {useEffect, useMemo, useState} from "react";

import {
  getAllPlaylists,
  getPlaylist,
  getPlaylistVideos,
  usePlaylists,
  useVideos as useVideosDB,
  useDownloadedVideos as useDownloadedVideosDB,
  useDownloadedVideoRows,
  findVideo,
  deleteVideo as deleteVideoDB,
  deleteVideoLocalFileReferences,
  checkIfVideoIsInPlaylist,
  getDownloadedVideos as getDownloadedVideosDB,
} from "@/downloader/DownloadDatabaseOperations";
import {Playlist, Video} from "@/downloader/schema";
import {
  ElementData,
  Thumbnail,
  VideoData,
  YTMusicPlaylist,
  YTPlaylistPanel,
  YTPlaylistPanelItem,
  YTTrackInfo,
} from "@/extraction/Types";
import {
  deleteVideoFilesIfExists,
  getAbsolutePlaylistURL,
  getAbsoluteVideoURL,
  isUsableDownloadedVideo,
} from "@/hooks/downloader/useDownloadProcessor";

const defaultImageUri = Asset.Asset.fromModule(
  require("../../assets/images/ios_icon.png"),
);

export const defaultThumbnail: Thumbnail = {
  url: defaultImageUri.uri,
  // @ts-ignore Ignore not available
  height: defaultImageUri.height,
  // @ts-ignore Ignore not available
  width: defaultImageUri.width,
};

export async function getTrackInfoForVideo(id: string) {
  const video = await findVideo(id);
  if (!video) {
    return video;
  }

  if (video.fileUrl && !isUsableDownloadedVideo(video.fileUrl)) {
    const remoteCoverUrl = video.coverUrl?.startsWith("http")
      ? video.coverUrl
      : undefined;
    deleteVideoFilesIfExists(id);
    await deleteVideoLocalFileReferences(id, remoteCoverUrl);
    return mapVideoToTrackInfo({
      ...video,
      fileUrl: null,
      coverUrl: remoteCoverUrl ?? null,
    });
  }

  return mapVideoToTrackInfo(video);
}

export function useVideos() {
  const videos = useVideosDB();
  return videos.map(video => mapVideoToElementData(video));
}

export function useDownloadedVideos() {
  const videos = useDownloadedVideosDB();
  return videos.map(video => mapVideoToElementData(video));
}

export interface DownloadLibrary {
  videos: VideoData[];
  music: VideoData[];
  /** Bytes of the video downloads; music rows do not record their size. */
  videoBytes: number;
}

/** Downloads for the download tab, newest first, split by kind. */
export function useDownloadLibrary(): DownloadLibrary {
  const rows = useDownloadedVideoRows();
  return useMemo(() => {
    const videos = rows.filter(row => row.kind === "video");
    return {
      videos: videos.map(row => mapVideoToElementData(row)),
      music: rows
        .filter(row => row.kind !== "video")
        .map(row => mapVideoToElementData(row)),
      videoBytes: videos.reduce((sum, row) => sum + (row.sizeBytes ?? 0), 0),
    };
  }, [rows]);
}

/** Removes every video download; music downloads stay. */
export async function deleteAllVideoDownloads() {
  const rows = await getDownloadedVideosDB();
  for (const row of rows.filter(candidate => candidate.kind === "video")) {
    await deleteVideo(row.id);
  }
}

export async function deleteVideo(id: string, deleteVideoRecursive = false) {
  // TODO: Create option to only delete Video file version
  const inPlaylist = await checkIfVideoIsInPlaylist(id);

  await deleteVideoFilesIfExists(id);
  if (deleteVideoRecursive || !inPlaylist) {
    await deleteVideoDB(id);
  } else {
    await deleteVideoLocalFileReferences(id);
  }
}

// Playlists

export function usePlaylistsAsElementData() {
  const playlists = usePlaylists();
  return useMemo(() => playlists.map(mapPlaylistToElementData), [playlists]);
}

export async function getAllPlaylistsAsElementData() {
  const playlists = await getAllPlaylists();
  return playlists.map(mapPlaylistToElementData);
}

export function isLocalPlaylist(id: string) {
  return id.startsWith("LC-");
}

export async function getUpNextForVideoWithPlaylist(
  videoId: string,
  playlistId: string,
) {
  const playlist = await getPlaylistVideos(playlistId);

  const items = playlist.map(video => {
    const v = mapVideoToYTPlaylistPanelItem(video, playlistId);
    return v;
  });

  return {
    originalData: {} as any,
    items,
    localPlaylist: true,
  } as YTPlaylistPanel;
}

export async function getPlaylistAsYTPlaylist(id: string) {
  const playlist = await getPlaylist(id);
  const localData = await getPlaylistVideos(id);

  const playlistImage = playlist.coverUrl
    ? getAbsolutePlaylistURL(playlist.coverUrl)
    : localData?.find(item => item.coverUrl)?.coverUrl;

  return {
    originalData: {type: "Local"} as any,
    title: playlist?.name ?? "Unknown Playlist",
    description: playlist.description ?? undefined,
    editable: true,
    items: localData?.map(item => mapVideoToElementData(item, id)) ?? [],
    loadMore: async () => {},
    thumbnailImage: playlistImage ? {url: playlistImage} : ({} as any),
    saved: {
      saveID: id,
      status: true, // Local playlist is always saved on this point
    },
  };
}

export function usePlaylistAsYTPlaylist(
  id: string,
  onFetchPlaylist: (playlist: Playlist) => void,
): YTMusicPlaylist | null {
  // const playlist = usePlaylist(id);
  // const localData = usePlaylistVideos(id);
  const [playlist, setPlaylist] = useState<Playlist>();
  const [localData, setPlaylistVideos] = useState<Video[]>();

  useEffect(() => {
    getPlaylist(id).then(p => {
      setPlaylist(p);
      onFetchPlaylist(p);
    });
    getPlaylistVideos(id).then(setPlaylistVideos);
  }, []);

  const playlistImage = useMemo(() => {
    return (
      playlist?.coverUrl || localData?.find(item => item.coverUrl)?.coverUrl
    );
  }, [playlist, localData]);

  if (!playlist) {
    return null;
  }

  return {
    originalData: {type: "Local"} as any,
    title: playlist?.name ?? "Unknown Playlist",
    description: playlist.description ?? undefined,
    editable: true,
    items: localData?.map(item => mapVideoToElementData(item, id)) ?? [],
    loadMore: async () => {},
    thumbnailImage: playlistImage ? {url: playlistImage} : ({} as any),
    saved: {
      saveID: id,
      status: true, // Local playlist is always saved on this point
    },
  };
}

// Mappers

function mapPlaylistToElementData(localPlaylist: Playlist): ElementData {
  return {
    originalNode: {type: "Local"} as any,
    type: "playlist",
    id: localPlaylist.id,
    title: localPlaylist.name ?? "Unknown Playlist",
    // @ts-ignore TODO: fix
    thumbnailImage: localPlaylist.coverUrl
      ? {
          url: mapCoverURLToImageURL(localPlaylist.coverUrl, "playlist"),
        }
      : defaultThumbnail,
  };
}

function mapVideoToElementData(
  videoData: Video,
  playlistId?: string,
): VideoData {
  const durationSeconds = getStoredDurationSeconds(videoData);

  return {
    originalNode: {type: "Local"} as any,
    type: "video",
    id: videoData.id,
    title: videoData.name ?? "Unknown title",
    // @ts-ignore ID currently not known
    author: {name: videoData.author},
    duration: durationSeconds
      ? Duration.fromObject({seconds: durationSeconds}).toFormat("mm:ss")
      : undefined,
    durationSeconds,
    // @ts-ignore No height or width available
    thumbnailImage: videoData.coverUrl
      ? {
          url: mapCoverURLToImageURL(videoData.coverUrl),
        }
      : defaultThumbnail,
    localPlaylistId: playlistId,
    downloaded: !!videoData.fileUrl,
  };
}

function mapVideoToYTPlaylistPanelItem(
  videoData: Video,
  playlistId?: string,
): YTPlaylistPanelItem {
  const data = mapVideoToElementData(videoData, playlistId);

  return {
    ...data,
    selected: false,
  };
}

function mapVideoToTrackInfo(videoData: Video): YTTrackInfo {
  return {
    originalData: {type: "Local"} as any,
    id: videoData.id,
    title: videoData.name ?? "Unknown title",
    author: {
      // @ts-ignore TODO: Fix to allow no author?!
      id: videoData.author,
      // @ts-ignore TODO: Fix to allow no author?!
      name: videoData.author,
    },
    durationSeconds: getStoredDurationSeconds(videoData),
    localFileUrl: videoData.fileUrl
      ? getAbsoluteVideoURL(videoData.fileUrl)
      : undefined,
    localLoudnessDb: videoData.loudnessDb ?? undefined,
    // @ts-ignore Ignore issue with no height and width for cover available
    thumbnailImage: videoData.coverUrl
      ? {
          url: mapCoverURLToImageURL(videoData.coverUrl),
        }
      : defaultThumbnail,
  };
}

/** Downloaded files store milliseconds; remote-only records use seconds. */
function getStoredDurationSeconds(videoData: Video): number | undefined {
  if (!videoData.duration) {
    return undefined;
  }

  return videoData.fileUrl ? videoData.duration / 1000 : videoData.duration;
}

function mapCoverURLToImageURL(
  coverUrl: string,
  type: "video" | "playlist" = "video",
) {
  if (coverUrl.startsWith("http")) {
    return coverUrl;
  }
  return type === "playlist"
    ? getAbsolutePlaylistURL(coverUrl)
    : getAbsoluteVideoURL(coverUrl);
}
