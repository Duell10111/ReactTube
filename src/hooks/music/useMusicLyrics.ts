import {useCallback, useEffect, useState} from "react";

import {useYoutubeContext} from "@/context/YoutubeContext";
import Logger from "@/utils/Logger";
import type {Innertube} from "@/utils/Youtube";
import {
  type MusicLyrics,
  isLyricsUnavailableError,
  parseMusicLyrics,
} from "@/utils/music/Lyrics";
import {fetchTimedLyrics} from "@/utils/music/TimedLyricsClient";

const LOGGER = Logger.extend("MUSIC_LYRICS");

interface LyricsResult {
  videoId: string;
  source: unknown;
  attempt: number;
  lyrics?: MusicLyrics;
  /** True when YouTube Music has no lyrics for the track. */
  unavailable: boolean;
  loading: boolean;
  error?: unknown;
}

/**
 * Prefers the Android Music lyrics, which can carry per-line timing. Any
 * failure there falls back to the web client's plain lyrics, which also decide
 * whether the track has lyrics at all.
 */
async function loadLyrics(
  youtube: Innertube,
  videoId: string,
): Promise<MusicLyrics | undefined> {
  try {
    const {visitorData, hl, gl} = youtube.session.context.client;
    const timed = await fetchTimedLyrics(videoId, {visitorData, hl, gl});
    if (timed) {
      return timed;
    }
  } catch (error) {
    LOGGER.debug("Synced lyrics unavailable, using plain lyrics: ", error);
  }

  return parseMusicLyrics(await youtube.music.getLyrics(videoId));
}

export default function useMusicLyrics(videoId: string) {
  // Depend on the Innertube instance: its `music` getter returns a new client on
  // every access, which would re-run the effect on every render.
  const youtube = useYoutubeContext();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<LyricsResult>({
    videoId,
    source: youtube,
    attempt,
    unavailable: false,
    loading: Boolean(youtube && videoId),
  });

  useEffect(() => {
    let active = true;
    const base = {videoId, source: youtube, attempt};
    setResult({
      ...base,
      unavailable: false,
      loading: Boolean(youtube && videoId),
    });

    if (youtube && videoId) {
      loadLyrics(youtube, videoId)
        .then(lyrics => {
          if (active) {
            setResult({
              ...base,
              lyrics,
              unavailable: !lyrics,
              loading: false,
            });
          }
        })
        .catch(error => {
          if (!active) {
            return;
          }
          if (isLyricsUnavailableError(error, videoId)) {
            setResult({...base, unavailable: true, loading: false});
          } else {
            setResult({...base, unavailable: false, error, loading: false});
          }
        });
    }

    return () => {
      active = false;
    };
  }, [youtube, videoId, attempt]);

  const retry = useCallback(() => setAttempt(value => value + 1), []);

  // Hide the previous track's lyrics during the render before the effect runs.
  const isCurrent =
    result.videoId === videoId &&
    result.source === youtube &&
    result.attempt === attempt;

  return {
    lyrics: isCurrent ? result.lyrics : undefined,
    unavailable: isCurrent ? result.unavailable : false,
    loading: isCurrent ? result.loading : Boolean(youtube && videoId),
    error: isCurrent ? result.error : undefined,
    retry,
  };
}
