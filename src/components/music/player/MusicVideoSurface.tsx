import React, {useEffect, useRef, useState} from "react";
import {ActivityIndicator, AppState, StyleSheet, View} from "react-native";

import VideoPlayerNative from "@/components/video/VideoPlayerNative";
import VideoPlayerVLC from "@/components/video/VideoPlayerVLC";
import type {VideoComponentRefType} from "@/components/video/videoPlayer/VideoPlayer";
import {useAppData} from "@/context/AppDataContext";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import type {YTTrackInfo} from "@/extraction/Types";
import useVideoDetails from "@/hooks/useVideoDetails";
import {useTranslation} from "@/localization";
import {useAppTheme} from "@/ui/theme";
import {clampPlaybackPosition} from "@/utils/music/MusicVideoMode";

interface Props {
  track: YTTrackInfo;
  /** The track's own id for a music video, the found video for a song. */
  videoId: string;
  videoDurationSeconds?: number;
}

/**
 * The music video of the current track in place of the cover.
 *
 * Only shown while the app is in the foreground: in the background the video
 * would stop, so the surface unmounts and hands playback back to the song,
 * which keeps running with lock screen controls. Coming back claims it again.
 */
export function MusicVideoSurface(props: Props) {
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background",
  );

  useEffect(() => {
    const listener = AppState.addEventListener("change", state =>
      // "inactive" (control center, app switcher) keeps the video running.
      setForeground(state !== "background"),
    );
    return () => listener.remove();
  }, []);

  return (
    <View style={styles.frame}>
      {foreground ? <MusicVideoPlayback {...props} /> : null}
    </View>
  );
}

function MusicVideoPlayback({track, videoId, videoDurationSeconds}: Props) {
  const {videoBridge} = useMusikPlayerContext();
  const {appSettings} = useAppData();
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const {
    getAudioPosition,
    claim,
    release,
    paused,
    onProgress,
    onStatus,
    onEnd,
    onUnavailable,
  } = videoBridge;

  // The video continues at the song's second: exact for a music video, which
  // is the same id, and close for a song's separately found video.
  const [startSeconds] = useState(() =>
    clampPlaybackPosition(getAudioPosition(track.id), videoDurationSeconds),
  );
  const position = useRef(startSeconds);
  const playerRef = useRef<VideoComponentRefType>(null);

  const {
    YTVideoInfo,
    videoUrl,
    loading,
    error,
    playbackSource,
    startTime,
    reportPlaybackFailure,
    onPlaybackActive,
    onPlaybackAdvanced,
    playbackAttemptKey,
    reportProgress,
  } = useVideoDetails(videoId, undefined, startSeconds);

  useEffect(() => {
    const claimed = claim(track.id, {
      seek: seconds => playerRef.current?.seek(seconds),
    });
    return () => {
      if (claimed) {
        release(track.id, position.current);
      }
    };
  }, [claim, release, track.id]);

  const failed = Boolean(error) || (!!YTVideoInfo && !videoUrl && !loading);
  useEffect(() => {
    if (failed) {
      onUnavailable(error ?? "No playable video source");
    }
  }, [error, failed, onUnavailable]);

  if (!videoUrl) {
    return (
      <ActivityIndicator
        accessibilityLabel={t("music.video.loading")}
        color={theme.colors.textSecondary}
        style={StyleSheet.absoluteFill}
      />
    );
  }

  // The same backend choice as the video screen: VLC when enabled.
  const VideoComponent = appSettings.vlcEnabled
    ? VideoPlayerVLC
    : VideoPlayerNative;

  return (
    <VideoComponent
      ref={playerRef}
      paused={paused}
      props={{
        url: videoUrl,
        audioUrl: playbackSource?.audioUri,
        startPosition: startTime ? startTime * 1000 : undefined,
        videoInfo: YTVideoInfo,
        onPlaybackFailure: reportPlaybackFailure,
        onPlaybackActive,
        onPlaybackAdvanced,
        playbackAttemptKey,
        ignoreSilentSwitch: "ignore",
      }}
      onLoad={() => onStatus(paused ? "paused" : "playing")}
      onBuffer={buffering =>
        onStatus(buffering ? "buffering" : paused ? "paused" : "playing")
      }
      onProgress={data => {
        position.current = data.currentTime;
        reportProgress(data.currentTime);
        onProgress(data.currentTime, data.seekableDuration);
      }}
      onEnd={onEnd}
      onError={() => {
        // The playback watchdog steps down the source ladder on errors.
      }}
      onSeek={() => {}}
      onAudioTracks={() => {}}
    />
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    height: "100%",
    backgroundColor: "#000",
  },
});
