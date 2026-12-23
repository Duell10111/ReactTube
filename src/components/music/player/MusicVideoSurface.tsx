import {MaterialIcons} from "@expo/vector-icons";
import React, {useEffect, useRef, useState} from "react";
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  View,
} from "react-native";

import VideoPlayerNative from "@/components/video/VideoPlayerNative";
import VideoPlayerVLC from "@/components/video/VideoPlayerVLC";
import type {VideoComponentRefType} from "@/components/video/videoPlayer/VideoPlayer";
import {useAppData} from "@/context/AppDataContext";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import type {YTTrackInfo} from "@/extraction/Types";
import {
  AirPlaySession,
  useAirPlaySession,
  useExternalPlaybackGuard,
} from "@/hooks/airplay/useExternalPlayback";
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
 * While the video plays on an AirPlay device it stays, as the Apple TV keeps
 * playing with the app in the background.
 */
export function MusicVideoSurface(props: Props) {
  const airPlaySession = useAirPlaySession();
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
      {foreground || airPlaySession.externalActive ? (
        <MusicVideoPlayback {...props} airPlaySession={airPlaySession} />
      ) : null}
    </View>
  );
}

function MusicVideoPlayback({
  track,
  videoId,
  videoDurationSeconds,
  airPlaySession,
}: Props & {airPlaySession: AirPlaySession}) {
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
  } = useVideoDetails(videoId, undefined, startSeconds, {
    preferAirPlaySources: airPlaySession.requested,
  });

  // A download always plays in the native player; VLC cannot open it.
  const vlcPlayer =
    !!appSettings.vlcEnabled && playbackSource?.kind !== "offline";
  // Without a source the Apple TV can load, the video stays on the phone and
  // only the sound goes to the AirPlay device; no hint needed here.
  const airPlayVideo = airPlaySession.route.supported && !vlcPlayer;
  const airPlay = useExternalPlaybackGuard(airPlaySession, {
    videoId,
    source: playbackSource,
    paused,
  });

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
  const VideoComponent = vlcPlayer ? VideoPlayerVLC : VideoPlayerNative;

  return (
    <>
      <VideoComponent
        ref={playerRef}
        paused={paused}
        props={{
          url: videoUrl,
          audioUrl: playbackSource?.audioUri,
          startPosition: startTime ? startTime * 1000 : undefined,
          videoInfo: YTVideoInfo,
          onPlaybackFailure: (reason: string) => {
            airPlay.reportError();
            reportPlaybackFailure(reason);
          },
          onPlaybackActive,
          onPlaybackAdvanced,
          playbackAttemptKey,
          ignoreSilentSwitch: "ignore",
          ...(airPlayVideo
            ? {
                allowsExternalPlayback: airPlay.allowsExternalPlayback,
                onExternalPlaybackChange:
                  airPlaySession.onExternalPlaybackChange,
              }
            : {}),
        }}
        onLoad={() => onStatus(paused ? "paused" : "playing")}
        onBuffer={buffering =>
          onStatus(buffering ? "buffering" : paused ? "paused" : "playing")
        }
        onProgress={data => {
          position.current = data.currentTime;
          reportProgress(data.currentTime);
          airPlay.reportProgress(data.currentTime);
          onProgress(data.currentTime, data.seekableDuration);
        }}
        onEnd={onEnd}
        onError={() => {
          // The playback watchdog steps down the source ladder on errors.
        }}
        onSeek={() => {}}
        onAudioTracks={() => {}}
      />
      {airPlayVideo && airPlaySession.externalActive ? (
        <View pointerEvents={"none"} style={styles.externalPlayback}>
          <MaterialIcons color={"#FFFFFF"} name={"airplay"} size={40} />
          <Text numberOfLines={2} style={styles.externalTitle}>
            {airPlaySession.route.routeName
              ? t("video.player.airplay.playingOn", {
                  device: airPlaySession.route.routeName,
                })
              : t("video.player.airplay.playingOnTv")}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    height: "100%",
    backgroundColor: "#000",
  },
  externalPlayback: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    backgroundColor: "#000",
  },
  externalTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
});
