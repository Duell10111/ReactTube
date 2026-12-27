import React, {forwardRef} from "react";
import {Platform, ViewStyle} from "react-native";
import Video, {
  VideoRef,
  ResizeMode,
  type OnExternalPlaybackChangeData,
  type OnProgressData,
} from "react-native-video";

import {
  usePlaybackWatchdog,
  withPlaybackWatchdog,
} from "@/hooks/video/usePlaybackWatchdog";

interface VideoPlayerPhoneProps {
  sourceURL: string;
  startPositionSeconds?: number;
  playbackAttemptKey?: string;
  onPlaybackFailure?: (reason: string) => void;
  onPlaybackActive?: (active: boolean) => void;
  onPlaybackAdvanced?: () => void;
  onProgress?: (data: OnProgressData) => void;
  /** The video played to its end. */
  onEnd?: () => void;
  /** AirPlay video; the native controls bring their own AirPlay button. */
  allowsExternalPlayback?: boolean;
  onExternalPlaybackChange?: (data: OnExternalPlaybackChangeData) => void;
  /** Shown by the iOS lock screen and Control Center controls. */
  metadata?: {title?: string; artist?: string; imageUri?: string};
  style?: ViewStyle;
}

/**
 * The phone player with the platform's native controls. It always stays
 * expanded; only the app's own overlay player shrinks into the mini player.
 */
export const VideoPlayerPhone = forwardRef<VideoRef, VideoPlayerPhoneProps>(
  (
    {
      sourceURL,
      style,
      startPositionSeconds,
      playbackAttemptKey,
      onPlaybackFailure,
      onPlaybackActive,
      onPlaybackAdvanced,
      onProgress,
      onEnd,
      allowsExternalPlayback,
      onExternalPlaybackChange,
      metadata,
    },
    ref,
  ) => {
    const watchdog = usePlaybackWatchdog({
      sourceKey: playbackAttemptKey ?? sourceURL,
      onFailure: onPlaybackFailure,
      onActive: onPlaybackActive,
      onAdvance: onPlaybackAdvanced,
    });
    return (
      <Video
        key={playbackAttemptKey ?? sourceURL}
        ref={ref}
        style={style}
        source={{
          uri: sourceURL,
          startPosition: (startPositionSeconds ?? 0) * 1000,
          metadata,
        }}
        {...withPlaybackWatchdog(watchdog, {onProgress, onEnd})}
        resizeMode={ResizeMode.CONTAIN}
        controls
        // Picture in picture on leaving; without it (or with the screen
        // locked) the audio continues in the background.
        playInBackground
        showNotificationControls={Platform.OS === "ios"}
        enterPictureInPictureOnLeave={Platform.OS === "ios"}
        ignoreSilentSwitch={"ignore"}
        allowsExternalPlayback={allowsExternalPlayback}
        onExternalPlaybackChange={onExternalPlaybackChange}
      />
    );
  },
);
