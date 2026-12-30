import {forwardRef, useCallback, useImperativeHandle, useRef} from "react";
import {StyleSheet} from "react-native";
import Video, {
  OnVideoErrorData,
  ResizeMode,
  SelectedTrackType,
  VideoRef,
} from "react-native-video";

import {
  VideoComponentRefType,
  VideoComponentType,
} from "./videoPlayer/VideoPlayer";

import {
  usePlaybackWatchdog,
  withPlaybackWatchdog,
} from "@/hooks/video/usePlaybackWatchdog";
import Logger from "@/utils/Logger";
import {PlaybackSize, toPlaybackSize} from "@/utils/PlaybackSize";

const LOGGER = Logger.extend("PLAYBACK");

const NO_TEXT_TRACK = {type: SelectedTrackType.DISABLED};

const VideoPlayerNative = forwardRef<
  VideoComponentRefType,
  VideoComponentType<any>
>((props, ref) => {
  // @ts-ignore
  const videoInfo = props.props.videoInfo;
  // The screens pass youtubei.js' raw VideoInfo, which keeps these fields in
  // `basic_info`; the flat fields are the app's own YTVideoInfo shape.
  const mediaTitle: string | undefined =
    videoInfo?.basic_info?.title ?? videoInfo?.title;
  const mediaAuthor: string | undefined =
    videoInfo?.basic_info?.author ?? videoInfo?.author?.name;
  // No webp, as in the extraction: iOS cannot show it.
  const mediaImage: string | undefined =
    videoInfo?.basic_info?.thumbnail?.find(
      (thumbnail: {url: string}) => !thumbnail.url.endsWith("webp"),
    )?.url ?? videoInfo?.thumbnailImage?.url;

  const videoRef = useRef<VideoRef>(undefined);

  const onPlaybackFailure: ((reason: string) => void) | undefined =
    props.props.onPlaybackFailure;
  const watchdog = usePlaybackWatchdog({
    sourceKey: props.props.playbackAttemptKey ?? props.props.url,
    paused: props.paused,
    onFailure: onPlaybackFailure,
    onActive: props.props.onPlaybackActive,
    onAdvance: props.props.onPlaybackAdvanced,
  });
  const onPlaybackInfoUpdate: ((size: PlaybackSize) => void) | undefined =
    props.props.onPlaybackInfoUpdate;

  const reportPlaybackSize = (data?: {width?: number; height?: number}) => {
    const size = toPlaybackSize(data);
    if (size) {
      props.onPlaybackSizeChange?.(size);
      onPlaybackInfoUpdate?.(size);
    }
  };

  // Plan phase 0.4: log native player errors together with the source —
  // the basis for the error ladder from phase 4.
  const onError = useCallback(
    (errorData: OnVideoErrorData) => {
      const uri: string | undefined = props.props.url;
      // The source is already decided when it arrives here (useVideoDetails
      // decides); the name only serves the log.
      const source = uri?.startsWith("data:")
        ? "eigenes HLS"
        : uri?.includes(".m3u8")
          ? "YT-HLS"
          : "progressiv";
      LOGGER.warn(
        `Player-Fehler · source=${source} · ` +
          `host=${uri?.split("/")[2] ?? "?"} · ` +
          `error=${errorData?.error?.errorCode ?? "unknown"}`,
      );
      props.onError?.(errorData);
    },
    [props],
  );

  useImperativeHandle(ref, () => {
    return {
      pause: () => {
        videoRef.current?.pause?.();
      },
      seek: seconds => {
        watchdog.seek();
        videoRef.current?.seek?.(seconds);
      },
      getCurrentPositionSeconds: async () =>
        (await videoRef.current?.getCurrentPosition?.()) ?? 0,
    };
  }, [watchdog]);

  return (
    <Video
      key={props.props.playbackAttemptKey ?? props.props.url}
      // @ts-ignore
      ref={videoRef}
      style={styles.fullScreen}
      source={{
        // uri: "https://sample.vodobox.net/skate_phantom_flex_4k/skate_phantom_flex_4k.m3u8",
        uri: props.props.url,
        // @ts-ignore Own version
        title: mediaTitle,
        subtitle: mediaAuthor,
        description: videoInfo?.description,
        customImageUri: mediaImage,
        // Shown by the iOS lock screen and Control Center controls.
        metadata: {
          title: mediaTitle,
          artist: mediaAuthor,
          imageUri: mediaImage,
        },
        startPosition: props.props.startPosition,
      }}
      paused={props.paused}
      rate={props.rate}
      // @ts-expect-error Index selections causes some type error here somehow
      selectedAudioTrack={
        props.audioTrackIndex !== undefined
          ? {
              type: "index",
              value: props.audioTrackIndex,
            }
          : undefined
      }
      // The overlay draws subtitles itself; renditions in the generated
      // manifest would otherwise be rendered a second time by AVPlayer.
      selectedTextTrack={NO_TEXT_TRACK}
      onLoad={data => {
        reportPlaybackSize(data.naturalSize);
        props.onLoad?.(data);
      }}
      // Android only emits bandwidth events when asked to.
      reportBandwidth
      // HLS variant switches after the load event arrive here with the newly
      // rendered size.
      onBandwidthUpdate={data => reportPlaybackSize(data)}
      {...withPlaybackWatchdog(watchdog, {
        onSeek: props.onSeek,
        onError,
        onProgress: props.onProgress,
        onEnd: props.onEnd,
        onBuffer: data => props.onBuffer?.(data.isBuffering),
      })}
      onAudioTracks={props.onAudioTracks}
      // Phone-only behavior; the TV screen leaves these unset.
      playInBackground={props.props.playInBackground}
      showNotificationControls={props.props.showNotificationControls}
      enterPictureInPictureOnLeave={props.props.enterPictureInPictureOnLeave}
      ignoreSilentSwitch={props.props.ignoreSilentSwitch}
      // AirPlay video: the phone surfaces turn the handoff off when the Apple
      // TV cannot load the source (see useExternalPlaybackGuard).
      allowsExternalPlayback={props.props.allowsExternalPlayback}
      onExternalPlaybackChange={props.props.onExternalPlaybackChange}
      controls={false}
      resizeMode={ResizeMode.CONTAIN}
    />
  );
});

export default VideoPlayerNative;

const styles = StyleSheet.create({
  fullScreen: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
  },
  activityIndicator: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
});
