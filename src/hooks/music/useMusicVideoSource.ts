import {useEffect, useState} from "react";

import {useYoutubeContext} from "@/context/YoutubeContext";
import type {YTTrackInfo} from "@/extraction/Types";
import Logger from "@/utils/Logger";
import {hasMusicVideo} from "@/utils/music/MusicVideoMode";
import {findMusicVideo} from "@/utils/music/MusicVideoSearch";

const LOGGER = Logger.extend("MUSIC_VIDEO");

export interface MusicVideoSource {
  /** Video id to show, absent while unknown or when there is no video. */
  videoId?: string;
  /** Length of that video, used to keep a start position inside it. */
  durationSeconds?: number;
  /** True while a song's video is still being searched. */
  searching: boolean;
}

interface Found {
  trackId: string;
  videoId?: string;
  durationSeconds?: number;
}

/**
 * The video for the Video mode of the music player. A music video plays
 * itself; for a song, the official video is searched (see MusicVideoMatch).
 */
export default function useMusicVideoSource(
  track: YTTrackInfo | undefined,
): MusicVideoSource {
  // The Innertube instance is stable, unlike its `music` getter.
  const youtube = useYoutubeContext();
  const ownVideo = hasMusicVideo(track?.musicVideoType);
  const trackId = track?.id;
  const title = track?.title;
  const artist = track?.author?.name;
  const durationSeconds = track?.durationSeconds;
  const [found, setFound] = useState<Found>();

  useEffect(() => {
    if (!youtube || !trackId || !title || ownVideo) {
      return;
    }
    let active = true;
    findMusicVideo(youtube, {id: trackId, title, artist, durationSeconds})
      .then(match => {
        LOGGER.debug(
          `Video for ${trackId}: ${match ? `${match.id} "${match.title}"` : "none"}`,
        );
        if (active) {
          setFound({
            trackId,
            videoId: match?.id,
            durationSeconds: match?.durationSeconds,
          });
        }
      })
      .catch(error => {
        LOGGER.debug(`Video search failed for ${trackId}: `, error);
        if (active) {
          setFound({trackId});
        }
      });
    return () => {
      active = false;
    };
  }, [artist, durationSeconds, ownVideo, title, trackId, youtube]);

  if (!track) {
    return {searching: false};
  }
  if (ownVideo) {
    return {
      videoId: track.id,
      durationSeconds: track.durationSeconds,
      searching: false,
    };
  }
  if (found?.trackId !== track.id) {
    return {searching: Boolean(youtube)};
  }
  return {
    videoId: found.videoId,
    durationSeconds: found.durationSeconds,
    searching: false,
  };
}
